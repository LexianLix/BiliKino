use axum::{
    body::Body,
    extract::{Path, Query, State},
    http::{header, HeaderMap, HeaderValue, StatusCode},
    response::Response,
    routing::get,
    Router,
};
use bytes::Bytes;
use futures_util::{stream, TryStreamExt};
use serde::Deserialize;
use std::collections::{HashMap, VecDeque};
use std::path::PathBuf;
use std::sync::Arc;
use tokio::io::{AsyncReadExt, AsyncSeekExt};
use tokio::net::TcpListener;
use tokio::sync::RwLock;

const DESKTOP_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";
const IMG_CACHE_MAX_BYTES: usize = 42 * 1024 * 1024; // 42 MiB bounded LRU cache
const IMG_CACHE_MAX_SINGLE: usize = 2 * 1024 * 1024; // Skip caching >2 MiB individual images

struct CachedImg {
    data: Bytes,
    content_type: HeaderValue,
}

#[derive(Default)]
struct ImgCache {
    map: HashMap<String, CachedImg>,
    order: VecDeque<String>,
    total_bytes: usize,
}

impl ImgCache {
    fn get(&self, key: &str) -> Option<(Bytes, HeaderValue)> {
        self.map
            .get(key)
            .map(|c| (c.data.clone(), c.content_type.clone()))
    }

    fn insert(&mut self, key: String, data: Bytes, content_type: HeaderValue) {
        let len = data.len();
        if len == 0 || len > IMG_CACHE_MAX_SINGLE {
            return;
        }
        if let Some(old) = self.map.remove(&key) {
            self.total_bytes = self.total_bytes.saturating_sub(old.data.len());
        }
        while self.total_bytes + len > IMG_CACHE_MAX_BYTES {
            let Some(evict_key) = self.order.pop_front() else {
                break;
            };
            if let Some(removed) = self.map.remove(&evict_key) {
                self.total_bytes = self.total_bytes.saturating_sub(removed.data.len());
            }
        }
        self.total_bytes += len;
        self.order.push_back(key.clone());
        self.map.insert(key, CachedImg { data, content_type });
    }

    fn clear(&mut self) {
        self.map.clear();
        self.order.clear();
        self.total_bytes = 0;
    }
}

#[derive(Clone)]
pub struct ProxyState {
    pub http: reqwest::Client,
    pub mpds: Arc<RwLock<HashMap<String, String>>>,
    pub failover_urls: Arc<RwLock<HashMap<String, Vec<String>>>>,
    img_cache: Arc<RwLock<ImgCache>>,
    pub port: u16,
}

