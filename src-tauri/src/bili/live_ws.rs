use flate2::read::ZlibDecoder;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::io::Read;
use std::sync::Arc;
use tauri::{AppHandle, Emitter};
use tokio::sync::Mutex;
use tokio::task::AbortHandle;
use tokio_tungstenite::tungstenite::Message;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveDanmakuEvent {
    pub room_id: u64,
    pub kind: String, // "chat" | "gift" | "superchat" | "watched" | "status"
    pub uname: String,
    pub text: String,
    pub color: String,
    pub price: u64,
    pub watched_text: String,
}

pub struct LiveWsManager {
    abort: Mutex<Option<AbortHandle>>,
}

impl LiveWsManager {
    pub fn new() -> Self {
        Self {
            abort: Mutex::new(None),
        }
    }

    pub async fn stop(&self) {
        if let Some(h) = self.abort.lock().await.take() {
            h.abort();
        }
    }

    pub async fn start(
        &self,
        app: AppHandle,
        room_id: u64,
        uid: u64,
        buvid: String,
        ws_url: String,
        token: String,
    ) {
        self.stop().await;
        let handle = tokio::spawn(async move {
            run_live_ws_loop(app, room_id, uid, buvid, ws_url, token).await;
        });
        *self.abort.lock().await = Some(handle.abort_handle());
    }
}

fn build_packet(op: u32, body: &[u8]) -> Vec<u8> {
    let total_len = (16 + body.len()) as u32;
    let mut buf = Vec::with_capacity(total_len as usize);
    buf.extend_from_slice(&total_len.to_be_bytes());
    buf.extend_from_slice(&16u16.to_be_bytes()); // header len
    buf.extend_from_slice(&1u16.to_be_bytes());  // proto ver
    buf.extend_from_slice(&op.to_be_bytes());
    buf.extend_from_slice(&1u32.to_be_bytes());  // seq
    buf.extend_from_slice(body);
    buf
}

fn unpack_frames(data: &[u8], room_id: u64, out: &mut Vec<LiveDanmakuEvent>) {
    let mut offset = 0usize;
    while offset + 16 <= data.len() {
        let pkt_len = u32::from_be_bytes([
            data[offset],
            data[offset + 1],
            data[offset + 2],
            data[offset + 3],
        ]) as usize;
        let header_len = u16::from_be_bytes([data[offset + 4], data[offset + 5]]) as usize;
        let proto_ver = u16::from_be_bytes([data[offset + 6], data[offset + 7]]);
        let op = u32::from_be_bytes([
            data[offset + 8],
            data[offset + 9],
            data[offset + 10],
            data[offset + 11],
        ]);
        if pkt_len < 16 || header_len < 16 || header_len > pkt_len || offset + pkt_len > data.len()
        {
            break;
        }
        let body = &data[offset + header_len..offset + pkt_len];
        offset += pkt_len;

        match proto_ver {
            2 => {
                let mut decoder = ZlibDecoder::new(body);
                let mut inflated = Vec::new();
                if decoder.read_to_end(&mut inflated).is_ok() {
                    unpack_frames(&inflated, room_id, out);
                }
            }
            3 => {
                let mut decompressor = brotli::Decompressor::new(body, 4096);
                let mut inflated = Vec::new();
                if decompressor.read_to_end(&mut inflated).is_ok() {
                    unpack_frames(&inflated, room_id, out);
                }
            }
            _ => {
                if op == 5 {
                    if let Ok(json) = serde_json::from_slice::<Value>(body) {
                        if let Some(ev) = parse_live_cmd(&json, room_id) {
                            out.push(ev);
                        }
                    }
                }
            }
        }
    }
}

