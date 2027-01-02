use crate::bili::extras::detect_ffmpeg_path;
use futures_util::StreamExt;
use reqwest::header;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
const MAX_REPLAY_BYTES: usize = 36 * 1024 * 1024; // Cap replay ring buffer safely at 36 MiB
const MAX_REPLAY_SECS: f64 = 34.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRecordTickEvent {
    pub room_id: u64,
    pub recording: bool,
    pub duration_sec: u64,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRecordResult {
    pub file_path: String,
    pub size_bytes: u64,
    pub duration_sec: u64,
    pub remuxed_mp4: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRecorderStatus {
    pub recording: bool,
    pub record_duration_sec: u64,
    pub record_bytes: u64,
    pub replay_enabled: bool,
    pub replay_buffered_sec: f64,
    pub replay_bytes: usize,
}

struct ActiveRecordJob {
    stop_flag: Arc<AtomicBool>,
    started_at: Instant,
    bytes: Arc<std::sync::atomic::AtomicU64>,
    raw_path: PathBuf,
    is_hls: bool,
    join: tokio::task::JoinHandle<()>,
}

struct ReplayChunk {
    bytes: Vec<u8>,
    duration_sec: f64,
}

struct ReplayRing {
    init_header: Vec<u8>, // FLV 13-byte header+metadata or HLS EXT-X-MAP init segment
    chunks: VecDeque<ReplayChunk>,
    total_bytes: usize,
    total_sec: f64,
    is_hls: bool,
}

struct ActiveReplayJob {
    stop_flag: Arc<AtomicBool>,
    ring: Arc<Mutex<ReplayRing>>,
}

pub struct LiveRecorderManager {
    http: reqwest::Client,
    records: Arc<Mutex<HashMap<u64, ActiveRecordJob>>>,
    replays: Arc<Mutex<HashMap<u64, ActiveReplayJob>>>,
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs()
}

fn sanitize_name(name: &str) -> String {
    let clean: String = name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '\r' | '\n' => '_',
            _ => c,
        })
        .take(72)
        .collect();
    let trimmed = clean.trim().trim_matches('.');
    if trimmed.is_empty() {
        format!("live_{}", now_secs())
    } else {
        trimmed.to_string()
    }
}

fn live_records_dir() -> PathBuf {
    let dir = dirs::download_dir()
        .or_else(dirs::desktop_dir)
        .unwrap_or_else(|| PathBuf::from("."))
        .join("BiliKino")
        .join("LiveRecords");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

/// Extract underlying upstream URL if the frontend passes our local proxy `/hls?url=...` or `/media?url=...`
fn unwrap_proxy_url(input: &str) -> String {
    if input.starts_with("http://127.0.0.1:") {
        if let Some((_, qs)) = input.split_once("url=") {
            let encoded = qs.split('&').next().unwrap_or(qs);
            if let Ok(decoded) = urlencoding::decode(encoded) {
                return decoded.into_owned();
            }
        }
    }
    input.to_string()
}

fn resolve_hls_uri(base_url: &str, raw: &str) -> String {
    if raw.starts_with("http://") || raw.starts_with("https://") {
        return raw.to_string();
    }
    let base_dir = base_url
        .split('?')
        .next()
        .and_then(|s| s.rsplit_once('/').map(|(d, _)| format!("{}/", d)))
        .unwrap_or_default();
    let origin = base_url
        .split("://")
        .nth(1)
        .and_then(|rest| rest.split('/').next())
        .map(|host| {
            let scheme = if base_url.starts_with("https://") {
                "https"
            } else {
                "http"
            };
            format!("{}://{}", scheme, host)
        })
        .unwrap_or_default();
    if raw.starts_with('/') {
        format!("{}{}", origin, raw)
    } else {
        format!("{}{}", base_dir, raw)
    }
}

fn parse_hls_playlist(playlist_url: &str, text: &str) -> (Option<String>, Vec<(String, f64)>) {
    let mut init_uri: Option<String> = None;
    let mut segs: Vec<(String, f64)> = Vec::new();
    let mut next_dur = 2.0_f64;

    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Some(rest) = trimmed.strip_prefix("#EXTINF:") {
            let num = rest.split(',').next().unwrap_or("2.0").trim();
            next_dur = num.parse::<f64>().unwrap_or(2.0).clamp(0.4, 15.0);
        } else if trimmed.starts_with("#EXT-X-MAP:") {
            if let Some(start) = trimmed.find("URI=\"") {
                let after = &trimmed[start + 5..];
                if let Some(end) = after.find('"') {
                    init_uri = Some(resolve_hls_uri(playlist_url, &after[..end]));
                }
            }
        } else if !trimmed.starts_with('#') {
            segs.push((resolve_hls_uri(playlist_url, trimmed), next_dur));
            next_dur = 2.0;
        }
    }
    (init_uri, segs)
}

