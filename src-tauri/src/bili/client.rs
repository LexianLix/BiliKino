use crate::bili::store::{
    EpisodeResume, LocalHistoryItem, PublicAccountInfo, StateStore, UserPreferences, VideoBookmark,
    WindowBounds,
};
use crate::bili::wbi::{extract_key_from_url, sign_wbi_params};
use crate::proxy::ProxyState;
use flate2::read::{DeflateDecoder, GzDecoder, ZlibDecoder};
use quick_xml::events::Event;
use quick_xml::Reader;
use qrcode::render::svg;
use qrcode::QrCode;
use reqwest::header;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::io::Read;
use std::sync::Arc;
use std::time::{Instant, SystemTime, UNIX_EPOCH};
use futures_util::StreamExt;
use tauri::{AppHandle, Emitter};
use tokio::io::AsyncWriteExt;
use tokio::sync::Mutex;

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoCard {
    pub bvid: String,
    pub aid: u64,
    pub cid: u64,
    pub title: String,
    pub cover: String,
    pub owner_name: String,
    pub owner_mid: u64,
    pub owner_face: String,
    pub views: u64,
    pub danmaku: u64,
    pub duration: u64,
    pub pubdate: u64,
    pub badge: String,
    #[serde(default)]
    pub likes: u64,
    #[serde(default)]
    pub is_charging_arc: bool,
    #[serde(default)]
    pub invalid: bool,
    #[serde(default)]
    pub snapshot_restored: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoPagePart {
    pub cid: u64,
    pub page: u64,
    pub title: String,
    pub duration: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UgcSeason {
    pub title: String,
    pub episodes: Vec<VideoCard>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoDetail {
    pub bvid: String,
    pub aid: u64,
    pub cid: u64,
    pub title: String,
    pub desc: String,
    pub cover: String,
    pub owner_name: String,
    pub owner_mid: u64,
    pub owner_face: String,
    pub views: u64,
    pub danmaku: u64,
    pub likes: u64,
    pub coins: u64,
    pub favorites: u64,
    pub duration: u64,
    pub pubdate: u64,
    pub pages: Vec<VideoPagePart>,
    pub related: Vec<VideoCard>,
    pub tags: Vec<String>,
    pub ugc_season: Option<UgcSeason>,
    #[serde(default)]
    pub following: bool,
    #[serde(default)]
    pub liked: bool,
    #[serde(default)]
    pub coined: bool,
    #[serde(default)]
    pub favorited: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BangumiTimelineItem {
    pub season_id: u64,
    pub ep_id: u64,
    pub title: String,
    pub cover: String,
    pub pub_index: String,
    pub pub_time: String,
    pub published: bool,
    pub follows: String,
    pub badge: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BangumiDay {
    pub date: String,
    pub day_of_week: u8,
    pub is_today: bool,
    pub episodes: Vec<BangumiTimelineItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BangumiEpisode {
    pub ep_id: u64,
    pub aid: u64,
    pub cid: u64,
    pub bvid: String,
    pub title: String,
    pub long_title: String,
    pub cover: String,
    pub badge: String,
    pub duration: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BangumiDetail {
    pub season_id: u64,
    pub title: String,
    pub evaluate: String,
    pub cover: String,
    pub rating: f64,
    pub total_text: String,
    pub is_followed: bool,
    pub episodes: Vec<BangumiEpisode>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryPage {
    pub items: Vec<LocalHistoryItem>,
    pub max_oid: u64,
    pub view_at: u64,
    pub has_more: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRoom {
    pub room_id: u64,
    pub uid: u64,
    pub uname: String,
    pub face: String,
    pub title: String,
    pub cover: String,
    pub area_name: String,
    pub online: u64,
    pub is_following: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveBundle {
    pub following: Vec<LiveRoom>,
    pub popular: Vec<LiveRoom>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QualityOption {
    pub qn: u64,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlayInfo {
    pub bvid: String,
    pub cid: u64,
    pub current_qn: u64,
    pub codec: String,
    #[serde(default)]
    pub cdn_host: String,
    pub mpd_url: Option<String>,
    pub mp4_url: Option<String>,
    pub audio_url: Option<String>,
    pub qualities: Vec<QualityOption>,
    pub duration_sec: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BiliAiOutlinePoint {
    pub content: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BiliAiOutlineItem {
    pub title: String,
    pub timestamp: u64,
    pub points: Vec<BiliAiOutlinePoint>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BiliAiSummary {
    pub summary: String,
    pub outline: Vec<BiliAiOutlineItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpCollection {
    pub id: u64,
    pub kind: String,
    pub title: String,
    pub cover: String,
    pub total: u64,
    pub videos: Vec<VideoCard>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveRoomDetail {
    pub room_id: u64,
    pub uid: u64,
    pub title: String,
    pub description: String,
    pub tags: String,
    pub area_name: String,
    pub attention: u64,
    pub online: u64,
    pub live_time: String,
    #[serde(default)]
    pub is_following: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoshotData {
    pub images: Vec<String>,
    pub img_x_len: u32,
    pub img_y_len: u32,
    pub img_x_size: u32,
    pub img_y_size: u32,
    pub index: Vec<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FavFolder {
    pub id: u64,
    pub title: String,
    pub media_count: u64,
    pub fav_state: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpProfile {
    pub mid: u64,
    pub name: String,
    pub face: String,
    pub sign: String,
    pub followers: u64,
    pub following: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpSpaceBundle {
    pub profile: UpProfile,
    pub videos: Vec<VideoCard>,
    pub total: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpSearchItem {
    pub mid: u64,
    pub uname: String,
    pub face: String,
    pub sign: String,
    pub fans: u64,
    pub videos: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DanmakuItem {
    pub time: f64,
    pub mode: u8, // 1..3 scroll, 4 bottom, 5 top
    pub font_size: u8,
    pub color: String,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommentItem {
    pub rpid: u64,
    pub mid: u64,
    pub uname: String,
    pub avatar: String,
    pub message: String,
    pub likes: u64,
    pub ctime: u64,
    pub replies_count: u64,
    pub sub_replies: Vec<CommentItem>,
    pub emotes: HashMap<String, String>,
    pub pictures: Vec<String>,
    pub is_up_owner: bool,
    pub up_liked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HotSearchItem {
    pub keyword: String,
    pub show_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FollowingTag {
    pub tagid: i64,
    pub name: String,
    pub count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DynamicRichNode {
    pub kind: String, // "text" | "emoji" | "web" | "bv" | "at" | "topic" | "view_picture" | "goods" | "lottery"
    pub text: String,
    #[serde(default)]
    pub jump_url: String,
    #[serde(default)]
    pub icon_url: String,
    #[serde(default)]
    pub rid: String,
    #[serde(default)]
    pub pics: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DynamicExtraCard {
    pub kind: String, // "common" | "reserve" | "vote" | "ugc" | "goods" | "music" | "medialist" | "courses" | "blocked" | "article"
    pub title: String,
    pub desc: String,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub jump_url: String,
    #[serde(default)]
    pub bvid: String,
    #[serde(default)]
    pub badge: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DynamicPost {
    pub id_str: String,
    pub kind: String, // "video" | "draw" | "word" | "forward" | "pgc" | "live" | "article"
    pub author_mid: u64,
    pub author_name: String,
    pub author_face: String,
    pub pub_time: String,
    pub pub_action: String,
    pub text: String,
    pub emotes: HashMap<String, String>,
    #[serde(default)]
    pub rich_nodes: Vec<DynamicRichNode>,
    pub images: Vec<String>,
    pub video: Option<VideoCard>,
    pub bangumi_season_id: u64,
    pub bangumi_ep_id: u64,
    pub live_room: Option<LiveRoom>,
    pub origin: Option<Box<DynamicPost>>,
    pub like_count: u64,
    pub comment_count: u64,
    pub forward_count: u64,
    pub liked: bool,
    pub comment_id_str: String,
    pub comment_type: u32,
    pub extra_title: String,
    pub extra_desc: String,
    #[serde(default)]
    pub extra_cards: Vec<DynamicExtraCard>,
    #[serde(default)]
    pub opus_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiveLineOption {
    pub name: String,
    pub stream_url: String,
    pub protocol: String, // "hls" | "flv"
    pub host: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LivePlayInfo {
    pub room_id: u64,
    pub stream_url: String,
    pub current_qn: u64,
    pub qualities: Vec<QualityOption>,
    #[serde(default)]
    pub lines: Vec<LiveLineOption>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResolvedInput {
    pub kind: String, // "video" | "bangumi" | "live" | "search"
    pub bvid: String,
    pub season_id: u64,
    pub ep_id: u64,
    pub room_id: u64,
    pub keyword: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessageNotice {
    pub id: u64,
    pub uname: String,
    pub avatar: String,
    pub text: String,
    pub source_title: String,
    pub bvid: String,
    pub uri: String,
    pub time: u64,
    pub kind: String, // "reply" | "like"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessagesBundle {
    pub unread_reply: u64,
    pub unread_like: u64,
    pub unread_at: u64,
    pub replies: Vec<MessageNotice>,
    pub likes: Vec<MessageNotice>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadProgressEvent {
    pub task_id: String,
    pub title: String,
    pub kind: String, // "mp4" | "m4a"
    pub downloaded: u64,
    pub total: u64,
    pub speed_bps: u64,
    pub status: String, // "downloading" | "done" | "error"
    pub file_path: String,
    pub error: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserProfile {
    pub logged_in: bool,
    pub mid: u64,
    pub uname: String,
    pub face: String,
    pub vip_label: String,
    pub coins: f64,
    pub level: u8,
    pub sign: String,
    pub following_count: u64,
    pub follower_count: u64,
    pub dynamic_count: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QrSession {
    pub qrcode_key: String,
    pub url: String,
    pub svg: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QrPollStatus {
    pub code: i64, // 0=ok, 86101=waiting, 86090=scanned, 86038=expired
    pub message: String,
    pub profile: Option<UserProfile>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SponsorSegment {
    pub start: f64,
    pub end: f64,
    pub category: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LibraryBundle {
    pub history: Vec<LocalHistoryItem>,
    pub watch_later: Vec<LocalHistoryItem>,
    pub favorites: Vec<VideoCard>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubtitleCue {
    pub from: f64,
    pub to: f64,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubtitleTrack {
    pub id: String,
    pub lan: String,
    pub lan_doc: String,
    pub url: String,
    pub is_ai: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubtitleBundle {
    pub tracks: Vec<SubtitleTrack>,
    pub active_id: String,
    pub cues: Vec<SubtitleCue>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AiChapter {
    pub time: f64,
    pub label: String,
    pub summary: String,
}

struct WbiKeys {
    img_key: String,
    sub_key: String,
    fetched_at: u64,
}

pub struct BiliClient {
    pub(crate) http: reqwest::Client,
    raw_http: reqwest::Client,
    pub proxy: ProxyState,
    pub store: Arc<Mutex<StateStore>>,
    wbi: Arc<Mutex<Option<WbiKeys>>>,
}

impl BiliClient {
    pub fn new(proxy: ProxyState) -> Self {
        let http = reqwest::Client::builder()
            .user_agent(UA)
            .timeout(std::time::Duration::from_secs(18))
            .build()
            .expect("bili http client");
        let raw_http = reqwest::Client::builder()
            .user_agent(UA)
            .no_deflate()
            .no_gzip()
            .no_brotli()
            .timeout(std::time::Duration::from_secs(15))
            .build()
            .expect("bili raw http client");
        Self {
            http,
            raw_http,
            proxy,
            store: Arc::new(Mutex::new(StateStore::load())),
            wbi: Arc::new(Mutex::new(None)),
        }
    }

    async fn ensure_buvid(&self) {
        let needs = {
            let s = self.store.lock().await;
            !s.state.cookies.contains_key("buvid3")
        };
        if !needs {
            return;
        }
        if let Ok(resp) = self
            .http
            .get("https://api.bilibili.com/x/frontend/finger/spi")
            .header(header::REFERER, "https://www.bilibili.com/")
            .send()
            .await
        {
            if let Ok(json) = resp.json::<Value>().await {
                let b3 = json["data"]["b_3"].as_str().unwrap_or("");
                let b4 = json["data"]["b_4"].as_str().unwrap_or("");
                if !b3.is_empty() {
                    let mut s = self.store.lock().await;
                    s.state.cookies.insert("buvid3".into(), b3.into());
                    if !b4.is_empty() {
                        s.state.cookies.insert("buvid4".into(), b4.into());
                    }
                    s.save();
                }
            }
        }
    }

    pub(crate) async fn cookie_str(&self) -> String {
        self.ensure_buvid().await;
        self.store.lock().await.cookie_header()
    }

    pub(crate) async fn get_json(&self, url: &str) -> Result<Value, String> {
        let cookie = self.cookie_str().await;
        let mut req = self
            .http
            .get(url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::ORIGIN, "https://www.bilibili.com");
        if !cookie.is_empty() {
            req = req.header(header::COOKIE, cookie);
        }
        let resp = req.send().await.map_err(|e| format!("网络请求失败: {}", e))?;
        resp.json::<Value>()
            .await
            .map_err(|e| format!("解析响应失败: {}", e))
    }

    pub(crate) async fn post_form(&self, url: &str, params: &[(&str, String)]) -> Result<Value, String> {
        let cookie = self.cookie_str().await;
        let mut req = self
            .http
            .post(url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .header(header::ORIGIN, "https://www.bilibili.com")
            .form(params);
        if !cookie.is_empty() {
            req = req.header(header::COOKIE, cookie);
        }
        let resp = req.send().await.map_err(|e| format!("请求失败: {}", e))?;
        resp.json::<Value>()
            .await
            .map_err(|e| format!("解析失败: {}", e))
    }

    async fn get_wbi_keys(&self) -> Result<(String, String), String> {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        {
            let guard = self.wbi.lock().await;
            if let Some(ref k) = *guard {
                if now.saturating_sub(k.fetched_at) < 18000 {
                    return Ok((k.img_key.clone(), k.sub_key.clone()));
                }
            }
        }
        let nav = self
            .get_json("https://api.bilibili.com/x/web-interface/nav")
            .await?;
        let img_url = nav["data"]["wbi_img"]["img_url"]
            .as_str()
            .ok_or_else(|| "无法获取 WBI img_key".to_string())?;
        let sub_url = nav["data"]["wbi_img"]["sub_url"]
            .as_str()
            .ok_or_else(|| "无法获取 WBI sub_key".to_string())?;
        let img_key = extract_key_from_url(img_url);
        let sub_key = extract_key_from_url(sub_url);
        let mut guard = self.wbi.lock().await;
        *guard = Some(WbiKeys {
            img_key: img_key.clone(),
            sub_key: sub_key.clone(),
            fetched_at: now,
        });
        Ok((img_key, sub_key))
    }

    pub(crate) async fn get_wbi_json(
        &self,
        endpoint: &str,
        params: Vec<(String, String)>,
    ) -> Result<Value, String> {
        let (img, sub) = self.get_wbi_keys().await?;
        let qs = sign_wbi_params(params, &img, &sub);
        let url = format!("{}?{}", endpoint, qs);
        self.get_json(&url).await
    }

    fn strip_html_tags(s: &str) -> String {
        let mut out = String::with_capacity(s.len());
        let mut in_tag = false;
        for ch in s.chars() {
            match ch {
                '<' => in_tag = true,
                '>' => in_tag = false,
                _ if !in_tag => out.push(ch),
                _ => {}
            }
        }
        out.replace("&amp;", "&")
            .replace("&quot;", "\"")
            .replace("&lt;", "<")
            .replace("&gt;", ">")
            .replace("&#39;", "'")
    }

    fn parse_duration_str(s: &str) -> u64 {
        let parts: Vec<u64> = s
            .split(':')
            .filter_map(|p| p.trim().parse::<u64>().ok())
            .collect();
        match parts.len() {
            2 => parts[0] * 60 + parts[1],
            3 => parts[0] * 3600 + parts[1] * 60 + parts[2],
            _ => 0,
        }
    }

    fn card_from_rcmd(&self, item: &Value) -> Option<VideoCard> {
        let bvid = item["bvid"].as_str()?.to_string();
        if bvid.is_empty() {
            return None;
        }
        let raw_badge = item["rcmd_reason"]["content"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let is_charging_arc = item["is_charging_arc"].as_bool() == Some(true)
            || item["rights"]["arc_pay"].as_i64() == Some(1)
            || item["business_info"]["is_ad"].as_bool() == Some(true)
            || raw_badge.contains("充电")
            || raw_badge.contains("付费");
        let badge = if raw_badge.is_empty() && is_charging_arc {
            "充电专属".to_string()
        } else {
            raw_badge
        };
        Some(VideoCard {
            bvid,
            aid: item["id"].as_u64().or_else(|| item["aid"].as_u64()).unwrap_or(0),
            cid: item["cid"].as_u64().unwrap_or(0),
            title: Self::strip_html_tags(item["title"].as_str().unwrap_or("")),
            cover: self.proxy.img_url(item["pic"].as_str().unwrap_or("")),
            owner_name: item["owner"]["name"].as_str().unwrap_or("").to_string(),
            owner_mid: item["owner"]["mid"].as_u64().unwrap_or(0),
            owner_face: self.proxy.img_url(item["owner"]["face"].as_str().unwrap_or("")),
            views: item["stat"]["view"].as_u64().unwrap_or(0),
            danmaku: item["stat"]["danmaku"].as_u64().unwrap_or(0),
            duration: item["duration"].as_u64().unwrap_or(0),
            pubdate: item["pubdate"].as_u64().unwrap_or(0),
            badge,
            likes: item["stat"]["like"].as_u64().unwrap_or(0),
            is_charging_arc,
            invalid: false,
            snapshot_restored: false,
        })
    }

    pub async fn fetch_recommend(&self, fresh_idx: u32) -> Result<Vec<VideoCard>, String> {
        let res = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd",
                vec![
                    ("ps".into(), "16".into()),
                    ("fresh_idx".into(), fresh_idx.to_string()),
                    ("fresh_idx_1h".into(), fresh_idx.to_string()),
                    ("feed_version".into(), "V8".into()),
                    ("fresh_type".into(), "4".into()),
                ],
            )
            .await;

        if let Ok(json) = res {
            if let Some(items) = json["data"]["item"].as_array() {
                let cards: Vec<VideoCard> =
                    items.iter().filter_map(|i| self.card_from_rcmd(i)).collect();
                if !cards.is_empty() {
                    return Ok(cards);
                }
            }
        }
        // Seamless fallback to popular feed so guest mode never shows an empty screen
        self.fetch_popular(fresh_idx.max(1)).await
    }

    pub async fn fetch_popular(&self, pn: u32) -> Result<Vec<VideoCard>, String> {
        let url = format!(
            "https://api.bilibili.com/x/web-interface/popular?ps=20&pn={}",
            pn.max(1)
        );
        let json = self.get_json(&url).await?;
        let items = json["data"]["list"]
            .as_array()
            .ok_or_else(|| "热门列表为空".to_string())?;
        Ok(items
            .iter()
            .filter_map(|i| self.card_from_rcmd(i))
            .collect())
    }

    pub async fn fetch_ranking(&self, rid: u32) -> Result<Vec<VideoCard>, String> {
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/ranking/v2",
                vec![("rid".into(), rid.to_string()), ("type".into(), "all".into())],
            )
            .await;
        if let Ok(v) = json {
            if let Some(list) = v["data"]["list"].as_array() {
                let cards: Vec<VideoCard> =
                    list.iter().filter_map(|i| self.card_from_rcmd(i)).collect();
                if !cards.is_empty() {
                    return Ok(cards);
                }
            }
        }
        self.fetch_popular(1).await
    }

    pub async fn fetch_bangumi(&self) -> Result<Vec<VideoCard>, String> {
        // Fetch anime & guochuang (rid=167 & rid=1) distinct curated stream with playable BV videos
        let (guochuang, anime) = tokio::join!(
            self.get_wbi_json(
                "https://api.bilibili.com/x/web-interface/ranking/v2",
                vec![("rid".into(), "168".into()), ("type".into(), "all".into())],
            ),
            self.get_wbi_json(
                "https://api.bilibili.com/x/web-interface/ranking/v2",
                vec![("rid".into(), "1".into()), ("type".into(), "all".into())],
            )
        );
        let mut cards = Vec::new();
        let mut seen = std::collections::HashSet::new();
        for (res, label) in [(guochuang, "国创精选"), (anime, "番剧动画")] {
            if let Ok(v) = res {
                if let Some(list) = v["data"]["list"].as_array() {
                    for i in list.iter().take(20) {
                        if let Some(mut c) = self.card_from_rcmd(i) {
                            if seen.insert(c.bvid.clone()) {
                                if c.badge.is_empty() {
                                    c.badge = label.to_string();
                                }
                                cards.push(c);
                            }
                        }
                    }
                }
            }
        }
        if !cards.is_empty() {
            return Ok(cards);
        }
        self.fetch_popular(1).await
    }

    fn normalize_local_cover(&self, url: &str) -> String {
        if let Some(pos) = url.find("/img?url=") {
            if url.starts_with("http://127.0.0.1:") {
                return format!("{}{}", self.proxy.base_url(), &url[pos..]);
            }
        }
        if (url.starts_with("http://") || url.starts_with("https://") || url.starts_with("//"))
            && !url.starts_with("http://127.0.0.1:")
        {
            return self.proxy.img_url(url);
        }
        url.to_string()
    }

    fn normalize_jump_url(raw: &str) -> String {
        let trimmed = raw.trim();
        if trimmed.is_empty() {
            return String::new();
        }
        if trimmed.starts_with("//") {
            format!("https:{}", trimmed)
        } else {
            trimmed.to_string()
        }
    }

    fn extract_bvid_from_str(s: &str) -> String {
        if let Some(pos) = s.find("BV1") {
            let candidate: String = s[pos..]
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric())
                .collect();
            if candidate.len() >= 10 {
                return candidate;
            }
        }
        String::new()
    }

    fn parse_dynamic_item(&self, item: &Value) -> Option<DynamicPost> {
        let id_str = item["id_str"].as_str().unwrap_or("").to_string();
        let dtype = item["type"].as_str().unwrap_or("");
        let author = &item["modules"]["module_author"];
        let dyn_mod = &item["modules"]["module_dynamic"];
        let stat = &item["modules"]["module_stat"];
        let basic = &item["basic"];

        let author_mid = author["mid"].as_u64().unwrap_or(0);
        let author_name = author["name"].as_str().unwrap_or("UP 主").to_string();
        let author_face = self.proxy.img_url(author["face"].as_str().unwrap_or(""));
        let pub_time = author["pub_time"].as_str().unwrap_or("").to_string();
        let pub_action = author["pub_action"].as_str().unwrap_or("").to_string();

        // Collect rich text, inline links, inline pictures & emotes from desc or major.opus.summary
        let mut text = dyn_mod["desc"]["text"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let mut emotes = HashMap::new();
        let mut rich_nodes: Vec<DynamicRichNode> = Vec::new();
        let mut images = Vec::new();
        let mut seen_imgs = std::collections::HashSet::new();

        let mut push_img = |raw: &str| {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                return;
            }
            if seen_imgs.insert(trimmed.to_string()) {
                images.push(self.proxy.dynamic_img_url(trimmed));
            }
        };

        let chosen_rich_arr = dyn_mod["desc"]["rich_text_nodes"]
            .as_array()
            .filter(|a| !a.is_empty())
            .or_else(|| {
                dyn_mod["major"]["opus"]["summary"]["rich_text_nodes"]
                    .as_array()
                    .filter(|a| !a.is_empty())
            });

        if let Some(arr) = chosen_rich_arr {
            for node in arr {
                let ntype = node["type"].as_str().unwrap_or("RICH_TEXT_NODE_TYPE_TEXT");
                let ntext = node["text"]
                    .as_str()
                    .or_else(|| node["orig_text"].as_str())
                    .unwrap_or("")
                    .to_string();
                let jump = Self::normalize_jump_url(node["jump_url"].as_str().unwrap_or(""));
                let rid = node["rid"].as_str().unwrap_or("").to_string();

                match ntype {
                    "RICH_TEXT_NODE_TYPE_EMOJI" => {
                        let k = node["emoji"]["text"].as_str().unwrap_or(&ntext);
                        let u = node["emoji"]["icon_url"].as_str().unwrap_or("");
                        let proxied = if !u.is_empty() {
                            self.proxy.dynamic_img_url(u)
                        } else {
                            String::new()
                        };
                        if !k.is_empty() && !proxied.is_empty() {
                            emotes.insert(k.to_string(), proxied.clone());
                        }
                        rich_nodes.push(DynamicRichNode {
                            kind: "emoji".into(),
                            text: k.to_string(),
                            jump_url: String::new(),
                            icon_url: proxied,
                            rid: String::new(),
                            pics: vec![],
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_VIEW_PICTURE" => {
                        let mut node_pics = Vec::new();
                        if let Some(pics) = node["pics"].as_array() {
                            for p in pics {
                                let src = p["src"]
                                    .as_str()
                                    .or_else(|| p["url"].as_str())
                                    .unwrap_or("");
                                if !src.is_empty() {
                                    let proxied = self.proxy.dynamic_img_url(src);
                                    node_pics.push(proxied);
                                    push_img(src);
                                }
                            }
                        }
                        rich_nodes.push(DynamicRichNode {
                            kind: "view_picture".into(),
                            text: if ntext.is_empty() { "查看图片".into() } else { ntext },
                            jump_url: jump,
                            icon_url: String::new(),
                            rid,
                            pics: node_pics,
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_WEB" => {
                        let bvid = Self::extract_bvid_from_str(&jump);
                        rich_nodes.push(DynamicRichNode {
                            kind: if !bvid.is_empty() { "bv".into() } else { "web".into() },
                            text: if ntext.is_empty() { jump.clone() } else { ntext },
                            jump_url: jump,
                            icon_url: String::new(),
                            rid: if !bvid.is_empty() { bvid } else { rid },
                            pics: vec![],
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_BV" | "RICH_TEXT_NODE_TYPE_AV" => {
                        let bvid = if rid.starts_with("BV") {
                            rid.clone()
                        } else {
                            Self::extract_bvid_from_str(&jump)
                        };
                        rich_nodes.push(DynamicRichNode {
                            kind: "bv".into(),
                            text: if ntext.is_empty() { bvid.clone() } else { ntext },
                            jump_url: jump,
                            icon_url: String::new(),
                            rid: bvid,
                            pics: vec![],
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_AT" => {
                        rich_nodes.push(DynamicRichNode {
                            kind: "at".into(),
                            text: ntext,
                            jump_url: jump,
                            icon_url: String::new(),
                            rid,
                            pics: vec![],
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_TOPIC" => {
                        rich_nodes.push(DynamicRichNode {
                            kind: "topic".into(),
                            text: ntext,
                            jump_url: jump,
                            icon_url: String::new(),
                            rid,
                            pics: vec![],
                        });
                    }
                    "RICH_TEXT_NODE_TYPE_GOODS" | "RICH_TEXT_NODE_TYPE_LOTTERY" | "RICH_TEXT_NODE_TYPE_VOTE" => {
                        let kind = if ntype == "RICH_TEXT_NODE_TYPE_GOODS" {
                            "goods"
                        } else {
                            "lottery"
                        };
                        rich_nodes.push(DynamicRichNode {
                            kind: kind.into(),
                            text: ntext,
                            jump_url: jump,
                            icon_url: String::new(),
                            rid,
                            pics: vec![],
                        });
                    }
                    _ => {
                        if !ntext.is_empty() {
                            rich_nodes.push(DynamicRichNode {
                                kind: "text".into(),
                                text: ntext,
                                jump_url: String::new(),
                                icon_url: String::new(),
                                rid: String::new(),
                                pics: vec![],
                            });
                        }
                    }
                }
            }
        }

        let opus_title = dyn_mod["major"]["opus"]["title"].as_str().unwrap_or("");
        let opus_summary = dyn_mod["major"]["opus"]["summary"]["text"]
            .as_str()
            .unwrap_or("");
        let opus_url = Self::normalize_jump_url(
            dyn_mod["major"]["opus"]["jump_url"].as_str().unwrap_or(""),
        );
        if text.is_empty() {
            if !opus_title.is_empty() && !opus_summary.is_empty() {
                text = format!("【{}】\n{}", opus_title, opus_summary);
            } else if !opus_title.is_empty() {
                text = opus_title.to_string();
            } else if !opus_summary.is_empty() {
                text = opus_summary.to_string();
            }
        }
        // Prepend opus title to rich_nodes when opus has a distinct title
        if !opus_title.is_empty() && !rich_nodes.is_empty() {
            rich_nodes.insert(
                0,
                DynamicRichNode {
                    kind: "text".into(),
                    text: format!("【{}】\n", opus_title),
                    jump_url: String::new(),
                    icon_url: String::new(),
                    rid: String::new(),
                    pics: vec![],
                },
            );
        }

        // Collect images from major.draw.items OR major.opus.pics (preserving full ratio & query params!)
        if let Some(arr) = dyn_mod["major"]["draw"]["items"].as_array() {
            for p in arr {
                if let Some(src) = p["src"].as_str().or_else(|| p["url"].as_str()) {
                    push_img(src);
                }
            }
        }
        if let Some(arr) = dyn_mod["major"]["opus"]["pics"].as_array() {
            for p in arr {
                if let Some(src) = p["url"].as_str().or_else(|| p["src"].as_str()) {
                    push_img(src);
                }
            }
        }

        let major = &dyn_mod["major"];
        let major_type = major["type"].as_str().unwrap_or("");
        let mut video: Option<VideoCard> = None;
        let mut bangumi_season_id = 0u64;
        let mut bangumi_ep_id = 0u64;
        let mut live_room: Option<LiveRoom> = None;
        let mut extra_cards: Vec<DynamicExtraCard> = Vec::new();

        if major_type == "MAJOR_TYPE_ARCHIVE" || dtype == "DYNAMIC_TYPE_AV" {
            let arc = &major["archive"];
            let bvid = arc["bvid"].as_str().unwrap_or("");
            if !bvid.is_empty() {
                video = Some(VideoCard {
                    bvid: bvid.to_string(),
                    aid: arc["aid"]
                        .as_str()
                        .and_then(|s| s.parse().ok())
                        .unwrap_or(0),
                    cid: 0,
                    title: Self::strip_html_tags(arc["title"].as_str().unwrap_or("")),
                    cover: self.proxy.img_url(arc["cover"].as_str().unwrap_or("")),
                    owner_name: author_name.clone(),
                    owner_mid: author_mid,
                    owner_face: author_face.clone(),
                    views: 0,
                    danmaku: 0,
                    duration: Self::parse_duration_str(
                        arc["duration_text"].as_str().unwrap_or(""),
                    ),
                    pubdate: author["pub_ts"].as_u64().unwrap_or(0),
                    badge: arc["stat"]["play"].as_str().unwrap_or("").to_string(),
                    likes: 0,
                    is_charging_arc: arc["badge"]["text"]
                        .as_str()
                        .map(|s| s.contains("充电"))
                        .unwrap_or(false),
                    invalid: false,
                    snapshot_restored: false,
                });
            }
        } else if major_type == "MAJOR_TYPE_UGC_SEASON" {
            let ugc = &major["ugc_season"];
            let jump = Self::normalize_jump_url(ugc["jump_url"].as_str().unwrap_or(""));
            let bvid = Self::extract_bvid_from_str(&jump);
            extra_cards.push(DynamicExtraCard {
                kind: "ugc".into(),
                title: ugc["title"].as_str().unwrap_or("合集更新").to_string(),
                desc: ugc["stat"]["play"].as_str().unwrap_or("视频合集").to_string(),
                cover: self.proxy.img_url(ugc["cover"].as_str().unwrap_or("")),
                jump_url: jump,
                bvid,
                badge: ugc["badge"]["text"].as_str().unwrap_or("合集").to_string(),
            });
        } else if major_type == "MAJOR_TYPE_PGC"
            || dtype == "DYNAMIC_TYPE_PGC"
            || dtype == "DYNAMIC_TYPE_PGC_UNION"
        {
            let pgc = &major["pgc"];
            bangumi_season_id = pgc["season_id"].as_u64().unwrap_or(0);
            bangumi_ep_id = pgc["epid"].as_u64().unwrap_or(0);
            let title = pgc["title"].as_str().unwrap_or("");
            let cover = pgc["cover"].as_str().unwrap_or("");
            if !title.is_empty() {
                video = Some(VideoCard {
                    bvid: String::new(),
                    aid: 0,
                    cid: 0,
                    title: title.to_string(),
                    cover: self.proxy.img_url(cover),
                    owner_name: author_name.clone(),
                    owner_mid: author_mid,
                    owner_face: author_face.clone(),
                    views: 0,
                    danmaku: 0,
                    duration: 0,
                    pubdate: author["pub_ts"].as_u64().unwrap_or(0),
                    badge: pgc["badge"]["text"]
                        .as_str()
                        .unwrap_or("番剧更新")
                        .to_string(),
                    likes: 0,
                    is_charging_arc: false,
                    invalid: false,
                    snapshot_restored: false,
                });
            }
        } else if major_type == "MAJOR_TYPE_LIVE_RCMD" || dtype == "DYNAMIC_TYPE_LIVE_RCMD" {
            if let Some(raw_json) = major["live_rcmd"]["content"].as_str() {
                if let Ok(parsed) = serde_json::from_str::<Value>(raw_json) {
                    let info = &parsed["live_play_info"];
                    let room_id = info["room_id"].as_u64().unwrap_or(0);
                    if room_id > 0 {
                        live_room = Some(LiveRoom {
                            room_id,
                            uid: author_mid,
                            uname: author_name.clone(),
                            face: author_face.clone(),
                            title: info["title"].as_str().unwrap_or("正在直播").to_string(),
                            cover: self.proxy.img_url(info["cover"].as_str().unwrap_or("")),
                            area_name: info["area_name"].as_str().unwrap_or("直播").to_string(),
                            online: info["online"].as_u64().unwrap_or(0),
                            is_following: true,
                        });
                    }
                }
            }
        } else if major_type == "MAJOR_TYPE_LIVE" {
            let lv = &major["live"];
            let room_id = lv["id"].as_u64().unwrap_or(0);
            if room_id > 0 {
                live_room = Some(LiveRoom {
                    room_id,
                    uid: author_mid,
                    uname: author_name.clone(),
                    face: author_face.clone(),
                    title: lv["title"].as_str().unwrap_or("直播").to_string(),
                    cover: self.proxy.img_url(lv["cover"].as_str().unwrap_or("")),
                    area_name: lv["desc_first"].as_str().unwrap_or("直播").to_string(),
                    online: 0,
                    is_following: true,
                });
            }
        } else if major_type == "MAJOR_TYPE_ARTICLE" {
            let art = &major["article"];
            let title = art["title"].as_str().unwrap_or("");
            let desc = art["desc"].as_str().unwrap_or("");
            let jump = Self::normalize_jump_url(art["jump_url"].as_str().unwrap_or(""));
            let mut first_cover = String::new();
            if let Some(covers) = art["covers"].as_array() {
                for c in covers {
                    if let Some(u) = c.as_str() {
                        if !u.is_empty() {
                            if first_cover.is_empty() {
                                first_cover = self.proxy.dynamic_img_url(u);
                            }
                            push_img(u);
                        }
                    }
                }
            }
            if !title.is_empty() {
                extra_cards.push(DynamicExtraCard {
                    kind: "article".into(),
                    title: title.to_string(),
                    desc: desc.to_string(),
                    cover: first_cover,
                    jump_url: jump,
                    bvid: String::new(),
                    badge: art["label"].as_str().unwrap_or("专栏").to_string(),
                });
            }
        } else if major_type == "MAJOR_TYPE_COMMON" {
            let cm = &major["common"];
            let title = cm["title"].as_str().unwrap_or("");
            let desc = cm["desc"].as_str().unwrap_or("");
            let jump = Self::normalize_jump_url(cm["jump_url"].as_str().unwrap_or(""));
            let cover = self.proxy.dynamic_img_url(cm["cover"].as_str().unwrap_or(""));
            if !title.is_empty() || !jump.is_empty() {
                extra_cards.push(DynamicExtraCard {
                    kind: "common".into(),
                    title: if title.is_empty() { "外部链接卡片".into() } else { title.to_string() },
                    desc: desc.to_string(),
                    cover,
                    jump_url: jump.clone(),
                    bvid: Self::extract_bvid_from_str(&jump),
                    badge: cm["badge"]["text"].as_str().unwrap_or("链接").to_string(),
                });
            }
        } else if major_type == "MAJOR_TYPE_MUSIC" {
            let mu = &major["music"];
            let title = mu["title"].as_str().unwrap_or("音频");
            extra_cards.push(DynamicExtraCard {
                kind: "music".into(),
                title: title.to_string(),
                desc: mu["label"].as_str().unwrap_or("B站音频").to_string(),
                cover: self.proxy.dynamic_img_url(mu["cover"].as_str().unwrap_or("")),
                jump_url: Self::normalize_jump_url(mu["jump_url"].as_str().unwrap_or("")),
                bvid: String::new(),
                badge: "音频".into(),
            });
        } else if major_type == "MAJOR_TYPE_MEDIALIST" {
            let ml = &major["medialist"];
            extra_cards.push(DynamicExtraCard {
                kind: "medialist".into(),
                title: ml["title"].as_str().unwrap_or("播单/合集").to_string(),
                desc: ml["sub_title"].as_str().unwrap_or("").to_string(),
                cover: self.proxy.dynamic_img_url(ml["cover"].as_str().unwrap_or("")),
                jump_url: Self::normalize_jump_url(ml["jump_url"].as_str().unwrap_or("")),
                bvid: String::new(),
                badge: ml["badge"]["text"].as_str().unwrap_or("播单").to_string(),
            });
        } else if major_type == "MAJOR_TYPE_COURSES" {
            let cs = &major["courses"];
            extra_cards.push(DynamicExtraCard {
                kind: "courses".into(),
                title: cs["title"].as_str().unwrap_or("课堂课程").to_string(),
                desc: cs["desc"]
                    .as_str()
                    .or_else(|| cs["sub_title"].as_str())
                    .unwrap_or("")
                    .to_string(),
                cover: self.proxy.dynamic_img_url(cs["cover"].as_str().unwrap_or("")),
                jump_url: Self::normalize_jump_url(cs["jump_url"].as_str().unwrap_or("")),
                bvid: String::new(),
                badge: cs["badge"]["text"].as_str().unwrap_or("课堂").to_string(),
            });
        } else if major_type == "MAJOR_TYPE_BLOCKED" {
            let blk = &major["blocked"];
            extra_cards.push(DynamicExtraCard {
                kind: "blocked".into(),
                title: blk["hint_message"]
                    .as_str()
                    .unwrap_or("充电专属 / 仅特定用户可见内容")
                    .to_string(),
                desc: blk["sub_title"].as_str().unwrap_or("点击前往 B 站网页端查看").to_string(),
                cover: String::new(),
                jump_url: Self::normalize_jump_url(blk["jump_url"].as_str().unwrap_or("")),
                bvid: String::new(),
                badge: "专属动态".into(),
            });
        }

        let origin = if dtype == "DYNAMIC_TYPE_FORWARD" && item["orig"].is_object() {
            self.parse_dynamic_item(&item["orig"]).map(Box::new)
        } else {
            None
        };

        let kind = if dtype == "DYNAMIC_TYPE_FORWARD" {
            "forward"
        } else if video.is_some() && bangumi_season_id > 0 {
            "pgc"
        } else if video.is_some() {
            "video"
        } else if live_room.is_some() {
            "live"
        } else if major_type == "MAJOR_TYPE_ARTICLE" {
            "article"
        } else if !images.is_empty() {
            "draw"
        } else {
            "word"
        }
        .to_string();

        let mut extra_title = String::new();
        let mut extra_desc = String::new();
        let additional = &dyn_mod["additional"];
        if let Some(res) = additional["reserve"].as_object() {
            extra_title = res
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let d1 = res
                .get("desc1")
                .and_then(|v| v.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let d2 = res
                .get("desc2")
                .and_then(|v| v.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            extra_desc = [d1, d2]
                .into_iter()
                .filter(|s| !s.is_empty())
                .collect::<Vec<_>>()
                .join(" · ");
            if !extra_title.is_empty() {
                extra_cards.push(DynamicExtraCard {
                    kind: "reserve".into(),
                    title: extra_title.clone(),
                    desc: extra_desc.clone(),
                    cover: String::new(),
                    jump_url: Self::normalize_jump_url(
                        res.get("jump_url").and_then(|v| v.as_str()).unwrap_or(""),
                    ),
                    bvid: String::new(),
                    badge: "预约".into(),
                });
            }
        } else if let Some(vote) = additional["vote"].as_object() {
            extra_title = vote
                .get("desc")
                .and_then(|v| v.as_str())
                .unwrap_or("投票互动")
                .to_string();
            let join = vote
                .get("join_num")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            extra_desc = format!("{} 人参与投票", join);
            extra_cards.push(DynamicExtraCard {
                kind: "vote".into(),
                title: extra_title.clone(),
                desc: extra_desc.clone(),
                cover: String::new(),
                jump_url: format!("https://t.bilibili.com/{}", id_str),
                bvid: String::new(),
                badge: "投票".into(),
            });
        } else if let Some(cm) = additional["common"].as_object() {
            let title = cm.get("title").and_then(|v| v.as_str()).unwrap_or("");
            let d1 = cm.get("desc1").and_then(|v| v.as_str()).unwrap_or("");
            let d2 = cm.get("desc2").and_then(|v| v.as_str()).unwrap_or("");
            let jump = Self::normalize_jump_url(
                cm.get("jump_url").and_then(|v| v.as_str()).unwrap_or(""),
            );
            let cover = self.proxy.dynamic_img_url(
                cm.get("cover").and_then(|v| v.as_str()).unwrap_or(""),
            );
            let badge = cm
                .get("head_text")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .unwrap_or("相关链接");
            if !title.is_empty() || !jump.is_empty() {
                extra_cards.push(DynamicExtraCard {
                    kind: "common".into(),
                    title: if title.is_empty() { "相关链接".into() } else { title.to_string() },
                    desc: [d1, d2]
                        .into_iter()
                        .filter(|s| !s.is_empty())
                        .collect::<Vec<_>>()
                        .join(" · "),
                    cover,
                    jump_url: jump.clone(),
                    bvid: Self::extract_bvid_from_str(&jump),
                    badge: badge.to_string(),
                });
            }
        } else if let Some(ugc) = additional["ugc"].as_object() {
            let title = ugc.get("title").and_then(|v| v.as_str()).unwrap_or("相关视频");
            let desc = ugc.get("desc_second").and_then(|v| v.as_str()).unwrap_or("");
            let jump = Self::normalize_jump_url(
                ugc.get("jump_url").and_then(|v| v.as_str()).unwrap_or(""),
            );
            let bvid = Self::extract_bvid_from_str(&jump);
            let cover = self.proxy.img_url(
                ugc.get("cover").and_then(|v| v.as_str()).unwrap_or(""),
            );
            extra_cards.push(DynamicExtraCard {
                kind: "ugc".into(),
                title: title.to_string(),
                desc: desc.to_string(),
                cover,
                jump_url: jump,
                bvid,
                badge: ugc
                    .get("duration")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .unwrap_or("关联视频")
                    .to_string(),
            });
        } else if let Some(goods) = additional["goods"].as_object() {
            if let Some(items) = goods.get("items").and_then(|v| v.as_array()) {
                for g in items.iter().take(2) {
                    let name = g["name"].as_str().unwrap_or("");
                    if name.is_empty() {
                        continue;
                    }
                    let price = g["price"].as_str().unwrap_or("");
                    let brief = g["brief"].as_str().unwrap_or("");
                    let jump = Self::normalize_jump_url(g["jump_url"].as_str().unwrap_or(""));
                    let cover = self.proxy.dynamic_img_url(g["cover"].as_str().unwrap_or(""));
                    extra_cards.push(DynamicExtraCard {
                        kind: "goods".into(),
                        title: name.to_string(),
                        desc: [price, brief]
                            .into_iter()
                            .filter(|s| !s.is_empty())
                            .collect::<Vec<_>>()
                            .join(" · "),
                        cover,
                        jump_url: jump,
                        bvid: String::new(),
                        badge: g["jump_desc"].as_str().unwrap_or("相关链接").to_string(),
                    });
                }
            }
        } else if let Some(upower) = additional["upower_lottery"].as_object() {
            let title = upower
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("充电互动抽奖");
            let desc = upower
                .get("desc")
                .and_then(|v| v.get("text"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            extra_cards.push(DynamicExtraCard {
                kind: "common".into(),
                title: title.to_string(),
                desc: desc.to_string(),
                cover: String::new(),
                jump_url: Self::normalize_jump_url(
                    upower.get("jump_url").and_then(|v| v.as_str()).unwrap_or(""),
                ),
                bvid: String::new(),
                badge: "充电活动".into(),
            });
        } else if let Some(m) = additional["match"].as_object() {
            let title = m
                .get("head_text")
                .and_then(|v| v.as_str())
                .unwrap_or("赛事卡片");
            extra_cards.push(DynamicExtraCard {
                kind: "common".into(),
                title: title.to_string(),
                desc: m
                    .get("match_info")
                    .and_then(|v| v.get("title"))
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                cover: String::new(),
                jump_url: Self::normalize_jump_url(
                    m.get("jump_url").and_then(|v| v.as_str()).unwrap_or(""),
                ),
                bvid: String::new(),
                badge: "赛事".into(),
            });
        }

        if text.is_empty()
            && rich_nodes.is_empty()
            && images.is_empty()
            && video.is_none()
            && live_room.is_none()
            && origin.is_none()
            && extra_title.is_empty()
            && extra_cards.is_empty()
        {
            return None;
        }

        Some(DynamicPost {
            id_str,
            kind,
            author_mid,
            author_name,
            author_face,
            pub_time,
            pub_action,
            text,
            emotes,
            rich_nodes,
            images,
            video,
            bangumi_season_id,
            bangumi_ep_id,
            live_room,
            origin,
            like_count: stat["like"]["count"].as_u64().unwrap_or(0),
            comment_count: stat["comment"]["count"].as_u64().unwrap_or(0),
            forward_count: stat["forward"]["count"].as_u64().unwrap_or(0),
            liked: stat["like"]["status"].as_bool().unwrap_or(false),
            comment_id_str: basic["comment_id_str"].as_str().unwrap_or("").to_string(),
            comment_type: basic["comment_type"].as_u64().unwrap_or(17) as u32,
            extra_title,
            extra_desc,
            extra_cards,
            opus_url,
        })
    }

    pub async fn fetch_dynamic_feed(
        &self,
        feed_type: &str,
        offset: Option<String>,
        host_mid: Option<u64>,
    ) -> Result<(Vec<DynamicPost>, String), String> {
        let mut url = if let Some(mid) = host_mid {
            format!(
                "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid={}&features=itemOpusStyle,listOnlyfans,opusBigCover",
                mid
            )
        } else {
            let logged_in = self.store.lock().await.is_logged_in();
            if !logged_in {
                return Err("NOT_LOGGED_IN".to_string());
            }
            let api_type = match feed_type {
                "video" => "video",
                "pgc" => "pgc",
                "article" => "article",
                _ => "all",
            };
            format!(
                "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type={}&features=itemOpusStyle,listOnlyfans,opusBigCover",
                api_type
            )
        };
        if let Some(ref off) = offset {
            if !off.is_empty() {
                url.push_str(&format!("&offset={}", urlencoding::encode(off)));
            }
        }
        let json = self.get_json(&url).await?;
        let next_offset = json["data"]["offset"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let mut posts = Vec::new();
        if let Some(items) = json["data"]["items"].as_array() {
            for item in items {
                if let Some(post) = self.parse_dynamic_item(item) {
                    if feed_type == "draw"
                        && post.kind != "draw"
                        && post.kind != "word"
                        && post.kind != "forward"
                        && post.kind != "article"
                    {
                        continue;
                    }
                    posts.push(post);
                }
            }
        }
        Ok((posts, next_offset))
    }

    pub async fn action_like_dynamic(&self, dyn_id: &str, like: bool) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let cookie = self.cookie_str().await;
        let url = format!(
            "https://api.bilibili.com/x/dynamic/feed/dyn/thumb?csrf={}",
            urlencoding::encode(&csrf)
        );
        let body = serde_json::json!({
            "dyn_id_str": dyn_id,
            "up": if like { 1 } else { 2 },
        });
        let resp = self
            .http
            .post(&url)
            .header(header::REFERER, "https://t.bilibili.com/")
            .header(header::COOKIE, cookie)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("动态点赞失败: {}", e))?;
        let json: Value = resp.json().await.map_err(|e| format!("解析失败: {}", e))?;
        if json["code"].as_i64() == Some(0) {
            Ok(if like { "已点赞动态".into() } else { "已取消点赞".into() })
        } else {
            Err(json["message"].as_str().unwrap_or("动态点赞失败").into())
        }
    }

    pub async fn fetch_dynamic(&self, offset: Option<String>) -> Result<(Vec<VideoCard>, String), String> {
        let logged_in = self.store.lock().await.is_logged_in();
        if !logged_in {
            return Err("NOT_LOGGED_IN".to_string());
        }
        let mut url =
            "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/all?type=video".to_string();
        if let Some(ref off) = offset {
            if !off.is_empty() {
                url.push_str(&format!("&offset={}", urlencoding::encode(off)));
            }
        }
        let json = self.get_json(&url).await?;
        let next_offset = json["data"]["offset"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let mut cards = Vec::new();
        if let Some(items) = json["data"]["items"].as_array() {
            for item in items {
                let author = &item["modules"]["module_author"];
                let archive = &item["modules"]["module_dynamic"]["major"]["archive"];
                let bvid = archive["bvid"].as_str().unwrap_or("");
                if bvid.is_empty() {
                    continue;
                }
                cards.push(VideoCard {
                    bvid: bvid.to_string(),
                    aid: archive["aid"]
                        .as_str()
                        .and_then(|s| s.parse().ok())
                        .unwrap_or(0),
                    cid: 0,
                    title: Self::strip_html_tags(archive["title"].as_str().unwrap_or("")),
                    cover: self.proxy.img_url(archive["cover"].as_str().unwrap_or("")),
                    owner_name: author["name"].as_str().unwrap_or("").to_string(),
                    owner_mid: author["mid"].as_u64().unwrap_or(0),
                    owner_face: self.proxy.img_url(author["face"].as_str().unwrap_or("")),
                    views: 0,
                    danmaku: 0,
                    duration: Self::parse_duration_str(
                        archive["duration_text"].as_str().unwrap_or(""),
                    ),
                    pubdate: author["pub_ts"].as_u64().unwrap_or(0),
                    badge: author["pub_time"].as_str().unwrap_or("动态").to_string(),
                    likes: 0,
                    is_charging_arc: false,
                    invalid: false,
                    snapshot_restored: false,
                });
            }
        }
        Ok((cards, next_offset))
    }

    pub async fn fetch_search(
        &self,
        keyword: &str,
        page: u32,
        order: &str,
        duration: u8,
        tids: u32,
    ) -> Result<Vec<VideoCard>, String> {
        let kw = keyword.trim();
        if kw.is_empty() {
            return Ok(vec![]);
        }
        let mut params = vec![
            ("search_type".into(), "video".into()),
            ("keyword".into(), kw.to_string()),
            ("page".into(), page.max(1).to_string()),
            ("order".into(), order.to_string()),
        ];
        if duration > 0 {
            params.push(("duration".into(), duration.to_string()));
        }
        if tids > 0 {
            params.push(("tids".into(), tids.to_string()));
        }
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/wbi/search/type",
                params,
            )
            .await?;

        let mut cards = Vec::new();
        if let Some(results) = json["data"]["result"].as_array() {
            for item in results {
                let bvid = item["bvid"].as_str().unwrap_or("");
                if bvid.is_empty() {
                    continue;
                }
                let is_charging_arc = item["is_charge_video"].as_i64() == Some(1)
                    || item["is_pay"].as_i64() == Some(1)
                    || item["badgepay"].as_bool() == Some(true);
                cards.push(VideoCard {
                    bvid: bvid.to_string(),
                    aid: item["aid"].as_u64().unwrap_or(0),
                    cid: 0,
                    title: Self::strip_html_tags(item["title"].as_str().unwrap_or("")),
                    cover: self.proxy.img_url(item["pic"].as_str().unwrap_or("")),
                    owner_name: item["author"].as_str().unwrap_or("").to_string(),
                    owner_mid: item["mid"].as_u64().unwrap_or(0),
                    owner_face: self.proxy.img_url(item["upic"].as_str().unwrap_or("")),
                    views: item["play"].as_u64().unwrap_or(0),
                    danmaku: item["video_review"].as_u64().unwrap_or(0),
                    duration: Self::parse_duration_str(item["duration"].as_str().unwrap_or("")),
                    pubdate: item["pubdate"].as_u64().unwrap_or(0),
                    badge: if is_charging_arc {
                        "充电专属".to_string()
                    } else {
                        item["typename"].as_str().unwrap_or("").to_string()
                    },
                    likes: item["like"].as_u64().unwrap_or(0),
                    is_charging_arc,
                    invalid: false,
                    snapshot_restored: false,
                });
            }
        }
        Ok(cards)
    }

    pub async fn fetch_search_suggest(&self, term: &str) -> Vec<String> {
        if term.trim().is_empty() {
            return vec![];
        }
        let url = format!(
            "https://s.search.bilibili.com/main/suggest?term={}&main_ver=v1",
            urlencoding::encode(term.trim())
        );
        let Ok(json) = self.get_json(&url).await else {
            return vec![];
        };
        json["result"]["tag"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|t| t["value"].as_str().map(|s| s.to_string()))
                    .take(8)
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn fetch_video_detail(&self, bvid: &str) -> Result<VideoDetail, String> {
        let view_url = format!(
            "https://api.bilibili.com/x/web-interface/view?bvid={}",
            urlencoding::encode(bvid)
        );
        let rel_url = format!(
            "https://api.bilibili.com/x/web-interface/archive/related?bvid={}",
            urlencoding::encode(bvid)
        );
        let tag_url = format!(
            "https://api.bilibili.com/x/tag/archive/tags?bvid={}",
            urlencoding::encode(bvid)
        );
        let arc_rel_url = format!(
            "https://api.bilibili.com/x/web-interface/archive/relation?bvid={}",
            urlencoding::encode(bvid)
        );
        let logged_in = self.store.lock().await.is_logged_in();
        let (view_res, rel_res, tag_res, arc_rel_res) = tokio::join!(
            self.get_json(&view_url),
            self.get_json(&rel_url),
            self.get_json(&tag_url),
            async {
                if logged_in {
                    self.get_json(&arc_rel_url).await.ok()
                } else {
                    None
                }
            }
        );
        let view = view_res?;
        let data = &view["data"];
        if data.is_null() {
            return Err(
                view["message"]
                    .as_str()
                    .unwrap_or("视频信息获取失败")
                    .to_string(),
            );
        }

        let pages = data["pages"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|p| VideoPagePart {
                        cid: p["cid"].as_u64().unwrap_or(0),
                        page: p["page"].as_u64().unwrap_or(1),
                        title: p["part"].as_str().unwrap_or("正片").to_string(),
                        duration: p["duration"].as_u64().unwrap_or(0),
                    })
                    .collect()
            })
            .unwrap_or_default();

        let related = rel_res
            .ok()
            .and_then(|r| {
                r["data"].as_array().map(|arr| {
                    arr.iter()
                        .filter_map(|i| self.card_from_rcmd(i))
                        .take(15)
                        .collect()
                })
            })
            .unwrap_or_default();

        let tags = tag_res
            .ok()
            .and_then(|r| {
                r["data"].as_array().map(|arr| {
                    arr.iter()
                        .filter_map(|t| t["tag_name"].as_str().map(|s| s.to_string()))
                        .take(12)
                        .collect()
                })
            })
            .unwrap_or_default();

        let owner_name = data["owner"]["name"].as_str().unwrap_or("").to_string();
        let owner_mid = data["owner"]["mid"].as_u64().unwrap_or(0);
        let owner_face = self.proxy.img_url(data["owner"]["face"].as_str().unwrap_or(""));

        let ugc_season = data["ugc_season"].as_object().and_then(|season| {
            let stitle = season
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("视频合集")
                .to_string();
            let mut episodes = Vec::new();
            if let Some(sections) = season.get("sections").and_then(|v| v.as_array()) {
                for sec in sections {
                    if let Some(eps) = sec["episodes"].as_array() {
                        for ep in eps {
                            let ep_bvid = ep["bvid"].as_str().unwrap_or("");
                            if ep_bvid.is_empty() {
                                continue;
                            }
                            episodes.push(VideoCard {
                                bvid: ep_bvid.to_string(),
                                aid: ep["aid"].as_u64().unwrap_or(0),
                                cid: ep["cid"].as_u64().unwrap_or(0),
                                title: Self::strip_html_tags(
                                    ep["title"].as_str().unwrap_or(""),
                                ),
                                cover: self
                                    .proxy
                                    .img_url(ep["arc"]["pic"].as_str().unwrap_or("")),
                                owner_name: owner_name.clone(),
                                owner_mid,
                                owner_face: owner_face.clone(),
                                views: ep["arc"]["stat"]["view"].as_u64().unwrap_or(0),
                                danmaku: ep["arc"]["stat"]["danmaku"].as_u64().unwrap_or(0),
                                duration: ep["arc"]["duration"]
                                    .as_u64()
                                    .or_else(|| ep["page"]["duration"].as_u64())
                                    .unwrap_or(0),
                                pubdate: ep["arc"]["pubdate"].as_u64().unwrap_or(0),
                                badge: String::new(),
                                likes: ep["arc"]["stat"]["like"].as_u64().unwrap_or(0),
                                is_charging_arc: false,
                                invalid: false,
                                snapshot_restored: false,
                            });
                        }
                    }
                }
            }
            if episodes.is_empty() {
                None
            } else {
                Some(UgcSeason {
                    title: stitle,
                    episodes,
                })
            }
        });

        let mut following = arc_rel_res
            .as_ref()
            .and_then(|r| r["data"]["attention"].as_bool())
            .unwrap_or(false);
        let liked = arc_rel_res
            .as_ref()
            .and_then(|r| r["data"]["like"].as_bool())
            .unwrap_or(false);
        let coined = arc_rel_res
            .as_ref()
            .and_then(|r| r["data"]["coin"].as_u64())
            .map(|c| c > 0)
            .unwrap_or(false);
        let favorited = arc_rel_res
            .as_ref()
            .and_then(|r| r["data"]["favorite"].as_bool())
            .unwrap_or(false);

        // Fallback relation check when archive/relation didn't confirm attention (e.g., co-created videos)
        if logged_in && !following && owner_mid > 0 {
            let user_rel_url = format!("https://api.bilibili.com/x/relation?fid={}", owner_mid);
            if let Ok(r) = self.get_json(&user_rel_url).await {
                let attr = r["data"]["attribute"].as_u64().unwrap_or(0);
                // Bilibili relation attribute: 2 = following, 6 = mutual following
                if attr == 2 || attr == 6 {
                    following = true;
                }
            }
        }

        Ok(VideoDetail {
            bvid: data["bvid"].as_str().unwrap_or(bvid).to_string(),
            aid: data["aid"].as_u64().unwrap_or(0),
            cid: data["cid"].as_u64().unwrap_or(0),
            title: Self::strip_html_tags(data["title"].as_str().unwrap_or("")),
            desc: data["desc"].as_str().unwrap_or("").to_string(),
            cover: self.proxy.img_url(data["pic"].as_str().unwrap_or("")),
            owner_name,
            owner_mid,
            owner_face,
            views: data["stat"]["view"].as_u64().unwrap_or(0),
            danmaku: data["stat"]["danmaku"].as_u64().unwrap_or(0),
            likes: data["stat"]["like"].as_u64().unwrap_or(0),
            coins: data["stat"]["coin"].as_u64().unwrap_or(0),
            favorites: data["stat"]["favorite"].as_u64().unwrap_or(0),
            duration: data["duration"].as_u64().unwrap_or(0),
            pubdate: data["pubdate"].as_u64().unwrap_or(0),
            pages,
            related,
            tags,
            ugc_season,
            following,
            liked,
            coined,
            favorited,
        })
    }

    fn xml_escape(s: &str) -> String {
        s.replace('&', "&amp;")
            .replace('<', "&lt;")
            .replace('>', "&gt;")
            .replace('"', "&quot;")
    }

    pub async fn fetch_play_info(
        &self,
        bvid: &str,
        cid: u64,
        requested_qn: u64,
        allow_av1: bool,
        allow_hevc: bool,
        cdn_offset: usize,
    ) -> Result<PlayInfo, String> {
        let qn = if requested_qn == 0 { 80 } else { requested_qn };
        // Request DASH streams (fnval=4048 enables 1080P60/4K/HDR/AV1/HEVC/H264)
        let dash_json = self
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
            .await?;

        let data = &dash_json["data"];
        let accept_qns = data["accept_quality"].as_array();
        let accept_desc = data["accept_description"].as_array();
        let mut qualities = Vec::new();
        if let (Some(qns), Some(descs)) = (accept_qns, accept_desc) {
            for (q, d) in qns.iter().zip(descs.iter()) {
                if let (Some(qv), Some(dv)) = (q.as_u64(), d.as_str()) {
                    qualities.push(QualityOption {
                        qn: qv,
                        label: dv.to_string(),
                    });
                }
            }
        }

        let mut mpd_url = None;
        let mut audio_url = None;
        let mut current_qn = data["quality"].as_u64().unwrap_or(qn);
        let mut chosen_codec = "AVC".to_string();
        let mut cdn_host = String::new();
        let (block_pcdn, pref_codec) = {
            let st = self.store.lock().await;
            (st.state.prefs.block_pcdn, st.state.prefs.preferred_codec.clone())
        };
        let duration_sec = data["dash"]["duration"]
            .as_f64()
            .or_else(|| data["timelength"].as_f64().map(|ms| ms / 1000.0))
            .unwrap_or(0.0);

        if let (Some(videos), Some(audios)) = (
            data["dash"]["video"].as_array(),
            data["dash"]["audio"].as_array(),
        ) {
            if !videos.is_empty() && !audios.is_empty() {
                // Dynamically match WebView2 hardware-supported codecs & user codec preference
                let mut candidates: Vec<&Value> = videos
                    .iter()
                    .filter(|v| {
                        let cid_num = v["codecid"].as_u64().unwrap_or(7);
                        cid_num == 7
                            || (cid_num == 13 && allow_av1)
                            || (cid_num == 12 && allow_hevc)
                    })
                    .collect();
                if candidates.is_empty() {
                    candidates = videos.iter().collect();
                }
                let codec_rank = |v: &&Value| -> u8 {
                    let cid_num = v["codecid"].as_u64().unwrap_or(7);
                    match pref_codec.as_str() {
                        "h264" => match cid_num {
                            7 => 3,
                            12 => 2,
                            _ => 1,
                        },
                        "hevc" => match cid_num {
                            12 => 3,
                            7 => 2,
                            _ => 1,
                        },
                        "av1" => match cid_num {
                            13 => 3,
                            12 => 2,
                            _ => 1,
                        },
                        _ => match cid_num {
                            13 => 3,
                            12 => 2,
                            _ => 1,
                        },
                    }
                };
                candidates.sort_by(|a, b| {
                    b["id"]
                        .as_u64()
                        .unwrap_or(0)
                        .cmp(&a["id"].as_u64().unwrap_or(0))
                        .then_with(|| codec_rank(b).cmp(&codec_rank(a)))
                });
                let chosen_video = candidates
                    .iter()
                    .find(|v| v["id"].as_u64().unwrap_or(0) == qn)
                    .or_else(|| {
                        candidates
                            .iter()
                            .find(|v| v["id"].as_u64().unwrap_or(0) <= qn)
                    })
                    .or_else(|| candidates.first())
                    .copied();

                let chosen_audio = audios
                    .iter()
                    .max_by_key(|a| a["bandwidth"].as_u64().unwrap_or(0));

                if let (Some(v), Some(a)) = (chosen_video, chosen_audio) {
                    let v_ranked = Self::pick_ranked_dash_urls(v, block_pcdn);
                    let a_ranked = Self::pick_ranked_dash_urls(a, block_pcdn);
                    let (v_raw, v_host) = if v_ranked.is_empty() {
                        (String::new(), String::new())
                    } else {
                        let pick = cdn_offset % v_ranked.len();
                        let primary = v_ranked[pick].0.clone();
                        let host = v_ranked[pick].1.clone();
                        let backups: Vec<String> = v_ranked
                            .iter()
                            .enumerate()
                            .filter(|(i, _)| *i != pick)
                            .map(|(_, (u, _))| u.clone())
                            .collect();
                        self.proxy.register_failover(&primary, backups).await;
                        (primary, host)
                    };
                    let a_raw = if a_ranked.is_empty() {
                        String::new()
                    } else {
                        let pick = cdn_offset % a_ranked.len();
                        let primary = a_ranked[pick].0.clone();
                        let backups: Vec<String> = a_ranked
                            .iter()
                            .enumerate()
                            .filter(|(i, _)| *i != pick)
                            .map(|(_, (u, _))| u.clone())
                            .collect();
                        self.proxy.register_failover(&primary, backups).await;
                        primary
                    };
                    cdn_host = v_host;

                    if !v_raw.is_empty() && !a_raw.is_empty() {
                        current_qn = v["id"].as_u64().unwrap_or(current_qn);
                        chosen_codec = match v["codecid"].as_u64().unwrap_or(7) {
                            13 => "AV1".to_string(),
                            12 => "HEVC".to_string(),
                            _ => "H.264".to_string(),
                        };
                        let proxied_v = Self::xml_escape(&self.proxy.media_url(&v_raw));
                        let proxied_a = Self::xml_escape(&self.proxy.media_url(&a_raw));
                        audio_url = Some(self.proxy.media_url(&a_raw));

                        let v_mime = v["mimeType"]
                            .as_str()
                            .or_else(|| v["mime_type"].as_str())
                            .unwrap_or("video/mp4");
                        let v_codecs = v["codecs"].as_str().unwrap_or("avc1.640032");
                        let v_bw = v["bandwidth"].as_u64().unwrap_or(2_500_000);
                        let v_w = v["width"].as_u64().unwrap_or(1920);
                        let v_h = v["height"].as_u64().unwrap_or(1080);
                        let v_fps = v["frameRate"]
                            .as_str()
                            .or_else(|| v["frame_rate"].as_str())
                            .unwrap_or("30");
                        let v_init = v["SegmentBase"]["Initialization"]
                            .as_str()
                            .or_else(|| v["segment_base"]["initialization"].as_str())
                            .unwrap_or("0-999");
                        let v_idx = v["SegmentBase"]["indexRange"]
                            .as_str()
                            .or_else(|| v["segment_base"]["index_range"].as_str())
                            .unwrap_or("1000-2000");

                        let a_mime = a["mimeType"]
                            .as_str()
                            .or_else(|| a["mime_type"].as_str())
                            .unwrap_or("audio/mp4");
                        let a_codecs = a["codecs"].as_str().unwrap_or("mp4a.40.2");
                        let a_bw = a["bandwidth"].as_u64().unwrap_or(128_000);
                        let a_init = a["SegmentBase"]["Initialization"]
                            .as_str()
                            .or_else(|| a["segment_base"]["initialization"].as_str())
                            .unwrap_or("0-999");
                        let a_idx = a["SegmentBase"]["indexRange"]
                            .as_str()
                            .or_else(|| a["segment_base"]["index_range"].as_str())
                            .unwrap_or("1000-2000");

                        let dur = if duration_sec > 0.0 { duration_sec } else { 600.0 };
                        let mpd_xml = format!(
                            r#"<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT{dur:.3}S" minBufferTime="PT1.5S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">
  <Period>
    <AdaptationSet mimeType="{v_mime}" startWithSAP="1" subsegmentAlignment="true">
      <Representation id="v1" codecs="{v_codecs}" bandwidth="{v_bw}" width="{v_w}" height="{v_h}" frameRate="{v_fps}">
        <BaseURL>{proxied_v}</BaseURL>
        <SegmentBase indexRange="{v_idx}">
          <Initialization range="{v_init}"/>
        </SegmentBase>
      </Representation>
    </AdaptationSet>
    <AdaptationSet mimeType="{a_mime}" startWithSAP="1" subsegmentAlignment="true">
      <Representation id="a1" codecs="{a_codecs}" bandwidth="{a_bw}">
        <BaseURL>{proxied_a}</BaseURL>
        <SegmentBase indexRange="{a_idx}">
          <Initialization range="{a_init}"/>
        </SegmentBase>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>"#
                        );
                        let mpd_id = format!("{}_{}_{}_{}", bvid, cid, current_qn, cdn_offset);
                        mpd_url = Some(self.proxy.register_mpd(mpd_id, mpd_xml).await);
                    }
                }
            }
        }

        // Also prepare a progressive MP4 fallback URL (always reliable even if MSE rejects a track)
        let mut mp4_url = None;
        if let Some(durl) = data["durl"].as_array().and_then(|a| a.first()) {
            if let Some(u) = durl["url"].as_str() {
                mp4_url = Some(self.proxy.media_url(u));
            }
        }
        if mp4_url.is_none() {
            if let Ok(prog) = self
                .get_wbi_json(
                    "https://api.bilibili.com/x/player/wbi/playurl",
                    vec![
                        ("bvid".into(), bvid.to_string()),
                        ("cid".into(), cid.to_string()),
                        ("qn".into(), qn.to_string()),
                        ("fnval".into(), "1".into()),
                        ("platform".into(), "html5".into()),
                        ("high_quality".into(), "1".into()),
                    ],
                )
                .await
            {
                if let Some(u) = prog["data"]["durl"][0]["url"].as_str() {
                    mp4_url = Some(self.proxy.media_url(u));
                }
            }
        }

        Ok(PlayInfo {
            bvid: bvid.to_string(),
            cid,
            current_qn,
            codec: chosen_codec,
            cdn_host,
            mpd_url,
            mp4_url,
            audio_url,
            qualities,
            duration_sec,
        })
    }

    pub(crate) fn pick_ranked_dash_urls(entry: &Value, block_pcdn: bool) -> Vec<(String, String)> {
        let mut urls: Vec<String> = Vec::new();
        if let Some(u) = entry["baseUrl"].as_str().or_else(|| entry["base_url"].as_str()) {
            if !u.is_empty() {
                urls.push(u.to_string());
            }
        }
        for key in ["backupUrl", "backup_url"] {
            if let Some(arr) = entry[key].as_array() {
                for item in arr {
                    if let Some(u) = item.as_str() {
                        if !u.is_empty() && !urls.iter().any(|x| x == u) {
                            urls.push(u.to_string());
                        }
                    }
                }
            }
        }
        if urls.is_empty() {
            return Vec::new();
        }
        let extract_host = |u: &str| -> String {
            u.split("://")
                .nth(1)
                .and_then(|rest| rest.split('/').next())
                .unwrap_or("")
                .to_lowercase()
        };
        let score = |u: &str| -> i32 {
            let host = extract_host(u);
            let is_pcdn = host.contains("mcdn.bilivideo")
                || host.contains("szbdyd.com")
                || host.contains("pcdn")
                || host.contains(".mcdn.")
                || host.contains(":4480")
                || host.contains(":8443");
            if is_pcdn {
                return if block_pcdn { -100 } else { 0 };
            }
            if host.contains("upos-sz-mirrorcos")
                || host.contains("upos-sz-mirrorali")
                || host.contains("upos-sz-mirrorhw")
                || host.contains("upos-sz-estgoss")
                || host.contains("upos-hz-mirrorakam")
            {
                return 30;
            }
            if host.contains("upos-") {
                return 15;
            }
            5
        };
        urls.sort_by_key(|a| std::cmp::Reverse(score(a)));
        urls.into_iter()
            .map(|u| {
                let h = extract_host(&u);
                (u, h)
            })
            .collect()
    }

    pub(crate) fn pick_best_dash_url(entry: &Value, block_pcdn: bool) -> (String, String) {
        Self::pick_ranked_dash_urls(entry, block_pcdn)
            .into_iter()
            .next()
            .unwrap_or_else(|| (String::new(), String::new()))
    }

    pub async fn fetch_danmaku(
        &self,
        cid: u64,
        duration_sec: Option<f64>,
    ) -> Result<Vec<DanmakuItem>, String> {
        let cookie = self.cookie_str().await;
        let seg_count = match duration_sec {
            Some(d) if d > 0.0 => ((d / 360.0).ceil() as u32).clamp(1, 8),
            _ => 2,
        };

        // 1. Primary: Official Bilibili Protobuf Segmented Danmaku (fast, full density, zero deflate bugs)
        let mut seg_futs = Vec::new();
        for seg_idx in 1..=seg_count {
            let url = format!(
                "https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid={}&segment_index={}",
                cid, seg_idx
            );
            let http = self.http.clone();
            let ck = cookie.clone();
            seg_futs.push(async move {
                let mut req = http
                    .get(&url)
                    .header(header::REFERER, "https://www.bilibili.com/");
                if !ck.is_empty() {
                    req = req.header(header::COOKIE, ck);
                }
                let resp = req.send().await.ok()?;
                if !resp.status().is_success() {
                    return None;
                }
                let bytes = resp.bytes().await.ok()?;
                if bytes.is_empty() {
                    return None;
                }
                Some(parse_dm_seg_protobuf(&bytes))
            });
        }

        let seg_results = futures_util::future::join_all(seg_futs).await;
        let mut items: Vec<DanmakuItem> = Vec::new();
        for list in seg_results.into_iter().flatten() {
            items.extend(list);
        }

        // 2. Fallback: XML endpoint via raw_http (handles raw RFC-1951 deflate without reqwest zlib crash!)
        if items.is_empty() {
            let url = format!("https://comment.bilibili.com/{}.xml", cid);
            if let Ok(resp) = self
                .raw_http
                .get(&url)
                .header(header::REFERER, "https://www.bilibili.com/")
                .send()
                .await
            {
                if let Ok(raw_bytes) = resp.bytes().await {
                    let xml_text = decode_danmaku_xml_bytes(&raw_bytes);
                    items = parse_danmaku_xml(&xml_text);
                }
            }
        }

        items.sort_by(|a, b| {
            a.time
                .partial_cmp(&b.time)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        Ok(items)
    }

    fn parse_comment(&self, r: &Value, upper_mid: u64) -> CommentItem {
        let sub_replies = r["replies"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .take(3)
                    .map(|sr| self.parse_comment(sr, upper_mid))
                    .collect()
            })
            .unwrap_or_default();

        let mut emotes = HashMap::new();
        if let Some(obj) = r["content"]["emote"].as_object() {
            for (k, v) in obj {
                if let Some(url) = v["url"].as_str() {
                    if !url.is_empty() {
                        emotes.insert(k.clone(), self.proxy.img_url(url));
                    }
                }
            }
        }

        let pictures = r["content"]["pictures"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|p| p["img_src"].as_str())
                    .filter(|s| !s.is_empty())
                    .map(|s| self.proxy.img_url(s))
                    .collect()
            })
            .unwrap_or_default();

        let member_mid = r["member"]["mid"]
            .as_str()
            .and_then(|s| s.parse::<u64>().ok())
            .or_else(|| r["member"]["mid"].as_u64())
            .unwrap_or(0);
        let is_up_owner = upper_mid > 0 && member_mid == upper_mid;
        let up_liked = r["up_action"]["like"].as_bool().unwrap_or(false);

        CommentItem {
            rpid: r["rpid"].as_u64().unwrap_or(0),
            mid: member_mid,
            uname: r["member"]["uname"].as_str().unwrap_or("匿名").to_string(),
            avatar: self.proxy.img_url(r["member"]["avatar"].as_str().unwrap_or("")),
            message: r["content"]["message"].as_str().unwrap_or("").to_string(),
            likes: r["like"].as_u64().unwrap_or(0),
            ctime: r["ctime"].as_u64().unwrap_or(0),
            replies_count: r["rcount"].as_u64().unwrap_or(0),
            sub_replies,
            emotes,
            pictures,
            is_up_owner,
            up_liked,
        }
    }

    pub async fn fetch_comments_generic(
        &self,
        oid: &str,
        rtype: u32,
        page: u32,
        mode: u32,
    ) -> Result<Vec<CommentItem>, String> {
        let pn = page.max(1);
        let sort = if mode == 2 { "0" } else { "2" };
        let url = format!(
            "https://api.bilibili.com/x/v2/reply?type={}&oid={}&pn={}&ps=20&sort={}",
            rtype,
            urlencoding::encode(oid),
            pn,
            sort
        );
        let json = match self.get_json(&url).await {
            Ok(j) if j["code"].as_i64() == Some(0) => j,
            _ => {
                self.get_wbi_json(
                    "https://api.bilibili.com/x/v2/reply/wbi/main",
                    vec![
                        ("oid".into(), oid.to_string()),
                        ("type".into(), rtype.to_string()),
                        ("mode".into(), mode.to_string()),
                        ("next".into(), pn.saturating_sub(1).to_string()),
                        ("ps".into(), "20".into()),
                    ],
                )
                .await?
            }
        };

        let upper_mid = json["data"]["upper"]["mid"].as_u64().unwrap_or(0);
        let mut seen = std::collections::HashSet::new();
        let mut list = Vec::new();
        if pn == 1 {
            if let Some(top) = json["data"]["top_replies"].as_array() {
                for r in top {
                    let item = self.parse_comment(r, upper_mid);
                    if item.rpid > 0 && seen.insert(item.rpid) {
                        list.push(item);
                    }
                }
            }
            if let Some(upper_top) = json["data"]["upper"]["top"].as_object() {
                if !upper_top.is_empty() {
                    let item = self.parse_comment(&json["data"]["upper"]["top"], upper_mid);
                    if item.rpid > 0 && seen.insert(item.rpid) {
                        list.push(item);
                    }
                }
            }
        }
        if let Some(replies) = json["data"]["replies"].as_array() {
            for r in replies {
                let item = self.parse_comment(r, upper_mid);
                if item.rpid > 0 && seen.insert(item.rpid) {
                    list.push(item);
                }
            }
        }
        Ok(list)
    }

    pub async fn fetch_comments(
        &self,
        oid: u64,
        page: u32,
        mode: u32,
    ) -> Result<Vec<CommentItem>, String> {
        self.fetch_comments_generic(&oid.to_string(), 1, page, mode)
            .await
    }

    pub async fn fetch_sponsor_segments(&self, bvid: &str) -> Vec<SponsorSegment> {
        let url = format!(
            "https://bsbsb.top/api/skipSegments?videoID={}",
            urlencoding::encode(bvid)
        );
        let Ok(resp) = self
            .http
            .get(&url)
            .timeout(std::time::Duration::from_secs(3))
            .send()
            .await
        else {
            return vec![];
        };
        let Ok(json) = resp.json::<Value>().await else {
            return vec![];
        };
        json.as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|seg| {
                        let s = seg["segment"][0].as_f64()?;
                        let e = seg["segment"][1].as_f64()?;
                        let cat = seg["category"].as_str().unwrap_or("sponsor").to_string();
                        Some(SponsorSegment {
                            start: s,
                            end: e,
                            category: cat,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn fetch_subtitle_track(&self, url: &str) -> Vec<SubtitleCue> {
        let trimmed = url.trim();
        if trimmed.is_empty() {
            return vec![];
        }
        let full = if trimmed.starts_with("//") {
            format!("https:{}", trimmed)
        } else {
            trimmed.to_string()
        };
        let Ok(sub_json) = self.get_json(&full).await else {
            return vec![];
        };
        sub_json["body"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|c| {
                        Some(SubtitleCue {
                            from: c["from"].as_f64()?,
                            to: c["to"].as_f64()?,
                            content: c["content"].as_str()?.to_string(),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn fetch_subtitle_bundle(&self, bvid: &str, cid: u64) -> SubtitleBundle {
        let Ok(json) = self
            .get_wbi_json(
                "https://api.bilibili.com/x/player/wbi/v2",
                vec![
                    ("bvid".into(), bvid.to_string()),
                    ("cid".into(), cid.to_string()),
                ],
            )
            .await
        else {
            return SubtitleBundle {
                tracks: vec![],
                active_id: String::new(),
                cues: vec![],
            };
        };

        let mut tracks: Vec<SubtitleTrack> = json["data"]["subtitle"]["subtitles"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .enumerate()
                    .filter_map(|(i, s)| {
                        let raw_url = s["subtitle_url"].as_str().unwrap_or("");
                        if raw_url.is_empty() {
                            return None;
                        }
                        let url = if raw_url.starts_with("//") {
                            format!("https:{}", raw_url)
                        } else {
                            raw_url.to_string()
                        };
                        let lan = s["lan"].as_str().unwrap_or("").to_string();
                        let lan_doc = s["lan_doc"]
                            .as_str()
                            .filter(|v| !v.is_empty())
                            .unwrap_or(&lan)
                            .to_string();
                        let id = s["id_str"]
                            .as_str()
                            .filter(|v| !v.is_empty())
                            .map(|v| v.to_string())
                            .unwrap_or_else(|| format!("sub-{}-{}", i, lan));
                        let is_ai = lan.starts_with("ai-") || s["ai_type"].as_u64().unwrap_or(0) > 0;
                        Some(SubtitleTrack {
                            id,
                            lan,
                            lan_doc,
                            url,
                            is_ai,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        // Prefer non-AI Chinese track first, then any track
        tracks.sort_by_key(|t| {
            let is_zh = t.lan.contains("zh");
            match (is_zh, t.is_ai) {
                (true, false) => 0,
                (false, false) => 1,
                (true, true) => 2,
                (false, true) => 3,
            }
        });

        let (active_id, cues) = if let Some(first) = tracks.first() {
            let loaded = self.fetch_subtitle_track(&first.url).await;
            (first.id.clone(), loaded)
        } else {
            (String::new(), vec![])
        };

        SubtitleBundle {
            tracks,
            active_id,
            cues,
        }
    }

    pub async fn fetch_subtitles(&self, bvid: &str, cid: u64) -> Vec<SubtitleCue> {
        self.fetch_subtitle_bundle(bvid, cid).await.cues
    }

    pub async fn generate_ai_digest(
        &self,
        title: &str,
        cues: Vec<SubtitleCue>,
    ) -> Result<Vec<AiChapter>, String> {
        let prefs = self.store.lock().await.state.prefs.clone();
        let base = prefs.ai_api_base.trim();
        let is_local = base.contains("127.0.0.1") || base.contains("localhost");
        if base.is_empty() || (!is_local && prefs.ai_api_key.trim().is_empty()) {
            return Err("未配置 AI 模型接口，请在设置中填入 OpenAI 兼容 API Base 与 Key（本地 Ollama 可留空 Key）。".into());
        }
        if cues.is_empty() {
            return Err("该视频暂无可用字幕（需登录或视频本身带 CC/AI 字幕）。".into());
        }

        let transcript = cues
            .iter()
            .take(180)
            .map(|c| format!("[{:.0}s] {}", c.from, c.content))
            .collect::<Vec<_>>()
            .join("\n");

        let endpoint = if base.ends_with("/chat/completions") {
            base.to_string()
        } else {
            format!("{}/chat/completions", base.trim_end_matches('/'))
        };
        let payload = serde_json::json!({
            "model": prefs.ai_model,
            "temperature": 0.2,
            "messages": [
                {
                    "role": "system",
                    "content": "你是视频精读助手。请根据带秒数时间戳的字幕，提炼 4 到 7 个核心章节，严格返回 JSON 数组：[{\"time\": 12, \"label\": \"标题\", \"summary\": \"一句话要点\"}]，不要输出其他任何字符。"
                },
                {
                    "role": "user",
                    "content": format!("视频标题：{}\n\n字幕：\n{}", title, transcript)
                }
            ]
        });

        let resp = self
            .http
            .post(&endpoint)
            .bearer_auth(prefs.ai_api_key.trim())
            .json(&payload)
            .send()
            .await
            .map_err(|e| format!("AI 请求失败: {}", e))?;
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("AI 响应解析失败: {}", e))?;
        let content = json["choices"][0]["message"]["content"]
            .as_str()
            .ok_or_else(|| "AI 未返回有效内容".to_string())?;
        let trimmed = content
            .trim()
            .trim_start_matches("```json")
            .trim_start_matches("```")
            .trim_end_matches("```")
            .trim();
        serde_json::from_str::<Vec<AiChapter>>(trimmed)
            .map_err(|e| format!("AI 章节 JSON 解析失败: {}", e))
    }

    pub async fn qr_generate(&self) -> Result<QrSession, String> {
        let json = self
            .get_json("https://passport.bilibili.com/x/passport-login/web/qrcode/generate")
            .await?;
        let url = json["data"]["url"]
            .as_str()
            .ok_or_else(|| "无法生成登录二维码".to_string())?
            .to_string();
        let qrcode_key = json["data"]["qrcode_key"]
            .as_str()
            .ok_or_else(|| "缺少 qrcode_key".to_string())?
            .to_string();
        let code = QrCode::new(url.as_bytes()).map_err(|e| format!("二维码渲染失败: {}", e))?;
        let svg_str = code
            .render::<svg::Color>()
            .min_dimensions(210, 210)
            .dark_color(svg::Color("#111318"))
            .light_color(svg::Color("#FFFFFF"))
            .build();
        Ok(QrSession {
            qrcode_key,
            url,
            svg: svg_str,
        })
    }

    pub async fn qr_poll(&self, qrcode_key: &str) -> Result<QrPollStatus, String> {
        let url = format!(
            "https://passport.bilibili.com/x/passport-login/web/qrcode/poll?qrcode_key={}",
            urlencoding::encode(qrcode_key)
        );
        let resp = self
            .http
            .get(&url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .send()
            .await
            .map_err(|e| format!("轮询失败: {}", e))?;

        let set_cookies: Vec<String> = resp
            .headers()
            .get_all(header::SET_COOKIE)
            .iter()
            .filter_map(|h| h.to_str().ok().map(|s| s.to_string()))
            .collect();

        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("解析登录状态失败: {}", e))?;
        let code = json["data"]["code"].as_i64().unwrap_or(-1);
        let message = json["data"]["message"]
            .as_str()
            .unwrap_or("等待扫码")
            .to_string();

        if code == 0 {
            {
                let mut store = self.store.lock().await;
                for sc in set_cookies {
                    if let Some(pair) = sc.split(';').next() {
                        if let Some((k, v)) = pair.split_once('=') {
                            store
                                .state
                                .cookies
                                .insert(k.trim().to_string(), v.trim().to_string());
                        }
                    }
                }
                store.save();
            }
            // Refresh WBI cache under logged-in cookies
            *self.wbi.lock().await = None;
            let profile = self.fetch_profile().await.ok();
            return Ok(QrPollStatus {
                code,
                message: "登录成功".to_string(),
                profile,
            });
        }

        Ok(QrPollStatus {
            code,
            message,
            profile: None,
        })
    }

    pub async fn fetch_profile(&self) -> Result<UserProfile, String> {
        let (nav_res, stat_res) = tokio::join!(
            self.get_json("https://api.bilibili.com/x/web-interface/nav"),
            self.get_json("https://api.bilibili.com/x/web-interface/nav/stat")
        );
        let nav = nav_res?;
        let data = &nav["data"];
        let is_login = data["isLogin"].as_bool().unwrap_or(false);
        if !is_login {
            return Ok(UserProfile {
                logged_in: false,
                mid: 0,
                uname: "未登录".to_string(),
                face: String::new(),
                vip_label: String::new(),
                coins: 0.0,
                level: 0,
                sign: String::new(),
                following_count: 0,
                follower_count: 0,
                dynamic_count: 0,
            });
        }
        let mid = data["mid"].as_u64().unwrap_or(0);
        let stat_data = stat_res.ok().unwrap_or(Value::Null);
        let mut sign = String::new();
        if mid > 0 {
            if let Ok(card) = self
                .get_json(&format!(
                    "https://api.bilibili.com/x/web-interface/card?mid={}",
                    mid
                ))
                .await
            {
                sign = card["data"]["card"]["sign"]
                    .as_str()
                    .unwrap_or("")
                    .to_string();
            }
        }
        let uname = data["uname"].as_str().unwrap_or("用户").to_string();
        let raw_face = data["face"].as_str().unwrap_or("").to_string();
        let vip_label = data["vip_label"]["text"].as_str().unwrap_or("").to_string();
        if mid > 0 {
            self.store.lock().await.upsert_current_account(
                mid,
                uname.clone(),
                raw_face.clone(),
                vip_label.clone(),
            );
        }
        Ok(UserProfile {
            logged_in: true,
            mid,
            uname,
            face: self.proxy.img_url(&raw_face),
            vip_label,
            coins: data["money"].as_f64().unwrap_or(0.0),
            level: data["level_info"]["current_level"].as_u64().unwrap_or(0) as u8,
            sign,
            following_count: stat_data["data"]["following"].as_u64().unwrap_or(0),
            follower_count: stat_data["data"]["follower"].as_u64().unwrap_or(0),
            dynamic_count: stat_data["data"]["dynamic_count"].as_u64().unwrap_or(0),
        })
    }

    pub async fn list_accounts(&self) -> Vec<PublicAccountInfo> {
        let store = self.store.lock().await;
        let active = store.state.active_mid;
        store
            .state
            .accounts
            .iter()
            .map(|a| PublicAccountInfo {
                mid: a.mid,
                uname: a.uname.clone(),
                face: self.proxy.img_url(&a.face),
                vip_label: a.vip_label.clone(),
                active: a.mid == active && store.is_logged_in(),
            })
            .collect()
    }

    pub async fn switch_account(&self, mid: u64) -> Result<UserProfile, String> {
        let ok = self.store.lock().await.switch_account(mid);
        if !ok {
            return Err("未找到该本地账号".into());
        }
        *self.wbi.lock().await = None;
        self.fetch_profile().await
    }

    pub async fn remove_account(&self, mid: u64) {
        self.store.lock().await.remove_account(mid);
        *self.wbi.lock().await = None;
    }

    pub async fn save_episode_resume(&self, key: String, item: EpisodeResume) {
        self.store.lock().await.save_episode_resume(key, item);
    }

    pub async fn get_episode_resume(&self, key: &str) -> Option<EpisodeResume> {
        self.store.lock().await.get_episode_resume(key)
    }

    pub async fn save_window_bounds(&self, bounds: WindowBounds) {
        self.store.lock().await.save_window_bounds(bounds);
    }

    pub async fn get_window_bounds(&self) -> Option<WindowBounds> {
        self.store.lock().await.state.window_bounds.clone()
    }

    pub async fn export_backup_json(&self) -> Result<String, String> {
        self.store.lock().await.export_backup_json()
    }

    pub async fn import_backup_json(&self, raw: &str) -> Result<UserPreferences, String> {
        self.store.lock().await.import_backup_json(raw)
    }

    pub async fn clear_img_cache(&self) -> usize {
        self.proxy.clear_img_cache().await
    }

    pub async fn logout(&self) {
        let mut store = self.store.lock().await;
        for key in ["SESSDATA", "bili_jct", "DedeUserID", "DedeUserID__ckMd5"] {
            store.state.cookies.remove(key);
        }
        store.save();
        *self.wbi.lock().await = None;
    }

    pub async fn action_like(&self, bvid: &str, like: bool) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/web-interface/archive/like",
                &[
                    ("bvid", bvid.to_string()),
                    ("like", if like { "1".into() } else { "2".into() }),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("操作成功".into())
        } else {
            Err(res["message"].as_str().unwrap_or("点赞失败").into())
        }
    }

    pub async fn action_coin(&self, bvid: &str, multiply: u8) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/web-interface/coin/add",
                &[
                    ("bvid", bvid.to_string()),
                    ("multiply", multiply.clamp(1, 2).to_string()),
                    ("select_like", "1".into()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("投币成功".into())
        } else {
            Err(res["message"].as_str().unwrap_or("投币失败").into())
        }
    }

    pub async fn action_triple(&self, bvid: &str) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/web-interface/archive/like/triple",
                &[("bvid", bvid.to_string()), ("csrf", csrf)],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("一键三连成功".into())
        } else {
            Err(res["message"].as_str().unwrap_or("三连失败").into())
        }
    }

    pub async fn action_follow(&self, mid: u64, follow: bool) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/relation/modify",
                &[
                    ("fid", mid.to_string()),
                    ("act", if follow { "1".into() } else { "2".into() }),
                    ("re_src", "11".into()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok(if follow { "已关注".into() } else { "已取消关注".into() })
        } else {
            Err(res["message"].as_str().unwrap_or("关注操作失败").into())
        }
    }

    pub async fn post_comment(&self, oid: u64, message: &str) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/add",
                &[
                    ("oid", oid.to_string()),
                    ("type", "1".into()),
                    ("message", message.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("评论已发送".into())
        } else {
            Err(res["message"].as_str().unwrap_or("评论发送失败").into())
        }
    }

    pub async fn fetch_library(&self) -> Result<LibraryBundle, String> {
        let (mut history, mut watch_later, logged_in) = {
            let s = self.store.lock().await;
            (
                s.state.history.clone(),
                s.state.watch_later.clone(),
                s.is_logged_in(),
            )
        };
        for h in &mut history {
            h.cover = self.normalize_local_cover(&h.cover);
        }
        for w in &mut watch_later {
            w.cover = self.normalize_local_cover(&w.cover);
        }
        let mut favorites = Vec::new();

        if logged_in {
            if let Ok(h_json) = self
                .get_json("https://api.bilibili.com/x/web-interface/history/cursor?ps=24&type=archive")
                .await
            {
                if let Some(list) = h_json["data"]["list"].as_array() {
                    let cloud: Vec<LocalHistoryItem> = list
                        .iter()
                        .filter_map(|i| {
                            let bvid = i["history"]["bvid"].as_str()?.to_string();
                            if bvid.is_empty() {
                                return None;
                            }
                            Some(LocalHistoryItem {
                                aid: i["history"]["oid"].as_u64().unwrap_or(0),
                                bvid,
                                cid: i["history"]["cid"].as_u64().unwrap_or(0),
                                title: i["title"].as_str().unwrap_or("").to_string(),
                                cover: self.proxy.img_url(i["cover"].as_str().unwrap_or("")),
                                owner_name: i["author_name"].as_str().unwrap_or("").to_string(),
                                duration: i["duration"].as_u64().unwrap_or(0),
                                progress: i["progress"].as_f64().unwrap_or(0.0),
                                updated_at: i["view_at"].as_u64().unwrap_or(0),
                            })
                        })
                        .collect();
                    if h_json["code"].as_i64() == Some(0) {
                        history = cloud;
                    }
                }
            }

            if let Ok(tv_json) = self
                .get_json("https://api.bilibili.com/x/v2/history/toview/web")
                .await
            {
                if tv_json["code"].as_i64() == Some(0) {
                    let cloud_wl: Vec<LocalHistoryItem> = tv_json["data"]["list"]
                        .as_array()
                        .map(|list| {
                            list.iter()
                                .filter_map(|i| {
                                    let bvid = i["bvid"].as_str()?.to_string();
                                    Some(LocalHistoryItem {
                                        aid: i["aid"].as_u64().unwrap_or(0),
                                        bvid,
                                        cid: i["cid"].as_u64().unwrap_or(0),
                                        title: i["title"].as_str().unwrap_or("").to_string(),
                                        cover: self.proxy.img_url(i["pic"].as_str().unwrap_or("")),
                                        owner_name: i["owner"]["name"].as_str().unwrap_or("").to_string(),
                                        duration: i["duration"].as_u64().unwrap_or(0),
                                        progress: i["progress"].as_f64().unwrap_or(0.0),
                                        updated_at: i["add_at"].as_u64().unwrap_or(0),
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    watch_later = cloud_wl.clone();
                    let mut st = self.store.lock().await;
                    st.state.watch_later = cloud_wl;
                    st.save();
                }
            }

            if let Ok(profile) = self.fetch_profile().await {
                if profile.logged_in && profile.mid > 0 {
                    let folder_url = format!(
                        "https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid={}",
                        profile.mid
                    );
                    if let Ok(f_json) = self.get_json(&folder_url).await {
                        if let Some(fid) = f_json["data"]["list"][0]["id"].as_u64() {
                            let res_url = format!(
                                "https://api.bilibili.com/x/v3/fav/resource/list?media_id={}&pn=1&ps=20",
                                fid
                            );
                            if let Ok(r_json) = self.get_json(&res_url).await {
                                if let Some(medias) = r_json["data"]["medias"].as_array() {
                                    for m in medias {
                                        let bvid = m["bvid"].as_str().unwrap_or("");
                                        if bvid.is_empty() {
                                            continue;
                                        }
                                        favorites.push(VideoCard {
                                            bvid: bvid.to_string(),
                                            aid: m["id"].as_u64().unwrap_or(0),
                                            cid: 0,
                                            title: m["title"].as_str().unwrap_or("").to_string(),
                                            cover: self
                                                .proxy
                                                .img_url(m["cover"].as_str().unwrap_or("")),
                                            owner_name: m["upper"]["name"]
                                                .as_str()
                                                .unwrap_or("")
                                                .to_string(),
                                            owner_mid: m["upper"]["mid"].as_u64().unwrap_or(0),
                                            owner_face: self
                                                .proxy
                                                .img_url(m["upper"]["face"].as_str().unwrap_or("")),
                                            views: m["cnt_info"]["play"].as_u64().unwrap_or(0),
                                            danmaku: m["cnt_info"]["danmaku"].as_u64().unwrap_or(0),
                                            duration: m["duration"].as_u64().unwrap_or(0),
                                            pubdate: m["pubtime"].as_u64().unwrap_or(0),
                                            badge: "默认收藏夹".to_string(),
                                            likes: 0,
                                            is_charging_arc: false,
                                            invalid: m["attr"].as_i64().unwrap_or(0) != 0
                                                || m["title"].as_str().unwrap_or("") == "已失效视频",
                                            snapshot_restored: false,
                                        });
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        Ok(LibraryBundle {
            history,
            watch_later,
            favorites,
        })
    }

    pub async fn get_prefs(&self) -> UserPreferences {
        self.store.lock().await.state.prefs.clone()
    }

    pub async fn save_prefs(&self, prefs: UserPreferences) {
        let mut s = self.store.lock().await;
        s.state.prefs = prefs;
        s.save();
    }

    pub async fn get_saved_progress(&self, bvid: &str) -> f64 {
        let s = self.store.lock().await;
        s.state
            .history
            .iter()
            .find(|h| h.bvid == bvid)
            .map(|h| h.progress)
            .unwrap_or(0.0)
    }

    pub async fn report_cloud_history(&self, aid: u64, cid: u64, progress: u64) {
        let csrf = {
            let store = self.store.lock().await;
            if store.state.prefs.ghost_mode {
                return;
            }
            match store.csrf() {
                Some(c) => c,
                None => return,
            }
        };
        if aid == 0 || cid == 0 {
            return;
        }
        let _ = self
            .post_form(
                "https://api.bilibili.com/x/v2/history/report",
                &[
                    ("aid", aid.to_string()),
                    ("cid", cid.to_string()),
                    ("progress", progress.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await;
    }

    pub async fn send_danmaku(
        &self,
        aid: u64,
        cid: u64,
        progress_ms: u64,
        msg: &str,
        color: u32,
        mode: u8,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号后再发弹幕".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/dm/post",
                &[
                    ("type", "1".into()),
                    ("oid", cid.to_string()),
                    ("msg", msg.to_string()),
                    ("aid", aid.to_string()),
                    ("progress", progress_ms.to_string()),
                    ("color", color.to_string()),
                    ("fontsize", "25".into()),
                    ("pool", "0".into()),
                    ("mode", mode.to_string()),
                    ("rnd", format!("{}", SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_micros())),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("弹幕已发射".into())
        } else {
            Err(res["message"].as_str().unwrap_or("发送弹幕失败").into())
        }
    }

    pub async fn fetch_videoshot(&self, bvid: &str, cid: u64) -> Option<VideoshotData> {
        let url = format!(
            "https://api.bilibili.com/x/player/videoshot?bvid={}&cid={}&index=1",
            urlencoding::encode(bvid),
            cid
        );
        let json = self.get_json(&url).await.ok()?;
        let data = &json["data"];
        let raw_imgs = data["image"].as_array()?;
        if raw_imgs.is_empty() {
            return None;
        }
        // Raw sprite sheets must NOT get resized via @672w suffix — proxy directly!
        let images = raw_imgs
            .iter()
            .filter_map(|v| v.as_str())
            .map(|u| {
                let norm = if u.starts_with("//") {
                    format!("https:{}", u)
                } else {
                    u.to_string()
                };
                format!("{}/img?url={}", self.proxy.base_url(), urlencoding::encode(&norm))
            })
            .collect();
        let index = data["index"]
            .as_array()
            .map(|arr| arr.iter().filter_map(|n| n.as_u64()).collect())
            .unwrap_or_default();
        Some(VideoshotData {
            images,
            img_x_len: data["img_x_len"].as_u64().unwrap_or(10) as u32,
            img_y_len: data["img_y_len"].as_u64().unwrap_or(10) as u32,
            img_x_size: data["img_x_size"].as_u64().unwrap_or(160) as u32,
            img_y_size: data["img_y_size"].as_u64().unwrap_or(90) as u32,
            index,
        })
    }

    pub async fn fetch_fav_folders(&self, aid: u64) -> Result<Vec<FavFolder>, String> {
        let profile = self.fetch_profile().await?;
        if !profile.logged_in || profile.mid == 0 {
            return Err("请先扫码登录 B站账号".into());
        }
        let url = format!(
            "https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid={}&type=2&rid={}",
            profile.mid, aid
        );
        let json = self.get_json(&url).await?;
        let list = json["data"]["list"]
            .as_array()
            .ok_or_else(|| "无法读取收藏夹列表".to_string())?;
        Ok(list
            .iter()
            .map(|f| FavFolder {
                id: f["id"].as_u64().unwrap_or(0),
                title: f["title"].as_str().unwrap_or("默认收藏夹").to_string(),
                media_count: f["media_count"].as_u64().unwrap_or(0),
                fav_state: f["fav_state"].as_u64().unwrap_or(0) == 1,
            })
            .collect())
    }

    pub async fn update_fav_folders(
        &self,
        aid: u64,
        add_ids: Vec<u64>,
        del_ids: Vec<u64>,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let add_str = add_ids
            .iter()
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let del_str = del_ids
            .iter()
            .map(|i| i.to_string())
            .collect::<Vec<_>>()
            .join(",");
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v3/fav/resource/deal",
                &[
                    ("rid", aid.to_string()),
                    ("type", "2".into()),
                    ("add_media_ids", add_str),
                    ("del_media_ids", del_str),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("收藏夹已更新".into())
        } else {
            Err(res["message"].as_str().unwrap_or("更新收藏夹失败").into())
        }
    }

    pub async fn fetch_up_space(
        &self,
        mid: u64,
        page: u32,
        order: &str,
        keyword: &str,
    ) -> Result<UpSpaceBundle, String> {
        let safe_order = match order {
            "click" => "click",
            "stow" => "stow",
            _ => "pubdate",
        };
        let card_url = format!(
            "https://api.bilibili.com/x/web-interface/card?mid={}",
            mid
        );
        let stat_url = format!(
            "https://api.bilibili.com/x/relation/stat?vmid={}",
            mid
        );
        let mut arc_params = vec![
            ("mid".into(), mid.to_string()),
            ("pn".into(), page.max(1).to_string()),
            ("ps".into(), "20".into()),
            ("order".into(), safe_order.into()),
            ("tid".into(), "0".into()),
            ("platform".into(), "web".into()),
            ("web_location".into(), "1550101".into()),
            ("dm_img_list".into(), "[]".into()),
            ("dm_img_str".into(), "V2ViR0w".into()),
            ("dm_cover_img_str".into(), "QU5HTEU".into()),
        ];
        if !keyword.trim().is_empty() {
            arc_params.push(("keyword".into(), keyword.trim().to_string()));
        }
        let (card_res, stat_res, arc_res) = tokio::join!(
            self.get_json(&card_url),
            self.get_json(&stat_url),
            self.get_wbi_json("https://api.bilibili.com/x/space/wbi/arc/search", arc_params)
        );

        let card_json = card_res?;
        let c = &card_json["data"]["card"];
        let stat_followers = stat_res
            .ok()
            .and_then(|j| j["data"]["follower"].as_u64())
            .unwrap_or(0);
        let followers = card_json["data"]["follower"]
            .as_u64()
            .or_else(|| c["fans"].as_u64())
            .unwrap_or(0)
            .max(stat_followers);
        let profile = UpProfile {
            mid,
            name: c["name"].as_str().unwrap_or("UP 主").to_string(),
            face: self.proxy.img_url(c["face"].as_str().unwrap_or("")),
            sign: c["sign"].as_str().unwrap_or("").to_string(),
            followers,
            following: card_json["data"]["following"].as_bool().unwrap_or(false),
        };

        let mut videos = Vec::new();
        let mut total = 0u64;
        if let Ok(arc) = arc_res {
            if arc["code"].as_i64() == Some(0) {
                total = arc["data"]["page"]["count"].as_u64().unwrap_or(0);
                if let Some(vlist) = arc["data"]["list"]["vlist"].as_array() {
                    for v in vlist {
                        let bvid = v["bvid"].as_str().unwrap_or("");
                        if bvid.is_empty() {
                            continue;
                        }
                        videos.push(VideoCard {
                            bvid: bvid.to_string(),
                            aid: v["aid"].as_u64().unwrap_or(0),
                            cid: 0,
                            title: Self::strip_html_tags(v["title"].as_str().unwrap_or("")),
                            cover: self.proxy.img_url(v["pic"].as_str().unwrap_or("")),
                            owner_name: profile.name.clone(),
                            owner_mid: mid,
                            owner_face: profile.face.clone(),
                            views: v["play"].as_u64().unwrap_or(0),
                            danmaku: v["video_review"].as_u64().unwrap_or(0),
                            duration: Self::parse_duration_str(v["length"].as_str().unwrap_or("")),
                            pubdate: v["created"].as_u64().unwrap_or(0),
                            badge: String::new(),
                            likes: 0,
                            is_charging_arc: v["is_charging_arc"].as_bool() == Some(true),
                            invalid: false,
                            snapshot_restored: false,
                        });
                    }
                }
            }
        }

        // Fallback if arc/search hit -352 risk control on page 1: fetch UP's video dynamics!
        if videos.is_empty() && page <= 1 {
            let dyn_url = format!(
                "https://api.bilibili.com/x/polymer/web-dynamic/v1/feed/space?host_mid={}&features=itemOpusStyle",
                mid
            );
            if let Ok(dj) = self.get_json(&dyn_url).await {
                if let Some(items) = dj["data"]["items"].as_array() {
                    for it in items {
                        let archive = &it["modules"]["module_dynamic"]["major"]["archive"];
                        let bvid = archive["bvid"].as_str().unwrap_or("");
                        if bvid.is_empty() {
                            continue;
                        }
                        videos.push(VideoCard {
                            bvid: bvid.to_string(),
                            aid: archive["aid"]
                                .as_str()
                                .and_then(|s| s.parse().ok())
                                .unwrap_or(0),
                            cid: 0,
                            title: archive["title"].as_str().unwrap_or("").to_string(),
                            cover: self.proxy.img_url(archive["cover"].as_str().unwrap_or("")),
                            owner_name: profile.name.clone(),
                            owner_mid: mid,
                            owner_face: profile.face.clone(),
                            views: 0,
                            danmaku: 0,
                            duration: Self::parse_duration_str(
                                archive["duration_text"].as_str().unwrap_or(""),
                            ),
                            pubdate: it["modules"]["module_author"]["pub_ts"]
                                .as_u64()
                                .unwrap_or(0),
                            badge: String::new(),
                            likes: 0,
                            is_charging_arc: false,
                            invalid: false,
                            snapshot_restored: false,
                        });
                    }
                    if total == 0 {
                        total = videos.len() as u64;
                    }
                }
            }
        }

        Ok(UpSpaceBundle {
            profile,
            videos,
            total,
        })
    }

    pub async fn search_users(&self, keyword: &str, page: u32) -> Result<Vec<UpSearchItem>, String> {
        let kw = keyword.trim();
        if kw.is_empty() {
            return Ok(vec![]);
        }
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/wbi/search/type",
                vec![
                    ("search_type".into(), "bili_user".into()),
                    ("keyword".into(), kw.to_string()),
                    ("page".into(), page.max(1).to_string()),
                ],
            )
            .await?;

        let mut users = Vec::new();
        if let Some(arr) = json["data"]["result"].as_array() {
            for u in arr {
                let mid = u["mid"].as_u64().unwrap_or(0);
                if mid == 0 {
                    continue;
                }
                users.push(UpSearchItem {
                    mid,
                    uname: Self::strip_html_tags(u["uname"].as_str().unwrap_or("")),
                    face: self.proxy.img_url(u["upic"].as_str().unwrap_or("")),
                    sign: u["usign"].as_str().unwrap_or("").to_string(),
                    fans: u["fans"].as_u64().unwrap_or(0),
                    videos: u["videos"].as_u64().unwrap_or(0),
                });
            }
        }
        Ok(users)
    }

    /* =====================================================================
       v0.4.0 FULL BILIBILI NATIVE APIs (Hot Sub-Tabs, Real PGC Bangumi,
       Comments Full, Multi-Folder Library, Cloud Watch Later, Live, Download)
       ===================================================================== */

    pub async fn fetch_popular_weekly(&self) -> Result<(String, Vec<VideoCard>), String> {
        let list_json = self
            .get_json("https://api.bilibili.com/x/web-interface/popular/series/list")
            .await?;
        let latest = &list_json["data"]["list"][0];
        let number = latest["number"].as_u64().unwrap_or(280);
        let subject = latest["name"]
            .as_str()
            .unwrap_or("每周必看")
            .to_string();
        let url = format!(
            "https://api.bilibili.com/x/web-interface/popular/series/one?number={}",
            number
        );
        let one = self.get_json(&url).await?;
        let cards = one["data"]["list"]
            .as_array()
            .map(|arr| arr.iter().filter_map(|i| self.card_from_rcmd(i)).collect())
            .unwrap_or_default();
        Ok((subject, cards))
    }

    pub async fn fetch_popular_precious(&self) -> Result<Vec<VideoCard>, String> {
        let json = self
            .get_json("https://api.bilibili.com/x/web-interface/popular/precious?page_size=50&page=1")
            .await?;
        let cards = json["data"]["list"]
            .as_array()
            .map(|arr| arr.iter().filter_map(|i| self.card_from_rcmd(i)).collect())
            .unwrap_or_default();
        Ok(cards)
    }

    pub async fn fetch_bangumi_timeline(&self, types: u8) -> Result<Vec<BangumiDay>, String> {
        let t = if types == 4 { 4 } else { 1 };
        let url = format!(
            "https://api.bilibili.com/pgc/web/timeline?types={}&before=6&after=0",
            t
        );
        let json = self.get_json(&url).await?;
        let mut days = Vec::new();
        if let Some(arr) = json["result"].as_array() {
            for d in arr {
                let episodes = d["episodes"]
                    .as_array()
                    .map(|eps| {
                        eps.iter()
                            .filter_map(|e| {
                                let sid = e["season_id"].as_u64()?;
                                Some(BangumiTimelineItem {
                                    season_id: sid,
                                    ep_id: e["episode_id"].as_u64().unwrap_or(0),
                                    title: e["title"].as_str().unwrap_or("").to_string(),
                                    cover: self
                                        .proxy
                                        .portrait_img_url(e["cover"].as_str().unwrap_or("")),
                                    pub_index: e["pub_index"].as_str().unwrap_or("").to_string(),
                                    pub_time: e["pub_time"].as_str().unwrap_or("").to_string(),
                                    published: e["published"].as_u64().unwrap_or(0) == 1,
                                    follows: e["follows"].as_str().unwrap_or("").to_string(),
                                    badge: e["badge"].as_str().unwrap_or("").to_string(),
                                })
                            })
                            .collect()
                    })
                    .unwrap_or_default();
                days.push(BangumiDay {
                    date: d["date"].as_str().unwrap_or("").to_string(),
                    day_of_week: d["day_of_week"].as_u64().unwrap_or(1) as u8,
                    is_today: d["is_today"].as_u64().unwrap_or(0) == 1,
                    episodes,
                });
            }
        }
        Ok(days)
    }

    pub async fn fetch_my_bangumi(&self, page: u32) -> Result<Vec<BangumiTimelineItem>, String> {
        let profile = self.fetch_profile().await?;
        if !profile.logged_in || profile.mid == 0 {
            return Err("NOT_LOGGED_IN".into());
        }
        let url = format!(
            "https://api.bilibili.com/x/space/bangumi/follow/list?type=1&pn={}&ps=24&vmid={}",
            page.max(1),
            profile.mid
        );
        let json = self.get_json(&url).await?;
        let mut out = Vec::new();
        if let Some(list) = json["data"]["list"].as_array() {
            for s in list {
                let Some(sid) = s["season_id"].as_u64() else {
                    continue;
                };
                out.push(BangumiTimelineItem {
                    season_id: sid,
                    ep_id: s["first_ep"].as_u64().unwrap_or(0),
                    title: s["title"].as_str().unwrap_or("").to_string(),
                    cover: self
                        .proxy
                        .portrait_img_url(s["cover"].as_str().unwrap_or("")),
                    pub_index: s["new_ep"]["index_show"]
                        .as_str()
                        .unwrap_or("")
                        .to_string(),
                    pub_time: s["progress"].as_str().unwrap_or("").to_string(),
                    published: true,
                    follows: s["season_type_name"].as_str().unwrap_or("番剧").to_string(),
                    badge: s["badge"].as_str().unwrap_or("").to_string(),
                });
            }
        }
        Ok(out)
    }

    pub async fn fetch_bangumi_detail(&self, season_id: u64) -> Result<BangumiDetail, String> {
        let url = format!(
            "https://api.bilibili.com/pgc/view/web/season?season_id={}",
            season_id
        );
        let json = self.get_json(&url).await?;
        let res = &json["result"];
        if res.is_null() {
            return Err(json["message"]
                .as_str()
                .unwrap_or("获取番剧详情失败")
                .to_string());
        }
        let episodes = res["episodes"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|e| BangumiEpisode {
                        ep_id: e["id"].as_u64().unwrap_or(0),
                        aid: e["aid"].as_u64().unwrap_or(0),
                        cid: e["cid"].as_u64().unwrap_or(0),
                        bvid: e["bvid"].as_str().unwrap_or("").to_string(),
                        title: e["title"].as_str().unwrap_or("").to_string(),
                        long_title: e["long_title"].as_str().unwrap_or("").to_string(),
                        cover: self.proxy.img_url(e["cover"].as_str().unwrap_or("")),
                        badge: e["badge"].as_str().unwrap_or("").to_string(),
                        duration: e["duration"].as_u64().unwrap_or(0) / 1000,
                    })
                    .collect()
            })
            .unwrap_or_default();

        Ok(BangumiDetail {
            season_id,
            title: res["title"].as_str().unwrap_or("").to_string(),
            evaluate: res["evaluate"].as_str().unwrap_or("").to_string(),
            cover: self
                .proxy
                .portrait_img_url(res["cover"].as_str().unwrap_or("")),
            rating: res["rating"]["score"].as_f64().unwrap_or(0.0),
            total_text: res["new_ep"]["desc"].as_str().unwrap_or("").to_string(),
            is_followed: res["user_status"]["follow"].as_u64().unwrap_or(0) == 1,
            episodes,
        })
    }

    pub async fn fetch_pgc_play_info(
        &self,
        ep_id: u64,
        cid: u64,
        requested_qn: u64,
        allow_av1: bool,
        allow_hevc: bool,
        cdn_offset: usize,
    ) -> Result<PlayInfo, String> {
        let qn = if requested_qn == 0 { 80 } else { requested_qn };
        let url = format!(
            "https://api.bilibili.com/pgc/player/web/playurl?ep_id={}&cid={}&qn={}&fnval=4048&fnver=0&fourk=1",
            ep_id, cid, qn
        );
        let dash_json = self.get_json(&url).await?;
        let data = &dash_json["result"];
        if data.is_null() {
            return Err(dash_json["message"]
                .as_str()
                .unwrap_or("无法获取番剧播放流（可能需要登录或大会员）")
                .to_string());
        }

        let mut qualities = Vec::new();
        if let (Some(qns), Some(descs)) = (
            data["accept_quality"].as_array(),
            data["accept_description"].as_array(),
        ) {
            for (q, d) in qns.iter().zip(descs.iter()) {
                if let (Some(qv), Some(dv)) = (q.as_u64(), d.as_str()) {
                    qualities.push(QualityOption {
                        qn: qv,
                        label: dv.to_string(),
                    });
                }
            }
        }

        let mut mpd_url = None;
        let mut audio_url = None;
        let mut current_qn = data["quality"].as_u64().unwrap_or(qn);
        let mut chosen_codec = "H.264".to_string();
        let mut cdn_host = String::new();
        let (block_pcdn, pref_codec) = {
            let st = self.store.lock().await;
            (st.state.prefs.block_pcdn, st.state.prefs.preferred_codec.clone())
        };
        let duration_sec = data["dash"]["duration"]
            .as_f64()
            .or_else(|| data["timelength"].as_f64().map(|ms| ms / 1000.0))
            .unwrap_or(0.0);

        if let (Some(videos), Some(audios)) = (
            data["dash"]["video"].as_array(),
            data["dash"]["audio"].as_array(),
        ) {
            if !videos.is_empty() && !audios.is_empty() {
                let mut candidates: Vec<&Value> = videos
                    .iter()
                    .filter(|v| {
                        let c = v["codecid"].as_u64().unwrap_or(7);
                        c == 7 || (c == 13 && allow_av1) || (c == 12 && allow_hevc)
                    })
                    .collect();
                if candidates.is_empty() {
                    candidates = videos.iter().collect();
                }
                let codec_rank = |v: &&Value| -> u8 {
                    let c = v["codecid"].as_u64().unwrap_or(7);
                    match pref_codec.as_str() {
                        "h264" => match c {
                            7 => 3,
                            12 => 2,
                            _ => 1,
                        },
                        "hevc" => match c {
                            12 => 3,
                            7 => 2,
                            _ => 1,
                        },
                        "av1" => match c {
                            13 => 3,
                            12 => 2,
                            _ => 1,
                        },
                        _ => match c {
                            13 => 3,
                            12 => 2,
                            _ => 1,
                        },
                    }
                };
                candidates.sort_by(|a, b| {
                    b["id"]
                        .as_u64()
                        .unwrap_or(0)
                        .cmp(&a["id"].as_u64().unwrap_or(0))
                        .then_with(|| codec_rank(b).cmp(&codec_rank(a)))
                });
                let chosen_video = candidates
                    .iter()
                    .find(|v| v["id"].as_u64().unwrap_or(0) == qn)
                    .or_else(|| candidates.iter().find(|v| v["id"].as_u64().unwrap_or(0) <= qn))
                    .or_else(|| candidates.first())
                    .copied();
                let chosen_audio = audios
                    .iter()
                    .max_by_key(|a| a["bandwidth"].as_u64().unwrap_or(0));

                if let (Some(v), Some(a)) = (chosen_video, chosen_audio) {
                    let v_ranked = Self::pick_ranked_dash_urls(v, block_pcdn);
                    let a_ranked = Self::pick_ranked_dash_urls(a, block_pcdn);
                    let (v_raw, v_host) = if v_ranked.is_empty() {
                        (String::new(), String::new())
                    } else {
                        let pick = cdn_offset % v_ranked.len();
                        let primary = v_ranked[pick].0.clone();
                        let host = v_ranked[pick].1.clone();
                        let backups: Vec<String> = v_ranked
                            .iter()
                            .enumerate()
                            .filter(|(i, _)| *i != pick)
                            .map(|(_, (u, _))| u.clone())
                            .collect();
                        self.proxy.register_failover(&primary, backups).await;
                        (primary, host)
                    };
                    let a_raw = if a_ranked.is_empty() {
                        String::new()
                    } else {
                        let pick = cdn_offset % a_ranked.len();
                        let primary = a_ranked[pick].0.clone();
                        let backups: Vec<String> = a_ranked
                            .iter()
                            .enumerate()
                            .filter(|(i, _)| *i != pick)
                            .map(|(_, (u, _))| u.clone())
                            .collect();
                        self.proxy.register_failover(&primary, backups).await;
                        primary
                    };
                    cdn_host = v_host;
                    if !v_raw.is_empty() && !a_raw.is_empty() {
                        current_qn = v["id"].as_u64().unwrap_or(current_qn);
                        chosen_codec = match v["codecid"].as_u64().unwrap_or(7) {
                            13 => "AV1".to_string(),
                            12 => "HEVC".to_string(),
                            _ => "H.264".to_string(),
                        };
                        let proxied_v = Self::xml_escape(&self.proxy.media_url(&v_raw));
                        let proxied_a = Self::xml_escape(&self.proxy.media_url(&a_raw));
                        audio_url = Some(self.proxy.media_url(&a_raw));

                        let v_mime = v["mimeType"].as_str().or_else(|| v["mime_type"].as_str()).unwrap_or("video/mp4");
                        let v_codecs = v["codecs"].as_str().unwrap_or("avc1.640032");
                        let v_bw = v["bandwidth"].as_u64().unwrap_or(2_500_000);
                        let v_w = v["width"].as_u64().unwrap_or(1920);
                        let v_h = v["height"].as_u64().unwrap_or(1080);
                        let v_fps = v["frameRate"].as_str().or_else(|| v["frame_rate"].as_str()).unwrap_or("24");
                        let v_init = v["SegmentBase"]["Initialization"].as_str().or_else(|| v["segment_base"]["initialization"].as_str()).unwrap_or("0-999");
                        let v_idx = v["SegmentBase"]["indexRange"].as_str().or_else(|| v["segment_base"]["index_range"].as_str()).unwrap_or("1000-2000");

                        let a_mime = a["mimeType"].as_str().or_else(|| a["mime_type"].as_str()).unwrap_or("audio/mp4");
                        let a_codecs = a["codecs"].as_str().unwrap_or("mp4a.40.2");
                        let a_bw = a["bandwidth"].as_u64().unwrap_or(128_000);
                        let a_init = a["SegmentBase"]["Initialization"].as_str().or_else(|| a["segment_base"]["initialization"].as_str()).unwrap_or("0-999");
                        let a_idx = a["SegmentBase"]["indexRange"].as_str().or_else(|| a["segment_base"]["index_range"].as_str()).unwrap_or("1000-2000");

                        let dur = if duration_sec > 0.0 { duration_sec } else { 1440.0 };
                        let mpd_xml = format!(
                            r#"<?xml version="1.0" encoding="UTF-8"?>
<MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static" mediaPresentationDuration="PT{dur:.3}S" minBufferTime="PT1.5S" profiles="urn:mpeg:dash:profile:isoff-on-demand:2011">
  <Period>
    <AdaptationSet mimeType="{v_mime}" startWithSAP="1" subsegmentAlignment="true">
      <Representation id="v1" codecs="{v_codecs}" bandwidth="{v_bw}" width="{v_w}" height="{v_h}" frameRate="{v_fps}">
        <BaseURL>{proxied_v}</BaseURL>
        <SegmentBase indexRange="{v_idx}">
          <Initialization range="{v_init}"/>
        </SegmentBase>
      </Representation>
    </AdaptationSet>
    <AdaptationSet mimeType="{a_mime}" startWithSAP="1" subsegmentAlignment="true">
      <Representation id="a1" codecs="{a_codecs}" bandwidth="{a_bw}">
        <BaseURL>{proxied_a}</BaseURL>
        <SegmentBase indexRange="{a_idx}">
          <Initialization range="{a_init}"/>
        </SegmentBase>
      </Representation>
    </AdaptationSet>
  </Period>
</MPD>"#
                        );
                        let mpd_id = format!("pgc_{}_{}_{}_{}", ep_id, cid, current_qn, cdn_offset);
                        mpd_url = Some(self.proxy.register_mpd(mpd_id, mpd_xml).await);
                    }
                }
            }
        }

        let mp4_url = data["durl"]
            .as_array()
            .and_then(|a| a.first())
            .and_then(|d| d["url"].as_str())
            .map(|u| self.proxy.media_url(u));

        Ok(PlayInfo {
            bvid: format!("ep{}", ep_id),
            cid,
            current_qn,
            codec: chosen_codec,
            cdn_host,
            mpd_url,
            mp4_url,
            audio_url,
            qualities,
            duration_sec,
        })
    }

    pub async fn fetch_bili_ai_summary(
        &self,
        bvid: &str,
        cid: u64,
        up_mid: u64,
    ) -> Result<Option<BiliAiSummary>, String> {
        if bvid.is_empty() || cid == 0 {
            return Ok(None);
        }
        let mut params = vec![
            ("bvid".into(), bvid.to_string()),
            ("cid".into(), cid.to_string()),
        ];
        if up_mid > 0 {
            params.push(("up_mid".into(), up_mid.to_string()));
        }
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/view/conclusion/get",
                params,
            )
            .await?;
        let model_res = &json["data"]["model_result"];
        let summary = model_res["summary"].as_str().unwrap_or("").trim().to_string();
        let outline: Vec<BiliAiOutlineItem> = model_res["outline"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let title = item["title"].as_str().unwrap_or("").trim().to_string();
                        if title.is_empty() {
                            return None;
                        }
                        let timestamp = item["timestamp"].as_u64().unwrap_or(0);
                        let points = item["part_outline"]
                            .as_array()
                            .map(|ps| {
                                ps.iter()
                                    .filter_map(|p| {
                                        let content = p["content"].as_str()?.trim().to_string();
                                        if content.is_empty() {
                                            return None;
                                        }
                                        Some(BiliAiOutlinePoint {
                                            content,
                                            timestamp: p["timestamp"].as_u64().unwrap_or(timestamp),
                                        })
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();
                        Some(BiliAiOutlineItem {
                            title,
                            timestamp,
                            points,
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();
        if summary.is_empty() && outline.is_empty() {
            return Ok(None);
        }
        Ok(Some(BiliAiSummary { summary, outline }))
    }

    pub async fn fetch_up_collections(&self, mid: u64) -> Result<Vec<UpCollection>, String> {
        let url = format!(
            "https://api.bilibili.com/x/polymer/web-space/seasons_series_list?mid={}&page_num=1&page_size=20",
            mid
        );
        let json = self.get_json(&url).await?;
        let list = &json["data"]["items_lists"];
        let mut out = Vec::new();
        for (arr_key, kind) in [("seasons_list", "season"), ("series_list", "series")] {
            if let Some(arr) = list[arr_key].as_array() {
                for item in arr {
                    let meta = &item["meta"];
                    let id = meta["season_id"]
                        .as_u64()
                        .or_else(|| meta["series_id"].as_u64())
                        .unwrap_or(0);
                    let title = meta["name"].as_str().unwrap_or("").to_string();
                    if id == 0 || title.is_empty() {
                        continue;
                    }
                    let videos: Vec<VideoCard> = item["archives"]
                        .as_array()
                        .map(|arcs| {
                            arcs.iter()
                                .filter_map(|a| {
                                    let bvid = a["bvid"].as_str()?.to_string();
                                    if bvid.is_empty() {
                                        return None;
                                    }
                                    Some(VideoCard {
                                        bvid,
                                        aid: a["aid"].as_u64().unwrap_or(0),
                                        cid: 0,
                                        title: a["title"].as_str().unwrap_or("").to_string(),
                                        cover: self.proxy.img_url(a["pic"].as_str().unwrap_or("")),
                                        owner_name: String::new(),
                                        owner_mid: mid,
                                        owner_face: String::new(),
                                        views: a["stat"]["view"].as_u64().unwrap_or(0),
                                        danmaku: 0,
                                        duration: a["duration"].as_u64().unwrap_or(0),
                                        pubdate: a["pubdate"].as_u64().unwrap_or(0),
                                        badge: String::new(),
                                        likes: 0,
                                        is_charging_arc: false,
                                        invalid: false,
                                        snapshot_restored: false,
                                    })
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    let raw_cover = meta["cover"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .unwrap_or("");
                    let cover = if !raw_cover.is_empty() {
                        self.proxy.img_url(raw_cover)
                    } else {
                        videos.first().map(|v| v.cover.clone()).unwrap_or_default()
                    };
                    out.push(UpCollection {
                        id,
                        kind: kind.to_string(),
                        title,
                        cover,
                        total: meta["total"].as_u64().unwrap_or(videos.len() as u64),
                        videos,
                    });
                }
            }
        }
        Ok(out)
    }

    pub async fn fetch_live_room_detail(&self, room_id: u64) -> Result<LiveRoomDetail, String> {
        let url = format!(
            "https://api.live.bilibili.com/room/v1/Room/get_info?room_id={}",
            room_id
        );
        let json = self.get_json(&url).await?;
        let d = &json["data"];
        let uid = d["uid"].as_u64().unwrap_or(0);
        let desc = Self::strip_html_tags(d["description"].as_str().unwrap_or(""));

        let mut is_following = false;
        if uid > 0 && self.store.lock().await.is_logged_in() {
            let rel_url = format!("https://api.bilibili.com/x/relation?fid={}", uid);
            if let Ok(rel) = self.get_json(&rel_url).await {
                let attr = rel["data"]["attribute"].as_u64().unwrap_or(0);
                if attr == 2 || attr == 6 {
                    is_following = true;
                }
            }
        }

        Ok(LiveRoomDetail {
            room_id: d["room_id"].as_u64().unwrap_or(room_id),
            uid,
            title: d["title"].as_str().unwrap_or("").to_string(),
            description: desc.trim().to_string(),
            tags: d["tags"].as_str().unwrap_or("").to_string(),
            area_name: d["area_name"].as_str().unwrap_or("").to_string(),
            attention: d["attention"].as_u64().unwrap_or(0),
            online: d["online"].as_u64().unwrap_or(0),
            live_time: d["live_time"].as_str().unwrap_or("").to_string(),
            is_following,
        })
    }

    pub async fn action_dislike_rcmd(&self, aid: u64) -> Result<String, String> {
        if let Some(csrf) = self.store.lock().await.csrf() {
            let _ = self
                .post_form(
                    "https://api.bilibili.com/x/web-interface/feedback/dislike",
                    &[
                        ("id", aid.to_string()),
                        ("goto", "av".into()),
                        ("reason_id", "1".into()),
                        ("csrf", csrf),
                    ],
                )
                .await;
        }
        Ok("已反馈「不感兴趣」并从推荐移出".into())
    }

    pub async fn export_text_file(&self, filename: &str, content: &str) -> Result<String, String> {
        let base_dir = dirs::download_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("BiliKino");
        let _ = std::fs::create_dir_all(&base_dir);
        let safe_name: String = filename
            .chars()
            .map(|c| match c {
                '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
                _ => c,
            })
            .collect();
        let target = base_dir.join(safe_name);
        std::fs::write(&target, content.as_bytes()).map_err(|e| format!("保存文件失败: {}", e))?;
        Ok(target.to_string_lossy().to_string())
    }

    pub async fn save_hd_cover(&self, raw_cover_url: &str, filename: &str) -> Result<String, String> {
        // Strip local proxy wrapper and @resize suffix to download crisp original HD cover!
        let decoded = if let Some(pos) = raw_cover_url.find("/img?url=") {
            urlencoding::decode(&raw_cover_url[pos + 9..])
                .map(|c| c.into_owned())
                .unwrap_or_else(|_| raw_cover_url.to_string())
        } else {
            raw_cover_url.to_string()
        };
        let clean_url = decoded.split('@').next().unwrap_or(&decoded).to_string();
        if !(clean_url.starts_with("http://") || clean_url.starts_with("https://")) {
            return Err("无效的封面地址".into());
        }
        let resp = self
            .http
            .get(&clean_url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .send()
            .await
            .map_err(|e| format!("下载封面失败: {}", e))?;
        let bytes = resp.bytes().await.map_err(|e| format!("读取封面失败: {}", e))?;
        let base_dir = dirs::download_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("BiliKino");
        let _ = std::fs::create_dir_all(&base_dir);
        let safe_name: String = filename
            .chars()
            .map(|c| match c {
                '\\' | '/' | ':' | '*' | '?' | '"' | '<' | '>' | '|' => '_',
                _ => c,
            })
            .collect();
        let target = base_dir.join(safe_name);
        std::fs::write(&target, &bytes).map_err(|e| format!("保存封面失败: {}", e))?;
        Ok(target.to_string_lossy().to_string())
    }

    pub async fn action_follow_bangumi(&self, season_id: u64, follow: bool) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let url = if follow {
            "https://api.bilibili.com/pgc/web/follow/add"
        } else {
            "https://api.bilibili.com/pgc/web/follow/del"
        };
        let res = self
            .post_form(url, &[("season_id", season_id.to_string()), ("csrf", csrf)])
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok(if follow { "追番成功".into() } else { "已取消追番".into() })
        } else {
            Err(res["message"].as_str().unwrap_or("追番操作失败").into())
        }
    }

    pub async fn fetch_comment_replies(
        &self,
        oid: u64,
        root: u64,
        page: u32,
    ) -> Result<Vec<CommentItem>, String> {
        let url = format!(
            "https://api.bilibili.com/x/v2/reply/reply?type=1&oid={}&root={}&pn={}&ps=15",
            oid,
            root,
            page.max(1)
        );
        let json = self.get_json(&url).await?;
        let upper_mid = json["data"]["upper"]["mid"].as_u64().unwrap_or(0);
        let list = json["data"]["replies"]
            .as_array()
            .map(|arr| arr.iter().map(|r| self.parse_comment(r, upper_mid)).collect())
            .unwrap_or_default();
        Ok(list)
    }

    pub async fn action_like_comment(
        &self,
        oid: u64,
        rpid: u64,
        like: bool,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/action",
                &[
                    ("oid", oid.to_string()),
                    ("type", "1".into()),
                    ("rpid", rpid.to_string()),
                    ("action", if like { "1".into() } else { "0".into() }),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok(if like { "已赞".into() } else { "已取消赞".into() })
        } else {
            Err(res["message"].as_str().unwrap_or("点赞评论失败").into())
        }
    }

    pub async fn reply_comment(
        &self,
        oid: u64,
        root: u64,
        parent: u64,
        message: &str,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/add",
                &[
                    ("oid", oid.to_string()),
                    ("type", "1".into()),
                    ("root", root.to_string()),
                    ("parent", parent.to_string()),
                    ("message", message.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("回复已发布".into())
        } else {
            Err(res["message"].as_str().unwrap_or("回复失败").into())
        }
    }

    pub async fn fetch_all_fav_folders(&self) -> Result<Vec<FavFolder>, String> {
        let profile = self.fetch_profile().await?;
        if !profile.logged_in || profile.mid == 0 {
            return Ok(vec![]);
        }
        let created_url = format!(
            "https://api.bilibili.com/x/v3/fav/folder/created/list-all?up_mid={}",
            profile.mid
        );
        let collected_url = format!(
            "https://api.bilibili.com/x/v3/fav/folder/collected/list?up_mid={}&pn=1&ps=20",
            profile.mid
        );
        let (c_res, s_res) = tokio::join!(self.get_json(&created_url), self.get_json(&collected_url));
        let mut folders = Vec::new();
        if let Ok(j) = c_res {
            if let Some(list) = j["data"]["list"].as_array() {
                for f in list {
                    folders.push(FavFolder {
                        id: f["id"].as_u64().unwrap_or(0),
                        title: f["title"].as_str().unwrap_or("收藏夹").to_string(),
                        media_count: f["media_count"].as_u64().unwrap_or(0),
                        fav_state: true,
                    });
                }
            }
        }
        if let Ok(j) = s_res {
            if let Some(list) = j["data"]["list"].as_array() {
                for f in list {
                    let id = f["id"].as_u64().unwrap_or(0);
                    if id == 0 || folders.iter().any(|x| x.id == id) {
                        continue;
                    }
                    folders.push(FavFolder {
                        id,
                        title: format!("订阅 · {}", f["title"].as_str().unwrap_or("合集")),
                        media_count: f["media_count"].as_u64().unwrap_or(0),
                        fav_state: false,
                    });
                }
            }
        }
        Ok(folders)
    }

    pub async fn fetch_fav_folder_medias(
        &self,
        media_id: u64,
        page: u32,
        keyword: &str,
    ) -> Result<(Vec<VideoCard>, bool), String> {
        let mut url = format!(
            "https://api.bilibili.com/x/v3/fav/resource/list?media_id={}&pn={}&ps=20",
            media_id,
            page.max(1)
        );
        if !keyword.trim().is_empty() {
            url.push_str(&format!("&keyword={}", urlencoding::encode(keyword.trim())));
        }
        let json = self.get_json(&url).await?;
        let has_more = json["data"]["has_more"].as_bool().unwrap_or(false);
        let folder_title = json["data"]["info"]["title"]
            .as_str()
            .unwrap_or("")
            .to_string();
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let mut cards = Vec::new();
        let mut new_snapshots = Vec::new();
        let mut invalid_bvids = Vec::new();

        if let Some(medias) = json["data"]["medias"].as_array() {
            for m in medias {
                let bvid = m["bvid"].as_str().unwrap_or("");
                if bvid.is_empty() {
                    continue;
                }
                let aid = m["id"].as_u64().unwrap_or(0);
                let attr = m["attr"].as_i64().unwrap_or(0);
                let raw_title = m["title"].as_str().unwrap_or("").to_string();
                let raw_cover = m["cover"].as_str().unwrap_or("").to_string();
                let raw_owner = m["upper"]["name"].as_str().unwrap_or("").to_string();
                let raw_mid = m["upper"]["mid"].as_u64().unwrap_or(0);
                let raw_intro = m["intro"].as_str().unwrap_or("").to_string();
                let duration = m["duration"].as_u64().unwrap_or(0);
                let is_invalid =
                    attr != 0 || raw_title == "已失效视频" || raw_title.trim().is_empty();

                if !is_invalid {
                    new_snapshots.push(crate::bili::store::FavSnapshotItem {
                        bvid: bvid.to_string(),
                        aid,
                        title: raw_title.clone(),
                        cover: raw_cover.clone(),
                        owner_name: raw_owner.clone(),
                        owner_mid: raw_mid,
                        intro: raw_intro,
                        duration,
                        folder_id: media_id,
                        folder_title: folder_title.clone(),
                        captured_at: ts,
                        invalid: false,
                    });
                    cards.push(VideoCard {
                        bvid: bvid.to_string(),
                        aid,
                        cid: 0,
                        title: raw_title,
                        cover: self.proxy.img_url(&raw_cover),
                        owner_name: raw_owner,
                        owner_mid: raw_mid,
                        owner_face: self.proxy.img_url(m["upper"]["face"].as_str().unwrap_or("")),
                        views: m["cnt_info"]["play"].as_u64().unwrap_or(0),
                        danmaku: m["cnt_info"]["danmaku"].as_u64().unwrap_or(0),
                        duration,
                        pubdate: m["pubtime"].as_u64().unwrap_or(0),
                        badge: String::new(),
                        likes: m["cnt_info"]["thumb_up"].as_u64().unwrap_or(0),
                        is_charging_arc: false,
                        invalid: false,
                        snapshot_restored: false,
                    });
                } else {
                    invalid_bvids.push(bvid.to_string());
                    cards.push(VideoCard {
                        bvid: bvid.to_string(),
                        aid,
                        cid: 0,
                        title: if raw_title.is_empty() {
                            "已失效视频".to_string()
                        } else {
                            raw_title
                        },
                        cover: self.proxy.img_url(&raw_cover),
                        owner_name: raw_owner,
                        owner_mid: raw_mid,
                        owner_face: self.proxy.img_url(m["upper"]["face"].as_str().unwrap_or("")),
                        views: m["cnt_info"]["play"].as_u64().unwrap_or(0),
                        danmaku: m["cnt_info"]["danmaku"].as_u64().unwrap_or(0),
                        duration,
                        pubdate: m["pubtime"].as_u64().unwrap_or(0),
                        badge: "已失效".to_string(),
                        likes: 0,
                        is_charging_arc: false,
                        invalid: true,
                        snapshot_restored: false,
                    });
                }
            }
        }

        // Persist fresh valid snapshots & restore any invalidated entries from local vault!
        if !new_snapshots.is_empty() || !invalid_bvids.is_empty() {
            let mut store = self.store.lock().await;
            if !new_snapshots.is_empty() {
                store.upsert_fav_snapshots(new_snapshots);
            }
            for card in &mut cards {
                if card.invalid {
                    if let Some(snap) = store.state.fav_snapshots.get_mut(&card.bvid) {
                        snap.invalid = true;
                        if !snap.title.is_empty() && snap.title != "已失效视频" {
                            card.title = snap.title.clone();
                            if !snap.cover.is_empty() {
                                card.cover = self.proxy.img_url(&snap.cover);
                            }
                            if !snap.owner_name.is_empty() {
                                card.owner_name = snap.owner_name.clone();
                            }
                            if snap.owner_mid > 0 {
                                card.owner_mid = snap.owner_mid;
                            }
                            if snap.duration > 0 {
                                card.duration = snap.duration;
                            }
                            card.badge = "快照已还原".to_string();
                            card.snapshot_restored = true;
                        }
                    }
                }
            }
            store.save();
        }
        Ok((cards, has_more))
    }

    pub async fn fetch_cloud_history(
        &self,
        max_oid: u64,
        view_at: u64,
        keyword: &str,
    ) -> Result<HistoryPage, String> {
        let logged_in = self.store.lock().await.is_logged_in();
        let kw = keyword.trim().to_lowercase();
        if !logged_in {
            let local = self.store.lock().await.state.history.clone();
            let filtered: Vec<LocalHistoryItem> = if kw.is_empty() {
                local
            } else {
                local
                    .into_iter()
                    .filter(|h| {
                        h.title.to_lowercase().contains(&kw)
                            || h.owner_name.to_lowercase().contains(&kw)
                    })
                    .collect()
            };
            return Ok(HistoryPage {
                items: filtered,
                max_oid: 0,
                view_at: 0,
                has_more: false,
            });
        }

        if !kw.is_empty() && max_oid == 0 && view_at == 0 {
            let search_url = format!(
                "https://api.bilibili.com/x/web-interface/history/search?pn=1&keyword={}&business=archive",
                urlencoding::encode(keyword.trim())
            );
            if let Ok(sj) = self.get_json(&search_url).await {
                if let Some(arr) = sj["data"]["list"].as_array() {
                    let found: Vec<LocalHistoryItem> = arr
                        .iter()
                        .filter_map(|i| {
                            let bvid = i["history"]["bvid"].as_str()?.to_string();
                            if bvid.is_empty() {
                                return None;
                            }
                            let clean_title = i["title"]
                                .as_str()
                                .unwrap_or("")
                                .replace("<em class=\"keyword\">", "")
                                .replace("</em>", "");
                            Some(LocalHistoryItem {
                                aid: i["history"]["oid"].as_u64().unwrap_or(0),
                                bvid,
                                cid: i["history"]["cid"].as_u64().unwrap_or(0),
                                title: clean_title,
                                cover: self.proxy.img_url(i["cover"].as_str().unwrap_or("")),
                                owner_name: i["author_name"].as_str().unwrap_or("").to_string(),
                                duration: i["duration"].as_u64().unwrap_or(0),
                                progress: i["progress"].as_f64().unwrap_or(0.0),
                                updated_at: i["view_at"].as_u64().unwrap_or(0),
                            })
                        })
                        .collect();
                    if !found.is_empty() {
                        return Ok(HistoryPage {
                            items: found,
                            max_oid: 0,
                            view_at: 0,
                            has_more: false,
                        });
                    }
                }
            }
        }

        let mut url =
            "https://api.bilibili.com/x/web-interface/history/cursor?ps=24&type=archive".to_string();
        if max_oid > 0 && view_at > 0 {
            url.push_str(&format!("&max={}&view_at={}", max_oid, view_at));
        }
        let json = self.get_json(&url).await?;
        let cursor = &json["data"]["cursor"];
        let next_max = cursor["max"].as_u64().unwrap_or(0);
        let next_view_at = cursor["view_at"].as_u64().unwrap_or(0);
        let mut items: Vec<LocalHistoryItem> = json["data"]["list"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|i| {
                        let bvid = i["history"]["bvid"].as_str()?.to_string();
                        if bvid.is_empty() {
                            return None;
                        }
                        Some(LocalHistoryItem {
                            aid: i["history"]["oid"].as_u64().unwrap_or(0),
                            bvid,
                            cid: i["history"]["cid"].as_u64().unwrap_or(0),
                            title: i["title"].as_str().unwrap_or("").to_string(),
                            cover: self.proxy.img_url(i["cover"].as_str().unwrap_or("")),
                            owner_name: i["author_name"].as_str().unwrap_or("").to_string(),
                            duration: i["duration"].as_u64().unwrap_or(0),
                            progress: i["progress"].as_f64().unwrap_or(0.0),
                            updated_at: i["view_at"].as_u64().unwrap_or(0),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();

        let has_more = !items.is_empty() && next_max > 0;
        if !kw.is_empty() {
            items.retain(|h| {
                h.title.to_lowercase().contains(&kw)
                    || h.owner_name.to_lowercase().contains(&kw)
            });
        }
        Ok(HistoryPage {
            items,
            max_oid: next_max,
            view_at: next_view_at,
            has_more,
        })
    }

    pub async fn delete_history_item(&self, aid: u64, bvid: &str) -> Result<String, String> {
        self.store.lock().await.remove_history(bvid);
        if let Some(csrf) = self.store.lock().await.csrf() {
            if aid > 0 {
                let _ = self
                    .post_form(
                        "https://api.bilibili.com/x/v2/history/delete",
                        &[("kid", format!("archive_{}", aid)), ("csrf", csrf)],
                    )
                    .await;
            }
        }
        Ok("已删除该观看记录".into())
    }

    pub async fn sync_watch_later(
        &self,
        bvid: &str,
        add: bool,
        item: Option<LocalHistoryItem>,
    ) -> Result<bool, String> {
        let csrf_opt = self.store.lock().await.csrf();
        if let Some(csrf) = csrf_opt {
            if add {
                let _ = self
                    .post_form(
                        "https://api.bilibili.com/x/v2/history/toview/add",
                        &[("bvid", bvid.to_string()), ("csrf", csrf)],
                    )
                    .await;
            } else {
                // Bilibili `/x/v2/history/toview/del` requires numeric `aid`!
                let mut aid = item.as_ref().map(|it| it.aid).unwrap_or(0);
                if aid == 0 {
                    let st = self.store.lock().await;
                    aid = st
                        .state
                        .watch_later
                        .iter()
                        .find(|w| w.bvid == bvid && w.aid > 0)
                        .map(|w| w.aid)
                        .or_else(|| {
                            st.state
                                .history
                                .iter()
                                .find(|h| h.bvid == bvid && h.aid > 0)
                                .map(|h| h.aid)
                        })
                        .unwrap_or(0);
                }
                if aid == 0 && !bvid.is_empty() {
                    let vurl = format!(
                        "https://api.bilibili.com/x/web-interface/view?bvid={}",
                        urlencoding::encode(bvid)
                    );
                    if let Ok(vj) = self.get_json(&vurl).await {
                        aid = vj["data"]["aid"].as_u64().unwrap_or(0);
                    }
                }
                if aid > 0 {
                    let _ = self
                        .post_form(
                            "https://api.bilibili.com/x/v2/history/toview/del",
                            &[("aid", aid.to_string()), ("csrf", csrf)],
                        )
                        .await;
                }
            }
        }
        let mut store = self.store.lock().await;
        if add {
            if let Some(it) = item {
                store.state.watch_later.retain(|w| w.bvid != bvid);
                store.state.watch_later.insert(0, it);
                store.state.watch_later.truncate(100);
                store.save();
            }
            Ok(true)
        } else {
            store.state.watch_later.retain(|w| w.bvid != bvid);
            store.save();
            Ok(false)
        }
    }

    pub async fn fetch_followings(&self, page: u32) -> Result<Vec<UpSearchItem>, String> {
        let profile = self.fetch_profile().await?;
        if !profile.logged_in || profile.mid == 0 {
            return Ok(vec![]);
        }
        let url = format!(
            "https://api.bilibili.com/x/relation/followings?vmid={}&pn={}&ps=50&order_type=attention",
            profile.mid,
            page.max(1)
        );
        let json = self.get_json(&url).await?;
        let mut out = Vec::new();
        if let Some(list) = json["data"]["list"].as_array() {
            for u in list {
                let mid = u["mid"].as_u64().unwrap_or(0);
                if mid == 0 {
                    continue;
                }
                out.push(UpSearchItem {
                    mid,
                    uname: u["uname"].as_str().unwrap_or("").to_string(),
                    face: self.proxy.img_url(u["face"].as_str().unwrap_or("")),
                    sign: u["sign"].as_str().unwrap_or("").to_string(),
                    fans: 0,
                    videos: 0,
                });
            }
        }
        Ok(out)
    }

    pub async fn fetch_live_rooms(
        &self,
        page: u32,
        parent_area_id: u32,
        sort_type: &str,
    ) -> Result<LiveBundle, String> {
        let logged_in = self.store.lock().await.is_logged_in();
        let safe_sort = if sort_type == "live_time" {
            "live_time"
        } else {
            "online"
        };
        let fol_web_url =
            "https://api.live.bilibili.com/xlive/web-ucenter/v1/xfetter/GetWebList?page=1&page_size=30";
        let fol_url =
            "https://api.live.bilibili.com/xlive/web-ucenter/user/following?page=1&page_size=30&ignoreRecord=1&hit_ab=true";

        let pop_fut = async {
            let url = format!(
                "https://api.live.bilibili.com/room/v3/area/getRoomList?platform=web&parent_area_id={}&cate_id=0&area_id=0&sort_type={}&page={}&page_size=24&tag_version=1",
                parent_area_id,
                safe_sort,
                page.max(1)
            );
            let res = self.get_json(&url).await;
            if let Ok(ref j) = res {
                if j["code"].as_i64() == Some(0)
                    && j["data"]["list"]
                        .as_array()
                        .map(|a| !a.is_empty())
                        .unwrap_or(false)
                {
                    return res;
                }
            }
            let fallback_url = format!(
                "https://api.live.bilibili.com/xlive/web-interface/v1/second/getListByArea?platform=web&sort={}&parent_area_id={}&area_id=0&page_size=24&page={}",
                safe_sort,
                parent_area_id,
                page.max(1)
            );
            self.get_json(&fallback_url).await
        };

        let (pop_res, fol_web_res, fol_res) = if logged_in && page <= 1 {
            tokio::join!(pop_fut, self.get_json(fol_web_url), self.get_json(fol_url))
        } else {
            (pop_fut.await, Err(String::new()), Err(String::new()))
        };

        let mut following = Vec::new();
        // 1. Primary: Official Web Live Following API (returns cover_from_user, keyframe, area_v2_name & online natively!)
        if let Ok(j) = fol_web_res {
            if let Some(rooms) = j["data"]["rooms"].as_array() {
                for r in rooms {
                    let room_id = r["room_id"]
                        .as_u64()
                        .or_else(|| r["roomid"].as_u64())
                        .unwrap_or(0);
                    if room_id == 0 {
                        continue;
                    }
                    let raw_cover = r["cover_from_user"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .or_else(|| r["keyframe"].as_str().filter(|s| !s.is_empty()))
                        .or_else(|| r["room_cover"].as_str().filter(|s| !s.is_empty()))
                        .or_else(|| r["pic"].as_str().filter(|s| !s.is_empty()))
                        .unwrap_or("");
                    following.push(LiveRoom {
                        room_id,
                        uid: r["uid"].as_u64().unwrap_or(0),
                        uname: r["uname"].as_str().unwrap_or("").to_string(),
                        face: self.proxy.img_url(r["face"].as_str().unwrap_or("")),
                        title: r["title"].as_str().unwrap_or("").to_string(),
                        cover: if raw_cover.is_empty() {
                            String::new()
                        } else {
                            self.proxy.img_url(raw_cover)
                        },
                        area_name: r["area_v2_name"]
                            .as_str()
                            .filter(|s| !s.is_empty())
                            .or_else(|| r["area_name_v2"].as_str().filter(|s| !s.is_empty()))
                            .or_else(|| r["area_name"].as_str().filter(|s| !s.is_empty()))
                            .unwrap_or("")
                            .to_string(),
                        online: r["online"].as_u64().unwrap_or(0),
                        is_following: true,
                    });
                }
            }
        }

        // 2. Fallback/Merge: user/following endpoint
        if following.is_empty() {
            if let Ok(j) = fol_res {
                if let Some(list) = j["data"]["list"].as_array() {
                    for r in list {
                        if r["live_status"].as_u64().unwrap_or(0) != 1 {
                            continue;
                        }
                        let raw_cover = r["pic"]
                            .as_str()
                            .filter(|s| !s.is_empty())
                            .or_else(|| r["cover_from_user"].as_str().filter(|s| !s.is_empty()))
                            .or_else(|| r["keyframe"].as_str().filter(|s| !s.is_empty()))
                            .or_else(|| r["room_cover"].as_str().filter(|s| !s.is_empty()))
                            .or_else(|| r["cover"].as_str().filter(|s| !s.is_empty()))
                            .unwrap_or("");
                        following.push(LiveRoom {
                            room_id: r["roomid"]
                                .as_u64()
                                .or_else(|| r["room_id"].as_u64())
                                .unwrap_or(0),
                            uid: r["uid"].as_u64().unwrap_or(0),
                            uname: r["uname"].as_str().unwrap_or("").to_string(),
                            face: self.proxy.img_url(r["face"].as_str().unwrap_or("")),
                            title: r["title"].as_str().unwrap_or("").to_string(),
                            cover: if raw_cover.is_empty() {
                                String::new()
                            } else {
                                self.proxy.img_url(raw_cover)
                            },
                            area_name: r["area_name_v2"]
                                .as_str()
                                .filter(|s| !s.is_empty())
                                .or_else(|| r["area_name"].as_str().filter(|s| !s.is_empty()))
                                .unwrap_or("")
                                .to_string(),
                            online: r["online"].as_u64().unwrap_or(0),
                            is_following: true,
                        });
                    }
                }
            }
        }

        // 3. Batch-enrich missing covers/areas/online via get_status_info_by_uids
        let missing_uids: Vec<u64> = following
            .iter()
            .filter(|r| r.uid > 0 && (r.cover.is_empty() || r.online == 0 || r.area_name.is_empty()))
            .map(|r| r.uid)
            .collect();
        if !missing_uids.is_empty() {
            let cookie = self.cookie_str().await;
            if let Ok(resp) = self
                .http
                .post("https://api.live.bilibili.com/room/v1/Room/get_status_info_by_uids")
                .header(header::ORIGIN, "https://live.bilibili.com")
                .header(header::REFERER, "https://live.bilibili.com/")
                .header(header::COOKIE, cookie)
                .json(&serde_json::json!({ "uids": missing_uids }))
                .send()
                .await
            {
                if let Ok(info_json) = resp.json::<Value>().await {
                    if let Some(map) = info_json["data"].as_object() {
                        for r in &mut following {
                            if let Some(entry) = map.get(&r.uid.to_string()) {
                                if r.cover.is_empty() {
                                    let c = entry["cover_from_user"]
                                        .as_str()
                                        .filter(|s| !s.is_empty())
                                        .or_else(|| entry["keyframe"].as_str().filter(|s| !s.is_empty()))
                                        .unwrap_or("");
                                    if !c.is_empty() {
                                        r.cover = self.proxy.img_url(c);
                                    }
                                }
                                if r.online == 0 {
                                    r.online = entry["online"].as_u64().unwrap_or(0);
                                }
                                if r.area_name.is_empty() {
                                    r.area_name = entry["area_v2_name"]
                                        .as_str()
                                        .filter(|s| !s.is_empty())
                                        .or_else(|| entry["area_name"].as_str().filter(|s| !s.is_empty()))
                                        .unwrap_or("")
                                        .to_string();
                                }
                            }
                        }
                    }
                }
            }
        }

        // 4. Final rock-solid per-room get_info enrichment for any room still missing real live cover/online
        let still_missing: Vec<(usize, u64)> = following
            .iter()
            .enumerate()
            .filter(|(_, r)| r.room_id > 0 && (r.cover.is_empty() || r.area_name.is_empty()))
            .take(18)
            .map(|(i, r)| (i, r.room_id))
            .collect();
        if !still_missing.is_empty() {
            let futs = still_missing.iter().map(|&(idx, rid)| async move {
                let u = format!(
                    "https://api.live.bilibili.com/room/v1/Room/get_info?room_id={}",
                    rid
                );
                (idx, self.get_json(&u).await.ok())
            });
            let results = futures_util::future::join_all(futs).await;
            for (idx, opt_json) in results {
                if let Some(j) = opt_json {
                    let d = &j["data"];
                    if let Some(r) = following.get_mut(idx) {
                        if r.cover.is_empty() {
                            let c = d["user_cover"]
                                .as_str()
                                .filter(|s| !s.is_empty())
                                .or_else(|| d["keyframe"].as_str().filter(|s| !s.is_empty()))
                                .unwrap_or("");
                            if !c.is_empty() {
                                r.cover = self.proxy.img_url(c);
                            }
                        }
                        if r.online == 0 {
                            r.online = d["online"].as_u64().unwrap_or(0);
                        }
                        if r.area_name.is_empty() {
                            r.area_name = d["area_name"]
                                .as_str()
                                .filter(|s| !s.is_empty())
                                .or_else(|| d["parent_area_name"].as_str().filter(|s| !s.is_empty()))
                                .unwrap_or("")
                                .to_string();
                        }
                    }
                }
            }
        }

        for r in &mut following {
            if r.area_name.is_empty() {
                r.area_name = "直播".to_string();
            }
        }

        let mut popular = Vec::new();
        if let Ok(j) = pop_res {
            if let Some(list) = j["data"]["list"].as_array() {
                for r in list {
                    let raw_cover = r["cover"]
                        .as_str()
                        .filter(|s| !s.is_empty())
                        .or_else(|| r["system_cover"].as_str().filter(|s| !s.is_empty()))
                        .or_else(|| r["user_cover"].as_str().filter(|s| !s.is_empty()))
                        .unwrap_or("");
                    popular.push(LiveRoom {
                        room_id: r["roomid"].as_u64().unwrap_or(0),
                        uid: r["uid"].as_u64().unwrap_or(0),
                        uname: r["uname"].as_str().unwrap_or("").to_string(),
                        face: self.proxy.img_url(r["face"].as_str().unwrap_or("")),
                        title: r["title"].as_str().unwrap_or("").to_string(),
                        cover: self.proxy.img_url(raw_cover),
                        area_name: r["area_name"].as_str().unwrap_or("直播").to_string(),
                        online: r["online"].as_u64().unwrap_or(0),
                        is_following: false,
                    });
                }
            }
        }
        Ok(LiveBundle { following, popular })
    }

    pub async fn get_bookmarks(&self) -> Vec<VideoBookmark> {
        let mut list = self.store.lock().await.state.bookmarks.clone();
        for b in &mut list {
            b.cover = self.normalize_local_cover(&b.cover);
        }
        list
    }

    pub async fn add_bookmark(&self, bm: VideoBookmark) {
        self.store.lock().await.add_bookmark(bm);
    }

    pub async fn delete_bookmark(&self, id: &str) {
        self.store.lock().await.delete_bookmark(id);
    }

    pub async fn fetch_hot_search(&self) -> Vec<HotSearchItem> {
        let res = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/wbi/search/square",
                vec![("limit".into(), "12".into()), ("platform".into(), "web".into())],
            )
            .await;
        let Ok(json) = res else {
            return vec![];
        };
        json["data"]["trending"]["list"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|it| {
                        let keyword = it["keyword"].as_str()?.trim().to_string();
                        if keyword.is_empty() {
                            return None;
                        }
                        let show_name = it["show_name"]
                            .as_str()
                            .filter(|s| !s.is_empty())
                            .unwrap_or(&keyword)
                            .to_string();
                        Some(HotSearchItem { keyword, show_name })
                    })
                    .take(10)
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn fetch_partition_feed(&self, rid: u32, page: u32) -> Result<Vec<VideoCard>, String> {
        let url = format!(
            "https://api.bilibili.com/x/web-interface/dynamic/region?rid={}&pn={}&ps=20",
            rid,
            page.max(1)
        );
        let json = self.get_json(&url).await?;
        let mut cards = Vec::new();
        if let Some(arr) = json["data"]["archives"].as_array() {
            for item in arr {
                if let Some(c) = self.card_from_rcmd(item) {
                    cards.push(c);
                }
            }
        }
        if cards.is_empty() && page <= 1 {
            return self.fetch_ranking(rid).await;
        }
        Ok(cards)
    }

    pub async fn fetch_online_count(&self, bvid: &str, cid: u64) -> String {
        if bvid.is_empty() || cid == 0 {
            return String::new();
        }
        let url = format!(
            "https://api.bilibili.com/x/player/online/total?bvid={}&cid={}",
            urlencoding::encode(bvid),
            cid
        );
        if let Ok(j) = self.get_json(&url).await {
            if let Some(total) = j["data"]["total"].as_str() {
                if !total.is_empty() {
                    return total.to_string();
                }
            }
        }
        String::new()
    }

    pub async fn publish_dynamic(&self, text: &str) -> Result<String, String> {
        let clean = text.trim();
        if clean.is_empty() {
            return Err("动态内容不能为空".into());
        }
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let cookie = self.cookie_str().await;
        let url = format!(
            "https://api.bilibili.com/x/dynamic/feed/create/dyn?csrf={}",
            urlencoding::encode(&csrf)
        );
        let body = serde_json::json!({
            "dyn_req": {
                "content": {
                    "contents": [{
                        "raw_text": clean,
                        "type": 1,
                        "biz_id": ""
                    }]
                },
                "scene": 1,
                "meta": {
                    "app_meta": {
                        "from": "create.dynamic.web",
                        "mobi_app": "web"
                    }
                }
            }
        });
        let resp = self
            .http
            .post(&url)
            .header(header::ORIGIN, "https://t.bilibili.com")
            .header(header::REFERER, "https://t.bilibili.com/")
            .header(header::COOKIE, cookie)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("发布动态失败: {}", e))?;
        let res: Value = resp.json().await.map_err(|e| format!("解析响应失败: {}", e))?;
        if res["code"].as_i64() == Some(0) {
            Ok("动态已发布".into())
        } else {
            Err(res["message"].as_str().unwrap_or("发布动态失败").into())
        }
    }

    pub async fn repost_dynamic(&self, dyn_id: &str, text: &str) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let cookie = self.cookie_str().await;
        let final_text = if text.trim().is_empty() {
            "转发动态".to_string()
        } else {
            text.trim().to_string()
        };
        let url = format!(
            "https://api.bilibili.com/x/dynamic/feed/create/dyn?csrf={}",
            urlencoding::encode(&csrf)
        );
        let body = serde_json::json!({
            "dyn_req": {
                "content": {
                    "contents": [{
                        "raw_text": final_text,
                        "type": 1,
                        "biz_id": ""
                    }]
                },
                "scene": 4,
                "meta": {
                    "app_meta": {
                        "from": "create.dynamic.web",
                        "mobi_app": "web"
                    }
                }
            },
            "web_repost_src": {
                "dyn_id_str": dyn_id
            }
        });
        let resp = self
            .http
            .post(&url)
            .header(header::ORIGIN, "https://t.bilibili.com")
            .header(header::REFERER, "https://t.bilibili.com/")
            .header(header::COOKIE, cookie)
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("转发动态失败: {}", e))?;
        let res: Value = resp.json().await.map_err(|e| format!("解析响应失败: {}", e))?;
        if res["code"].as_i64() == Some(0) {
            Ok("已转发动态".into())
        } else {
            Err(res["message"].as_str().unwrap_or("转发动态失败").into())
        }
    }

    pub async fn fetch_bangumi_index(
        &self,
        season_type: u32,
        order: i32,
        area: i32,
        is_finish: i32,
        year: &str,
        page: u32,
    ) -> Result<(Vec<BangumiTimelineItem>, bool), String> {
        let st = match season_type {
            1 | 4 => season_type,
            2 | 3 | 5 | 7 => season_type,
            _ => 1,
        };
        let year_val = if year.trim().is_empty() { "-1" } else { year.trim() };
        let url = format!(
            "https://api.bilibili.com/pgc/season/index/result?st={}&season_type={}&order={}&sort=0&area={}&is_finish={}&year={}&season_version=-1&spoken_language_type=-1&copyright=-1&season_status=-1&style_id=-1&page={}&pagesize=24&type=1",
            st,
            st,
            order,
            area,
            is_finish,
            urlencoding::encode(year_val),
            page.max(1)
        );
        let json = self.get_json(&url).await?;
        let data = &json["data"];
        let has_next = data["has_next"].as_i64().unwrap_or(0) == 1;
        let items = data["list"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .filter_map(|e| {
                        let season_id = e["season_id"].as_u64()?;
                        Some(BangumiTimelineItem {
                            season_id,
                            ep_id: 0,
                            title: e["title"].as_str().unwrap_or("").to_string(),
                            cover: self.proxy.portrait_img_url(e["cover"].as_str().unwrap_or("")),
                            pub_index: e["index_show"].as_str().unwrap_or("").to_string(),
                            pub_time: e["score"].as_str().unwrap_or("").to_string(),
                            published: e["is_finish"].as_i64().unwrap_or(0) == 1,
                            follows: e["order"].as_str().unwrap_or("").to_string(),
                            badge: e["badge"].as_str().unwrap_or("").to_string(),
                        })
                    })
                    .collect()
            })
            .unwrap_or_default();
        Ok((items, has_next))
    }

    pub async fn post_comment_generic(
        &self,
        oid: &str,
        rtype: u32,
        message: &str,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/add",
                &[
                    ("oid", oid.to_string()),
                    ("type", rtype.to_string()),
                    ("message", message.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("评论已发送".into())
        } else {
            Err(res["message"].as_str().unwrap_or("评论发送失败").into())
        }
    }

    pub async fn delete_comment(&self, oid: &str, rtype: u32, rpid: u64) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/del",
                &[
                    ("oid", oid.to_string()),
                    ("type", rtype.to_string()),
                    ("rpid", rpid.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok("已删除评论".into())
        } else {
            Err(res["message"].as_str().unwrap_or("删除评论失败").into())
        }
    }

    pub async fn action_like_comment_generic(
        &self,
        oid: &str,
        rtype: u32,
        rpid: u64,
        like: bool,
    ) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/reply/action",
                &[
                    ("oid", oid.to_string()),
                    ("type", rtype.to_string()),
                    ("rpid", rpid.to_string()),
                    ("action", if like { "1".into() } else { "0".into() }),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            Ok(if like { "已赞".into() } else { "已取消赞".into() })
        } else {
            Err(res["message"].as_str().unwrap_or("点赞失败").into())
        }
    }

    pub async fn create_fav_folder(
        &self,
        title: &str,
        intro: &str,
        privacy: u8,
    ) -> Result<FavFolder, String> {
        let clean = title.trim();
        if clean.is_empty() {
            return Err("收藏夹名称不能为空".into());
        }
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v3/fav/folder/add",
                &[
                    ("title", clean.to_string()),
                    ("intro", intro.trim().to_string()),
                    ("privacy", privacy.to_string()),
                    ("csrf", csrf),
                ],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            let d = &res["data"];
            Ok(FavFolder {
                id: d["id"].as_u64().unwrap_or(0),
                title: d["title"].as_str().unwrap_or(clean).to_string(),
                media_count: 0,
                fav_state: true,
            })
        } else {
            Err(res["message"].as_str().unwrap_or("创建收藏夹失败").into())
        }
    }

    pub async fn clear_watched_watch_later(&self) -> Result<String, String> {
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号".to_string())?;
        let res = self
            .post_form(
                "https://api.bilibili.com/x/v2/history/toview/del",
                &[("viewed", "true".into()), ("csrf", csrf)],
            )
            .await?;
        if res["code"].as_i64() == Some(0) {
            let mut st = self.store.lock().await;
            st.state.watch_later.retain(|w| {
                let finished = w.progress < 0.0
                    || (w.duration > 0 && w.progress >= (w.duration as f64 - 10.0).max(1.0));
                !finished
            });
            st.save();
            Ok("已清空已看完的稍后再看".into())
        } else {
            Err(res["message"].as_str().unwrap_or("清空失败").into())
        }
    }

    pub async fn fetch_following_tags(&self) -> Vec<FollowingTag> {
        let Ok(j) = self
            .get_json("https://api.bilibili.com/x/relation/tags")
            .await
        else {
            return vec![];
        };
        j["data"]
            .as_array()
            .map(|arr| {
                arr.iter()
                    .map(|t| FollowingTag {
                        tagid: t["tagid"].as_i64().unwrap_or(0),
                        name: t["name"].as_str().unwrap_or("分组").to_string(),
                        count: t["count"].as_u64().unwrap_or(0),
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub async fn fetch_followings_by_tag(
        &self,
        tag_id: i64,
        page: u32,
    ) -> Result<Vec<UpSearchItem>, String> {
        let profile = self.fetch_profile().await?;
        if !profile.logged_in || profile.mid == 0 {
            return Ok(vec![]);
        }
        let url = format!(
            "https://api.bilibili.com/x/relation/tag?mid={}&tagid={}&pn={}&ps=50",
            profile.mid,
            tag_id,
            page.max(1)
        );
        let json = self.get_json(&url).await?;
        let mut out = Vec::new();
        if let Some(list) = json["data"].as_array() {
            for u in list {
                let mid = u["mid"].as_u64().unwrap_or(0);
                if mid == 0 {
                    continue;
                }
                out.push(UpSearchItem {
                    mid,
                    uname: u["uname"].as_str().unwrap_or("").to_string(),
                    face: self.proxy.img_url(u["face"].as_str().unwrap_or("")),
                    sign: u["sign"].as_str().unwrap_or("").to_string(),
                    fans: 0,
                    videos: 0,
                });
            }
        }
        Ok(out)
    }

    pub async fn fetch_live_play_url(&self, room_id: u64) -> Result<String, String> {
        let info = self.fetch_live_play_info(room_id, 10000).await?;
        Ok(info.stream_url)
    }

    pub async fn fetch_live_play_info(
        &self,
        room_id: u64,
        qn: u64,
    ) -> Result<LivePlayInfo, String> {
        let req_qn = if qn == 0 { 10000 } else { qn };
        let url = format!(
            "https://api.live.bilibili.com/xlive/web-room/v2/index/getRoomPlayInfo?room_id={}&protocol=0,1&format=0,1,2&codec=0,1&qn={}&platform=web",
            room_id, req_qn
        );
        let json = self.get_json(&url).await?;
        let playurl = &json["data"]["playurl_info"]["playurl"];
        let streams = playurl["stream"]
            .as_array()
            .ok_or_else(|| "无法获取直播流（主播可能未开播）".to_string())?;

        let mut qn_desc_map: HashMap<u64, String> = HashMap::new();
        if let Some(descs) = playurl["g_qn_desc"].as_array() {
            for d in descs {
                if let (Some(q), Some(desc)) = (d["qn"].as_u64(), d["desc"].as_str()) {
                    qn_desc_map.insert(q, desc.to_string());
                }
            }
        }

        let mut best_current_qn = req_qn;
        let mut best_qualities: Vec<QualityOption> = Vec::new();
        let mut lines: Vec<LiveLineOption> = Vec::new();
        let mut seen_urls = std::collections::HashSet::new();

        for protocol in ["http_hls", "http_stream"] {
            let Some(st) = streams
                .iter()
                .find(|s| s["protocol_name"].as_str() == Some(protocol))
            else {
                continue;
            };
            let Some(formats) = st["format"].as_array() else {
                continue;
            };
            for fmt in formats {
                let fmt_name = fmt["format_name"].as_str().unwrap_or("");
                let Some(codecs) = fmt["codec"].as_array() else {
                    continue;
                };
                if let Some(codec) = codecs.first() {
                    let base_url = codec["base_url"].as_str().unwrap_or("");
                    if base_url.is_empty() {
                        continue;
                    }
                    let current_qn = codec["current_qn"].as_u64().unwrap_or(req_qn);
                    if best_qualities.is_empty() {
                        best_current_qn = current_qn;
                        let mut qualities: Vec<QualityOption> = codec["accept_qn"]
                            .as_array()
                            .map(|arr| {
                                arr.iter()
                                    .filter_map(|v| v.as_u64())
                                    .map(|q| QualityOption {
                                        qn: q,
                                        label: qn_desc_map
                                            .get(&q)
                                            .cloned()
                                            .unwrap_or_else(|| match q {
                                                10000 => "原画".into(),
                                                400 => "蓝光".into(),
                                                250 => "超清".into(),
                                                150 => "高清".into(),
                                                _ => format!("{}P", q),
                                            }),
                                    })
                                    .collect()
                            })
                            .unwrap_or_default();
                        if qualities.is_empty() {
                            qualities.push(QualityOption {
                                qn: current_qn,
                                label: "原画".into(),
                            });
                        }
                        best_qualities = qualities;
                    }

                    if let Some(url_infos) = codec["url_info"].as_array() {
                        for info in url_infos {
                            let host = info["host"].as_str().unwrap_or("");
                            let extra = info["extra"].as_str().unwrap_or("");
                            if host.is_empty() {
                                continue;
                            }
                            let full = format!("{}{}{}", host, base_url, extra);
                            if !seen_urls.insert(full.clone()) {
                                continue;
                            }
                            let (proto_tag, stream_url) = if protocol == "http_hls" {
                                ("hls", self.proxy.hls_url(&full))
                            } else {
                                ("flv", self.proxy.media_url(&full))
                            };
                            let idx = lines.len() + 1;
                            let proto_label = if protocol == "http_hls" {
                                if fmt_name == "fmp4" {
                                    "HLS-fMP4"
                                } else {
                                    "HLS"
                                }
                            } else {
                                "FLV"
                            };
                            let name = if idx == 1 {
                                format!("主线 · {}", proto_label)
                            } else {
                                format!("线路 {} · {}", idx, proto_label)
                            };
                            lines.push(LiveLineOption {
                                name,
                                stream_url,
                                protocol: proto_tag.to_string(),
                                host: host
                                    .trim_start_matches("https://")
                                    .trim_start_matches("http://")
                                    .to_string(),
                            });
                            if lines.len() >= 8 {
                                break;
                            }
                        }
                    }
                }
            }
        }

        // Only expose WebView2/hls.js-playable HLS lines when available (prevents FLV black-screen!)
        let has_hls = lines.iter().any(|l| l.protocol == "hls");
        if has_hls {
            lines.retain(|l| l.protocol == "hls");
            for (idx, l) in lines.iter_mut().enumerate() {
                let proto_label = if l.name.contains("fMP4") { "HLS-fMP4" } else { "HLS" };
                l.name = if idx == 0 {
                    format!("主线 · {}", proto_label)
                } else {
                    format!("线路 {} · {}", idx + 1, proto_label)
                };
            }
        }

        if let Some(first) = lines.first() {
            return Ok(LivePlayInfo {
                room_id,
                stream_url: first.stream_url.clone(),
                current_qn: best_current_qn,
                qualities: best_qualities,
                lines,
            });
        }
        Err("未找到可用的直播流地址".into())
    }

    async fn resolve_real_live_room_id(&self, room_id: u64) -> u64 {
        if room_id == 0 || room_id >= 100_000 {
            return room_id;
        }
        let url = format!(
            "https://api.live.bilibili.com/room/v1/Room/get_info?room_id={}",
            room_id
        );
        if let Ok(j) = self.get_json(&url).await {
            if let Some(real) = j["data"]["room_id"].as_u64() {
                if real > 0 {
                    return real;
                }
            }
        }
        room_id
    }

    pub async fn fetch_live_danmu_info(&self, room_id: u64) -> Result<(u64, String, String, String), String> {
        let real_room_id = self.resolve_real_live_room_id(room_id).await;
        let uid = {
            let s = self.store.lock().await;
            s.state
                .cookies
                .get("DedeUserID")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0)
        };
        let buvid = {
            self.ensure_buvid().await;
            self.store
                .lock()
                .await
                .state
                .cookies
                .get("buvid3")
                .cloned()
                .unwrap_or_default()
        };

        let json = self
            .get_wbi_json(
                "https://api.live.bilibili.com/xlive/web-room/v1/index/getDanmuInfo",
                vec![("id".into(), real_room_id.to_string()), ("type".into(), "0".into())],
            )
            .await
            .unwrap_or(Value::Null);

        let token = json["data"]["token"].as_str().unwrap_or("").to_string();
        let ws_url = json["data"]["host_list"]
            .as_array()
            .and_then(|list| list.first())
            .and_then(|h| {
                let host = h["host"].as_str()?;
                let port = h["wss_port"].as_u64().unwrap_or(443);
                Some(format!("wss://{}:{}/sub", host, port))
            })
            .unwrap_or_else(|| "wss://broadcastlv.chat.bilibili.com:443/sub".into());

        Ok((uid, buvid, ws_url, token))
    }

    pub async fn send_live_danmaku(&self, room_id: u64, msg: &str) -> Result<String, String> {
        let real_room_id = self.resolve_real_live_room_id(room_id).await;
        let clean = msg.trim();
        if clean.is_empty() {
            return Err("弹幕不能为空".into());
        }
        let csrf = self
            .store
            .lock()
            .await
            .csrf()
            .ok_or_else(|| "请先扫码登录 B站账号再发直播弹幕".to_string())?;
        let rnd = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs()
            .to_string();

        let json = self
            .post_form(
                "https://api.live.bilibili.com/msg/send",
                &[
                    ("bubble", "0".into()),
                    ("msg", clean.to_string()),
                    ("color", "16777215".into()),
                    ("mode", "1".into()),
                    ("fontsize", "25".into()),
                    ("rnd", rnd),
                    ("roomid", real_room_id.to_string()),
                    ("csrf", csrf.clone()),
                    ("csrf_token", csrf),
                ],
            )
            .await?;
        let code = json["code"].as_i64().unwrap_or(-1);
        if code == 0 {
            Ok("发送成功".into())
        } else {
            Err(json["message"]
                .as_str()
                .or_else(|| json["msg"].as_str())
                .unwrap_or("直播弹幕发送失败")
                .to_string())
        }
    }

    pub async fn resolve_input(&self, raw: &str) -> Result<ResolvedInput, String> {
        let mut s = raw.trim().to_string();
        if s.is_empty() {
            return Ok(ResolvedInput {
                kind: "search".into(),
                bvid: String::new(),
                season_id: 0,
                ep_id: 0,
                room_id: 0,
                keyword: String::new(),
            });
        }

        // Expand b23.tv short links by following redirects
        if s.contains("b23.tv/") {
            let target_url = if s.starts_with("http://") || s.starts_with("https://") {
                s.clone()
            } else if let Some(pos) = s.find("b23.tv/") {
                format!("https://{}", s[pos..].split_whitespace().next().unwrap_or(""))
            } else {
                s.clone()
            };
            if let Ok(resp) = self.http.get(&target_url).send().await {
                s = resp.url().to_string();
            }
        }

        // 1. Direct BV id anywhere in text/URL
        if let Some(bvid) = extract_bvid(&s) {
            return Ok(ResolvedInput {
                kind: "video".into(),
                bvid,
                season_id: 0,
                ep_id: 0,
                room_id: 0,
                keyword: raw.trim().to_string(),
            });
        }

        // 2. Direct av id (av123456)
        if let Some(aid) = extract_prefixed_num(&s, "av") {
            let url = format!("https://api.bilibili.com/x/web-interface/view?aid={}", aid);
            if let Ok(j) = self.get_json(&url).await {
                if let Some(bvid) = j["data"]["bvid"].as_str() {
                    if !bvid.is_empty() {
                        return Ok(ResolvedInput {
                            kind: "video".into(),
                            bvid: bvid.to_string(),
                            season_id: 0,
                            ep_id: 0,
                            room_id: 0,
                            keyword: raw.trim().to_string(),
                        });
                    }
                }
            }
        }

        // 3. Bangumi season (ss12345) or episode (ep12345)
        if let Some(season_id) = extract_prefixed_num(&s, "ss") {
            return Ok(ResolvedInput {
                kind: "bangumi".into(),
                bvid: String::new(),
                season_id,
                ep_id: 0,
                room_id: 0,
                keyword: raw.trim().to_string(),
            });
        }
        if let Some(ep_id) = extract_prefixed_num(&s, "ep") {
            let url = format!(
                "https://api.bilibili.com/pgc/view/web/season?ep_id={}",
                ep_id
            );
            if let Ok(j) = self.get_json(&url).await {
                let season_id = j["result"]["season_id"].as_u64().unwrap_or(0);
                if season_id > 0 {
                    return Ok(ResolvedInput {
                        kind: "bangumi".into(),
                        bvid: String::new(),
                        season_id,
                        ep_id,
                        room_id: 0,
                        keyword: raw.trim().to_string(),
                    });
                }
            }
        }

        // 4. Live room URL (live.bilibili.com/12345)
        if let Some(pos) = s.find("live.bilibili.com/") {
            let tail = &s[pos + "live.bilibili.com/".len()..];
            let digits: String = tail.chars().take_while(|c| c.is_ascii_digit()).collect();
            if let Ok(raw_room_id) = digits.parse::<u64>() {
                if raw_room_id > 0 {
                    let real_room_id = self.resolve_real_live_room_id(raw_room_id).await;
                    return Ok(ResolvedInput {
                        kind: "live".into(),
                        bvid: String::new(),
                        season_id: 0,
                        ep_id: 0,
                        room_id: real_room_id,
                        keyword: raw.trim().to_string(),
                    });
                }
            }
        }

        Ok(ResolvedInput {
            kind: "search".into(),
            bvid: String::new(),
            season_id: 0,
            ep_id: 0,
            room_id: 0,
            keyword: raw.trim().to_string(),
        })
    }

    pub async fn search_bangumi(
        &self,
        keyword: &str,
        page: u32,
    ) -> Result<Vec<BangumiTimelineItem>, String> {
        let mut out = Vec::new();
        let mut seen_seasons = std::collections::HashSet::new();
        for stype in ["media_bangumi", "media_ft"] {
            let res = self
                .get_wbi_json(
                    "https://api.bilibili.com/x/web-interface/wbi/search/type",
                    vec![
                        ("search_type".into(), stype.into()),
                        ("keyword".into(), keyword.to_string()),
                        ("page".into(), page.max(1).to_string()),
                    ],
                )
                .await;
            if let Ok(json) = res {
                if let Some(arr) = json["data"]["result"].as_array() {
                    for item in arr {
                        let season_id = item["season_id"].as_u64().unwrap_or(0);
                        if season_id == 0 || !seen_seasons.insert(season_id) {
                            continue;
                        }
                        let raw_title = item["title"].as_str().unwrap_or("");
                        let title = raw_title
                            .replace("<em class=\"keyword\">", "")
                            .replace("</em>", "");
                        out.push(BangumiTimelineItem {
                            season_id,
                            ep_id: 0,
                            title,
                            cover: self
                                .proxy
                                .portrait_img_url(item["cover"].as_str().unwrap_or("")),
                            pub_index: item["index_show"]
                                .as_str()
                                .or_else(|| item["season_type_name"].as_str())
                                .unwrap_or("")
                                .to_string(),
                            pub_time: item["areas"].as_str().unwrap_or("").to_string(),
                            published: true,
                            follows: item["media_score"]["score"]
                                .as_f64()
                                .map(|sc| format!("{:.1}分", sc))
                                .unwrap_or_default(),
                            badge: item["badges"]
                                .as_array()
                                .and_then(|b| b.first())
                                .and_then(|b| b["text"].as_str())
                                .unwrap_or("")
                                .to_string(),
                        });
                    }
                }
            }
        }
        Ok(out)
    }

    pub async fn search_live(&self, keyword: &str, page: u32) -> Result<Vec<LiveRoom>, String> {
        let json = self
            .get_wbi_json(
                "https://api.bilibili.com/x/web-interface/wbi/search/type",
                vec![
                    ("search_type".into(), "live_room".into()),
                    ("keyword".into(), keyword.to_string()),
                    ("page".into(), page.max(1).to_string()),
                ],
            )
            .await?;

        let mut out = Vec::new();
        if let Some(arr) = json["data"]["result"].as_array() {
            for r in arr {
                let room_id = r["roomid"].as_u64().unwrap_or(0);
                if room_id == 0 {
                    continue;
                }
                let raw_title = r["title"].as_str().unwrap_or("");
                let title = raw_title
                    .replace("<em class=\"keyword\">", "")
                    .replace("</em>", "");
                out.push(LiveRoom {
                    room_id,
                    uid: r["uid"].as_u64().unwrap_or(0),
                    uname: r["uname"].as_str().unwrap_or("").to_string(),
                    face: self.proxy.img_url(r["uface"].as_str().unwrap_or("")),
                    title,
                    cover: self.proxy.img_url(
                        r["user_cover"]
                            .as_str()
                            .or_else(|| r["cover"].as_str())
                            .unwrap_or(""),
                    ),
                    area_name: r["cate_name"].as_str().unwrap_or("直播").to_string(),
                    online: r["online"].as_u64().unwrap_or(0),
                    is_following: false,
                });
            }
        }
        Ok(out)
    }

    pub async fn fetch_messages(&self) -> Result<MessagesBundle, String> {
        if !self.store.lock().await.is_logged_in() {
            return Ok(MessagesBundle {
                unread_reply: 0,
                unread_like: 0,
                unread_at: 0,
                replies: Vec::new(),
                likes: Vec::new(),
            });
        }
        let (unread_res, reply_res, like_res) = tokio::join!(
            self.get_json("https://api.bilibili.com/x/msgfeed/unread"),
            self.get_json("https://api.bilibili.com/x/msgfeed/reply?platform=web"),
            self.get_json("https://api.bilibili.com/x/msgfeed/like?platform=web")
        );

        let (unread_reply, unread_like, unread_at) = if let Ok(u) = unread_res {
            (
                u["data"]["reply"].as_u64().unwrap_or(0),
                u["data"]["like"].as_u64().unwrap_or(0),
                u["data"]["at"].as_u64().unwrap_or(0),
            )
        } else {
            (0, 0, 0)
        };

        let mut replies = Vec::new();
        if let Ok(r) = reply_res {
            if let Some(items) = r["data"]["items"].as_array() {
                for it in items.iter().take(20) {
                    let uri = it["item"]["uri"].as_str().unwrap_or("").to_string();
                    let bvid = extract_bvid(&uri).unwrap_or_default();
                    replies.push(MessageNotice {
                        id: it["id"].as_u64().unwrap_or(0),
                        uname: it["user"]["nickname"].as_str().unwrap_or("用户").to_string(),
                        avatar: self.proxy.img_url(it["user"]["avatar"].as_str().unwrap_or("")),
                        text: it["item"]["source_content"]
                            .as_str()
                            .unwrap_or("")
                            .to_string(),
                        source_title: it["item"]["title"]
                            .as_str()
                            .or_else(|| it["item"]["target_reply_content"].as_str())
                            .unwrap_or("")
                            .to_string(),
                        bvid,
                        uri,
                        time: it["reply_time"].as_u64().unwrap_or(0),
                        kind: "reply".into(),
                    });
                }
            }
        }

        let mut likes = Vec::new();
        if let Ok(l) = like_res {
            if let Some(items) = l["data"]["total"]["items"].as_array() {
                for it in items.iter().take(20) {
                    let uri = it["item"]["uri"].as_str().unwrap_or("").to_string();
                    let bvid = extract_bvid(&uri).unwrap_or_default();
                    let first_user = it["users"].as_array().and_then(|u| u.first());
                    let uname = first_user
                        .and_then(|u| u["nickname"].as_str())
                        .unwrap_or("用户")
                        .to_string();
                    let count = it["counts"].as_u64().unwrap_or(1);
                    let display_name = if count > 1 {
                        format!("{} 等 {} 人", uname, count)
                    } else {
                        uname
                    };
                    likes.push(MessageNotice {
                        id: it["id"].as_u64().unwrap_or(0),
                        uname: display_name,
                        avatar: self.proxy.img_url(
                            first_user
                                .and_then(|u| u["avatar"].as_str())
                                .unwrap_or(""),
                        ),
                        text: "赞了你的评论或视频".into(),
                        source_title: it["item"]["title"].as_str().unwrap_or("").to_string(),
                        bvid,
                        uri,
                        time: it["like_time"].as_u64().unwrap_or(0),
                        kind: "like".into(),
                    });
                }
            }
        }

        Ok(MessagesBundle {
            unread_reply,
            unread_like,
            unread_at,
            replies,
            likes,
        })
    }

    pub async fn download_media_to_downloads(
        &self,
        app: &AppHandle,
        task_id: &str,
        title: &str,
        kind: &str,
        media_url: &str,
        filename: &str,
    ) -> Result<String, String> {
        let base_dir = dirs::download_dir()
            .or_else(dirs::desktop_dir)
            .unwrap_or_else(|| std::path::PathBuf::from("."))
            .join("BiliKino");
        std::fs::create_dir_all(&base_dir)
            .map_err(|e| format!("无法创建下载目录: {}", e))?;

        let safe_name: String = filename
            .chars()
            .map(|c| match c {
                '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
                _ => c,
            })
            .take(110)
            .collect();
        let target = base_dir.join(safe_name);
        let target_str = target.to_string_lossy().into_owned();

        let resp = self
            .http
            .get(media_url)
            .header(header::REFERER, "https://www.bilibili.com/")
            .send()
            .await
            .map_err(|e| format!("下载连接失败: {}", e))?;
        if !resp.status().is_success() {
            let err = format!("下载失败 HTTP {}", resp.status());
            let _ = app.emit(
                "download-progress",
                DownloadProgressEvent {
                    task_id: task_id.to_string(),
                    title: title.to_string(),
                    kind: kind.to_string(),
                    downloaded: 0,
                    total: 0,
                    speed_bps: 0,
                    status: "error".into(),
                    file_path: String::new(),
                    error: err.clone(),
                },
            );
            return Err(err);
        }

        let total = resp.content_length().unwrap_or(0);
        let mut file = tokio::fs::File::create(&target)
            .await
            .map_err(|e| format!("无法写入文件: {}", e))?;
        let mut stream = resp.bytes_stream();
        let mut downloaded: u64 = 0;
        let started = Instant::now();
        let mut last_emit = Instant::now();

        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: task_id.to_string(),
                title: title.to_string(),
                kind: kind.to_string(),
                downloaded: 0,
                total,
                speed_bps: 0,
                status: "downloading".into(),
                file_path: target_str.clone(),
                error: String::new(),
            },
        );

        while let Some(chunk) = stream.next().await {
            let bytes = match chunk {
                Ok(b) => b,
                Err(e) => {
                    let err = format!("下载中断: {}", e);
                    let _ = app.emit(
                        "download-progress",
                        DownloadProgressEvent {
                            task_id: task_id.to_string(),
                            title: title.to_string(),
                            kind: kind.to_string(),
                            downloaded,
                            total,
                            speed_bps: 0,
                            status: "error".into(),
                            file_path: target_str.clone(),
                            error: err.clone(),
                        },
                    );
                    return Err(err);
                }
            };
            file.write_all(&bytes)
                .await
                .map_err(|e| format!("磁盘写入失败: {}", e))?;
            downloaded += bytes.len() as u64;

            if last_emit.elapsed().as_millis() >= 160 {
                let elapsed = started.elapsed().as_secs_f64().max(0.05);
                let speed_bps = (downloaded as f64 / elapsed) as u64;
                let _ = app.emit(
                    "download-progress",
                    DownloadProgressEvent {
                        task_id: task_id.to_string(),
                        title: title.to_string(),
                        kind: kind.to_string(),
                        downloaded,
                        total,
                        speed_bps,
                        status: "downloading".into(),
                        file_path: target_str.clone(),
                        error: String::new(),
                    },
                );
                last_emit = Instant::now();
            }
        }
        file.flush().await.ok();

        let elapsed = started.elapsed().as_secs_f64().max(0.05);
        let speed_bps = (downloaded as f64 / elapsed) as u64;
        let _ = app.emit(
            "download-progress",
            DownloadProgressEvent {
                task_id: task_id.to_string(),
                title: title.to_string(),
                kind: kind.to_string(),
                downloaded,
                total: if total > 0 { total } else { downloaded },
                speed_bps,
                status: "done".into(),
                file_path: target_str.clone(),
                error: String::new(),
            },
        );
        Ok(target_str)
    }
}

/* -------------------------------------------------------------------------- */
/* Danmaku Protobuf (DmSegMobileReply) + Raw-Deflate XML Helpers & URL Parser */
/* -------------------------------------------------------------------------- */

fn read_varint(buf: &[u8], pos: &mut usize) -> Option<u64> {
    let mut val = 0u64;
    let mut shift = 0u32;
    while *pos < buf.len() && shift < 64 {
        let b = buf[*pos];
        *pos += 1;
        val |= ((b & 0x7F) as u64) << shift;
        if (b & 0x80) == 0 {
            return Some(val);
        }
        shift += 7;
    }
    None
}

fn skip_field(buf: &[u8], pos: &mut usize, wire_type: u64) -> bool {
    match wire_type {
        0 => read_varint(buf, pos).is_some(),
        1 => {
            if *pos + 8 <= buf.len() {
                *pos += 8;
                true
            } else {
                false
            }
        }
        2 => {
            if let Some(len) = read_varint(buf, pos) {
                let len = len as usize;
                if *pos + len <= buf.len() {
                    *pos += len;
                    return true;
                }
            }
            false
        }
        5 if *pos + 4 <= buf.len() => {
            *pos += 4;
            true
        }
        _ => false,
    }
}

fn parse_dm_elem(buf: &[u8]) -> Option<DanmakuItem> {
    let mut pos = 0usize;
    let mut progress_ms: u64 = 0;
    let mut mode: u8 = 1;
    let mut font_size: u8 = 25;
    let mut color_int: u32 = 0xFFFFFF;
    let mut text = String::new();

    while pos < buf.len() {
        let tag = read_varint(buf, &mut pos)?;
        let field = tag >> 3;
        let wire = tag & 0x07;
        match (field, wire) {
            (2, 0) => progress_ms = read_varint(buf, &mut pos)?,
            (3, 0) => mode = read_varint(buf, &mut pos)? as u8,
            (4, 0) => font_size = read_varint(buf, &mut pos)? as u8,
            (5, 0) => color_int = read_varint(buf, &mut pos)? as u32,
            (7, 2) => {
                let len = read_varint(buf, &mut pos)? as usize;
                if pos + len > buf.len() {
                    return None;
                }
                text = String::from_utf8_lossy(&buf[pos..pos + len])
                    .trim()
                    .to_string();
                pos += len;
            }
            _ => {
                if !skip_field(buf, &mut pos, wire) {
                    break;
                }
            }
        }
    }

    if text.is_empty() {
        return None;
    }
    Some(DanmakuItem {
        time: progress_ms as f64 / 1000.0,
        mode,
        font_size: if font_size == 0 { 25 } else { font_size },
        color: format!("#{:06X}", color_int & 0xFFFFFF),
        text,
    })
}

pub fn parse_dm_seg_protobuf(buf: &[u8]) -> Vec<DanmakuItem> {
    let mut out = Vec::new();
    let mut pos = 0usize;
    while pos < buf.len() {
        let Some(tag) = read_varint(buf, &mut pos) else {
            break;
        };
        let field = tag >> 3;
        let wire = tag & 0x07;
        if field == 1 && wire == 2 {
            let Some(len) = read_varint(buf, &mut pos) else {
                break;
            };
            let len = len as usize;
            if pos + len > buf.len() {
                break;
            }
            if let Some(item) = parse_dm_elem(&buf[pos..pos + len]) {
                out.push(item);
            }
            pos += len;
        } else if !skip_field(buf, &mut pos, wire) {
            break;
        }
    }
    out
}

fn decode_danmaku_xml_bytes(raw_bytes: &[u8]) -> String {
    if raw_bytes.starts_with(b"<?xml") || raw_bytes.starts_with(b"<i>") {
        return String::from_utf8_lossy(raw_bytes).into_owned();
    }
    let mut raw_dec = DeflateDecoder::new(raw_bytes);
    let mut s = String::new();
    if raw_dec.read_to_string(&mut s).is_ok() && s.contains("<d ") {
        return s;
    }
    let mut zlib_dec = ZlibDecoder::new(raw_bytes);
    let mut s2 = String::new();
    if zlib_dec.read_to_string(&mut s2).is_ok() && s2.contains("<d ") {
        return s2;
    }
    let mut gz_dec = GzDecoder::new(raw_bytes);
    let mut s3 = String::new();
    if gz_dec.read_to_string(&mut s3).is_ok() && s3.contains("<d ") {
        return s3;
    }
    String::from_utf8_lossy(raw_bytes).into_owned()
}

fn parse_danmaku_xml(xml_text: &str) -> Vec<DanmakuItem> {
    let mut reader = Reader::from_str(xml_text);
    let mut items = Vec::new();
    let mut current_p: Option<String> = None;

    loop {
        match reader.read_event() {
            Ok(Event::Start(ref e)) if e.name().as_ref() == b"d" => {
                current_p = e
                    .attributes()
                    .filter_map(|a| a.ok())
                    .find(|a| a.key.as_ref() == b"p")
                    .and_then(|a| String::from_utf8(a.value.to_vec()).ok());
            }
            Ok(Event::Text(e)) => {
                if let Some(p_attr) = current_p.take() {
                    let text = e.unescape().unwrap_or_default().trim().to_string();
                    if text.is_empty() {
                        continue;
                    }
                    let parts: Vec<&str> = p_attr.split(',').collect();
                    if parts.len() >= 4 {
                        let time = parts[0].parse::<f64>().unwrap_or(0.0);
                        let mode = parts[1].parse::<u8>().unwrap_or(1);
                        let font_size = parts[2].parse::<u8>().unwrap_or(25);
                        let color_int = parts[3].parse::<u32>().unwrap_or(0xFFFFFF);
                        let color = format!("#{:06X}", color_int & 0xFFFFFF);
                        items.push(DanmakuItem {
                            time,
                            mode,
                            font_size,
                            color,
                            text,
                        });
                    }
                }
            }
            Ok(Event::End(ref e)) if e.name().as_ref() == b"d" => {
                current_p = None;
            }
            Ok(Event::Eof) => break,
            Err(_) => break,
            _ => {}
        }
    }
    items
}

fn extract_bvid(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    if bytes.len() < 12 {
        return None;
    }
    for i in 0..=bytes.len() - 12 {
        if bytes[i] == b'B' && bytes[i + 1] == b'V' && bytes[i + 2] == b'1' {
            let cand = &input[i..i + 12];
            if cand.bytes().all(|b| b.is_ascii_alphanumeric()) {
                return Some(cand.to_string());
            }
        }
    }
    None
}

fn extract_prefixed_num(input: &str, prefix: &str) -> Option<u64> {
    let lower = input.to_ascii_lowercase();
    let mut start = 0;
    while let Some(idx) = lower[start..].find(prefix) {
        let abs = start + idx;
        let prev_ok = abs == 0 || !lower.as_bytes()[abs - 1].is_ascii_alphanumeric();
        let after = &lower[abs + prefix.len()..];
        let digits: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
        if prev_ok && digits.len() >= 2 {
            if let Ok(n) = digits.parse::<u64>() {
                return Some(n);
            }
        }
        start = abs + prefix.len();
    }
    None
}

#[cfg(test)]
mod danmaku_tests {
    use super::*;

    #[test]
    fn parses_protobuf_danmaku_segment() {
        // Build a synthetic DmSegMobileReply with 1 DanmakuElem:
        // field 2 (progress=12500ms -> 12.5s), field 3 (mode=1), field 4 (fontsize=25),
        // field 5 (color=0x00AEEC = 44780), field 7 (content="前方高能")
        let mut elem = Vec::new();
        // field 2: varint 12500 (0xD4 0x61)
        elem.extend_from_slice(&[0x10, 0xD4, 0x61]);
        // field 3: varint 1
        elem.extend_from_slice(&[0x18, 0x01]);
        // field 4: varint 25
        elem.extend_from_slice(&[0x20, 0x19]);
        // field 5: varint 44780 (0xEC 0xDD 0x02)
        elem.extend_from_slice(&[0x28, 0xEC, 0xDD, 0x02]);
        // field 7: string "前方高能" (12 bytes)
        let msg = "前方高能".as_bytes();
        elem.push(0x3A);
        elem.push(msg.len() as u8);
        elem.extend_from_slice(msg);

        let mut reply = Vec::new();
        reply.push(0x0A);
        reply.push(elem.len() as u8);
        reply.extend_from_slice(&elem);

        let parsed = parse_dm_seg_protobuf(&reply);
        assert_eq!(parsed.len(), 1);
        assert!((parsed[0].time - 12.5).abs() < 0.001);
        assert_eq!(parsed[0].mode, 1);
        assert_eq!(parsed[0].color, "#00AEEC");
        assert_eq!(parsed[0].text, "前方高能");
    }

    #[test]
    fn extracts_bvid_and_prefixed_ids() {
        assert_eq!(
            extract_bvid("https://www.bilibili.com/video/BV1xx411c7mD?p=2"),
            Some("BV1xx411c7mD".into())
        );
        assert_eq!(extract_prefixed_num("av170001", "av"), Some(170001));
        assert_eq!(
            extract_prefixed_num("https://www.bilibili.com/bangumi/play/ep123456", "ep"),
            Some(123456)
        );
    }

    #[test]
    fn decodes_raw_deflate_xml_fallback() {
        use flate2::write::DeflateEncoder;
        use flate2::Compression;
        use std::io::Write;
        let xml = r#"<?xml version="1.0" encoding="UTF-8"?><i><d p="12.34,1,25,16777215,1700000000,0,abc,1">弹幕测试成功</d></i>"#;
        let mut enc = DeflateEncoder::new(Vec::new(), Compression::default());
        enc.write_all(xml.as_bytes()).unwrap();
        let compressed = enc.finish().unwrap();
        let decoded = decode_danmaku_xml_bytes(&compressed);
        let items = parse_danmaku_xml(&decoded);
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].text, "弹幕测试成功");
        assert!((items[0].time - 12.34).abs() < 0.001);
    }

    #[test]
    fn picks_official_cdn_over_pcdn() {
        let entry = serde_json::json!({
            "baseUrl": "https://xy123x45x67x89xy.mcdn.bilivideo.cn:4483/upgcxcode/demo.m4s",
            "backupUrl": [
                "https://upos-sz-mirrorcos.bilivideo.com/upgcxcode/demo.m4s",
                "https://123.45.67.89.szbdyd.com/demo.m4s"
            ]
        });
        let (best, host) = BiliClient::pick_best_dash_url(&entry, true);
        assert!(best.contains("upos-sz-mirrorcos.bilivideo.com"));
        assert_eq!(host, "upos-sz-mirrorcos.bilivideo.com");
    }

    #[tokio::test]
    #[ignore]
    async fn live_fetch_danmaku_returns_real_bullets() {
        let proxy = crate::proxy::start_proxy_server().await;
        let client = BiliClient::new(proxy);
        let items = client.fetch_danmaku(144541892, Some(240.0)).await.unwrap();
        println!("LIVE_DANMAKU_COUNT={}", items.len());
        for it in items.iter().take(5) {
            println!("  @{:.2}s [{}] {} {}", it.time, it.mode, it.color, it.text);
        }
        assert!(items.len() > 50, "expected real danmaku bullets, got {}", items.len());
    }

    #[tokio::test]
    #[ignore]
    async fn live_fetch_partition_rooms_returns_real_list() {
        let proxy = crate::proxy::start_proxy_server().await;
        let client = BiliClient::new(proxy);
        let bundle = client.fetch_live_rooms(1, 2, "online").await.unwrap();
        println!("LIVE_PARTITION_2_COUNT={}", bundle.popular.len());
        for r in bundle.popular.iter().take(3) {
            println!("  [{}] {} - {}", r.area_name, r.uname, r.title);
        }
        assert!(!bundle.popular.is_empty(), "expected non-empty live partition 2");
    }
}