impl ProxyState {
    pub fn base_url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }

    pub async fn clear_img_cache(&self) -> usize {
        let mut guard = self.img_cache.write().await;
        let freed = guard.total_bytes;
        guard.clear();
        freed
    }

    pub fn img_url(&self, raw: &str) -> String {
        if raw.is_empty() {
            return String::new();
        }
        let mut normalized = if raw.starts_with("//") {
            format!("https:{}", raw)
        } else if raw.starts_with("http://") {
            raw.replacen("http://", "https://", 1)
        } else {
            raw.to_string()
        };
        let lower = normalized.to_ascii_lowercase();
        if normalized.contains("hdslb.com/")
            && !normalized.contains('@')
            && !normalized.contains('?')
            && !lower.contains(".gif")
            && !lower.contains(".svg")
        {
            if normalized.contains("/bfs/face/") {
                normalized.push_str("@120w_120h_1c.webp");
            } else {
                normalized.push_str("@672w_378h_1c.webp");
            }
        }
        format!(
            "{}/img?url={}",
            self.base_url(),
            urlencoding::encode(&normalized)
        )
    }

    /// Proxy dynamic/feed/article images without breaking signed URLs or cropping aspect ratio.
    pub fn dynamic_img_url(&self, raw: &str) -> String {
        if raw.is_empty() {
            return String::new();
        }
        let normalized = if raw.starts_with("//") {
            format!("https:{}", raw)
        } else if raw.starts_with("http://") {
            raw.replacen("http://", "https://", 1)
        } else {
            raw.to_string()
        };
        format!(
            "{}/img?url={}",
            self.base_url(),
            urlencoding::encode(&normalized)
        )
    }

    pub fn portrait_img_url(&self, raw: &str) -> String {
        if raw.is_empty() {
            return String::new();
        }
        let mut normalized = if raw.starts_with("//") {
            format!("https:{}", raw)
        } else if raw.starts_with("http://") {
            raw.replacen("http://", "https://", 1)
        } else {
            raw.to_string()
        };
        let lower = normalized.to_ascii_lowercase();
        if normalized.contains("hdslb.com/")
            && !normalized.contains('@')
            && !normalized.contains('?')
            && !lower.contains(".gif")
            && !lower.contains(".svg")
        {
            normalized.push_str("@360w_480h_1c.webp");
        }
        format!(
            "{}/img?url={}",
            self.base_url(),
            urlencoding::encode(&normalized)
        )
    }

    pub fn hls_url(&self, raw: &str) -> String {
        format!("{}/hls?url={}", self.base_url(), urlencoding::encode(raw))
    }

    pub fn media_url(&self, raw: &str) -> String {
        format!(
            "{}/media?url={}",
            self.base_url(),
            urlencoding::encode(raw)
        )
    }

    pub fn local_file_url(&self, kind: &str, rel_path: &str) -> String {
        if rel_path.is_empty() {
            return String::new();
        }
        format!(
            "{}/local-file?kind={}&path={}",
            self.base_url(),
            urlencoding::encode(kind),
            urlencoding::encode(rel_path)
        )
    }

    pub async fn register_mpd(&self, id: String, xml: String) -> String {
        let mut map = self.mpds.write().await;
        if map.len() > 48 {
            map.clear();
        }
        map.insert(id.clone(), xml);
        format!("{}/mpd/{}.mpd", self.base_url(), id)
    }

    pub async fn register_failover(&self, primary_url: &str, backups: Vec<String>) {
        if primary_url.is_empty() || backups.is_empty() {
            return;
        }
        let mut map = self.failover_urls.write().await;
        if map.len() > 160 {
            map.clear();
        }
        map.insert(primary_url.to_string(), backups);
    }
}

#[derive(Deserialize)]
struct UrlQuery {
    url: String,
}

#[derive(Deserialize)]
struct LocalFileQuery {
    kind: String,
    path: String,
}