fn parse_live_cmd(json: &Value, room_id: u64) -> Option<LiveDanmakuEvent> {
    let cmd = json["cmd"].as_str().unwrap_or("");
    if cmd.starts_with("DANMU_MSG") {
        let info = json["info"].as_array()?;
        let text = info.get(1)?.as_str()?.trim().to_string();
        if text.is_empty() {
            return None;
        }
        let uname = info
            .get(2)
            .and_then(|u| u.get(1))
            .and_then(|v| v.as_str())
            .unwrap_or("观众")
            .to_string();
        let color_int = info
            .first()
            .and_then(|m| m.get(3))
            .and_then(|v| v.as_u64())
            .unwrap_or(0xFFFFFF) as u32;
        return Some(LiveDanmakuEvent {
            room_id,
            kind: "chat".into(),
            uname,
            text,
            color: format!("#{:06X}", color_int & 0xFFFFFF),
            price: 0,
            watched_text: String::new(),
        });
    }

    if cmd == "SUPER_CHAT_MESSAGE" {
        let data = &json["data"];
        let text = data["message"].as_str().unwrap_or("").trim().to_string();
        if text.is_empty() {
            return None;
        }
        let uname = data["user_info"]["uname"]
            .as_str()
            .unwrap_or("SC观众")
            .to_string();
        let price = data["price"].as_u64().unwrap_or(0);
        return Some(LiveDanmakuEvent {
            room_id,
            kind: "superchat".into(),
            uname,
            text,
            color: "#FFD166".into(),
            price,
            watched_text: String::new(),
        });
    }

    if cmd == "SEND_GIFT" {
        let data = &json["data"];
        let uname = data["uname"].as_str().unwrap_or("").to_string();
        let gift = data["giftName"].as_str().unwrap_or("礼物");
        let num = data["num"].as_u64().unwrap_or(1);
        let coin_type = data["coin_type"].as_str().unwrap_or("");
        // Only surface paid gifts or notable bundles to keep chat clean
        if coin_type == "gold" || num >= 5 {
            return Some(LiveDanmakuEvent {
                room_id,
                kind: "gift".into(),
                uname,
                text: format!("投喂了 {} ×{}", gift, num),
                color: "#FB7299".into(),
                price: data["total_coin"].as_u64().unwrap_or(0) / 1000,
                watched_text: String::new(),
            });
        }
        return None;
    }

    if cmd == "WATCHED_CHANGE" {
        let text_small = json["data"]["text_small"]
            .as_str()
            .or_else(|| json["data"]["text_large"].as_str())
            .unwrap_or("")
            .to_string();
        if !text_small.is_empty() {
            return Some(LiveDanmakuEvent {
                room_id,
                kind: "watched".into(),
                uname: String::new(),
                text: String::new(),
                color: String::new(),
                price: 0,
                watched_text: text_small,
            });
        }
    }

    None
}

async fn run_live_ws_loop(
    app: AppHandle,
    room_id: u64,
    uid: u64,
    buvid: String,
    ws_url: String,
    token: String,
) {
    let mut attempt: u32 = 0;

    loop {
        let connect_res = tokio_tungstenite::connect_async(&ws_url).await;
        let (ws_stream, _) = match connect_res {
            Ok(pair) => pair,
            Err(e) => {
                attempt = attempt.saturating_add(1);
                let delay_secs = (2u64 << attempt.min(3)).min(12);
                let _ = app.emit(
                    "live-danmaku",
                    LiveDanmakuEvent {
                        room_id,
                        kind: "status".into(),
                        uname: "系统".into(),
                        text: format!(
                            "弹幕服务器连接波动（{}），{} 秒后自动重连…",
                            e, delay_secs
                        ),
                        color: "#9499A0".into(),
                        price: 0,
                        watched_text: String::new(),
                    },
                );
                tokio::time::sleep(std::time::Duration::from_secs(delay_secs)).await;
                continue;
            }
        };

        let connected_at = std::time::Instant::now();
        let (write, mut read) = ws_stream.split();
        let write = Arc::new(Mutex::new(write));

        let auth_payload = serde_json::json!({
            "uid": uid,
            "roomid": room_id,
            "protover": 3,
            "buvid": buvid,
            "platform": "web",
            "type": 2,
            "key": token,
        })
        .to_string();

        {
            let mut w = write.lock().await;
            let _ = w
                .send(Message::Binary(build_packet(7, auth_payload.as_bytes()).into()))
                .await;
        }

        let _ = app.emit(
            "live-danmaku",
            LiveDanmakuEvent {
                room_id,
                kind: "status".into(),
                uname: "系统".into(),
                text: if attempt == 0 {
                    "已接入直播间实时弹幕".into()
                } else {
                    "直播间弹幕已自动重连恢复".into()
                },
                color: "#00AEEC".into(),
                price: 0,
                watched_text: String::new(),
            },
        );

        let write_hb = Arc::clone(&write);
        let hb_task = tokio::spawn(async move {
            let mut interval = tokio::time::interval(std::time::Duration::from_secs(28));
            loop {
                interval.tick().await;
                let mut w = write_hb.lock().await;
                if w.send(Message::Binary(build_packet(2, b"[object Object]").into()))
                    .await
                    .is_err()
                {
                    break;
                }
            }
        });

        while let Some(msg) = read.next().await {
            match msg {
                Ok(Message::Binary(bin)) => {
                    let mut events = Vec::new();
                    unpack_frames(&bin, room_id, &mut events);
                    for ev in events {
                        let _ = app.emit("live-danmaku", ev);
                    }
                }
                Ok(Message::Close(_)) | Err(_) => break,
                _ => {}
            }
        }

        hb_task.abort();

        // Reset backoff if the previous session was healthy (>15s)
        if connected_at.elapsed() > std::time::Duration::from_secs(15) {
            attempt = 0;
        } else {
            attempt = attempt.saturating_add(1);
        }
        let delay_secs = (2u64 << attempt.min(3)).min(12);
        let _ = app.emit(
            "live-danmaku",
            LiveDanmakuEvent {
                room_id,
                kind: "status".into(),
                uname: "系统".into(),
                text: format!("弹幕连接中断，{} 秒后自动重连…", delay_secs),
                color: "#9499A0".into(),
                price: 0,
                watched_text: String::new(),
            },
        );
        tokio::time::sleep(std::time::Duration::from_secs(delay_secs)).await;
    }
}
