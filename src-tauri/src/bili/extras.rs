use crate::bili::client::{BiliClient, DanmakuItem, SubtitleCue};
use crate::bili::store::{OfflineCacheItem, SeriesSkipRule, SpecialCareUp, StateStore, VideoNote};
use futures_util::StreamExt;
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineCacheView {
    pub item: OfflineCacheItem,
    pub cover_url: String,
    pub video_url: String,
    pub audio_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflinePlayBundle {
    pub item: OfflineCacheItem,
    pub cover_url: String,
    pub video_url: String,
    pub audio_url: String,
    pub danmaku: Vec<DanmakuItem>,
    pub subtitles: Vec<SubtitleCue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineCacheProgressEvent {
    pub bvid: String,
    pub title: String,
    pub stage: String,
    pub pct: u8,
    pub status: String, // "caching" | "muxing" | "done" | "error"
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpecialCareAlertEvent {
    pub kind: String, // "live" | "video"
    pub mid: u64,
    pub up_name: String,
    pub face: String,
    pub title: String,
    pub room_id: u64,
    pub bvid: String,
    pub cover: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoNoteView {
    pub id: String,
    pub bvid: String,
    pub cid: u64,
    pub title: String,
    pub owner: String,
    pub time_sec: f64,
    pub content: String,
    pub image_url: String,
    pub image_file: String,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub release_name: String,
    pub notes: String,
    pub html_url: String,
    pub setup_url: String,
    pub portable_url: String,
    pub mirror_setup_url: String,
    pub mirror_portable_url: String,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

pub fn decode_base64(input: &str) -> Result<Vec<u8>, String> {
    let raw = input
        .split_once(",")
        .map(|(_, b)| b)
        .unwrap_or(input)
        .as_bytes();
    let mut out = Vec::with_capacity(raw.len() * 3 / 4);
    let mut val: u32 = 0;
    let mut bits: i32 = -8;
    for &b in raw {
        if b.is_ascii_whitespace() || b == b'=' {
            continue;
        }
        let d = match b {
            b'A'..=b'Z' => (b - b'A') as u32,
            b'a'..=b'z' => (b - b'a' + 26) as u32,
            b'0'..=b'9' => (b - b'0' + 52) as u32,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return Err("Base64 编码含非法字符".into()),
        };
        val = (val << 6) | d;
        bits += 6;
        if bits >= 0 {
            out.push(((val >> bits) & 0xFF) as u8);
            bits -= 8;
        }
    }
    Ok(out)
}

pub fn detect_ffmpeg_path() -> Option<PathBuf> {
    let app_bin = StateStore::data_root().join("bin").join("ffmpeg.exe");
    if app_bin.is_file() {
        return Some(app_bin);
    }
    #[cfg(target_os = "windows")]
    {
        if let Ok(output) = std::process::Command::new("where")
            .arg("ffmpeg")
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            if output.status.success() {
                if let Some(first) = String::from_utf8_lossy(&output.stdout).lines().next() {
                    let p = PathBuf::from(first.trim());
                    if p.is_file() {
                        return Some(p);
                    }
                }
            }
        }
        let mut candidates: Vec<PathBuf> = vec![
            PathBuf::from(r"C:\ProgramData\chocolatey\bin\ffmpeg.exe"),
        ];
        for drive in ['C', 'D', 'E', 'F'] {
            candidates.push(PathBuf::from(format!(r"{}:\ffmpeg\bin\ffmpeg.exe", drive)));
            candidates.push(PathBuf::from(format!(r"{}:\Program Files\ffmpeg\bin\ffmpeg.exe", drive)));
            candidates.push(PathBuf::from(format!(r"{}:\Software\ffmpeg\bin\ffmpeg.exe", drive)));
        }
        if let Some(home) = dirs::home_dir() {
            candidates.push(home.join(r"scoop\shims\ffmpeg.exe"));
            candidates.push(home.join(r"scoop\apps\ffmpeg\current\bin\ffmpeg.exe"));
        }
        for p in candidates {
            if p.is_file() {
                return Some(p);
            }
        }
    }
    None
}

fn run_ffmpeg_mux(ffmpeg: &Path, video: &Path, audio: &Path, output: &Path) -> Result<(), String> {
    let mut cmd = std::process::Command::new(ffmpeg);
    cmd.args([
        "-y",
        "-i",
        &video.to_string_lossy(),
        "-i",
        &audio.to_string_lossy(),
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        &output.to_string_lossy(),
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd.output().map_err(|e| format!("启动 FFmpeg 失败: {}", e))?;
    if out.status.success() && output.is_file() {
        Ok(())
    } else {
        let stderr = String::from_utf8_lossy(&out.stderr);
        Err(format!(
            "FFmpeg 合并失败: {}",
            stderr.lines().last().unwrap_or("未知错误")
        ))
    }
}

pub fn send_windows_toast(title: &str, body: &str) {
    #[cfg(target_os = "windows")]
    {
        let esc = |s: &str| {
            s.replace('&', "&amp;")
                .replace('<', "&lt;")
                .replace('>', "&gt;")
                .replace('"', "&quot;")
                .replace('\'', "&apos;")
        };
        let t = esc(title).replace(['\r', '\n'], " ");
        let b = esc(body).replace(['\r', '\n'], " ");
        let ps = format!(
            "$ErrorActionPreference='SilentlyContinue';\
             [Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime] | Out-Null;\
             [Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime] | Out-Null;\
             $xml = New-Object Windows.Data.Xml.Dom.XmlDocument;\
             $xml.LoadXml('<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>');\
             $toast = New-Object Windows.UI.Notifications.ToastNotification $xml;\
             [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier('BiliKino').Show($toast);",
            t.replace('\'', "''"),
            b.replace('\'', "''")
        );
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (title, body);
    }
}

fn parse_semver_tuple(v: &str) -> (u32, u32, u32) {
    let clean = v.trim().trim_start_matches(['v', 'V']);
    let mut parts = clean.split('.');
    let major = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    let minor = parts
        .next()
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    let patch = parts
        .next()
        .and_then(|s| s.split('-').next())
        .and_then(|s| s.parse::<u32>().ok())
        .unwrap_or(0);
    (major, minor, patch)
}

fn sanitize_filename(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .take(100)
        .collect();
    let trimmed = clean.trim().trim_matches('.');
    if trimmed.is_empty() {
        "bilikino_export".to_string()
    } else {
        trimmed.to_string()
    }
}

impl BiliClient {
    /* -------------------- Offline Cache + Lossless MP4 Mux -------------------- */

    #[allow(clippy::too_many_arguments)]
    async fn download_to_path(
        &self,
        url: &str,
        dest: &Path,
        app: &AppHandle,
        bvid: &str,
        title: &str,
        stage: &str,
        pct_start: u8,
        pct_span: u8,
    ) -> Result<u64, String> {
        let resp = self
            .http
            .get(url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .send()
            .await
            .map_err(|e| format!("下载流连接失败: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("媒体流返回 HTTP {}", resp.status()));
        }
        let total = resp.content_length().unwrap_or(0);
        let mut file = tokio::fs::File::create(dest)
            .await
            .map_err(|e| format!("创建缓存文件失败: {}", e))?;
        let mut stream = resp.bytes_stream();
        let mut written: u64 = 0;
        let mut last_pct: u8 = pct_start;

        while let Some(chunk) = stream.next().await {
            let bytes = chunk.map_err(|e| format!("读取流中断: {}", e))?;
            file.write_all(&bytes)
                .await
                .map_err(|e| format!("写入缓存失败: {}", e))?;
            written += bytes.len() as u64;
            if total > 0 {
                let ratio = (written as f64 / total as f64).min(1.0);
                let pct = pct_start.saturating_add((ratio * pct_span as f64) as u8);
                if pct >= last_pct.saturating_add(3) {
                    last_pct = pct;
                    let _ = app.emit(
                        "offline-cache-progress",
                        OfflineCacheProgressEvent {
                            bvid: bvid.to_string(),
                            title: title.to_string(),
                            stage: stage.to_string(),
                            pct: pct.min(99),
                            status: "caching".into(),
                            error: String::new(),
                        },
                    );
                }
            }
        }
        file.flush().await.ok();
        Ok(written)
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn cache_video_offline(
        &self,
        app: &AppHandle,
        bvid: &str,
        cid: u64,
        title: &str,
        owner: &str,
        cover_url: &str,
        duration: u64,
        requested_qn: u64,
    ) -> Result<OfflineCacheView, String> {
        let emit_prog = |stage: &str, pct: u8, status: &str, error: &str| {
            let _ = app.emit(
                "offline-cache-progress",
                OfflineCacheProgressEvent {
                    bvid: bvid.to_string(),
                    title: title.to_string(),
                    stage: stage.to_string(),
                    pct,
                    status: status.to_string(),
                    error: error.to_string(),
                },
            );
        };

        emit_prog("解析高速官方源…", 4, "caching", "");
        let qn = if requested_qn == 0 { 80 } else { requested_qn };
        let ugc_json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/player/wbi/playurl",
                vec![
                    ("bvid".into(), bvid.to_string()),
                    ("cid".into(), cid.to_string()),
                    ("qn".into(), qn.to_string()),
                    ("fnval".into(), "4048".into()),
                    ("fnver".into(), "0".into()),
                    ("fourk".into(), "1".into()),
                ],
            )
            .await;

        let dash_json = match ugc_json {
            Ok(j) if j["data"]["dash"]["video"].as_array().map(|a| !a.is_empty()).unwrap_or(false) => j,
            other => {
                // Fallback to PGC playurl for Bangumi episodes where UGC playurl returns empty/trial
                let pgc_url = format!(
                    "https://api.bilibili.com/pgc/player/web/playurl?cid={}&qn={}&fnval=4048&fnver=0&fourk=1",
                    cid, qn
                );
                match self.get_json(&pgc_url).await {
                    Ok(pj) if pj["result"]["dash"]["video"].as_array().map(|a| !a.is_empty()).unwrap_or(false) => {
                        serde_json::json!({ "data": pj["result"] })
                    }
                    _ => other.inspect_err(|e| emit_prog("解析失败", 0, "error", e))?,
                }
            }
        };

        let data = &dash_json["data"];
        let block_pcdn = self.store.lock().await.state.prefs.block_pcdn;
        let actual_qn = data["quality"].as_u64().unwrap_or(qn);

        let safe_id = if cid > 0 {
            format!("{}_{}", sanitize_filename(bvid), cid)
        } else {
            sanitize_filename(bvid)
        };
        let item_dir = StateStore::offline_cache_dir().join(&safe_id);
        std::fs::create_dir_all(&item_dir).map_err(|e| format!("无法创建缓存目录: {}", e))?;

        // 1. Download Cover, Danmaku & Subtitles concurrently
        emit_prog("保存封面、弹幕与字幕…", 10, "caching", "");
        let mut cover_rel = String::new();
        if !cover_url.is_empty() {
            let clean_cover = if cover_url.starts_with("http://127.0.0.1:") {
                cover_url
                    .split("url=")
                    .nth(1)
                    .and_then(|u| urlencoding::decode(u).ok())
                    .map(|c| c.into_owned())
                    .unwrap_or_else(|| cover_url.to_string())
            } else if cover_url.starts_with("//") {
                format!("https:{}", cover_url)
            } else {
                cover_url.to_string()
            };
            if let Ok(resp) = self
                .http
                .get(&clean_cover)
                .header(header::REFERER, "https://www.bilibili.com/")
                .send()
                .await
            {
                if let Ok(bytes) = resp.bytes().await {
                    let cover_path = item_dir.join("cover.jpg");
                    if std::fs::write(&cover_path, &bytes).is_ok() {
                        cover_rel = format!("{}/cover.jpg", safe_id);
                    }
                }
            }
        }

        let dm_list = self
            .fetch_danmaku(cid, Some(duration as f64))
            .await
            .unwrap_or_default();
        let mut dm_rel = String::new();
        if !dm_list.is_empty() {
            if let Ok(json) = serde_json::to_string(&dm_list) {
                if std::fs::write(item_dir.join("danmaku.json"), json).is_ok() {
                    dm_rel = format!("{}/danmaku.json", safe_id);
                }
            }
        }

        let subs = self.fetch_subtitles(bvid, cid).await;
        let mut sub_rel = String::new();
        if !subs.is_empty() {
            if let Ok(json) = serde_json::to_string(&subs) {
                if std::fs::write(item_dir.join("subtitles.json"), json).is_ok() {
                    sub_rel = format!("{}/subtitles.json", safe_id);
                }
            }
        }

        // 2. Pick best H.264/HEVC DASH video + audio stream (prefer H.264 codecid=7 for widest MP4 compatibility)
        let mut video_rel = String::new();
        let mut audio_rel = String::new();
        let mut muxed_mp4 = false;
        let mut total_bytes: u64 = 0;

        if let (Some(videos), Some(audios)) = (
            data["dash"]["video"].as_array(),
            data["dash"]["audio"].as_array(),
        ) {
            if !videos.is_empty() && !audios.is_empty() {
                let mut candidates: Vec<&Value> = videos
                    .iter()
                    .filter(|v| v["codecid"].as_u64().unwrap_or(7) == 7)
                    .collect();
                if candidates.is_empty() {
                    candidates = videos.iter().collect();
                }
                let picked_v = candidates
                    .iter()
                    .copied()
                    .filter(|v| v["id"].as_u64().unwrap_or(0) <= qn)
                    .max_by_key(|v| (v["id"].as_u64().unwrap_or(0), v["bandwidth"].as_u64().unwrap_or(0)))
                    .or_else(|| {
                        candidates
                            .iter()
                            .copied()
                            .min_by_key(|v| v["id"].as_u64().unwrap_or(999))
                    })
                    .ok_or_else(|| "无可用视频轨".to_string())?;
                let picked_a = audios
                    .iter()
                    .max_by_key(|a| a["bandwidth"].as_u64().unwrap_or(0))
                    .ok_or_else(|| "无可用音频轨".to_string())?;

                let (v_url, _) = Self::pick_best_dash_url(picked_v, block_pcdn);
                let (a_url, _) = Self::pick_best_dash_url(picked_a, block_pcdn);

                let v_path = item_dir.join("video.m4s");
                let a_path = item_dir.join("audio.m4s");

                emit_prog("下载高清视频轨…", 18, "caching", "");
                let v_bytes = self
                    .download_to_path(&v_url, &v_path, app, bvid, title, "下载高清视频轨…", 18, 56)
                    .await
                    .inspect_err(|e| emit_prog("下载失败", 0, "error", e))?;

                emit_prog("下载高保真音频轨…", 76, "caching", "");
                let a_bytes = self
                    .download_to_path(&a_url, &a_path, app, bvid, title, "下载高保真音频轨…", 76, 14)
                    .await
                    .inspect_err(|e| emit_prog("下载失败", 0, "error", e))?;

                if let Some(ffmpeg) = detect_ffmpeg_path() {
                    emit_prog("FFmpeg 音画无损合流 MP4…", 92, "muxing", "");
                    let mp4_path = item_dir.join("video.mp4");
                    let ffmpeg_c = ffmpeg.clone();
                    let vp_c = v_path.clone();
                    let ap_c = a_path.clone();
                    let mp_c = mp4_path.clone();
                    let mux_res = tokio::task::spawn_blocking(move || {
                        run_ffmpeg_mux(&ffmpeg_c, &vp_c, &ap_c, &mp_c)
                    })
                    .await
                    .unwrap_or_else(|e| Err(format!("合流任务异常: {}", e)));

                    if mux_res.is_ok() {
                        let _ = std::fs::remove_file(&v_path);
                        let _ = std::fs::remove_file(&a_path);
                        total_bytes = std::fs::metadata(&mp4_path).map(|m| m.len()).unwrap_or(v_bytes + a_bytes);
                        video_rel = format!("{}/video.mp4", safe_id);
                        muxed_mp4 = true;
                    } else {
                        total_bytes = v_bytes + a_bytes;
                        video_rel = format!("{}/video.m4s", safe_id);
                        audio_rel = format!("{}/audio.m4s", safe_id);
                    }
                } else {
                    total_bytes = v_bytes + a_bytes;
                    video_rel = format!("{}/video.m4s", safe_id);
                    audio_rel = format!("{}/audio.m4s", safe_id);
                }
            }
        }

        // Fallback to single-file MP4 durl if DASH wasn't available
        if video_rel.is_empty() {
            let mp4_json = self
                .get_wbi_json(
                    "https://api.bilibili.com/x/player/wbi/playurl",
                    vec![
                        ("bvid".into(), bvid.to_string()),
                        ("cid".into(), cid.to_string()),
                        ("qn".into(), qn.to_string()),
                        ("fnval".into(), "1".into()),
                        ("platform".into(), "html5".into()),
                    ],
                )
                .await
                .inspect_err(|e| emit_prog("解析失败", 0, "error", e))?;
            let durl = mp4_json["data"]["durl"][0]["url"]
                .as_str()
                .ok_or_else(|| "无法获取离线下载流地址".to_string())?;
            let mp4_path = item_dir.join("video.mp4");
            total_bytes = self
                .download_to_path(durl, &mp4_path, app, bvid, title, "下载单轨 MP4…", 20, 74)
                .await
                .inspect_err(|e| emit_prog("下载失败", 0, "error", e))?;
            video_rel = format!("{}/video.mp4", safe_id);
            muxed_mp4 = true;
        }

        let item = OfflineCacheItem {
            bvid: bvid.to_string(),
            cid,
            title: title.to_string(),
            owner: owner.to_string(),
            duration,
            cover_file: cover_rel,
            video_file: video_rel,
            audio_file: audio_rel,
            danmaku_file: dm_rel,
            subtitle_file: sub_rel,
            size_bytes: total_bytes,
            muxed_mp4,
            qn: actual_qn,
            cached_at: now_secs(),
        };

        {
            let mut st = self.store.lock().await;
            st.upsert_offline_cache(item.clone());
        }

        emit_prog(
            if muxed_mp4 {
                "已完成无损 MP4 离线缓存"
            } else {
                "已离线缓存（双轨同步播放模式）"
            },
            100,
            "done",
            "",
        );

        Ok(self.offline_view_from(item))
    }

    fn offline_view_from(&self, item: OfflineCacheItem) -> OfflineCacheView {
        OfflineCacheView {
            cover_url: self.proxy.local_file_url("cache", &item.cover_file),
            video_url: self.proxy.local_file_url("cache", &item.video_file),
            audio_url: self.proxy.local_file_url("cache", &item.audio_file),
            item,
        }
    }

    pub async fn list_offline_caches(&self) -> Vec<OfflineCacheView> {
        let items = self.store.lock().await.state.offline_caches.clone();
        let root = StateStore::offline_cache_dir();
        items
            .into_iter()
            .filter(|i| root.join(&i.video_file).is_file())
            .map(|i| self.offline_view_from(i))
            .collect()
    }

    pub async fn delete_offline_cache(&self, bvid: &str, cid: Option<u64>) -> Result<(), String> {
        let removed = self.store.lock().await.remove_offline_cache(bvid, cid);
        if let Some(it) = removed {
            if let Some(folder) = it.video_file.split('/').next() {
                if !folder.is_empty() {
                    let dir = StateStore::offline_cache_dir().join(folder);
                    if dir.exists() {
                        let _ = std::fs::remove_dir_all(dir);
                    }
                }
            }
        } else {
            let legacy_dir = StateStore::offline_cache_dir().join(sanitize_filename(bvid));
            if legacy_dir.exists() {
                let _ = std::fs::remove_dir_all(legacy_dir);
            }
        }
        Ok(())
    }

    pub async fn mux_offline_cache(&self, bvid: &str, cid: Option<u64>) -> Result<OfflineCacheView, String> {
        let ffmpeg = detect_ffmpeg_path()
            .ok_or_else(|| "未在本机 PATH 或应用目录检测到 FFmpeg，请先安装 FFmpeg。".to_string())?;
        let item = self
            .store
            .lock()
            .await
            .state
            .offline_caches
            .iter()
            .find(|c| c.bvid == bvid && cid.map(|id| id == 0 || c.cid == id).unwrap_or(true))
            .cloned()
            .ok_or_else(|| "未找到该离线缓存".to_string())?;
        if item.muxed_mp4 {
            return Ok(self.offline_view_from(item));
        }
        let root = StateStore::offline_cache_dir();
        let v_path = root.join(&item.video_file);
        let a_path = root.join(&item.audio_file);
        let safe_id = item
            .video_file
            .split('/')
            .next()
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| sanitize_filename(bvid));
        let mp4_path = root.join(&safe_id).join("video.mp4");
        let ff_c = ffmpeg.clone();
        let vp_c = v_path.clone();
        let ap_c = a_path.clone();
        let mp_c = mp4_path.clone();
        tokio::task::spawn_blocking(move || run_ffmpeg_mux(&ff_c, &vp_c, &ap_c, &mp_c))
            .await
            .map_err(|e| format!("合流异常: {}", e))??;

        let _ = std::fs::remove_file(&v_path);
        let _ = std::fs::remove_file(&a_path);
        let size = std::fs::metadata(&mp4_path).map(|m| m.len()).unwrap_or(item.size_bytes);
        let mut updated = item;
        updated.video_file = format!("{}/video.mp4", safe_id);
        updated.audio_file.clear();
        updated.muxed_mp4 = true;
        updated.size_bytes = size;
        self.store.lock().await.upsert_offline_cache(updated.clone());
        Ok(self.offline_view_from(updated))
    }

    pub async fn get_offline_play_bundle(&self, bvid: &str, cid: Option<u64>) -> Result<OfflinePlayBundle, String> {
        let item = self
            .store
            .lock()
            .await
            .state
            .offline_caches
            .iter()
            .find(|c| c.bvid == bvid && cid.map(|id| id == 0 || c.cid == id).unwrap_or(true))
            .cloned()
            .ok_or_else(|| "未找到该离线缓存".to_string())?;
        let root = StateStore::offline_cache_dir();
        let danmaku = if !item.danmaku_file.is_empty() {
            std::fs::read_to_string(root.join(&item.danmaku_file))
                .ok()
                .and_then(|s| serde_json::from_str::<Vec<DanmakuItem>>(&s).ok())
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        let subtitles = if !item.subtitle_file.is_empty() {
            std::fs::read_to_string(root.join(&item.subtitle_file))
                .ok()
                .and_then(|s| serde_json::from_str::<Vec<SubtitleCue>>(&s).ok())
                .unwrap_or_default()
        } else {
            Vec::new()
        };
        let view = self.offline_view_from(item);
        Ok(OfflinePlayBundle {
            item: view.item,
            cover_url: view.cover_url,
            video_url: view.video_url,
            audio_url: view.audio_url,
            danmaku,
            subtitles,
        })
    }

    /* -------------------- Special Care UP Radar + Native Toast -------------------- */

    pub async fn get_special_care_ups(&self) -> Vec<SpecialCareUp> {
        self.store.lock().await.state.special_care_ups.clone()
    }

    pub async fn toggle_special_care_up(&self, mid: u64, name: String, face: String) -> bool {
        self.store
            .lock()
            .await
            .toggle_special_care(mid, name, face)
    }

    pub async fn poll_special_care_once(&self, app: &AppHandle, notify_initial: bool) -> Vec<SpecialCareAlertEvent> {
        let watched = self.store.lock().await.state.special_care_ups.clone();
        if watched.is_empty() {
            return Vec::new();
        }
        let mut alerts = Vec::new();

        // 1. Single batched Live status query for ALL Special Care UPs!
        let uids: Vec<u64> = watched
            .iter()
            .filter(|u| u.notify_live)
            .map(|u| u.mid)
            .collect();
        if !uids.is_empty() {
            if let Ok(resp) = self
                .http
                .post("https://api.live.bilibili.com/room/v1/Room/get_status_info_by_uids")
                .header(header::REFERER, "https://live.bilibili.com/")
                .json(&serde_json::json!({ "uids": uids }))
                .send()
                .await
            {
                if let Ok(json) = resp.json::<Value>().await {
                    if let Some(map) = json["data"].as_object() {
                        let mut st = self.store.lock().await;
                        let mut dirty = false;
                        for up in st.state.special_care_ups.iter_mut() {
                            if let Some(info) = map.get(&up.mid.to_string()) {
                                let status = info["live_status"].as_u64().unwrap_or(0) as u8;
                                let room_id = info["room_id"].as_u64().unwrap_or(0);
                                let title = info["title"].as_str().unwrap_or("正在直播").to_string();
                                let cover = info["cover_from_user"]
                                    .as_str()
                                    .filter(|s| !s.is_empty())
                                    .or_else(|| info["keyframe"].as_str())
                                    .unwrap_or("")
                                    .to_string();
                                if status == 1 && (up.last_live_status != 1 || notify_initial) {
                                    let evt = SpecialCareAlertEvent {
                                        kind: "live".into(),
                                        mid: up.mid,
                                        up_name: up.name.clone(),
                                        face: self.proxy.img_url(&up.face),
                                        title: title.clone(),
                                        room_id,
                                        bvid: String::new(),
                                        cover: self.proxy.img_url(&cover),
                                    };
                                    send_windows_toast(
                                        &format!("🔴 {} 开播啦！", up.name),
                                        &title,
                                    );
                                    let _ = app.emit("special-care-alert", evt.clone());
                                    alerts.push(evt);
                                }
                                if up.last_live_status != status || up.last_room_id != room_id {
                                    up.last_live_status = status;
                                    up.last_room_id = room_id;
                                    dirty = true;
                                }
                            }
                        }
                        if dirty {
                            st.save();
                        }
                    }
                }
            }
        }

        // 2. Check latest video uploads round-robin (6 UPs per tick, rotating across all up to 50 UPs!)
        static VIDEO_POLL_CURSOR: std::sync::atomic::AtomicUsize =
            std::sync::atomic::AtomicUsize::new(0);
        let video_ups: Vec<&SpecialCareUp> = watched.iter().filter(|u| u.notify_video).collect();
        let batch_size = video_ups.len().min(6);
        let start = if video_ups.is_empty() {
            0
        } else {
            VIDEO_POLL_CURSOR.fetch_add(batch_size, std::sync::atomic::Ordering::Relaxed)
                % video_ups.len()
        };
        for offset in 0..batch_size {
            let up = video_ups[(start + offset) % video_ups.len()];
            if let Ok(space) = self.fetch_up_space(up.mid, 1, "pubdate", "").await {
                if let Some(latest) = space.videos.first() {
                    let mut st = self.store.lock().await;
                    if let Some(target) = st.state.special_care_ups.iter_mut().find(|u| u.mid == up.mid) {
                        let prev = target.last_bvid.clone();
                        if prev != latest.bvid {
                            target.last_bvid = latest.bvid.clone();
                            st.save();
                            if !prev.is_empty() || notify_initial {
                                let evt = SpecialCareAlertEvent {
                                    kind: "video".into(),
                                    mid: up.mid,
                                    up_name: up.name.clone(),
                                    face: self.proxy.img_url(&up.face),
                                    title: latest.title.clone(),
                                    room_id: 0,
                                    bvid: latest.bvid.clone(),
                                    cover: latest.cover.clone(),
                                };
                                send_windows_toast(
                                    &format!("🎬 {} 发布了新视频", up.name),
                                    &latest.title,
                                );
                                let _ = app.emit("special-care-alert", evt.clone());
                                alerts.push(evt);
                            }
                        }
                    }
                }
            }
        }

        alerts
    }

    /* -------------------- Per-Series OP / ED Skip Rules -------------------- */

    pub async fn get_skip_rules(&self) -> Vec<SeriesSkipRule> {
        self.store
            .lock()
            .await
            .state
            .skip_rules
            .values()
            .cloned()
            .collect()
    }

    pub async fn save_skip_rule(&self, rule: SeriesSkipRule) {
        self.store.lock().await.save_skip_rule(rule);
    }

    pub async fn delete_skip_rule(&self, key: &str) {
        self.store.lock().await.delete_skip_rule(key);
    }

    /* -------------------- Timestamped Video Picture Notes -------------------- */

    fn note_view_from(&self, note: VideoNote) -> VideoNoteView {
        let image_url = if note.image_file.is_empty() {
            String::new()
        } else {
            self.proxy.local_file_url("note", &note.image_file)
        };
        VideoNoteView {
            id: note.id,
            bvid: note.bvid,
            cid: note.cid,
            title: note.title,
            owner: note.owner,
            time_sec: note.time_sec,
            content: note.content,
            image_url,
            image_file: note.image_file,
            created_at: note.created_at,
        }
    }

    pub async fn get_video_notes(&self, bvid: Option<String>) -> Vec<VideoNoteView> {
        let notes = self.store.lock().await.state.video_notes.clone();
        notes
            .into_iter()
            .filter(|n| match &bvid {
                Some(b) if !b.is_empty() => &n.bvid == b,
                _ => true,
            })
            .map(|n| self.note_view_from(n))
            .collect()
    }

    #[allow(clippy::too_many_arguments)]
    pub async fn add_video_note(
        &self,
        bvid: String,
        cid: u64,
        title: String,
        owner: String,
        time_sec: f64,
        content: String,
        image_base64: Option<String>,
    ) -> Result<VideoNoteView, String> {
        let ts = now_secs();
        let id = format!("note_{}_{}", ts, (time_sec * 100.0) as u64);
        let mut image_file = String::new();
        if let Some(b64) = image_base64 {
            if !b64.trim().is_empty() {
                let bytes = decode_base64(&b64)?;
                let fname = format!("{}.jpg", id);
                let dest = StateStore::notes_img_dir().join(&fname);
                std::fs::write(&dest, &bytes)
                    .map_err(|e| format!("保存笔记截图失败: {}", e))?;
                image_file = fname;
            }
        }
        let note = VideoNote {
            id,
            bvid,
            cid,
            title,
            owner,
            time_sec,
            content,
            image_file,
            created_at: ts,
        };
        self.store.lock().await.add_video_note(note.clone());
        Ok(self.note_view_from(note))
    }

    pub async fn delete_video_note(&self, id: &str) {
        if let Some(removed) = self.store.lock().await.delete_video_note(id) {
            if !removed.image_file.is_empty() {
                let _ = std::fs::remove_file(StateStore::notes_img_dir().join(&removed.image_file));
            }
        }
    }

    pub async fn export_notes_markdown(&self, bvid: &str, title: &str, owner: &str) -> Result<String, String> {
        let mut notes: Vec<VideoNote> = self
            .store
            .lock()
            .await
            .state
            .video_notes
            .iter()
            .filter(|n| n.bvid == bvid)
            .cloned()
            .collect();
        if notes.is_empty() {
            return Err("当前视频还没有记录任何图文笔记".into());
        }
        notes.sort_by(|a, b| a.time_sec.total_cmp(&b.time_sec));

        let base_dir = dirs::download_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("BiliKino");
        std::fs::create_dir_all(&base_dir).map_err(|e| format!("无法创建导出目录: {}", e))?;
        let assets_dir = base_dir.join(format!("{}_notes_assets", sanitize_filename(bvid)));
        let _ = std::fs::create_dir_all(&assets_dir);

        let mut md = format!(
            "# {}\n\n- **UP 主**：{}\n- **视频链接**：https://www.bilibili.com/video/{}\n- **导出工具**：BiliKino 哔哩映社\n\n---\n\n",
            title, owner, bvid
        );

        let img_root = StateStore::notes_img_dir();
        for n in &notes {
            let secs = n.time_sec.max(0.0) as u64;
            let mm = secs / 60;
            let ss = secs % 60;
            md.push_str(&format!(
                "### [{:02}:{:02}](https://www.bilibili.com/video/{}?t={})\n\n",
                mm, ss, bvid, secs
            ));
            if !n.image_file.is_empty() {
                let src = img_root.join(&n.image_file);
                if src.is_file() {
                    let dst = assets_dir.join(&n.image_file);
                    let _ = std::fs::copy(&src, &dst);
                    md.push_str(&format!(
                        "![截图 {:02}:{:02}](./{}_notes_assets/{})\n\n",
                        mm,
                        ss,
                        sanitize_filename(bvid),
                        n.image_file
                    ));
                }
            }
            if !n.content.trim().is_empty() {
                md.push_str(n.content.trim());
                md.push_str("\n\n");
            }
            md.push_str("---\n\n");
        }

        let filename = format!("{}_笔记.md", sanitize_filename(title));
        let out_path = base_dir.join(filename);
        std::fs::write(&out_path, md).map_err(|e| format!("写入 Markdown 失败: {}", e))?;
        Ok(out_path.to_string_lossy().into_owned())
    }

    /* -------------------- Clip / GIF Save + Windows File Clipboard -------------------- */

    pub fn save_media_clip_bytes(
        filename: &str,
        base64_data: &str,
        copy_to_clipboard: bool,
    ) -> Result<String, String> {
        let bytes = decode_base64(base64_data)?;
        let base_dir = dirs::download_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| PathBuf::from("."))
            .join("BiliKino");
        std::fs::create_dir_all(&base_dir).map_err(|e| format!("创建下载目录失败: {}", e))?;
        let target = base_dir.join(sanitize_filename(filename));
        std::fs::write(&target, &bytes).map_err(|e| format!("保存片段文件失败: {}", e))?;
        let target_str = target.to_string_lossy().into_owned();

        #[cfg(target_os = "windows")]
        if copy_to_clipboard {
            let escaped = target_str.replace('\'', "''");
            let ps = format!("Set-Clipboard -Path '{}'", escaped);
            let _ = std::process::Command::new("powershell")
                .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
                .creation_flags(CREATE_NO_WINDOW)
                .status();
        }
        #[cfg(not(target_os = "windows"))]
        let _ = copy_to_clipboard;

        Ok(target_str)
    }

    /* -------------------- GitHub Release Update Checker -------------------- */

    pub async fn check_app_update(&self) -> Result<UpdateCheckResult, String> {
        let current = env!("CARGO_PKG_VERSION").to_string();
        let client = reqwest::Client::builder()
            .user_agent(format!("BiliKino/{}", current))
            .timeout(std::time::Duration::from_secs(10))
            .build()
            .map_err(|e| format!("创建更新客户端失败: {}", e))?;

        let api_url = "https://api.github.com/repos/LexianLix/BiliKino/releases/latest";
        let resp = client.get(api_url).send().await;

        if let Ok(r) = resp {
            if r.status().is_success() {
                if let Ok(json) = r.json::<Value>().await {
                    let tag = json["tag_name"].as_str().unwrap_or(&current).to_string();
                    let latest_clean = tag.trim_start_matches(['v', 'V']).to_string();
                    let has_update = parse_semver_tuple(&latest_clean) > parse_semver_tuple(&current);
                    let release_name = json["name"]
                        .as_str()
                        .unwrap_or(&tag)
                        .to_string();
                    let notes = json["body"].as_str().unwrap_or("").to_string();
                    let html_url = json["html_url"]
                        .as_str()
                        .unwrap_or("https://github.com/LexianLix/BiliKino/releases/latest")
                        .to_string();
                    let mut setup_url = String::new();
                    let mut portable_url = String::new();
                    if let Some(assets) = json["assets"].as_array() {
                        for a in assets {
                            let name = a["name"].as_str().unwrap_or("");
                            let dl = a["browser_download_url"].as_str().unwrap_or("");
                            if name.ends_with("-setup.exe") {
                                setup_url = dl.to_string();
                            } else if name.ends_with("-portable.zip") {
                                portable_url = dl.to_string();
                            }
                        }
                    }
                    let mirror_setup_url = if setup_url.is_empty() {
                        String::new()
                    } else {
                        format!("https://ghfast.top/{}", setup_url)
                    };
                    let mirror_portable_url = if portable_url.is_empty() {
                        String::new()
                    } else {
                        format!("https://ghfast.top/{}", portable_url)
                    };
                    return Ok(UpdateCheckResult {
                        current_version: current,
                        latest_version: latest_clean,
                        has_update,
                        release_name,
                        notes,
                        html_url,
                        setup_url,
                        portable_url,
                        mirror_setup_url,
                        mirror_portable_url,
                    });
                }
            }
        }

        // Graceful fallback via GitHub redirect if REST API is rate-limited
        let html_resp = client
            .get("https://github.com/LexianLix/BiliKino/releases/latest")
            .send()
            .await
            .map_err(|e| format!("无法连接 GitHub 检查更新: {}", e))?;
        let final_url = html_resp.url().as_str().to_string();
        let tag = final_url
            .rsplit('/')
            .next()
            .unwrap_or(&current)
            .to_string();
        let latest_clean = tag.trim_start_matches(['v', 'V']).to_string();
        let has_update = parse_semver_tuple(&latest_clean) > parse_semver_tuple(&current);
        let setup_url = format!(
            "https://github.com/LexianLix/BiliKino/releases/download/v{}/BiliKino_{}_x64-setup.exe",
            latest_clean, latest_clean
        );
        let portable_url = format!(
            "https://github.com/LexianLix/BiliKino/releases/download/v{}/BiliKino-v{}-windows-x64-portable.zip",
            latest_clean, latest_clean
        );
        Ok(UpdateCheckResult {
            current_version: current,
            latest_version: latest_clean.clone(),
            has_update,
            release_name: format!("BiliKino v{}", latest_clean),
            notes: "点击下方按钮前往 GitHub Release 查看完整更新日志并下载最新版。".into(),
            html_url: final_url,
            mirror_setup_url: format!("https://ghfast.top/{}", setup_url),
            mirror_portable_url: format!("https://ghfast.top/{}", portable_url),
            setup_url,
            portable_url,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compares_semver_versions_correctly() {
        assert!(parse_semver_tuple("v1.1.0") > parse_semver_tuple("1.0.0"));
        assert!(parse_semver_tuple("1.10.0") > parse_semver_tuple("1.2.9"));
        assert_eq!(parse_semver_tuple("v1.1.0-beta"), (1, 1, 0));
    }

    #[test]
    fn decodes_base64_data_urls_cleanly() {
        let raw = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
        let bytes = decode_base64(raw).unwrap();
        assert_eq!(&bytes[..6], b"GIF89a");
    }
}