fn guess_mime(path: &std::path::Path) -> &'static str {
    match path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .as_deref()
    {
        Some("mp4") => "video/mp4",
        Some("m4s") => "video/iso.segment",
        Some("m4a") => "audio/mp4",
        Some("webm") => "video/webm",
        Some("jpg") | Some("jpeg") => "image/jpeg",
        Some("png") => "image/png",
        Some("webp") => "image/webp",
        Some("gif") => "image/gif",
        Some("json") => "application/json; charset=utf-8",
        Some("srt") | Some("vtt") => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

async fn serve_local_file(
    headers: HeaderMap,
    Query(q): Query<LocalFileQuery>,
) -> Response {
    let base_root = dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("BiliKino");
    let sub = match q.kind.as_str() {
        "cache" => "offline_cache",
        "note" => "notes_img",
        _ => {
            return cors_headers(Response::builder())
                .status(StatusCode::BAD_REQUEST)
                .body(Body::empty())
                .unwrap();
        }
    };
    let allowed_root = base_root.join(sub);
    let Ok(canon_root) = std::fs::canonicalize(&allowed_root) else {
        return cors_headers(Response::builder())
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap();
    };
    let clean_rel = q.path.trim_start_matches(['/', '\\']);
    let candidate = allowed_root.join(clean_rel);
    let Ok(canon_target) = std::fs::canonicalize(&candidate) else {
        return cors_headers(Response::builder())
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap();
    };
    if !canon_target.starts_with(&canon_root) || !canon_target.is_file() {
        return cors_headers(Response::builder())
            .status(StatusCode::FORBIDDEN)
            .body(Body::empty())
            .unwrap();
    }
    let Ok(mut file) = tokio::fs::File::open(&canon_target).await else {
        return cors_headers(Response::builder())
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap();
    };
    let Ok(meta) = file.metadata().await else {
        return cors_headers(Response::builder())
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .body(Body::empty())
            .unwrap();
    };
    let total_len = meta.len();
    let mime = guess_mime(&canon_target);

    let (start, end, partial) = if let Some(range_val) = headers
        .get(header::RANGE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.strip_prefix("bytes="))
    {
        let first_range = range_val.split(',').next().unwrap_or(range_val).trim();
        let mut parts = first_range.splitn(2, '-');
        let start_str = parts.next().unwrap_or("").trim();
        let end_str = parts.next().unwrap_or("").trim();
        let (s, e) = if start_str.is_empty() {
            // Suffix range: bytes=-500 -> last 500 bytes
            let suffix = end_str.parse::<u64>().unwrap_or(0);
            if suffix == 0 || total_len == 0 {
                (total_len, total_len)
            } else {
                (
                    total_len.saturating_sub(suffix),
                    total_len.saturating_sub(1),
                )
            }
        } else {
            let s = start_str.parse::<u64>().unwrap_or(0);
            let e = if end_str.is_empty() {
                total_len.saturating_sub(1)
            } else {
                end_str
                    .parse::<u64>()
                    .unwrap_or_else(|_| total_len.saturating_sub(1))
                    .min(total_len.saturating_sub(1))
            };
            (s, e)
        };
        if s >= total_len || s > e {
            return cors_headers(Response::builder())
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{}", total_len))
                .body(Body::empty())
                .unwrap();
        }
        (s, e, true)
    } else {
        (0, total_len.saturating_sub(1), false)
    };

    if start > 0 && file.seek(std::io::SeekFrom::Start(start)).await.is_err() {
        return cors_headers(Response::builder())
            .status(StatusCode::INTERNAL_SERVER_ERROR)
            .body(Body::empty())
            .unwrap();
    }

    let remaining = if total_len == 0 {
        0
    } else {
        end.saturating_sub(start) + 1
    };

    let chunk_stream = stream::try_unfold((file, remaining), |(mut f, rem)| async move {
        if rem == 0 {
            return Ok::<Option<(Bytes, (tokio::fs::File, u64))>, std::io::Error>(None);
        }
        let to_read = (rem as usize).min(65536);
        let mut buf = vec![0u8; to_read];
        let n = f.read(&mut buf).await?;
        if n == 0 {
            return Ok(None);
        }
        buf.truncate(n);
        Ok(Some((Bytes::from(buf), (f, rem.saturating_sub(n as u64)))))
    });

    let mut builder = cors_headers(Response::builder())
        .status(if partial {
            StatusCode::PARTIAL_CONTENT
        } else {
            StatusCode::OK
        })
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCEPT_RANGES, "bytes")
        .header(header::CONTENT_LENGTH, remaining.to_string())
        .header(header::CACHE_CONTROL, "public, max-age=3600");
    if partial {
        builder = builder.header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{}", start, end, total_len),
        );
    }
    builder.body(Body::from_stream(chunk_stream)).unwrap()
}

fn cors_headers(builder: http::response::Builder) -> http::response::Builder {
    builder
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::ACCESS_CONTROL_ALLOW_METHODS, "GET, HEAD, OPTIONS")
        .header(header::ACCESS_CONTROL_ALLOW_HEADERS, "Range, Content-Type")
        .header(
            header::ACCESS_CONTROL_EXPOSE_HEADERS,
            "Content-Length, Content-Range, Accept-Ranges",
        )
}

async fn proxy_img(
    State(state): State<ProxyState>,
    Query(q): Query<UrlQuery>,
) -> Response {
    let url = q.url;
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::empty())
            .unwrap();
    }

    // 0ms In-Memory LRU Cache Hit!
    if let Some((cached_bytes, ct)) = state.img_cache.read().await.get(&url) {
        return cors_headers(Response::builder())
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, ct)
            .header(header::CACHE_CONTROL, "public, max-age=86400")
            .header("X-BiliKino-Cache", "HIT")
            .body(Body::from(cached_bytes))
            .unwrap();
    }

    let res = state
        .http
        .get(&url)
        .header(header::USER_AGENT, DESKTOP_UA)
        .header(header::REFERER, "https://www.bilibili.com/")
        .send()
        .await;

    match res {
        Ok(upstream) => {
            let status = StatusCode::from_u16(upstream.status().as_u16())
                .unwrap_or(StatusCode::OK);
            let ct = upstream
                .headers()
                .get(header::CONTENT_TYPE)
                .cloned()
                .unwrap_or_else(|| HeaderValue::from_static("image/jpeg"));
            if status == StatusCode::OK {
                if let Ok(bytes) = upstream.bytes().await {
                    if bytes.len() <= IMG_CACHE_MAX_SINGLE {
                        state
                            .img_cache
                            .write()
                            .await
                            .insert(url, bytes.clone(), ct.clone());
                    }
                    return cors_headers(Response::builder())
                        .status(StatusCode::OK)
                        .header(header::CONTENT_TYPE, ct)
                        .header(header::CACHE_CONTROL, "public, max-age=86400")
                        .header("X-BiliKino-Cache", "MISS")
                        .body(Body::from(bytes))
                        .unwrap();
                }
            }
            Response::builder()
                .status(StatusCode::BAD_GATEWAY)
                .body(Body::empty())
                .unwrap()
        }
        Err(_) => Response::builder()
            .status(StatusCode::BAD_GATEWAY)
            .body(Body::empty())
            .unwrap(),
    }
}

