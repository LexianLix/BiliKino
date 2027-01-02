use crate::bili::client::BiliClient;
use flate2::read::GzDecoder;
use futures_util::StreamExt;
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::Read;
use std::path::PathBuf;
use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/* ============================================================================
 * 1. Official Bilibili Smart Face-Avoidance Danmaku (`dm_mask` .webmask Engine)
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DanmakuMaskIndex {
    pub available: bool,
    pub cid: u64,
    pub fps: u32,
    pub segment_count: usize,
    pub segment_times: Vec<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DanmakuMaskFrame {
    pub time_ms: u64,
    pub svg: String,
}

pub type WebMaskSegment = (u64, u64, u64);

#[derive(Debug, Clone)]
struct WebMaskCacheEntry {
    mask_url: String,
    fps: u32,
    /// `(time_ms, start_offset, end_offset)` where `end_offset == 0` means EOF
    segments: Vec<WebMaskSegment>,
}

#[derive(Default)]
pub struct WebMaskManager {
    entries: Arc<Mutex<HashMap<u64, WebMaskCacheEntry>>>,
}

/// Parse Bilibili `.webmask` binary global header (16B) + segment index table (`16B * N`)
pub fn parse_webmask_index(buf: &[u8]) -> Option<(usize, Vec<WebMaskSegment>)> {
    if buf.len() < 16 || &buf[0..4] != b"MASK" {
        return None;
    }
    let seg_count = u32::from_be_bytes([buf[12], buf[13], buf[14], buf[15]]) as usize;
    if seg_count == 0 || seg_count > 10_000 {
        return None;
    }
    let table_end = 16usize.saturating_add(seg_count.saturating_mul(16));
    if buf.len() < table_end {
        return Some((seg_count, Vec::new()));
    }
    let mut raw: Vec<(u64, u64)> = Vec::with_capacity(seg_count);
    for i in 0..seg_count {
        let p = 16 + i * 16;
        let t = i64::from_be_bytes(buf[p..p + 8].try_into().ok()?).max(0) as u64;
        let off = i64::from_be_bytes(buf[p + 8..p + 16].try_into().ok()?).max(0) as u64;
        raw.push((t, off));
    }
    let mut out = Vec::with_capacity(seg_count);
    for i in 0..seg_count {
        let (t, start) = raw[i];
        let end = if i + 1 < seg_count { raw[i + 1].1 } else { 0 };
        out.push((t, start, end));
    }
    Some((seg_count, out))
}

/// Unpack a single gzip-decompressed `.webmask` segment into timecoded SVG data URIs
pub fn parse_webmask_segment_payload(
    decompressed: &[u8],
    seg_start_ms: u64,
    fps: u32,
) -> Vec<DanmakuMaskFrame> {
    let mut frames = Vec::new();
    let mut pos = 0usize;

    // Try exact Bilibili structured frame layout: `[len: u32 BE][time_ms: i64 BE][svg utf8 bytes]`
    while pos + 12 <= decompressed.len() {
        let flen = u32::from_be_bytes([
            decompressed[pos],
            decompressed[pos + 1],
            decompressed[pos + 2],
            decompressed[pos + 3],
        ]) as usize;
        let ftime = i64::from_be_bytes([
            decompressed[pos + 4],
            decompressed[pos + 5],
            decompressed[pos + 6],
            decompressed[pos + 7],
            decompressed[pos + 8],
            decompressed[pos + 9],
            decompressed[pos + 10],
            decompressed[pos + 11],
        ]);
        if flen == 0 || pos + 12 + flen > decompressed.len() || ftime < 0 {
            frames.clear();
            break;
        }
        let body = &decompressed[pos + 12..pos + 12 + flen];
        let s = String::from_utf8_lossy(body).trim().to_string();
        if s.starts_with("data:image/svg+xml") {
            frames.push(DanmakuMaskFrame {
                time_ms: ftime as u64,
                svg: s,
            });
        } else if s.contains("<svg") {
            frames.push(DanmakuMaskFrame {
                time_ms: ftime as u64,
                svg: format!(
                    "data:image/svg+xml;charset=utf-8,{}",
                    urlencoding::encode(&s)
                ),
            });
        }
        pos += 12 + flen;
    }

    // Fallback: split raw payload by `data:image/svg+xml;base64,` markers
    if frames.is_empty() {
        let text = String::from_utf8_lossy(decompressed);
        let marker = "data:image/svg+xml;base64,";
        let step_ms = (1000 / fps.clamp(5, 60)) as u64;
        for (idx, chunk) in text.split(marker).skip(1).enumerate() {
            let b64: String = chunk
                .chars()
                .take_while(|c| {
                    c.is_ascii_alphanumeric() || *c == '+' || *c == '/' || *c == '='
                })
                .collect();
            if b64.len() >= 16 {
                frames.push(DanmakuMaskFrame {
                    time_ms: seg_start_ms.saturating_add((idx as u64) * step_ms),
                    svg: format!("{}{}", marker, b64),
                });
            }
        }
    }

    // Gently downsample to <= 75 frames per ~10s segment (~7.5 fps smooth CSS silhouette motion!)
    if frames.len() > 75 {
        let stride = (frames.len() / 75).max(2);
        frames = frames
            .into_iter()
            .enumerate()
            .filter_map(|(i, f)| if i % stride == 0 { Some(f) } else { None })
            .collect();
    }
    frames
}

impl WebMaskManager {
    pub fn new() -> Self {
        Self::default()
    }

    pub async fn init_mask(
        &self,
        bili: &BiliClient,
        bvid: &str,
        cid: u64,
    ) -> Result<DanmakuMaskIndex, String> {
        if cid == 0 || bvid.is_empty() {
            return Ok(DanmakuMaskIndex {
                available: false,
                cid,
                fps: 30,
                segment_count: 0,
                segment_times: Vec::new(),
            });
        }
        let json = bili
            .get_wbi_json(
                "https://api.bilibili.com/x/player/wbi/v2",
                vec![
                    ("bvid".into(), bvid.to_string()),
                    ("cid".into(), cid.to_string()),
                ],
            )
            .await?;

        let raw_url = json["data"]["dm_mask"]["mask_url"]
            .as_str()
            .unwrap_or("")
            .trim();
        let fps = json["data"]["dm_mask"]["fps"].as_u64().unwrap_or(30) as u32;
        if raw_url.is_empty() {
            return Ok(DanmakuMaskIndex {
                available: false,
                cid,
                fps,
                segment_count: 0,
                segment_times: Vec::new(),
            });
        }
        let mask_url = if raw_url.starts_with("//") {
            format!("https:{}", raw_url)
        } else if raw_url.starts_with("http://") {
            raw_url.replacen("http://", "https://", 1)
        } else {
            raw_url.to_string()
        };

        // Fetch initial 16 KB via HTTP Range to read `MASK` header + segment index table fast!
        let resp = bili
            .http
            .get(&mask_url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::RANGE, "bytes=0-16383")
            .send()
            .await
            .map_err(|e| format!("拉取智能防挡蒙版索引失败: {}", e))?;
        if !resp.status().is_success() && resp.status().as_u16() != 206 {
            return Ok(DanmakuMaskIndex {
                available: false,
                cid,
                fps,
                segment_count: 0,
                segment_times: Vec::new(),
            });
        }
        let mut head_bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("读取蒙版索引失败: {}", e))?
            .to_vec();

        let Some((seg_count, mut segments)) = parse_webmask_index(&head_bytes) else {
            return Ok(DanmakuMaskIndex {
                available: false,
                cid,
                fps,
                segment_count: 0,
                segment_times: Vec::new(),
            });
        };

        // If very long video (>1000 segments), fetch exact full index table range
        if segments.is_empty() && seg_count > 0 {
            let need_end = 16 + seg_count * 16;
            if let Ok(r2) = bili
                .http
                .get(&mask_url)
                .header(header::REFERER, "https://www.bilibili.com/")
                .header(header::RANGE, format!("bytes=0-{}", need_end))
                .send()
                .await
            {
                if let Ok(b2) = r2.bytes().await {
                    head_bytes = b2.to_vec();
                    if let Some((_, full_segs)) = parse_webmask_index(&head_bytes) {
                        segments = full_segs;
                    }
                }
            }
        }

        if segments.is_empty() {
            return Ok(DanmakuMaskIndex {
                available: false,
                cid,
                fps,
                segment_count: 0,
                segment_times: Vec::new(),
            });
        }

        let segment_times: Vec<u64> = segments.iter().map(|s| s.0).collect();
        let count = segments.len();
        let mut guard = self.entries.lock().await;
        if guard.len() > 24 {
            guard.clear();
        }
        guard.insert(
            cid,
            WebMaskCacheEntry {
                mask_url,
                fps,
                segments,
            },
        );

        Ok(DanmakuMaskIndex {
            available: true,
            cid,
            fps,
            segment_count: count,
            segment_times,
        })
    }

    pub async fn fetch_segment(
        &self,
        http: &reqwest::Client,
        cid: u64,
        seg_idx: usize,
    ) -> Result<Vec<DanmakuMaskFrame>, String> {
        let (mask_url, fps, seg_time, start_off, end_off) = {
            let guard = self.entries.lock().await;
            let Some(entry) = guard.get(&cid) else {
                return Ok(Vec::new());
            };
            let Some(&(t, s, e)) = entry.segments.get(seg_idx) else {
                return Ok(Vec::new());
            };
            (entry.mask_url.clone(), entry.fps, t, s, e)
        };

        let range_val = if end_off > start_off {
            format!("bytes={}-{}", start_off, end_off - 1)
        } else {
            format!("bytes={}-", start_off)
        };

        let resp = http
            .get(&mask_url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::RANGE, range_val)
            .send()
            .await
            .map_err(|e| format!("拉取蒙版片段失败: {}", e))?;
        let compressed = resp
            .bytes()
            .await
            .map_err(|e| format!("读取蒙版片段失败: {}", e))?;

        let mut gz = GzDecoder::new(&compressed[..]);
        let mut decompressed = Vec::new();
        gz.read_to_end(&mut decompressed)
            .map_err(|e| format!("解压蒙版片段失败: {}", e))?;

        Ok(parse_webmask_segment_payload(&decompressed, seg_time, fps))
    }
}

/* ============================================================================
 * 2. One-Click External Player Handoff (`mpv` / `PotPlayer`) + `.ass` Danmaku
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExternalPlayersInfo {
    pub mpv_path: String,
    pub potplayer_path: String,
    pub custom_path: String,
}

fn find_in_path(exe_name: &str) -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        if let Ok(out) = std::process::Command::new("where")
            .arg(exe_name)
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                for line in String::from_utf8_lossy(&out.stdout).lines() {
                    let p = PathBuf::from(line.trim());
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
    }
    #[cfg(not(target_os = "windows"))]
    let _ = exe_name;
    None
}

#[cfg(target_os = "windows")]
fn find_in_windows_registry(exe_name: &str) -> Option<PathBuf> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let keys = [
        format!(
            r"HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}",
            exe_name
        ),
        format!(
            r"HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\{}",
            exe_name
        ),
    ];
    for key in keys {
        if let Ok(out) = std::process::Command::new("reg")
            .args(["query", &key, "/ve"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if out.status.success() {
                let text = String::from_utf8_lossy(&out.stdout);
                for line in text.lines() {
                    if let Some(idx) = line.find("REG_") {
                        let after = &line[idx..];
                        let val = after
                            .split_whitespace()
                            .skip(1)
                            .collect::<Vec<_>>()
                            .join(" ")
                            .trim_matches('"')
                            .to_string();
                        let p = PathBuf::from(&val);
                        if p.is_file() {
                            return Some(p);
                        }
                    }
                }
            }
        }
    }
    None
}

#[cfg(not(target_os = "windows"))]
fn find_in_windows_registry(_exe_name: &str) -> Option<PathBuf> {
    None
}

pub fn detect_external_players(custom_path: &str) -> ExternalPlayersInfo {
    let mut mpv = find_in_path("mpv.exe")
        .or_else(|| find_in_path("mpvnet.exe"))
        .or_else(|| find_in_windows_registry("mpv.exe"))
        .or_else(|| find_in_windows_registry("mpvnet.exe"))
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    if mpv.is_empty() {
        let mut mpv_candidates: Vec<PathBuf> = Vec::new();
        for drive in ['C', 'D', 'E', 'F'] {
            mpv_candidates.push(PathBuf::from(format!(r"{}:\Program Files\mpv\mpv.exe", drive)));
            mpv_candidates.push(PathBuf::from(format!(r"{}:\Program Files\mpv.net\mpvnet.exe", drive)));
            mpv_candidates.push(PathBuf::from(format!(r"{}:\mpv\mpv.exe", drive)));
            mpv_candidates.push(PathBuf::from(format!(r"{}:\Software\mpv\mpv.exe", drive)));
        }
        if let Some(home) = dirs::home_dir() {
            mpv_candidates.push(home.join(r"scoop\shims\mpv.exe"));
            mpv_candidates.push(home.join(r"scoop\apps\mpv\current\mpv.exe"));
            mpv_candidates.push(home.join(r"AppData\Local\Programs\mpv.net\mpvnet.exe"));
        }
        for c in mpv_candidates {
            if c.is_file() {
                mpv = c.to_string_lossy().into_owned();
                break;
            }
        }
    }

    let mut pot = find_in_path("PotPlayerMini64.exe")
        .or_else(|| find_in_path("PotPlayer64.exe"))
        .or_else(|| find_in_windows_registry("PotPlayerMini64.exe"))
        .or_else(|| find_in_windows_registry("PotPlayer64.exe"))
        .map(|p| p.to_string_lossy().into_owned())
        .unwrap_or_default();

    if pot.is_empty() {
        let mut pot_candidates: Vec<PathBuf> = Vec::new();
        for drive in ['C', 'D', 'E', 'F'] {
            pot_candidates.push(PathBuf::from(format!(
                r"{}:\Program Files\DAUM\PotPlayer\PotPlayerMini64.exe",
                drive
            )));
            pot_candidates.push(PathBuf::from(format!(
                r"{}:\Program Files\DAUM\PotPlayer\PotPlayer64.exe",
                drive
            )));
            pot_candidates.push(PathBuf::from(format!(
                r"{}:\Program Files (x86)\DAUM\PotPlayer\PotPlayerMini.exe",
                drive
            )));
            pot_candidates.push(PathBuf::from(format!(
                r"{}:\PotPlayer\PotPlayerMini64.exe",
                drive
            )));
        }
        for p in pot_candidates {
            if p.is_file() {
                pot = p.to_string_lossy().into_owned();
                break;
            }
        }
    }

    ExternalPlayersInfo {
        mpv_path: mpv,
        potplayer_path: pot,
        custom_path: custom_path.trim().to_string(),
    }
}

#[allow(clippy::too_many_arguments)]
pub fn launch_external_player_exe(
    kind: &str,
    custom_path: &str,
    title: &str,
    video_url: &str,
    audio_url: &str,
    ass_content: &str,
    start_sec: f64,
) -> Result<String, String> {
    if video_url.trim().is_empty() {
        return Err("当前视频流地址尚未就绪，请等待播放加载完成后重试".into());
    }
    let detected = detect_external_players(custom_path);
    let exe_path = match kind {
        "mpv" => {
            if !detected.mpv_path.is_empty() {
                detected.mpv_path
            } else if !detected.custom_path.is_empty()
                && detected.custom_path.to_lowercase().contains("mpv")
            {
                detected.custom_path
            } else {
                return Err(
                    "未检测到本机 mpv：请先安装 mpv / mpv.net，或在「设置 → 外置播放器」手动指定 mpv.exe 路径"
                        .into(),
                );
            }
        }
        "potplayer" => {
            if !detected.potplayer_path.is_empty() {
                detected.potplayer_path
            } else if !detected.custom_path.is_empty()
                && detected.custom_path.to_lowercase().contains("potplayer")
            {
                detected.custom_path
            } else {
                return Err(
                    "未检测到本机 PotPlayer：请先安装 PotPlayer，或在「设置 → 外置播放器」指定 PotPlayerMini64.exe 路径"
                        .into(),
                );
            }
        }
        _ => {
            if !detected.custom_path.is_empty() && PathBuf::from(&detected.custom_path).is_file() {
                detected.custom_path
            } else if !detected.mpv_path.is_empty() {
                detected.mpv_path
            } else if !detected.potplayer_path.is_empty() {
                detected.potplayer_path
            } else {
                return Err("尚未在电脑上检测到 mpv / PotPlayer，请先在「设置」中指定播放器路径".into());
            }
        }
    };

    // Write temporary UTF-8 BOM `.ass` danmaku subtitle file if provided
    let ass_path_opt = if !ass_content.trim().is_empty() {
        let p = std::env::temp_dir().join(format!("bilikino_danmaku_{}.ass", now_secs()));
        let mut with_bom = Vec::with_capacity(ass_content.len() + 3);
        with_bom.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
        with_bom.extend_from_slice(ass_content.as_bytes());
        if std::fs::write(&p, with_bom).is_ok() {
            Some(p)
        } else {
            None
        }
    } else {
        None
    };

    let exe_lower = exe_path.to_lowercase();
    let mut cmd = std::process::Command::new(&exe_path);

    if exe_lower.contains("mpv") {
        cmd.arg(format!("--force-media-title={}", title.trim()));
        cmd.arg("--referrer=https://www.bilibili.com/");
        cmd.arg("--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36");
        if start_sec >= 2.0 {
            cmd.arg(format!("--start={:.1}", start_sec));
        }
        if !audio_url.trim().is_empty() {
            cmd.arg(format!("--audio-file={}", audio_url.trim()));
        }
        if let Some(ref ass) = ass_path_opt {
            cmd.arg(format!("--sub-file={}", ass.to_string_lossy()));
        }
        cmd.arg(video_url.trim());
    } else if exe_lower.contains("potplayer") {
        cmd.arg(video_url.trim());
        if !title.trim().is_empty() {
            cmd.arg(format!("/title={}", title.trim()));
        }
        if let Some(ref ass) = ass_path_opt {
            cmd.arg(format!("/sub={}", ass.to_string_lossy()));
        }
        if start_sec >= 2.0 {
            let s = start_sec as u64;
            cmd.arg(format!("/seek={:02}:{:02}:{:02}", s / 3600, (s % 3600) / 60, s % 60));
        }
    } else {
        cmd.arg(video_url.trim());
    }

    cmd.spawn()
        .map_err(|e| format!("唤起外置播放器失败: {}", e))?;

    let label = if exe_lower.contains("mpv") {
        "mpv"
    } else if exe_lower.contains("potplayer") {
        "PotPlayer"
    } else {
        "外置播放器"
    };
    Ok(if ass_path_opt.is_some() {
        format!("已通过 {} 打开当前流并自动挂载弹幕字幕", label)
    } else {
        format!("已通过 {} 打开当前高清视频流", label)
    })
}

/* ============================================================================
 * 3. Interactive Custom AI Video Q&A Assistant (BYOK OpenAI / DeepSeek / Ollama)
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChatMessage {
    pub role: String, // "user" | "assistant"
    pub content: String,
}

impl BiliClient {
    pub async fn ask_ai_video_assistant(
        &self,
        title: &str,
        owner: &str,
        context_text: &str,
        history: Vec<AiChatMessage>,
        question: &str,
    ) -> Result<String, String> {
        let q = question.trim();
        if q.is_empty() {
            return Err("请输入你想询问的问题".into());
        }
        let (raw_base, api_key, raw_model) = {
            let st = self.store.lock().await;
            (
                st.state.prefs.ai_api_base.trim().to_string(),
                st.state.prefs.ai_api_key.trim().to_string(),
                st.state.prefs.ai_model.trim().to_string(),
            )
        };

        let is_local_ollama = raw_base.contains("127.0.0.1") || raw_base.contains("localhost");
        if raw_base.is_empty() && api_key.is_empty() {
            return Err(
                "请先在「设置 → AI 看片助手」填写 API Base + Key（支持 DeepSeek / OpenAI / Gemini 兼容接口，或填 http://localhost:11434/v1 免 Key 连接本地 Ollama）"
                    .into(),
            );
        }

        let base = if raw_base.is_empty() {
            "https://api.openai.com/v1".to_string()
        } else {
            raw_base.trim_end_matches('/').to_string()
        };
        let endpoint = if base.ends_with("/chat/completions") {
            base
        } else {
            format!("{}/chat/completions", base)
        };
        let model = if raw_model.is_empty() {
            if is_local_ollama {
                "qwen2.5:7b".to_string()
            } else {
                "gpt-4o-mini".to_string()
            }
        } else {
            raw_model
        };

        let trimmed_ctx: String = context_text.chars().take(12_000).collect();
        let sys_prompt = format!(
            "你是 BiliKino 桌面端内置的「AI 深度看片助手」。\n\
             当前视频：《{}》（UP主：{}）。\n\
             要求：\n\
             1. 用清晰、精炼、结构化的简体中文回答用户关于该视频的任何问题。\n\
             2. 每当引用视频中的具体段落或内容时，尽量标注精确的可点击时间戳，格式严格为 [MM:SS]（例如 [03:42]）。\n\
             3. 仅基于提供的字幕/简介/总结/热评信息回答，不编造视频里没说的内容。\n\n\
             --- 视频上下文资料 ---\n{}",
            title,
            owner,
            if trimmed_ctx.trim().is_empty() {
                "（该视频暂无可用字幕，仅根据标题与简介作答）"
            } else {
                trimmed_ctx.as_str()
            }
        );

        let mut messages = vec![json!({ "role": "system", "content": sys_prompt })];
        for h in history.into_iter().rev().take(8).rev() {
            if h.role == "user" || h.role == "assistant" {
                messages.push(json!({ "role": h.role, "content": h.content }));
            }
        }
        messages.push(json!({ "role": "user", "content": q }));

        let client = reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(60))
            .build()
            .map_err(|e| format!("初始化 AI 请求客户端失败: {}", e))?;

        let mut req = client.post(&endpoint).json(&json!({
            "model": model,
            "messages": messages,
            "temperature": 0.4,
        }));
        if !api_key.is_empty() {
            req = req.header(header::AUTHORIZATION, format!("Bearer {}", api_key));
        }

        let resp = req
            .send()
            .await
            .map_err(|e| format!("连接 AI 接口失败（请检查地址或本地 Ollama 是否启动）: {}", e))?;
        let status = resp.status();
        let val: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析 AI 响应失败 (HTTP {}): {}", status, e))?;
        if !status.is_success() {
            let err_msg = val["error"]["message"]
                .as_str()
                .or_else(|| val["message"].as_str())
                .unwrap_or("API 返回错误");
            return Err(format!("AI 接口错误 ({}): {}", status.as_u16(), err_msg));
        }
        let reply = val["choices"][0]["message"]["content"]
            .as_str()
            .unwrap_or("")
            .trim()
            .to_string();
        if reply.is_empty() {
            return Err("AI 返回内容为空，请稍后重试".into());
        }
        Ok(reply)
    }
}

/* ============================================================================
 * 4. True In-App One-Click Updater (Stream Setup EXE -> Verify PE -> Launch)
 * ============================================================================ */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateDownloadProgress {
    pub pct: u8,
    pub downloaded: u64,
    pub total: u64,
    pub stage: String,
    pub done: bool,
    pub error: String,
}

