use crate::bili::client::{parse_dm_seg_protobuf, BiliClient, DanmakuItem, SubtitleCue};
use crate::bili::store::{StateStore, WatchSessionEntry};
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/* ---------------- Emote Picker ---------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmoteItem {
    pub text: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmotePackage {
    pub id: i64,
    pub text: String,
    pub url: String,
    pub emotes: Vec<EmoteItem>,
}

/* ---------------- Private Messages (Whisper) ---------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhisperSession {
    pub talker_id: u64,
    pub session_type: u8,
    pub uname: String,
    pub face: String,
    pub unread_count: u64,
    pub last_msg: String,
    pub last_ts: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WhisperMessage {
    pub msg_key: String,
    pub sender_uid: u64,
    pub receiver_id: u64,
    pub msg_type: u32,
    pub content: String,
    pub image_url: String,
    pub timestamp: u64,
    pub is_self: bool,
}

/* ---------------- Bilingual Subtitles ---------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TranslatedCue {
    pub from: f64,
    pub to: f64,
    pub original: String,
    pub translated: String,
}

/* ---------------- Watch Analytics ("观影时光舱") ---------------- */

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailyHeatPoint {
    pub date: String,
    pub minutes: u64,
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopUpStat {
    pub mid: u64,
    pub name: String,
    pub minutes: u64,
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopTagStat {
    pub tag: String,
    pub minutes: u64,
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WatchAnalyticsSummary {
    pub today_minutes: u64,
    pub week_minutes: u64,
    pub month_minutes: u64,
    pub total_minutes: u64,
    pub total_videos: u64,
    pub streak_days: u32,
    pub hourly_minutes: Vec<u64>, // 24 slots
    pub heatmap: Vec<DailyHeatPoint>, // last 84 days
    pub top_ups: Vec<TopUpStat>,
    pub top_tags: Vec<TopTagStat>,
}

/* ---------------- Pure-Rust Civil Date Helper (UTC+8 Beijing Time) ---------------- */

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

/// Howard Hinnant's civil-from-days algorithm (days since 1970-01-01 -> YYYY-MM-DD)
fn days_to_ymd(z_days: i64) -> (i32, u32, u32) {
    let z = z_days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = (y + if m <= 2 { 1 } else { 0 }) as i32;
    (year, m as u32, d as u32)
}

fn format_beijing_date_and_hour(unix_secs: u64) -> (String, u8, i64) {
    let local = unix_secs.saturating_add(8 * 3600);
    let days = (local / 86_400) as i64;
    let hour = ((local % 86_400) / 3600) as u8;
    let (y, m, d) = days_to_ymd(days);
    (format!("{:04}-{:02}-{:02}", y, m, d), hour, days)
}

fn format_days_string(days: i64) -> String {
    let (y, m, d) = days_to_ymd(days);
    format!("{:04}-{:02}-{:02}", y, m, d)
}

fn parse_whisper_content(msg_type: u32, raw_content: &str) -> (String, String) {
    let parsed: Value = serde_json::from_str(raw_content).unwrap_or(Value::Null);
    match msg_type {
        1 => {
            let txt = parsed["content"]
                .as_str()
                .unwrap_or(raw_content)
                .to_string();
            (txt, String::new())
        }
        2 => {
            let url = parsed["url"].as_str().unwrap_or("").to_string();
            ("[图片消息]".to_string(), url)
        }
        5 => ("[已撤回一条消息]".to_string(), String::new()),
        7 | 11 => {
            let title = parsed["title"]
                .as_str()
                .or_else(|| parsed["source_content"].as_str())
                .unwrap_or("分享了视频/内容");
            (format!("[分享] {}", title), String::new())
        }
        10 => {
            let title = parsed["title"].as_str().unwrap_or("系统通知");
            let text = parsed["text"].as_str().unwrap_or("");
            if text.is_empty() {
                (title.to_string(), String::new())
            } else {
                (format!("{}：{}", title, text), String::new())
            }
        }
        _ => {
            let fallback = parsed["content"]
                .as_str()
                .or_else(|| parsed["title"].as_str())
                .or_else(|| parsed["text"].as_str())
                .unwrap_or("[富媒体消息]");
            (fallback.to_string(), String::new())
        }
    }
}

fn curated_fallback_emotes() -> Vec<EmotePackage> {
    let classics = [
        "[doge]", "[滑稽]", "[星星眼]", "[笑哭]", "[大笑]", "[捂脸]", "[支持]", "[点赞]",
        "[打call]", "[妙啊]", "[吃瓜]", "[歪嘴]", "[思考]", "[惊喜]", "[大哭]", "[偷笑]",
        "[嫌弃]", "[藏狐]", "[辣眼睛]", "[保佑]", "[喜欢]", "[爱心]", "[委屈]", "[脱单doge]",
        "[呆]", "[生气]", "[酸了]", "[翻白眼]", "[OK]", "[加油]",
    ];
    vec![EmotePackage {
        id: 1,
        text: "小黄脸".to_string(),
        url: String::new(),
        emotes: classics
            .iter()
            .map(|t| EmoteItem {
                text: (*t).to_string(),
                url: String::new(),
            })
            .collect(),
    }]
}

impl BiliClient {
    /* -------------------- 1. Historical Danmaku Time Machine -------------------- */

    pub async fn fetch_danmaku_history_dates(
        &self,
        cid: u64,
        month: &str,
    ) -> Result<Vec<String>, String> {
        let cookie = self.cookie_str().await;
        if cookie.is_empty() {
            return Err("查看历史弹幕需要先扫码登录 B 站账号".into());
        }
        let url = format!(
            "https://api.bilibili.com/x/v2/dm/history/index?type=1&oid={}&month={}",
            cid,
            urlencoding::encode(month)
        );
        let json = self.get_json(&url).await?;
        let dates = json["data"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| v.as_str().map(|s| s.to_string()))
                    .collect()
            })
            .unwrap_or_default();
        Ok(dates)
    }

    pub async fn fetch_danmaku_history(
        &self,
        cid: u64,
        date: &str,
    ) -> Result<Vec<DanmakuItem>, String> {
        let cookie = self.cookie_str().await;
        if cookie.is_empty() {
            return Err("加载历史弹幕需要先登录 B 站账号".into());
        }
        let url = format!(
            "https://api.bilibili.com/x/v2/dm/web/history/seg.so?type=1&oid={}&date={}",
            cid,
            urlencoding::encode(date)
        );
        let resp = self
            .http
            .get(&url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::COOKIE, cookie)
            .send()
            .await
            .map_err(|e| format!("拉取历史弹幕失败: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("历史弹幕接口返回 HTTP {}", resp.status()));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("读取历史弹幕数据失败: {}", e))?;
        let mut items = parse_dm_seg_protobuf(&bytes);
        items.sort_by(|a, b| {
            a.time
                .partial_cmp(&b.time)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        Ok(items)
    }

    /* -------------------- 2. Official Bilibili Reply Emote Picker -------------------- */

    pub async fn fetch_reply_emotes(&self) -> Vec<EmotePackage> {
        let url = "https://api.bilibili.com/x/emote/user/panel/web?business=reply";
        if let Ok(json) = self.get_json(url).await {
            if let Some(pkgs) = json["data"]["packages"].as_array() {
                let mut out = Vec::new();
                for p in pkgs.iter().take(6) {
                    let id = p["id"].as_i64().unwrap_or(0);
                    let text = p["text"].as_str().unwrap_or("表情").to_string();
                    let icon = p["url"]
                        .as_str()
                        .map(|u| self.proxy.img_url(u))
                        .unwrap_or_default();
                    let emotes: Vec<EmoteItem> = p["emote"]
                        .as_array()
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|e| {
                                    let t = e["text"].as_str()?.to_string();
                                    let u = e["url"].as_str().unwrap_or("");
                                    Some(EmoteItem {
                                        text: t,
                                        url: if u.is_empty() {
                                            String::new()
                                        } else {
                                            self.proxy.img_url(u)
                                        },
                                    })
                                })
                                .take(64)
                                .collect()
                        })
                        .unwrap_or_default();
                    if !emotes.is_empty() {
                        out.push(EmotePackage {
                            id,
                            text,
                            url: icon,
                            emotes,
                        });
                    }
                }
                if !out.is_empty() {
                    return out;
                }
            }
        }
        curated_fallback_emotes()
    }

    /* -------------------- 3. Private Messages (Whisper) -------------------- */

    pub async fn fetch_whisper_sessions(&self) -> Result<Vec<WhisperSession>, String> {
        let cookie = self.cookie_str().await;
        if cookie.is_empty() {
            return Err("查看私信需要先扫码登录".into());
        }
        let url = "https://api.vc.bilibili.com/session_svr/v1/session_svr/get_sessions?session_type=1&group_fold=1&unfollow_fold=0&sort_rule=2&build=0&mobi_app=web";
        let resp = self
            .http
            .get(url)
            .header(header::REFERER, "https://message.bilibili.com/")
            .header(header::COOKIE, &cookie)
            .send()
            .await
            .map_err(|e| format!("拉取私信会话失败: {}", e))?;
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析私信列表失败: {}", e))?;
        if json["code"].as_i64().unwrap_or(-1) != 0 {
            return Err(json["message"]
                .as_str()
                .unwrap_or("私信接口拒绝访问")
                .to_string());
        }

        let raw_list = json["data"]["session_list"]
            .as_array()
            .cloned()
            .unwrap_or_default();

        let mut sessions = Vec::new();
        let mut uids = Vec::new();
        for s in raw_list.iter().take(35) {
            let talker_id = s["talker_id"].as_u64().unwrap_or(0);
            let session_type = s["session_type"].as_u64().unwrap_or(1) as u8;
            if talker_id == 0 {
                continue;
            }
            if session_type == 1 {
                uids.push(talker_id.to_string());
            }
            let unread_count = s["unread_count"].as_u64().unwrap_or(0);
            let last_ts = s["session_ts"]
                .as_u64()
                .map(|t| if t > 10_000_000_000 { t / 1_000_000 } else { t })
                .or_else(|| s["last_msg"]["timestamp"].as_u64())
                .unwrap_or(0);
            let msg_type = s["last_msg"]["msg_type"].as_u64().unwrap_or(1) as u32;
            let raw_content = s["last_msg"]["content"].as_str().unwrap_or("");
            let (last_msg, _) = parse_whisper_content(msg_type, raw_content);
            let acc_name = s["account_info"]["name"]
                .as_str()
                .unwrap_or("")
                .to_string();
            let acc_pic = s["account_info"]["pic_url"]
                .as_str()
                .map(|u| self.proxy.img_url(u))
                .unwrap_or_default();
            sessions.push(WhisperSession {
                talker_id,
                session_type,
                uname: if acc_name.is_empty() {
                    format!("用户 {}", talker_id)
                } else {
                    acc_name
                },
                face: acc_pic,
                unread_count,
                last_msg,
                last_ts,
            });
        }

        // Batch enrich user nicknames and avatars
        if !uids.is_empty() {
            let cards_url = format!(
                "https://api.vc.bilibili.com/account/v1/user/cards?uids={}",
                uids.join(",")
            );
            if let Ok(r) = self
                .http
                .get(&cards_url)
                .header(header::REFERER, "https://message.bilibili.com/")
                .header(header::COOKIE, &cookie)
                .send()
                .await
            {
                if let Ok(cjson) = r.json::<Value>().await {
                    if let Some(arr) = cjson["data"].as_array() {
                        let mut map: HashMap<u64, (String, String)> = HashMap::new();
                        for c in arr {
                            let mid = c["mid"].as_u64().unwrap_or(0);
                            let name = c["name"].as_str().unwrap_or("").to_string();
                            let face = c["face"].as_str().unwrap_or("").to_string();
                            if mid > 0 && !name.is_empty() {
                                map.insert(mid, (name, self.proxy.img_url(&face)));
                            }
                        }
                        for sess in &mut sessions {
                            if let Some((n, f)) = map.get(&sess.talker_id) {
                                sess.uname = n.clone();
                                if !f.is_empty() {
                                    sess.face = f.clone();
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(sessions)
    }

    pub async fn fetch_whisper_messages(
        &self,
        talker_id: u64,
        session_type: u8,
    ) -> Result<Vec<WhisperMessage>, String> {
        let (cookie, active_mid) = {
            let st = self.store.lock().await;
            (st.cookie_header(), st.state.active_mid)
        };
        if cookie.is_empty() {
            return Err("请先扫码登录".into());
        }
        let url = format!(
            "https://api.vc.bilibili.com/svr_sync/v1/svr_sync/fetch_session_msgs?talker_id={}&session_type={}&size=40&build=0&mobi_app=web",
            talker_id, session_type
        );
        let resp = self
            .http
            .get(&url)
            .header(header::REFERER, "https://message.bilibili.com/")
            .header(header::COOKIE, &cookie)
            .send()
            .await
            .map_err(|e| format!("拉取聊天记录失败: {}", e))?;
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析聊天记录失败: {}", e))?;
        if json["code"].as_i64().unwrap_or(-1) != 0 {
            return Err(json["message"]
                .as_str()
                .unwrap_or("无法获取聊天记录")
                .to_string());
        }

        let mut msgs = Vec::new();
        if let Some(arr) = json["data"]["messages"].as_array() {
            for m in arr {
                let sender_uid = m["sender_uid"].as_u64().unwrap_or(0);
                let receiver_id = m["receiver_id"].as_u64().unwrap_or(0);
                let msg_type = m["msg_type"].as_u64().unwrap_or(1) as u32;
                let raw = m["content"].as_str().unwrap_or("");
                let (content, raw_img) = parse_whisper_content(msg_type, raw);
                let image_url = if raw_img.is_empty() {
                    String::new()
                } else {
                    self.proxy.img_url(&raw_img)
                };
                let msg_key = m["msg_key"]
                    .as_u64()
                    .map(|n| n.to_string())
                    .or_else(|| m["msg_key"].as_str().map(|s| s.to_string()))
                    .unwrap_or_else(|| format!("{}_{}", sender_uid, m["timestamp"].as_u64().unwrap_or(0)));
                let timestamp = m["timestamp"].as_u64().unwrap_or(0);
                let is_self = if active_mid > 0 {
                    sender_uid == active_mid
                } else {
                    sender_uid != talker_id
                };
                msgs.push(WhisperMessage {
                    msg_key,
                    sender_uid,
                    receiver_id,
                    msg_type,
                    content,
                    image_url,
                    timestamp,
                    is_self,
                });
            }
        }
        msgs.sort_by_key(|m| m.timestamp);
        Ok(msgs)
    }

    pub async fn send_whisper_message(
        &self,
        receiver_id: u64,
        content: &str,
    ) -> Result<String, String> {
        let trimmed = content.trim();
        if trimmed.is_empty() {
            return Err("私信内容不能为空".into());
        }
        let (cookie, csrf, sender_uid) = {
            let st = self.store.lock().await;
            (
                st.cookie_header(),
                st.csrf().unwrap_or_default(),
                st.state.active_mid,
            )
        };
        if cookie.is_empty() || csrf.is_empty() {
            return Err("发送私信需要先扫码登录 B 站账号".into());
        }
        let sender = if sender_uid > 0 {
            sender_uid
        } else {
            self.fetch_profile().await.map(|p| p.mid).unwrap_or(0)
        };
        let ts = now_secs();
        let dev_id = format!("B1L1K1N0-{:04X}-4000-8000-{:012X}", ts % 65535, ts);
        let payload_json = json!({ "content": trimmed }).to_string();

        let form = [
            ("msg[sender_uid]", sender.to_string()),
            ("msg[receiver_id]", receiver_id.to_string()),
            ("msg[receiver_type]", "1".to_string()),
            ("msg[msg_type]", "1".to_string()),
            ("msg[msg_status]", "0".to_string()),
            ("msg[content]", payload_json),
            ("msg[timestamp]", ts.to_string()),
            ("msg[new_face_version]", "0".to_string()),
            ("msg[dev_id]", dev_id),
            ("from_firework", "0".to_string()),
            ("build", "0".to_string()),
            ("mobi_app", "web".to_string()),
            ("csrf_token", csrf.clone()),
            ("csrf", csrf),
        ];

        let resp = self
            .http
            .post("https://api.vc.bilibili.com/web_im/v1/web_im/send_msg")
            .header(header::REFERER, "https://message.bilibili.com/")
            .header(header::ORIGIN, "https://message.bilibili.com")
            .header(header::COOKIE, &cookie)
            .form(&form)
            .send()
            .await
            .map_err(|e| format!("发送私信网络失败: {}", e))?;
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析发送结果失败: {}", e))?;
        let code = json["code"].as_i64().unwrap_or(-1);
        if code != 0 {
            return Err(json["message"]
                .as_str()
                .unwrap_or("发送私信失败")
                .to_string());
        }
        Ok("发送成功".into())
    }

    /* -------------------- 4. Bilingual Subtitle Real-Time Translator -------------------- */

    pub async fn translate_subtitles(
        &self,
        bvid: &str,
        cid: u64,
        cues: Vec<SubtitleCue>,
        target_lang: &str,
    ) -> Result<Vec<TranslatedCue>, String> {
        if cues.is_empty() {
            return Ok(Vec::new());
        }
        let lang = if target_lang.trim().is_empty() {
            "zh-CN"
        } else {
            target_lang.trim()
        };
        // Content fingerprint prevents equal-length different subtitle tracks from colliding in cache
        let mut sig: u64 = 0xcbf29ce484222325;
        for c in cues.iter().take(8).chain(cues.iter().rev().take(4)) {
            for b in c.content.as_bytes() {
                sig ^= *b as u64;
                sig = sig.wrapping_mul(0x100000001b3);
            }
        }
        let cache_key = format!(
            "{}_{}_{}_{:016x}.json",
            bvid.chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .collect::<String>(),
            cid,
            lang.replace(['/', '\\', ':', '.'], "_"),
            sig
        );
        let cache_path = StateStore::sub_cache_dir().join(cache_key);
        if let Ok(raw) = std::fs::read_to_string(&cache_path) {
            if let Ok(cached) = serde_json::from_str::<Vec<TranslatedCue>>(&raw) {
                if cached.len() == cues.len() {
                    return Ok(cached);
                }
            }
        }

        let (ai_base, ai_key, ai_model) = {
            let st = self.store.lock().await;
            (
                st.state.prefs.ai_api_base.trim().to_string(),
                st.state.prefs.ai_api_key.trim().to_string(),
                st.state.prefs.ai_model.trim().to_string(),
            )
        };

        let mut translated_texts: Vec<String> = vec![String::new(); cues.len()];

        // Mode A: User-configured OpenAI-compatible AI model (including keyless local Ollama/LM Studio)
        let is_local_ai = ai_base.contains("localhost") || ai_base.contains("127.0.0.1");
        let mut used_ai = false;
        if !ai_base.is_empty() && (!ai_key.is_empty() || is_local_ai) {
            used_ai = true;
            let endpoint = if ai_base.ends_with("/chat/completions") {
                ai_base.clone()
            } else {
                format!("{}/chat/completions", ai_base.trim_end_matches('/'))
            };
            let model = if ai_model.is_empty() {
                "gpt-4o-mini".to_string()
            } else {
                ai_model
            };
            let mut ai_ok = true;
            for (chunk_idx, chunk) in cues.chunks(30).enumerate() {
                let offset = chunk_idx * 30;
                let lines: Vec<String> = chunk
                    .iter()
                    .enumerate()
                    .map(|(i, c)| format!("{}: {}", i, c.content.replace('\n', " ")))
                    .collect();
                let body = json!({
                    "model": model,
                    "temperature": 0.2,
                    "messages": [
                        {
                            "role": "system",
                            "content": format!("You translate video subtitles naturally into {}. Return ONLY a JSON array of translated strings matching the input order and length. No markdown fences.", lang)
                        },
                        {
                            "role": "user",
                            "content": lines.join("\n")
                        }
                    ]
                });
                let mut req = self.http.post(&endpoint).json(&body);
                if !ai_key.is_empty() {
                    req = req.header(header::AUTHORIZATION, format!("Bearer {}", ai_key));
                }
                let res = req.send().await;
                if let Ok(r) = res {
                    if let Ok(v) = r.json::<Value>().await {
                        if let Some(txt) = v["choices"][0]["message"]["content"].as_str() {
                            let clean = txt
                                .trim()
                                .trim_start_matches("```json")
                                .trim_start_matches("```")
                                .trim_end_matches("```")
                                .trim();
                            if let Ok(arr) = serde_json::from_str::<Vec<String>>(clean) {
                                for (i, s) in arr.into_iter().enumerate() {
                                    if offset + i < translated_texts.len() {
                                        translated_texts[offset + i] = s;
                                    }
                                }
                                continue;
                            }
                        }
                    }
                }
                ai_ok = false;
                break;
            }
            if !ai_ok {
                used_ai = false;
            }
        }

        // Mode B: Zero-config fast public translation batching
        if !used_ai {
            let mut idx = 0;
            while idx < cues.len() {
                let mut batch = Vec::new();
                let mut char_sum = 0usize;
                let start_idx = idx;
                while idx < cues.len() && batch.len() < 18 && char_sum < 1100 {
                    let clean = cues[idx].content.replace(['\r', '\n'], " ").trim().to_string();
                    char_sum += clean.len() + 6;
                    batch.push(clean);
                    idx += 1;
                }
                let joined = batch.join("\n");
                let trans_url = format!(
                    "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl={}&dt=t&q={}",
                    urlencoding::encode(lang),
                    urlencoding::encode(&joined)
                );
                let mut filled = false;
                if let Ok(Ok(r)) = tokio::time::timeout(
                    std::time::Duration::from_secs(7),
                    self.http.get(&trans_url).send(),
                )
                .await
                {
                    if let Ok(v) = r.json::<Value>().await {
                        if let Some(segs) = v[0].as_array() {
                            let mut full_out = String::new();
                            for s in segs {
                                if let Some(part) = s[0].as_str() {
                                    full_out.push_str(part);
                                }
                            }
                            let lines: Vec<&str> = full_out.lines().collect();
                            if !lines.is_empty() {
                                for (i, line) in lines.iter().enumerate() {
                                    if start_idx + i < idx {
                                        translated_texts[start_idx + i] =
                                            line.trim().to_string();
                                    }
                                }
                                filled = true;
                            }
                        }
                    }
                }
                if !filled {
                    // Graceful MyMemory single-batch fallback
                    let mm_url = format!(
                        "https://api.mymemory.translated.net/get?q={}&langpair=en|{}",
                        urlencoding::encode(&joined.chars().take(480).collect::<String>()),
                        urlencoding::encode(lang)
                    );
                    if let Ok(Ok(r)) = tokio::time::timeout(
                        std::time::Duration::from_secs(6),
                        self.http.get(&mm_url).send(),
                    )
                    .await
                    {
                        if let Ok(v) = r.json::<Value>().await {
                            if let Some(out) = v["responseData"]["translatedText"].as_str() {
                                for (i, line) in out.lines().enumerate() {
                                    if start_idx + i < idx {
                                        translated_texts[start_idx + i] = line.trim().to_string();
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        let result: Vec<TranslatedCue> = cues
            .into_iter()
            .zip(translated_texts)
            .map(|(c, tr)| TranslatedCue {
                from: c.from,
                to: c.to,
                translated: if tr.trim().is_empty() {
                    c.content.clone()
                } else {
                    tr
                },
                original: c.content,
            })
            .collect();

        if let Ok(raw) = serde_json::to_string(&result) {
            let _ = std::fs::write(&cache_path, raw);
        }
        Ok(result)
    }

    /* -------------------- 5. Watch Analytics ("观影时光舱") -------------------- */

    #[allow(clippy::too_many_arguments)]
    pub async fn record_watch_session(
        &self,
        bvid: String,
        title: String,
        up_mid: u64,
        up_name: String,
        tag: String,
        duration_sec: u64,
    ) {
        if bvid.is_empty() || duration_sec < 5 {
            return;
        }
        let ts = now_secs();
        let (date, hour, _) = format_beijing_date_and_hour(ts);
        let entry = WatchSessionEntry {
            date,
            hour,
            duration_sec,
            bvid,
            title,
            up_mid,
            up_name,
            tag,
            timestamp: ts,
        };
        let mut st = self.store.lock().await;
        st.record_watch_session(entry);
    }

    pub async fn get_watch_analytics(&self) -> WatchAnalyticsSummary {
        let (sessions, history) = {
            let st = self.store.lock().await;
            (st.state.watch_sessions.clone(), st.state.history.clone())
        };

        let now = now_secs();
        let (today_str, _, today_days) = format_beijing_date_and_hour(now);

        let mut week_dates: HashSet<String> = HashSet::new();
        for d in 0..7 {
            week_dates.insert(format_days_string(today_days - d));
        }
        let mut month_dates: HashSet<String> = HashSet::new();
        for d in 0..30 {
            month_dates.insert(format_days_string(today_days - d));
        }

        let mut today_secs: u64 = 0;
        let mut week_secs: u64 = 0;
        let mut month_secs: u64 = 0;
        let mut total_secs: u64 = 0;
        let mut unique_bvids: HashSet<String> = HashSet::new();
        let mut hourly_secs: Vec<u64> = vec![0; 24];
        let mut day_map: HashMap<String, (u64, u64)> = HashMap::new(); // (secs, count)
        let mut up_map: HashMap<String, (u64, u64, u64)> = HashMap::new(); // name -> (mid, secs, count)
        let mut tag_map: HashMap<String, (u64, u64)> = HashMap::new(); // tag -> (secs, count)

        for s in &sessions {
            total_secs += s.duration_sec;
            if s.date == today_str {
                today_secs += s.duration_sec;
            }
            if week_dates.contains(&s.date) {
                week_secs += s.duration_sec;
            }
            if month_dates.contains(&s.date) {
                month_secs += s.duration_sec;
            }
            unique_bvids.insert(s.bvid.clone());
            if (s.hour as usize) < 24 {
                hourly_secs[s.hour as usize] += s.duration_sec;
            }
            let e = day_map.entry(s.date.clone()).or_insert((0, 0));
            e.0 += s.duration_sec;
            e.1 += 1;

            if !s.up_name.trim().is_empty() {
                let u = up_map
                    .entry(s.up_name.clone())
                    .or_insert((s.up_mid, 0, 0));
                if u.0 == 0 && s.up_mid > 0 {
                    u.0 = s.up_mid;
                }
                u.1 += s.duration_sec;
                u.2 += 1;
            }
            let tag_label = if s.tag.trim().is_empty() {
                "综合推荐".to_string()
            } else {
                s.tag.trim().to_string()
            };
            let t = tag_map.entry(tag_label).or_insert((0, 0));
            t.0 += s.duration_sec;
            t.1 += 1;
        }

        // Seed smoothly from existing local history for items not yet in watch_sessions
        for h in &history {
            if unique_bvids.contains(&h.bvid) {
                continue;
            }
            let watched = if h.progress > 10.0 {
                h.progress as u64
            } else {
                h.duration.clamp(30, 180)
            };
            let ts = if h.updated_at > 10_000_000_000 {
                h.updated_at / 1000
            } else {
                h.updated_at
            };
            let (date, hour, _) = format_beijing_date_and_hour(if ts > 0 { ts } else { now });
            total_secs += watched;
            if date == today_str {
                today_secs += watched;
            }
            if week_dates.contains(&date) {
                week_secs += watched;
            }
            if month_dates.contains(&date) {
                month_secs += watched;
            }
            unique_bvids.insert(h.bvid.clone());
            if (hour as usize) < 24 {
                hourly_secs[hour as usize] += watched;
            }
            let e = day_map.entry(date).or_insert((0, 0));
            e.0 += watched;
            e.1 += 1;
            if !h.owner_name.trim().is_empty() {
                let u = up_map.entry(h.owner_name.clone()).or_insert((0, 0, 0));
                u.1 += watched;
                u.2 += 1;
            }
        }

        // Consistent minute rounding: any non-zero session counts as at least 1 min
        let to_mins = |secs: u64| -> u64 {
            if secs == 0 {
                0
            } else {
                secs.div_ceil(60)
            }
        };

        // 84-day (12-week) heatmap
        let mut heatmap = Vec::with_capacity(84);
        for offset in (0..84).rev() {
            let dstr = format_days_string(today_days - offset);
            let (secs, cnt) = day_map.get(&dstr).copied().unwrap_or((0, 0));
            heatmap.push(DailyHeatPoint {
                date: dstr,
                minutes: to_mins(secs),
                count: cnt,
            });
        }

        // Consecutive streak days ending today or yesterday
        let mut streak_days = 0u32;
        let mut check_day = today_days;
        if day_map.get(&format_days_string(check_day)).map(|x| x.0).unwrap_or(0) == 0 {
            check_day -= 1;
        }
        while day_map.get(&format_days_string(check_day)).map(|x| x.0).unwrap_or(0) > 0 {
            streak_days += 1;
            check_day -= 1;
            if streak_days >= 365 {
                break;
            }
        }

        let mut top_ups: Vec<TopUpStat> = up_map
            .into_iter()
            .map(|(name, (mid, secs, count))| TopUpStat {
                mid,
                name,
                minutes: to_mins(secs).max(1),
                count,
            })
            .collect();
        top_ups.sort_by(|a, b| b.minutes.cmp(&a.minutes).then_with(|| b.count.cmp(&a.count)));
        top_ups.truncate(8);

        let mut top_tags: Vec<TopTagStat> = tag_map
            .into_iter()
            .map(|(tag, (secs, count))| TopTagStat {
                tag,
                minutes: to_mins(secs).max(1),
                count,
            })
            .collect();
        top_tags.sort_by_key(|a| std::cmp::Reverse(a.minutes));
        top_tags.truncate(6);

        WatchAnalyticsSummary {
            today_minutes: to_mins(today_secs),
            week_minutes: to_mins(week_secs),
            month_minutes: to_mins(month_secs),
            total_minutes: to_mins(total_secs),
            total_videos: unique_bvids.len() as u64,
            streak_days,
            hourly_minutes: hourly_secs.into_iter().map(to_mins).collect(),
            heatmap,
            top_ups,
            top_tags,
        }
    }

    /* -------------------- 6. Hover Quick Muted Preview Stream (Low-Bitrate 360p) -------------------- */

    pub async fn fetch_hover_preview_url(&self, bvid: &str, cid: u64) -> Result<String, String> {
        let mut target_cid = cid;
        if target_cid == 0 {
            if let Ok(detail) = self.fetch_video_detail(bvid).await {
                target_cid = detail.cid;
            }
        }
        if target_cid == 0 {
            return Err("视频 CID 未就绪".into());
        }
        // Request progressive low-bitrate MP4 (fnval=1, qn=16 360P) -> single fast-start URL, zero DASH overhead!
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/player/wbi/playurl",
                vec![
                    ("bvid".into(), bvid.to_string()),
                    ("cid".into(), target_cid.to_string()),
                    ("qn".into(), "16".into()),
                    ("fnval".into(), "1".into()),
                    ("fnver".into(), "0".into()),
                    ("platform".into(), "html5".into()),
                ],
            )
            .await?;

        if let Some(u) = json["data"]["durl"]
            .as_array()
            .and_then(|a| a.first())
            .and_then(|d| d["url"].as_str())
        {
            if !u.is_empty() {
                return Ok(self.proxy.media_url(u));
            }
        }
        Err("暂无可用快速预览流".into())
    }
}

/* -------------------- 7. Windows Native Autostart & URL Protocol Registration -------------------- */

pub fn set_windows_autostart(enable: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe()
            .map_err(|e| format!("无法获取程序路径: {}", e))?
            .to_string_lossy()
            .into_owned();
        let key = r"HKCU\Software\Microsoft\Windows\CurrentVersion\Run";
        let mut cmd = std::process::Command::new("reg");
        if enable {
            cmd.args([
                "add",
                key,
                "/v",
                "BiliKino",
                "/t",
                "REG_SZ",
                "/d",
                &format!("\"{}\"", exe),
                "/f",
            ]);
        } else {
            cmd.args(["delete", key, "/v", "BiliKino", "/f"]);
        }
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd.output().map_err(|e| format!("注册表操作失败: {}", e))?;
        if enable && !out.status.success() {
            return Err("写入开机自启项失败".into());
        }
        Ok(enable)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(enable)
    }
}

pub fn set_windows_protocol_handler(enable: bool) -> Result<bool, String> {
    #[cfg(target_os = "windows")]
    {
        let exe = std::env::current_exe()
            .map_err(|e| format!("无法获取程序路径: {}", e))?
            .to_string_lossy()
            .into_owned();
        for scheme in ["bilikino", "bilibili"] {
            let base = format!(r"HKCU\Software\Classes\{}", scheme);
            if enable {
                let cmd_key = format!(r"{}\shell\open\command", base);
                let _ = std::process::Command::new("reg")
                    .args([
                        "add",
                        &base,
                        "/ve",
                        "/t",
                        "REG_SZ",
                        "/d",
                        &format!("URL:BiliKino {} Protocol", scheme),
                        "/f",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                let _ = std::process::Command::new("reg")
                    .args(["add", &base, "/v", "URL Protocol", "/t", "REG_SZ", "/d", "", "/f"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
                let out = std::process::Command::new("reg")
                    .args([
                        "add",
                        &cmd_key,
                        "/ve",
                        "/t",
                        "REG_SZ",
                        "/d",
                        &format!("\"{}\" \"%1\"", exe),
                        "/f",
                    ])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output()
                    .map_err(|e| format!("注册协议失败: {}", e))?;
                if !out.status.success() {
                    return Err(format!("注册 {}:// 协议失败", scheme));
                }
            } else {
                let _ = std::process::Command::new("reg")
                    .args(["delete", &base, "/f"])
                    .creation_flags(CREATE_NO_WINDOW)
                    .output();
            }
        }
        Ok(enable)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(enable)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn civil_date_matches_known_epoch() {
        assert_eq!(days_to_ymd(0), (1970, 1, 1));
        assert_eq!(days_to_ymd(20448), (2025, 12, 26));
    }

    #[test]
    fn whisper_content_parses_text_and_image() {
        let (t, img) = parse_whisper_content(1, r#"{"content":"你好BiliKino"}"#);
        assert_eq!(t, "你好BiliKino");
        assert!(img.is_empty());

        let (t2, img2) = parse_whisper_content(2, r#"{"url":"https://i0.hdslb.com/a.jpg"}"#);
        assert_eq!(t2, "[图片消息]");
        assert_eq!(img2, "https://i0.hdslb.com/a.jpg");
    }
}