async fn proxy_media(
    State(state): State<ProxyState>,
    headers: HeaderMap,
    Query(q): Query<UrlQuery>,
) -> Response {
    let primary_url = q.url;
    if !(primary_url.starts_with("https://") || primary_url.starts_with("http://")) {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::empty())
            .unwrap();
    }

    // Build candidate CDN list: primary first, followed by registered non-PCDN mirrors
    let mut candidates = vec![primary_url.clone()];
    if let Some(backups) = state.failover_urls.read().await.get(&primary_url) {
        for b in backups {
            if !b.is_empty() && !candidates.iter().any(|x| x == b) {
                candidates.push(b.clone());
            }
        }
    }

    let range_hdr = headers.get(header::RANGE).cloned();
    for (idx, candidate_url) in candidates.iter().enumerate() {
        let mut req = state
            .http
            .get(candidate_url)
            .header(header::USER_AGENT, DESKTOP_UA)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::ORIGIN, "https://www.bilibili.com");

        if let Some(ref range) = range_hdr {
            req = req.header(header::RANGE, range.clone());
        }

        // Fast 5.5s response-header timeout when backup CDN mirrors exist
        let timeout_secs = if idx + 1 < candidates.len() { 5 } else { 15 };
        let res = tokio::time::timeout(
            std::time::Duration::from_secs(timeout_secs),
            req.send(),
        )
        .await;

        if let Ok(Ok(upstream)) = res {
            let status_code = upstream.status().as_u16();
            if status_code < 400 || idx + 1 >= candidates.len() {
                let status = StatusCode::from_u16(status_code).unwrap_or(StatusCode::OK);
                let mut builder = cors_headers(Response::builder()).status(status);
                for key in [
                    header::CONTENT_TYPE,
                    header::CONTENT_LENGTH,
                    header::CONTENT_RANGE,
                    header::ACCEPT_RANGES,
                ] {
                    if let Some(val) = upstream.headers().get(&key) {
                        builder = builder.header(key, val.clone());
                    }
                }
                if upstream.headers().get(header::ACCEPT_RANGES).is_none() {
                    builder = builder.header(header::ACCEPT_RANGES, "bytes");
                }
                if idx > 0 {
                    builder = builder.header("X-BiliKino-Failover", "1");
                }
                let stream = upstream.bytes_stream().map_err(std::io::Error::other);
                return builder.body(Body::from_stream(stream)).unwrap();
            }
        }
    }

    Response::builder()
        .status(StatusCode::BAD_GATEWAY)
        .body(Body::empty())
        .unwrap()
}

async fn serve_mpd(
    State(state): State<ProxyState>,
    Path(name): Path<String>,
) -> Response {
    let key = name.trim_end_matches(".mpd");
    let map = state.mpds.read().await;
    if let Some(xml) = map.get(key) {
        cors_headers(Response::builder())
            .status(StatusCode::OK)
            .header(header::CONTENT_TYPE, "application/dash+xml; charset=utf-8")
            .header(header::CACHE_CONTROL, "no-store")
            .body(Body::from(xml.clone()))
            .unwrap()
    } else {
        Response::builder()
            .status(StatusCode::NOT_FOUND)
            .body(Body::empty())
            .unwrap()
    }
}