fn remux_to_mp4(raw_path: &Path) -> Option<PathBuf> {
    let ffmpeg = detect_ffmpeg_path()?;
    let mp4_path = raw_path.with_extension("mp4");
    let mut cmd = std::process::Command::new(ffmpeg);
    cmd.args([
        "-y",
        "-i",
        &raw_path.to_string_lossy(),
        "-c",
        "copy",
        "-movflags",
        "+faststart",
        &mp4_path.to_string_lossy(),
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);
    if let Ok(out) = cmd.output() {
        if out.status.success() && mp4_path.is_file() {
            let _ = std::fs::remove_file(raw_path);
            return Some(mp4_path);
        }
    }
    None
}

fn copy_file_to_windows_clipboard(path: &Path) {
    #[cfg(target_os = "windows")]
    {
        let escaped = path.to_string_lossy().replace('\'', "''");
        let ps = format!("Set-Clipboard -Path '{}'", escaped);
        let _ = std::process::Command::new("powershell")
            .args(["-NoProfile", "-WindowStyle", "Hidden", "-Command", &ps])
            .creation_flags(CREATE_NO_WINDOW)
            .status();
    }
    #[cfg(not(target_os = "windows"))]
    let _ = path;
}

impl LiveRecorderManager {
    pub fn new() -> Self {
        let http = reqwest::Client::builder()
            .user_agent(DESKTOP_UA)
            .connect_timeout(Duration::from_secs(10))
            .build()
            .expect("live recorder http client");
        Self {
            http,
            records: Arc::new(Mutex::new(HashMap::new())),
            replays: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    pub async fn status(&self, room_id: u64) -> LiveRecorderStatus {
        let (recording, record_duration_sec, record_bytes) = {
            let guard = self.records.lock().await;
            if let Some(job) = guard.get(&room_id) {
                (
                    true,
                    job.started_at.elapsed().as_secs(),
                    job.bytes.load(Ordering::Relaxed),
                )
            } else {
                (false, 0, 0)
            }
        };
        let (replay_enabled, replay_buffered_sec, replay_bytes) = {
            let guard = self.replays.lock().await;
            if let Some(job) = guard.get(&room_id) {
                let ring = job.ring.lock().await;
                (true, ring.total_sec, ring.total_bytes)
            } else {
                (false, 0.0, 0)
            }
        };
        LiveRecorderStatus {
            recording,
            record_duration_sec,
            record_bytes,
            replay_enabled,
            replay_buffered_sec,
            replay_bytes,
        }
    }

    pub async fn start_record(
        &self,
        app: AppHandle,
        room_id: u64,
        title: String,
        stream_url: String,
    ) -> Result<String, String> {
        let raw_url = unwrap_proxy_url(&stream_url);
        if !(raw_url.starts_with("https://") || raw_url.starts_with("http://")) {
            return Err("直播流地址尚未就绪，请等待画面播放后再试".into());
        }
        {
            let guard = self.records.lock().await;
            if guard.contains_key(&room_id) {
                return Err("该直播间正在录制中".into());
            }
        }

        let is_hls = raw_url.contains(".m3u8");
        let ext = if is_hls { "ts" } else { "flv" };
        let fname = format!("{}_{}_{}.{}", sanitize_name(&title), room_id, now_secs(), ext);
        let raw_path = live_records_dir().join(fname);

        let stop_flag = Arc::new(AtomicBool::new(false));
        let bytes_counter = Arc::new(std::sync::atomic::AtomicU64::new(0));
        let started_at = Instant::now();

        let stop_c = stop_flag.clone();
        let bytes_c = bytes_counter.clone();
        let path_c = raw_path.clone();
        let http_c = self.http.clone();
        let records_c = self.records.clone();

        let join = tokio::spawn(async move {
            let Ok(mut file) = tokio::fs::File::create(&path_c).await else {
                let mut guard = records_c.lock().await;
                if let Some(cur) = guard.get(&room_id) {
                    if Arc::ptr_eq(&cur.stop_flag, &stop_c) {
                        guard.remove(&room_id);
                    }
                }
                return;
            };
            let mut last_emit = Instant::now();

            if is_hls {
                let mut seen: HashSet<String> = HashSet::new();
                let mut seen_order: VecDeque<String> = VecDeque::new();
                let mut wrote_init = false;

                while !stop_c.load(Ordering::Relaxed) {
                    let resp = http_c
                        .get(&raw_url)
                        .header(header::REFERER, "https://live.bilibili.com/")
                        .header(header::ORIGIN, "https://live.bilibili.com")
                        .send()
                        .await;
                    if let Ok(r) = resp {
                        if let Ok(text) = r.text().await {
                            let (init_uri, segs) = parse_hls_playlist(&raw_url, &text);
                            if !wrote_init {
                                if let Some(iu) = init_uri {
                                    if let Ok(ir) = http_c
                                        .get(&iu)
                                        .header(header::REFERER, "https://live.bilibili.com/")
                                        .send()
                                        .await
                                    {
                                        if let Ok(ib) = ir.bytes().await {
                                            let _ = file.write_all(&ib).await;
                                            bytes_c.fetch_add(ib.len() as u64, Ordering::Relaxed);
                                            wrote_init = true;
                                        }
                                    }
                                }
                            }
                            for (seg_url, _) in segs {
                                if stop_c.load(Ordering::Relaxed) {
                                    break;
                                }
                                let seg_key = seg_url
                                    .split('?')
                                    .next()
                                    .unwrap_or(&seg_url)
                                    .to_string();
                                if seen.contains(&seg_key) {
                                    continue;
                                }
                                seen.insert(seg_key.clone());
                                seen_order.push_back(seg_key);
                                if seen_order.len() > 240 {
                                    if let Some(old) = seen_order.pop_front() {
                                        seen.remove(&old);
                                    }
                                }
                                if let Ok(sr) = http_c
                                    .get(&seg_url)
                                    .header(header::REFERER, "https://live.bilibili.com/")
                                    .send()
                                    .await
                                {
                                    if let Ok(sb) = sr.bytes().await {
                                        if file.write_all(&sb).await.is_ok() {
                                            bytes_c.fetch_add(sb.len() as u64, Ordering::Relaxed);
                                        }
                                    }
                                }
                            }
                        }
                    }
                    if last_emit.elapsed() >= Duration::from_secs(1) {
                        last_emit = Instant::now();
                        let _ = app.emit(
                            "live-record-tick",
                            LiveRecordTickEvent {
                                room_id,
                                recording: true,
                                duration_sec: started_at.elapsed().as_secs(),
                                size_bytes: bytes_c.load(Ordering::Relaxed),
                            },
                        );
                    }
                    tokio::time::sleep(Duration::from_millis(950)).await;
                }
            } else if let Ok(resp) = http_c
                .get(&raw_url)
                .header(header::REFERER, "https://live.bilibili.com/")
                .header(header::ORIGIN, "https://live.bilibili.com")
                .send()
                .await
            {
                let mut stream = resp.bytes_stream();
                while !stop_c.load(Ordering::Relaxed) {
                    match tokio::time::timeout(Duration::from_secs(2), stream.next()).await {
                        Ok(Some(Ok(chunk))) => {
                            if file.write_all(&chunk).await.is_err() {
                                break;
                            }
                            bytes_c.fetch_add(chunk.len() as u64, Ordering::Relaxed);
                            if last_emit.elapsed() >= Duration::from_secs(1) {
                                last_emit = Instant::now();
                                let _ = app.emit(
                                    "live-record-tick",
                                    LiveRecordTickEvent {
                                        room_id,
                                        recording: true,
                                        duration_sec: started_at.elapsed().as_secs(),
                                        size_bytes: bytes_c.load(Ordering::Relaxed),
                                    },
                                );
                            }
                        }
                        Ok(None) => break,
                        _ => continue,
                    }
                }
            }
            let _ = file.flush().await;
            drop(file);
            if !stop_c.load(Ordering::Relaxed) {
                let mut guard = records_c.lock().await;
                if let Some(cur) = guard.get(&room_id) {
                    if Arc::ptr_eq(&cur.stop_flag, &stop_c) {
                        guard.remove(&room_id);
                    }
                }
            }
            let _ = app.emit(
                "live-record-tick",
                LiveRecordTickEvent {
                    room_id,
                    recording: false,
                    duration_sec: started_at.elapsed().as_secs(),
                    size_bytes: bytes_c.load(Ordering::Relaxed),
                },
            );
        });

        let mut guard = self.records.lock().await;
        guard.insert(
            room_id,
            ActiveRecordJob {
                stop_flag,
                started_at,
                bytes: bytes_counter,
                raw_path: raw_path.clone(),
                is_hls,
                join,
            },
        );
        Ok(raw_path.to_string_lossy().into_owned())
    }

    pub async fn stop_record(&self, room_id: u64) -> Result<LiveRecordResult, String> {
        let job = {
            let mut guard = self.records.lock().await;
            guard.remove(&room_id)
        }
        .ok_or_else(|| "当前没有进行中的录播任务".to_string())?;

        job.stop_flag.store(true, Ordering::Relaxed);
        let duration_sec = job.started_at.elapsed().as_secs();
        let mut join = job.join;
        if tokio::time::timeout(Duration::from_secs(4), &mut join)
            .await
            .is_err()
        {
            join.abort();
            let _ = join.await;
        }

        let raw_path = job.raw_path;
        let _ = job.is_hls;
        let final_path_opt = tokio::task::spawn_blocking({
            let p = raw_path.clone();
            move || remux_to_mp4(&p)
        })
        .await
        .ok()
        .flatten();

        let (final_path, remuxed_mp4) = match final_path_opt {
            Some(mp4) => (mp4, true),
            None => (raw_path, false),
        };
        let size_bytes = std::fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);
        if size_bytes == 0 {
            return Err("录播文件为空，可能直播流暂时不可用".into());
        }
        Ok(LiveRecordResult {
            file_path: final_path.to_string_lossy().into_owned(),
            size_bytes,
            duration_sec,
            remuxed_mp4,
        })
    }

    pub async fn start_replay_buffer(
        &self,
        room_id: u64,
        stream_url: String,
    ) -> Result<(), String> {
        let raw_url = unwrap_proxy_url(&stream_url);
        if !(raw_url.starts_with("https://") || raw_url.starts_with("http://")) {
            return Err("直播流未就绪".into());
        }
        self.stop_replay_buffer(room_id).await;

        let is_hls = raw_url.contains(".m3u8");
        let stop_flag = Arc::new(AtomicBool::new(false));
        let ring = Arc::new(Mutex::new(ReplayRing {
            init_header: Vec::new(),
            chunks: VecDeque::new(),
            total_bytes: 0,
            total_sec: 0.0,
            is_hls,
        }));

        let stop_c = stop_flag.clone();
        let ring_c = ring.clone();
        let http_c = self.http.clone();
        let replays_c = self.replays.clone();

        tokio::spawn(async move {
            if is_hls {
                let mut seen: HashSet<String> = HashSet::new();
                let mut seen_order: VecDeque<String> = VecDeque::new();
                while !stop_c.load(Ordering::Relaxed) {
                    if let Ok(r) = http_c
                        .get(&raw_url)
                        .header(header::REFERER, "https://live.bilibili.com/")
                        .send()
                        .await
                    {
                        if let Ok(text) = r.text().await {
                            let (init_uri, segs) = parse_hls_playlist(&raw_url, &text);
                            if let Some(iu) = init_uri {
                                let needs_init = ring_c.lock().await.init_header.is_empty();
                                if needs_init {
                                    if let Ok(ir) = http_c
                                        .get(&iu)
                                        .header(header::REFERER, "https://live.bilibili.com/")
                                        .send()
                                        .await
                                    {
                                        if let Ok(ib) = ir.bytes().await {
                                            ring_c.lock().await.init_header = ib.to_vec();
                                        }
                                    }
                                }
                            }
                            for (seg_url, dur) in segs {
                                if stop_c.load(Ordering::Relaxed) {
                                    break;
                                }
                                let seg_key = seg_url
                                    .split('?')
                                    .next()
                                    .unwrap_or(&seg_url)
                                    .to_string();
                                if seen.contains(&seg_key) {
                                    continue;
                                }
                                seen.insert(seg_key.clone());
                                seen_order.push_back(seg_key);
                                if seen_order.len() > 120 {
                                    if let Some(old) = seen_order.pop_front() {
                                        seen.remove(&old);
                                    }
                                }
                                if let Ok(sr) = http_c
                                    .get(&seg_url)
                                    .header(header::REFERER, "https://live.bilibili.com/")
                                    .send()
                                    .await
                                {
                                    if let Ok(sb) = sr.bytes().await {
                                        let mut g = ring_c.lock().await;
                                        let len = sb.len();
                                        g.chunks.push_back(ReplayChunk {
                                            bytes: sb.to_vec(),
                                            duration_sec: dur,
                                        });
                                        g.total_bytes += len;
                                        g.total_sec += dur;
                                        while (g.total_sec > MAX_REPLAY_SECS
                                            || g.total_bytes > MAX_REPLAY_BYTES)
                                            && g.chunks.len() > 2
                                        {
                                            if let Some(old) = g.chunks.pop_front() {
                                                g.total_bytes =
                                                    g.total_bytes.saturating_sub(old.bytes.len());
                                                g.total_sec =
                                                    (g.total_sec - old.duration_sec).max(0.0);
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    tokio::time::sleep(Duration::from_millis(950)).await;
                }
            } else if let Ok(resp) = http_c
                .get(&raw_url)
                .header(header::REFERER, "https://live.bilibili.com/")
                .send()
                .await
            {
                let mut stream = resp.bytes_stream();
                let mut parse_buf: Vec<u8> = Vec::with_capacity(256 * 1024);
                let mut bucket: Vec<u8> = Vec::with_capacity(256 * 1024);
                let mut bucket_started = Instant::now();
                let mut parsed_flv_header = false;
                while !stop_c.load(Ordering::Relaxed) {
                    match tokio::time::timeout(Duration::from_secs(2), stream.next()).await {
                        Ok(Some(Ok(chunk))) => {
                            parse_buf.extend_from_slice(&chunk);
                            // 1) Parse 9-byte FLV header + 4-byte PreviousTagSize0
                            if !parsed_flv_header {
                                if parse_buf.len() < 13 {
                                    continue;
                                }
                                let header_len = if parse_buf.starts_with(b"FLV") {
                                    let off = u32::from_be_bytes([
                                        parse_buf[5],
                                        parse_buf[6],
                                        parse_buf[7],
                                        parse_buf[8],
                                    ]) as usize;
                                    off.max(9) + 4
                                } else {
                                    13
                                };
                                if parse_buf.len() < header_len {
                                    continue;
                                }
                                let mut g = ring_c.lock().await;
                                g.init_header.extend_from_slice(&parse_buf[..header_len]);
                                drop(g);
                                parse_buf.drain(..header_len);
                                parsed_flv_header = true;
                            }

                            // 2) Extract complete FLV tags (11-byte header + data_size + 4-byte prev_tag_size)
                            loop {
                                if parse_buf.len() < 15 {
                                    break;
                                }
                                let tag_type = parse_buf[0] & 0x1f;
                                let data_size = ((parse_buf[1] as usize) << 16)
                                    | ((parse_buf[2] as usize) << 8)
                                    | (parse_buf[3] as usize);
                                let total_tag_len = 11 + data_size + 4;
                                if total_tag_len > 16 * 1024 * 1024 {
                                    // Malformed stream guard
                                    parse_buf.clear();
                                    break;
                                }
                                if parse_buf.len() < total_tag_len {
                                    break;
                                }
                                let tag_bytes: Vec<u8> = parse_buf.drain(..total_tag_len).collect();
                                let payload = &tag_bytes[11..11 + data_size];

                                let is_script = tag_type == 18;
                                let is_audio_seq = tag_type == 8
                                    && data_size >= 2
                                    && (payload[0] >> 4) == 10
                                    && payload[1] == 0;
                                let is_video_seq = tag_type == 9
                                    && data_size >= 2
                                    && ((((payload[0] & 0x80) == 0)
                                        && ((payload[0] & 0x0f) == 7 || (payload[0] & 0x0f) == 12)
                                        && payload[1] == 0)
                                        || (((payload[0] & 0x80) != 0)
                                            && (payload[0] & 0x0f) == 0));

                                if is_script || is_audio_seq || is_video_seq {
                                    let mut g = ring_c.lock().await;
                                    if g.init_header.len() < 128 * 1024 {
                                        g.init_header.extend_from_slice(&tag_bytes);
                                    }
                                    continue;
                                }

                                let is_video_keyframe = tag_type == 9
                                    && data_size >= 1
                                    && ((payload[0] >> 4) & 0x07) == 1;

                                let elapsed = bucket_started.elapsed().as_secs_f64();
                                if !bucket.is_empty()
                                    && ((is_video_keyframe && elapsed >= 1.0)
                                        || bucket.len() >= 2 * 1024 * 1024)
                                {
                                    let mut g = ring_c.lock().await;
                                    let len = bucket.len();
                                    g.chunks.push_back(ReplayChunk {
                                        bytes: std::mem::take(&mut bucket),
                                        duration_sec: elapsed.max(0.5),
                                    });
                                    g.total_bytes += len;
                                    g.total_sec += elapsed.max(0.5);
                                    while (g.total_sec > MAX_REPLAY_SECS
                                        || g.total_bytes > MAX_REPLAY_BYTES)
                                        && g.chunks.len() > 2
                                    {
                                        if let Some(old) = g.chunks.pop_front() {
                                            g.total_bytes =
                                                g.total_bytes.saturating_sub(old.bytes.len());
                                            g.total_sec = (g.total_sec - old.duration_sec).max(0.0);
                                        }
                                    }
                                    bucket_started = Instant::now();
                                }
                                bucket.extend_from_slice(&tag_bytes);
                            }
                        }
                        Ok(None) => break,
                        _ => continue,
                    }
                }
            }
            if !stop_c.load(Ordering::Relaxed) {
                let mut guard = replays_c.lock().await;
                if let Some(cur) = guard.get(&room_id) {
                    if Arc::ptr_eq(&cur.stop_flag, &stop_c) {
                        guard.remove(&room_id);
                    }
                }
            }
        });

        let mut guard = self.replays.lock().await;
        guard.insert(room_id, ActiveReplayJob { stop_flag, ring });
        Ok(())
    }

    pub async fn stop_replay_buffer(&self, room_id: u64) {
        let mut guard = self.replays.lock().await;
        if let Some(job) = guard.remove(&room_id) {
            job.stop_flag.store(true, Ordering::Relaxed);
        }
    }

    pub async fn save_replay_clip(
        &self,
        room_id: u64,
        title: String,
        copy_to_clipboard: bool,
    ) -> Result<LiveRecordResult, String> {
        let ring_arc = {
            let guard = self.replays.lock().await;
            guard.get(&room_id).map(|j| j.ring.clone())
        }
        .ok_or_else(|| "请先开启「30s 回溯缓冲」开关".to_string())?;

        let (init_header, chunks_bytes, duration_sec, is_hls) = {
            let ring = ring_arc.lock().await;
            if ring.chunks.is_empty() {
                return Err("回溯缓冲区正在蓄水中，请等待 3 秒后再点保存".into());
            }
            let list: Vec<Vec<u8>> = ring.chunks.iter().map(|c| c.bytes.clone()).collect();
            (
                ring.init_header.clone(),
                list,
                ring.total_sec.round() as u64,
                ring.is_hls,
            )
        };

        let ext = if is_hls { "ts" } else { "flv" };
        let fname = format!("Replay30s_{}_{}.{}", sanitize_name(&title), now_secs(), ext);
        let raw_path = live_records_dir().join(fname);

        let mut file = tokio::fs::File::create(&raw_path)
            .await
            .map_err(|e| format!("创建回溯文件失败: {}", e))?;
        if !init_header.is_empty() {
            file.write_all(&init_header)
                .await
                .map_err(|e| format!("写入文件头失败: {}", e))?;
        }
        for c in chunks_bytes {
            file.write_all(&c)
                .await
                .map_err(|e| format!("写入回溯片段失败: {}", e))?;
        }
        file.flush().await.ok();

        let remuxed = tokio::task::spawn_blocking({
            let p = raw_path.clone();
            move || remux_to_mp4(&p)
        })
        .await
        .ok()
        .flatten();

        let (final_path, remuxed_mp4) = match remuxed {
            Some(mp4) => (mp4, true),
            None => (raw_path, false),
        };
        let size_bytes = std::fs::metadata(&final_path).map(|m| m.len()).unwrap_or(0);
        if copy_to_clipboard {
            let clip_p = final_path.clone();
            let _ = tokio::task::spawn_blocking(move || copy_file_to_windows_clipboard(&clip_p))
                .await;
        }
        Ok(LiveRecordResult {
            file_path: final_path.to_string_lossy().into_owned(),
            size_bytes,
            duration_sec: duration_sec.max(1),
            remuxed_mp4,
        })
    }
}
