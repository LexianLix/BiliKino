use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalHistoryItem {
    #[serde(default)]
    pub aid: u64,
    pub bvid: String,
    pub cid: u64,
    pub title: String,
    pub cover: String,
    pub owner_name: String,
    pub duration: u64,
    pub progress: f64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoBookmark {
    pub id: String,
    pub bvid: String,
    pub cid: u64,
    pub title: String,
    pub cover: String,
    pub time: f64,
    pub note: String,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SavedAccount {
    pub mid: u64,
    pub uname: String,
    pub face: String,
    #[serde(default)]
    pub vip_label: String,
    pub cookies: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PublicAccountInfo {
    pub mid: u64,
    pub uname: String,
    pub face: String,
    pub vip_label: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EpisodeResume {
    pub cid: u64,
    pub ep_id: u64,
    pub ep_index: usize,
    pub time: f64,
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindowBounds {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

fn default_true() -> bool {
    true
}
fn default_qn() -> u64 {
    80
}
fn default_speed() -> f64 {
    1.0
}
fn default_audio_profile() -> String {
    "normal".to_string()
}
fn default_video_filter() -> String {
    "normal".to_string()
}
fn default_wallpaper() -> String {
    "none".to_string()
}
fn default_backdrop_mode() -> String {
    "acrylic".to_string()
}
fn default_theme_preset() -> String {
    "acrylic".to_string()
}
fn default_glass_opacity() -> f64 {
    0.20
}
fn default_danmaku_area() -> f64 {
    0.75
}
fn default_preferred_codec() -> String {
    "auto".to_string()
}
fn default_volume_boost() -> f64 {
    1.0
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BlockedUp {
    pub mid: u64,
    pub name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UserPreferences {
    pub theme: String,            // "dark" | "light"
    pub sponsor_block: bool,      // auto-skip sponsor segments
    pub danmaku_enabled: bool,
    pub danmaku_opacity: f64,     // 0.3 .. 1.0
    pub danmaku_font_size: u32,   // 16 .. 30
    pub danmaku_speed: f64,       // 0.6 .. 1.6
    pub ai_api_base: String,
    pub ai_api_key: String,
    pub ai_model: String,
    #[serde(default)]
    pub zen_mode: bool,
    #[serde(default = "default_true")]
    pub danmaku_merge: bool,
    #[serde(default)]
    pub danmaku_anti_spoiler: bool,
    #[serde(default)]
    pub danmaku_blocked_words: String,
    #[serde(default)]
    pub danmaku_block_top: bool,
    #[serde(default)]
    pub danmaku_block_bottom: bool,
    #[serde(default)]
    pub danmaku_block_scroll: bool,
    #[serde(default)]
    pub danmaku_block_color: bool,
    #[serde(default = "default_danmaku_area")]
    pub danmaku_area: f64,        // 0.25 | 0.5 | 0.75 | 1.0
    #[serde(default = "default_audio_profile")]
    pub audio_profile: String,    // "normal" | "night" | "voice"
    #[serde(default = "default_video_filter")]
    pub video_filter: String,     // "normal" | "vivid" | "soft" | "dim"
    #[serde(default = "default_true")]
    pub subtitle_on_video: bool,
    #[serde(default = "default_wallpaper")]
    pub wallpaper: String,        // "none" | "pure" | "custom"
    #[serde(default)]
    pub custom_wallpaper: String, // user local data URL or image/video URL
    #[serde(default = "default_backdrop_mode")]
    pub backdrop_mode: String,    // "acrylic" | "mica" | "wallpaper" | "pure"
    #[serde(default = "default_theme_preset")]
    pub theme_preset: String,     // "acrylic" | "mica" | "dark_cinema" | "sky" | "sakura" | "custom"
    #[serde(default = "default_glass_opacity")]
    pub glass_opacity: f64,       // 0.06 .. 0.65
    #[serde(default = "default_true")]
    pub ambient_glow: bool,       // player ambient glow
    #[serde(default = "default_true")]
    pub block_pcdn: bool,         // automatically avoid Bilibili PCDN/MCDN nodes
    #[serde(default = "default_preferred_codec")]
    pub preferred_codec: String,  // "auto" | "h264" | "hevc" | "av1"
    #[serde(default = "default_volume_boost")]
    pub volume_boost: f64,        // 1.0 .. 3.0
    #[serde(default)]
    pub min_rcmd_duration: u32,   // 0 = off, 60 = hide <1m
    #[serde(default)]
    pub hide_short_vertical: bool,
    #[serde(default)]
    pub grid_columns: u8,         // 0=auto, 4, 5
    #[serde(default)]
    pub blocked_ups: Vec<BlockedUp>,
    #[serde(default)]
    pub blocked_keywords: String,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default = "default_qn")]
    pub default_qn: u64,
    #[serde(default = "default_speed")]
    pub default_speed: f64,
    #[serde(default)]
    pub skip_intro_sec: u32,
    #[serde(default)]
    pub skip_outro_sec: u32,
    #[serde(default = "default_true")]
    pub auto_play_next: bool,
    #[serde(default)]
    pub clipboard_sniff: bool,
}

impl Default for UserPreferences {
    fn default() -> Self {
        Self {
            theme: "light".to_string(),
            sponsor_block: true,
            danmaku_enabled: true,
            danmaku_opacity: 0.85,
            danmaku_font_size: 21,
            danmaku_speed: 1.0,
            ai_api_base: String::new(),
            ai_api_key: String::new(),
            ai_model: "gpt-4o-mini".to_string(),
            zen_mode: false,
            danmaku_merge: true,
            danmaku_anti_spoiler: false,
            danmaku_blocked_words: String::new(),
            danmaku_block_top: false,
            danmaku_block_bottom: false,
            danmaku_block_scroll: false,
            danmaku_block_color: false,
            danmaku_area: 0.75,
            audio_profile: "normal".to_string(),
            video_filter: "normal".to_string(),
            subtitle_on_video: true,
            wallpaper: "none".to_string(),
            custom_wallpaper: String::new(),
            backdrop_mode: "acrylic".to_string(),
            theme_preset: "acrylic".to_string(),
            glass_opacity: 0.20,
            ambient_glow: true,
            block_pcdn: true,
            preferred_codec: "auto".to_string(),
            volume_boost: 1.0,
            min_rcmd_duration: 0,
            hide_short_vertical: false,
            grid_columns: 0,
            blocked_ups: Vec::new(),
            blocked_keywords: String::new(),
            minimize_to_tray: true,
            default_qn: 80,
            default_speed: 1.0,
            skip_intro_sec: 0,
            skip_outro_sec: 0,
            auto_play_next: true,
            clipboard_sniff: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupBundle {
    pub version: String,
    pub prefs: UserPreferences,
    pub bookmarks: Vec<VideoBookmark>,
    pub episode_resume: HashMap<String, EpisodeResume>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct PersistedState {
    pub cookies: HashMap<String, String>,
    #[serde(default)]
    pub active_mid: u64,
    #[serde(default)]
    pub accounts: Vec<SavedAccount>,
    pub history: Vec<LocalHistoryItem>,
    pub watch_later: Vec<LocalHistoryItem>,
    #[serde(default)]
    pub bookmarks: Vec<VideoBookmark>,
    #[serde(default)]
    pub episode_resume: HashMap<String, EpisodeResume>,
    #[serde(default)]
    pub window_bounds: Option<WindowBounds>,
    #[serde(default)]
    pub prefs: UserPreferences,
}

pub struct StateStore {
    path: PathBuf,
    pub state: PersistedState,
}

impl StateStore {
    pub fn load() -> Self {
        let base = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("BiliKino");
        let _ = fs::create_dir_all(&base);
        let path = base.join("state.json");
        let state = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PersistedState>(&raw).ok())
            .unwrap_or_default();
        Self { path, state }
    }

    pub fn save(&self) {
        if let Ok(json) = serde_json::to_string_pretty(&self.state) {
            let _ = fs::write(&self.path, json);
        }
    }

    pub fn cookie_header(&self) -> String {
        self.state
            .cookies
            .iter()
            .map(|(k, v)| format!("{}={}", k, v))
            .collect::<Vec<_>>()
            .join("; ")
    }

    pub fn csrf(&self) -> Option<String> {
        self.state.cookies.get("bili_jct").cloned()
    }

    pub fn is_logged_in(&self) -> bool {
        self.state
            .cookies
            .get("SESSDATA")
            .map(|s| !s.is_empty())
            .unwrap_or(false)
    }

    pub fn upsert_current_account(&mut self, mid: u64, uname: String, face: String, vip_label: String) {
        if mid == 0 || !self.is_logged_in() {
            return;
        }
        self.state.active_mid = mid;
        let cookies = self.state.cookies.clone();
        if let Some(acc) = self.state.accounts.iter_mut().find(|a| a.mid == mid) {
            acc.uname = uname;
            acc.face = face;
            acc.vip_label = vip_label;
            acc.cookies = cookies;
        } else {
            self.state.accounts.push(SavedAccount {
                mid,
                uname,
                face,
                vip_label,
                cookies,
            });
        }
        self.save();
    }

    pub fn switch_account(&mut self, mid: u64) -> bool {
        if let Some(acc) = self.state.accounts.iter().find(|a| a.mid == mid).cloned() {
            self.state.cookies = acc.cookies;
            self.state.active_mid = mid;
            self.save();
            true
        } else {
            false
        }
    }

    pub fn remove_account(&mut self, mid: u64) {
        self.state.accounts.retain(|a| a.mid != mid);
        if self.state.active_mid == mid {
            self.state.cookies.clear();
            self.state.active_mid = 0;
        }
        self.save();
    }

    pub fn save_episode_resume(&mut self, key: String, item: EpisodeResume) {
        self.state.episode_resume.insert(key, item);
        if self.state.episode_resume.len() > 400 {
            let mut entries: Vec<(String, u64)> = self
                .state
                .episode_resume
                .iter()
                .map(|(k, v)| (k.clone(), v.updated_at))
                .collect();
            entries.sort_by_key(|(_, ts)| *ts);
            for (k, _) in entries.into_iter().take(100) {
                self.state.episode_resume.remove(&k);
            }
        }
        self.save();
    }

    pub fn get_episode_resume(&self, key: &str) -> Option<EpisodeResume> {
        self.state.episode_resume.get(key).cloned()
    }

    pub fn save_window_bounds(&mut self, bounds: WindowBounds) {
        self.state.window_bounds = Some(bounds);
        self.save();
    }

    pub fn export_backup_json(&self) -> Result<String, String> {
        let mut safe_prefs = self.state.prefs.clone();
        // Keep backup lean by omitting huge embedded base64 wallpaper blobs if > 200KB
        if safe_prefs.custom_wallpaper.len() > 200_000 {
            safe_prefs.custom_wallpaper.clear();
        }
        let bundle = BackupBundle {
            version: "1.0.0".to_string(),
            prefs: safe_prefs,
            bookmarks: self.state.bookmarks.clone(),
            episode_resume: self.state.episode_resume.clone(),
        };
        serde_json::to_string_pretty(&bundle).map_err(|e| format!("序列化备份失败: {}", e))
    }

    pub fn import_backup_json(&mut self, raw: &str) -> Result<UserPreferences, String> {
        let bundle: BackupBundle =
            serde_json::from_str(raw).map_err(|e| format!("备份文件格式无效: {}", e))?;
        self.state.prefs = bundle.prefs.clone();
        self.state.bookmarks = bundle.bookmarks;
        for (k, v) in bundle.episode_resume {
            self.state.episode_resume.insert(k, v);
        }
        self.save();
        Ok(bundle.prefs)
    }

    pub fn record_history(&mut self, item: LocalHistoryItem) {
        self.state.history.retain(|h| h.bvid != item.bvid);
        self.state.history.insert(0, item);
        self.state.history.truncate(120);
        self.save();
    }

    pub fn remove_history(&mut self, bvid: &str) {
        self.state.history.retain(|h| h.bvid != bvid);
        self.save();
    }

    pub fn toggle_watch_later(&mut self, item: LocalHistoryItem) -> bool {
        if let Some(pos) = self.state.watch_later.iter().position(|w| w.bvid == item.bvid) {
            self.state.watch_later.remove(pos);
            self.save();
            false
        } else {
            self.state.watch_later.insert(0, item);
            self.state.watch_later.truncate(100);
            self.save();
            true
        }
    }

    pub fn add_bookmark(&mut self, bm: VideoBookmark) {
        self.state.bookmarks.retain(|b| b.id != bm.id);
        self.state.bookmarks.insert(0, bm);
        self.state.bookmarks.truncate(200);
        self.save();
    }

    pub fn delete_bookmark(&mut self, id: &str) {
        self.state.bookmarks.retain(|b| b.id != id);
        self.save();
    }
}