async fn proxy_hls(
    State(state): State<ProxyState>,
    Query(q): Query<UrlQuery>,
) -> Response {
    let url = q.url;
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Response::builder()
            .status(StatusCode::BAD_REQUEST)
            .body(Body::empty())
            .unwrap();
    }
    let res = state
        .http
        .get(&url)
        .header(header::USER_AGENT, DESKTOP_UA)
        .header(header::REFERER, "https://live.bilibili.com/")
        .header(header::ORIGIN, "https://live.bilibili.com")
        .send()
        .await;

    let Ok(upstream) = res else {
        return cors_headers(Response::builder())
            .status(StatusCode::BAD_GATEWAY)
            .body(Body::empty())
            .unwrap();
    };
    if !upstream.status().is_success() {
        return cors_headers(Response::builder())
            .status(upstream.status())
            .body(Body::empty())
            .unwrap();
    }
    let Ok(text) = upstream.text().await else {
        return cors_headers(Response::builder())
            .status(StatusCode::BAD_GATEWAY)
            .body(Body::empty())
            .unwrap();
    };

    let base_dir = url
        .split('?')
        .next()
        .and_then(|s| s.rsplit_once('/').map(|(d, _)| format!("{}/", d)))
        .unwrap_or_default();
    let origin = url
        .split("://")
        .nth(1)
        .and_then(|rest| rest.split('/').next())
        .map(|host| {
            let scheme = if url.starts_with("https://") { "https" } else { "http" };
            format!("{}://{}", scheme, host)
        })
        .unwrap_or_default();

    let resolve_abs = |raw: &str| -> String {
        if raw.starts_with("http://") || raw.starts_with("https://") {
            raw.to_string()
        } else if raw.starts_with("//") {
            format!("https:{}", raw)
        } else if raw.starts_with('/') {
            format!("{}{}", origin, raw)
        } else {
            format!("{}{}", base_dir, raw)
        }
    };

    let mut rewritten = String::with_capacity(text.len() * 2);
    for line in text.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            rewritten.push('\n');
        } else if trimmed.starts_with("#EXT-X-MAP:") {
            if let Some(start) = trimmed.find("URI=\"") {
                let after = &trimmed[start + 5..];
                if let Some(end) = after.find('"') {
                    let uri = &after[..end];
                    let abs = resolve_abs(uri);
                    let proxied = state.media_url(&abs);
                    rewritten.push_str(&trimmed[..start + 5]);
                    rewritten.push_str(&proxied);
                    rewritten.push_str(&after[end..]);
                    rewritten.push('\n');
                    continue;
                }
            }
            rewritten.push_str(trimmed);
            rewritten.push('\n');
        } else if trimmed.starts_with('#') {
            rewritten.push_str(trimmed);
            rewritten.push('\n');
        } else {
            let abs = resolve_abs(trimmed);
            if abs.contains(".m3u8") {
                rewritten.push_str(&state.hls_url(&abs));
            } else {
                rewritten.push_str(&state.media_url(&abs));
            }
            rewritten.push('\n');
        }
    }

    cors_headers(Response::builder())
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/vnd.apple.mpegurl; charset=utf-8")
        .header(header::CACHE_CONTROL, "no-store")
        .body(Body::from(rewritten))
        .unwrap()
}

async fn cors_preflight() -> Response {
    cors_headers(Response::builder())
        .status(StatusCode::NO_CONTENT)
        .body(Body::empty())
        .unwrap()
}

pub async fn start_proxy_server() -> ProxyState {
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind local media proxy");
    let port = listener.local_addr().unwrap().port();
    let http = reqwest::Client::builder()
        .pool_max_idle_per_host(16)
        .build()
        .expect("reqwest proxy client");

    let state = ProxyState {
        http,
        mpds: Arc::new(RwLock::new(HashMap::new())),
        failover_urls: Arc::new(RwLock::new(HashMap::new())),
        img_cache: Arc::new(RwLock::new(ImgCache::default())),
        port,
    };

    let app = Router::new()
        .route("/img", get(proxy_img).options(cors_preflight))
        .route("/media", get(proxy_media).options(cors_preflight))
        .route("/hls", get(proxy_hls).options(cors_preflight))
        .route("/mpd/{name}", get(serve_mpd).options(cors_preflight))
        .route("/local-file", get(serve_local_file).options(cors_preflight))
        .with_state(state.clone());

    tokio::spawn(async move {
        let _ = axum::serve(listener, app).await;
    });

    state
}