pub async fn download_and_launch_update(
    app: AppHandle,
    primary_url: String,
    fallback_url: String,
) -> Result<String, String> {
    let emit_prog = |pct: u8, downloaded: u64, total: u64, stage: &str, done: bool, err: &str| {
        let _ = app.emit(
            "bilikino-update-progress",
            UpdateDownloadProgress {
                pct,
                downloaded,
                total,
                stage: stage.to_string(),
                done,
                error: err.to_string(),
            },
        );
    };

    // Multi-mirror resilient fallback chain (primary -> secondary gh-proxy mirror -> fallback/direct)
    let mut candidates: Vec<String> = Vec::new();
    let mut push_url = |u: String| {
        let trimmed = u.trim().to_string();
        if (trimmed.starts_with("https://") || trimmed.starts_with("http://"))
            && !candidates.contains(&trimmed)
        {
            candidates.push(trimmed);
        }
    };
    let direct_github = if fallback_url.contains("github.com/") && !fallback_url.contains("ghfast") {
        fallback_url.clone()
    } else if primary_url.contains("github.com/") && !primary_url.contains("ghfast") {
        primary_url.clone()
    } else {
        String::new()
    };
    push_url(primary_url);
    if !direct_github.is_empty() {
        push_url(format!("https://gh-proxy.com/{}", direct_github));
    }
    push_url(fallback_url);
    if candidates.is_empty() {
        return Err("没有可用的更新安装包链接".into());
    }

    let client = reqwest::Client::builder()
        .user_agent(format!("BiliKino/{}", env!("CARGO_PKG_VERSION")))
        .timeout(std::time::Duration::from_secs(180))
        .build()
        .map_err(|e| format!("初始化下载器失败: {}", e))?;

    let target = std::env::temp_dir().join(format!("BiliKino_Update_{}.exe", now_secs()));
    let mut last_err = String::from("下载更新包失败");
    let mut ok = false;

    for (idx, url) in candidates.iter().enumerate() {
        emit_prog(
            2,
            0,
            0,
            if idx == 0 {
                "正在连接下载节点…"
            } else {
                "正在切换国内加速镜像节点…"
            },
            false,
            "",
        );
        let resp = match client.get(url).send().await {
            Ok(r) if r.status().is_success() => r,
            Ok(r) => {
                last_err = format!("更新节点返回 HTTP {}", r.status());
                continue;
            }
            Err(e) => {
                last_err = format!("连接更新节点失败: {}", e);
                continue;
            }
        };

        let total = resp.content_length().unwrap_or(0);
        let Ok(mut file) = tokio::fs::File::create(&target).await else {
            last_err = "无法创建临时安装文件".into();
            continue;
        };
        let mut stream = resp.bytes_stream();
        let mut written = 0u64;
        let mut last_pct = 0u8;
        let mut failed = false;

        while let Some(chunk) = stream.next().await {
            match chunk {
                Ok(bytes) => {
                    if file.write_all(&bytes).await.is_err() {
                        last_err = "写入更新包失败".into();
                        failed = true;
                        break;
                    }
                    written += bytes.len() as u64;
                    if total > 0 {
                        let pct = ((written as f64 / total as f64) * 98.0).min(98.0) as u8;
                        if pct >= last_pct.saturating_add(2) {
                            last_pct = pct;
                            emit_prog(pct, written, total, "正在下载最新版安装程序…", false, "");
                        }
                    }
                }
                Err(e) => {
                    last_err = format!("下载流中断: {}", e);
                    failed = true;
                    break;
                }
            }
        }
        let _ = file.flush().await;
        if failed {
            let _ = std::fs::remove_file(&target);
            continue;
        }
        // Validate genuine Windows PE executable (`MZ` header + > 512 KB)
        let valid_pe = std::fs::read(&target)
            .map(|b| b.len() > 512 * 1024 && b.starts_with(b"MZ"))
            .unwrap_or(false);
        if !valid_pe {
            let _ = std::fs::remove_file(&target);
            last_err = "下载的更新包校验失败，尝试备用节点…".into();
            continue;
        }
        ok = true;
        break;
    }

    if !ok {
        emit_prog(0, 0, 0, "下载失败", false, &last_err);
        return Err(last_err);
    }

    emit_prog(
        100,
        0,
        0,
        "校验通过，即将自动原地覆盖升级并重启新版…",
        true,
        "",
    );

    // Wait for our exact PID to exit cleanly and release file locks, then launch the NSIS
    // installer directly with /P /UPDATE /R (silent passive in-place overwrite + auto-relaunch).
    // Note: Never pass quoted `start "" "..."` through `cmd /C` via `Command::args` on Windows,
    // because Rust escapes `"` to `\"` which cmd.exe misparses as path `\\`.
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let pid = std::process::id();
        let setup_escaped = target.to_string_lossy().replace('\'', "''");
        let ps_script = format!(
            "Wait-Process -Id {} -Timeout 15 -ErrorAction SilentlyContinue; Start-Process -FilePath '{}' -ArgumentList '/P','/UPDATE','/R'",
            pid, setup_escaped
        );
        let launched = std::process::Command::new("powershell")
            .args([
                "-NoProfile",
                "-NonInteractive",
                "-WindowStyle",
                "Hidden",
                "-Command",
                &ps_script,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
        if launched.is_err() {
            std::process::Command::new(&target)
                .args(["/P", "/UPDATE", "/R"])
                .spawn()
                .map_err(|e| format!("启动升级程序失败: {}", e))?;
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::process::Command::new(&target)
            .spawn()
            .map_err(|e| format!("启动升级程序失败: {}", e))?;
    }

    let app_exit = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(250)).await;
        app_exit.exit(0);
    });

    Ok(target.to_string_lossy().into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use flate2::write::GzEncoder;
    use flate2::Compression;
    use std::io::Write;

    #[test]
    fn webmask_binary_parser_works() {
        // Build a synthetic valid .webmask payload with 1 segment and 1 SVG frame
        let svg = b"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCI+PC9zdmc+";
        let mut raw_seg = Vec::new();
        raw_seg.extend_from_slice(&(svg.len() as u32).to_be_bytes());
        raw_seg.extend_from_slice(&1500i64.to_be_bytes());
        raw_seg.extend_from_slice(svg);

        let mut enc = GzEncoder::new(Vec::new(), Compression::default());
        enc.write_all(&raw_seg).unwrap();
        let gz_bytes = enc.finish().unwrap();

        let mut file_buf = Vec::new();
        file_buf.extend_from_slice(b"MASK");
        file_buf.extend_from_slice(&1i32.to_be_bytes());
        file_buf.extend_from_slice(&0i32.to_be_bytes());
        file_buf.extend_from_slice(&1u32.to_be_bytes());
        // Segment 0: time=0ms, offset=32
        file_buf.extend_from_slice(&0i64.to_be_bytes());
        file_buf.extend_from_slice(&32i64.to_be_bytes());
        file_buf.extend_from_slice(&gz_bytes);

        let (cnt, segs) = parse_webmask_index(&file_buf).expect("valid index");
        assert_eq!(cnt, 1);
        assert_eq!(segs[0], (0, 32, 0));

        let mut dec = GzDecoder::new(&file_buf[32..]);
        let mut unpacked = Vec::new();
        dec.read_to_end(&mut unpacked).unwrap();
        let frames = parse_webmask_segment_payload(&unpacked, 0, 30);
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].time_ms, 1500);
        assert!(frames[0].svg.starts_with("data:image/svg+xml;base64,"));
    }
}
