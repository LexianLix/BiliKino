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
    0.68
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
fn default_nav_dock_position() -> String {
    "left".to_string()
}
fn default_eq_preset() -> String {
    "flat".to_string()
}
fn default_eq_gains() -> [f64; 5] {
    [0.0, 0.0, 0.0, 0.0, 0.0]
}
fn default_one() -> f64 {
    1.0
}
fn default_boss_key() -> String {
    "Alt+Q".to_string()
}
fn default_sub_lang() -> String {
    "zh-CN".to_string()
}
fn default_ext_player() -> String {
    "mpv".to_string()
}
fn default_volume() -> f64 {
    0.85
}
fn default_sub_font_size() -> u32 {
    18
}
fn default_sub_bottom_offset() -> u32 {
    72
}
fn default_live_dm_opacity() -> f64 {
    0.90
}
fn default_live_dm_font_size() -> u32 {
    18
}
fn default_live_qn() -> u64 {
    10000
}

fn default_season_play_mode() -> String {
    "order".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FavSnapshotItem {
    pub bvid: String,
    #[serde(default)]
    pub aid: u64,
    pub title: String,
    #[serde(default)]
    pub cover: String,
    #[serde(default)]
    pub owner_name: String,
    #[serde(default)]
    pub owner_mid: u64,
    #[serde(default)]
    pub intro: String,
    #[serde(default)]
    pub duration: u64,
    #[serde(default)]
    pub folder_id: u64,
    #[serde(default)]
    pub folder_title: String,
    #[serde(default)]
    pub captured_at: u64,
    #[serde(default)]
    pub invalid: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WatchSessionEntry {
    pub date: String, // "YYYY-MM-DD"
    pub hour: u8,     // 0..23
    pub duration_sec: u64,
    pub bvid: String,
    pub title: String,
    #[serde(default)]
    pub up_mid: u64,
    #[serde(default)]
    pub up_name: String,
    #[serde(default)]
    pub tag: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpecialCareUp {
    pub mid: u64,
    pub name: String,
    pub face: String,
    #[serde(default = "default_true")]
    pub notify_live: bool,
    #[serde(default = "default_true")]
    pub notify_video: bool,
    #[serde(default)]
    pub last_live_status: u8,
    #[serde(default)]
    pub last_room_id: u64,
    #[serde(default)]
    pub last_bvid: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SeriesSkipRule {
    pub key: String,
    pub title: String,
    pub skip_intro_sec: u32,
    pub skip_outro_sec: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoNote {
    pub id: String,
    pub bvid: String,
    pub cid: u64,
    pub title: String,
    pub owner: String,
    pub time_sec: f64,
    pub content: String,
    #[serde(default)]
    pub image_file: String,
    pub created_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OfflineCacheItem {
    pub bvid: String,
    pub cid: u64,
    pub title: String,
    pub owner: String,
    pub duration: u64,
    pub cover_file: String,
    pub video_file: String,
    #[serde(default)]
    pub audio_file: String,
    #[serde(default)]
    pub danmaku_file: String,
    #[serde(default)]
    pub subtitle_file: String,
    pub size_bytes: u64,
    pub muxed_mp4: bool,
    pub qn: u64,
    pub cached_at: u64,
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
    #[serde(default)]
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
    #[serde(default = "default_nav_dock_position")]
    pub nav_dock_position: String, // "bottom" | "left"
    #[serde(default = "default_true")]
    pub nav_dock_autohide: bool,
    #[serde(default)]
    pub min_rcmd_views: u64,
    #[serde(default = "default_true")]
    pub hide_dynamic_ads: bool,
    #[serde(default = "default_eq_preset")]
    pub eq_preset: String, // "flat" | "cinema" | "concert" | "vocal" | "night" | "custom"
    #[serde(default = "default_eq_gains")]
    pub eq_gains: [f64; 5],
    #[serde(default)]
    pub video_sharpen: f64, // 0.0 .. 1.0
    #[serde(default = "default_one")]
    pub video_brightness: f64, // 0.7 .. 1.3
    #[serde(default = "default_one")]
    pub video_contrast: f64, // 0.75 .. 1.35
    #[serde(default = "default_one")]
    pub video_saturate: f64, // 0.6 .. 1.5
    #[serde(default = "default_true")]
    pub auto_check_update: bool,
    #[serde(default)]
    pub update_mirror: bool,
    #[serde(default = "default_true")]
    pub boss_key_enabled: bool,
    #[serde(default = "default_boss_key")]
    pub boss_key_shortcut: String,
    #[serde(default = "default_true")]
    pub media_hotkeys_enabled: bool,
    #[serde(default = "default_true")]
    pub hover_video_preview: bool,
    #[serde(default)]
    pub bilingual_subtitle: bool,
    #[serde(default = "default_sub_lang")]
    pub subtitle_target_lang: String,
    #[serde(default = "default_true")]
    pub auto_cdn_failover: bool,
    #[serde(default)]
    pub launch_at_startup: bool,
    #[serde(default)]
    pub protocol_handler_enabled: bool,
    #[serde(default = "default_true")]
    pub danmaku_smart_mask: bool,
    #[serde(default = "default_ext_player")]
    pub preferred_external_player: String, // "mpv" | "potplayer" | "custom"
    #[serde(default)]
    pub external_player_path: String,
    #[serde(default = "default_volume")]
    pub player_volume: f64, // 0.0 .. 1.0 (remembered across videos & live)
    #[serde(default)]
    pub player_muted: bool,
    #[serde(default = "default_sub_font_size")]
    pub subtitle_font_size: u32, // 14 .. 30
    #[serde(default = "default_sub_bottom_offset")]
    pub subtitle_bottom_offset: u32, // 24 .. 180
    #[serde(default = "default_true")]
    pub live_danmaku_enabled: bool,
    #[serde(default = "default_live_dm_opacity")]
    pub live_danmaku_opacity: f64, // 0.25 .. 1.0
    #[serde(default = "default_live_dm_font_size")]
    pub live_danmaku_font_size: u32, // 14 .. 28
    #[serde(default = "default_one")]
    pub live_danmaku_speed: f64, // 0.6 .. 1.6
    #[serde(default = "default_danmaku_area")]
    pub live_danmaku_area: f64, // 0.25 | 0.5 | 0.75 | 1.0
    #[serde(default)]
    pub live_danmaku_blocked_words: String,
    #[serde(default)]
    pub live_hide_gifts: bool,
    #[serde(default = "default_true")]
    pub live_low_latency: bool,
    #[serde(default = "default_live_qn")]
    pub live_default_qn: u64,
    // v1.5.0 Commercial-Grade Desktop & 2026 Pain-Point Controls
    #[serde(default)]
    pub ghost_mode: bool,
    #[serde(default)]
    pub hide_charging_videos: bool,
    #[serde(default)]
    pub min_like_ratio: f64, // 0.0 .. 20.0 (%)
    #[serde(default)]
    pub min_rcmd_likes: u64,
    #[serde(default = "default_true")]
    pub exempt_followed_ups: bool,
    #[serde(default)]
    pub search_purify_enabled: bool,
    #[serde(default = "default_season_play_mode")]
    pub season_play_mode: String, // "order" | "reverse" | "loop_one" | "stop_after"
    #[serde(default)]
    pub comment_blocked_words: String,
    #[serde(default = "default_true")]
    pub strip_comment_blue_words: bool,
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
            subtitle_on_video: false,
            wallpaper: "none".to_string(),
            custom_wallpaper: String::new(),
            backdrop_mode: "acrylic".to_string(),
            theme_preset: "acrylic".to_string(),
            glass_opacity: 0.68,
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
            nav_dock_position: "left".to_string(),
            nav_dock_autohide: true,
            min_rcmd_views: 0,
            hide_dynamic_ads: true,
            eq_preset: "flat".to_string(),
            eq_gains: [0.0, 0.0, 0.0, 0.0, 0.0],
            video_sharpen: 0.0,
            video_brightness: 1.0,
            video_contrast: 1.0,
            video_saturate: 1.0,
            auto_check_update: true,
            update_mirror: false,
            boss_key_enabled: true,
            boss_key_shortcut: "Alt+Q".to_string(),
            media_hotkeys_enabled: true,
            hover_video_preview: true,
            bilingual_subtitle: false,
            subtitle_target_lang: "zh-CN".to_string(),
            auto_cdn_failover: true,
            launch_at_startup: false,
            protocol_handler_enabled: false,
            danmaku_smart_mask: true,
            preferred_external_player: "mpv".to_string(),
            external_player_path: String::new(),
            player_volume: 0.85,
            player_muted: false,
            subtitle_font_size: 18,
            subtitle_bottom_offset: 72,
            live_danmaku_enabled: true,
            live_danmaku_opacity: 0.90,
            live_danmaku_font_size: 18,
            live_danmaku_speed: 1.0,
            live_danmaku_area: 0.75,
            live_danmaku_blocked_words: String::new(),
            live_hide_gifts: false,
            live_low_latency: true,
            live_default_qn: 10000,
            ghost_mode: false,
            hide_charging_videos: false,
            min_like_ratio: 0.0,
            min_rcmd_likes: 0,
            exempt_followed_ups: true,
            search_purify_enabled: false,
            season_play_mode: "order".to_string(),
            comment_blocked_words: String::new(),
            strip_comment_blue_words: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupBundle {
    pub version: String,
    pub prefs: UserPreferences,
    pub bookmarks: Vec<VideoBookmark>,
    pub episode_resume: HashMap<String, EpisodeResume>,
    #[serde(default)]
    pub special_care_ups: Vec<SpecialCareUp>,
    #[serde(default)]
    pub skip_rules: HashMap<String, SeriesSkipRule>,
    #[serde(default)]
    pub video_notes: Vec<VideoNote>,
    #[serde(default)]
    pub fav_snapshots: HashMap<String, FavSnapshotItem>,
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
    pub special_care_ups: Vec<SpecialCareUp>,
    #[serde(default)]
    pub skip_rules: HashMap<String, SeriesSkipRule>,
    #[serde(default)]
    pub video_notes: Vec<VideoNote>,
    #[serde(default)]
    pub offline_caches: Vec<OfflineCacheItem>,
    #[serde(default)]
    pub watch_sessions: Vec<WatchSessionEntry>,
    #[serde(default)]
    pub fav_snapshots: HashMap<String, FavSnapshotItem>,
    #[serde(default)]
    pub sponsor_saved_seconds: u64,
    #[serde(default)]
    pub sponsor_skipped_count: u64,
    #[serde(default)]
    pub window_bounds: Option<WindowBounds>,
    #[serde(default)]
    pub ui_redesign_v15: bool,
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
        let mut state = fs::read_to_string(&path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PersistedState>(&raw).ok())
            .unwrap_or_default();
        let mut migrated = false;
        if !state.ui_redesign_v15 {
            state.ui_redesign_v15 = true;
            state.prefs.nav_dock_position = "left".to_string();
            if state.prefs.glass_opacity < 0.50 {
                state.prefs.glass_opacity = 0.68;
            }
            migrated = true;
        }
        let store = Self { path, state };
        if migrated {
            store.save();
        }
        store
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
        if self.state.prefs.ghost_mode {
            return;
        }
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
            version: env!("CARGO_PKG_VERSION").to_string(),
            prefs: safe_prefs,
            bookmarks: self.state.bookmarks.clone(),
            episode_resume: self.state.episode_resume.clone(),
            special_care_ups: self.state.special_care_ups.clone(),
            skip_rules: self.state.skip_rules.clone(),
            video_notes: self.state.video_notes.clone(),
            fav_snapshots: self.state.fav_snapshots.clone(),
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
        if !bundle.special_care_ups.is_empty() {
            self.state.special_care_ups = bundle.special_care_ups;
        }
        for (k, v) in bundle.skip_rules {
            self.state.skip_rules.insert(k, v);
        }
        if !bundle.video_notes.is_empty() {
            self.state.video_notes = bundle.video_notes;
        }
        for (k, v) in bundle.fav_snapshots {
            self.state.fav_snapshots.entry(k).or_insert(v);
        }
        self.save();
        Ok(bundle.prefs)
    }

    pub fn data_root() -> PathBuf {
        let base = dirs::data_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("BiliKino");
        let _ = fs::create_dir_all(&base);
        base
    }

    pub fn offline_cache_dir() -> PathBuf {
        let dir = Self::data_root().join("offline_cache");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    pub fn notes_img_dir() -> PathBuf {
        let dir = Self::data_root().join("notes_img");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    pub fn sub_cache_dir() -> PathBuf {
        let dir = Self::data_root().join("sub_cache");
        let _ = fs::create_dir_all(&dir);
        dir
    }

    pub fn record_watch_session(&mut self, entry: WatchSessionEntry) {
        if self.state.prefs.ghost_mode || entry.duration_sec < 5 {
            return;
        }
        // Merge if same bvid & same date & same hour within last 10 minutes
        if let Some(last) = self.state.watch_sessions.first_mut() {
            if last.bvid == entry.bvid
                && last.date == entry.date
                && last.hour == entry.hour
                && entry.timestamp.saturating_sub(last.timestamp) <= 600
            {
                last.duration_sec = last.duration_sec.saturating_add(entry.duration_sec);
                last.timestamp = entry.timestamp;
                if last.tag.is_empty() && !entry.tag.is_empty() {
                    last.tag = entry.tag;
                }
                self.save();
                return;
            }
        }
        self.state.watch_sessions.insert(0, entry);
        self.state.watch_sessions.truncate(1500);
        self.save();
    }

    pub fn toggle_special_care(&mut self, mid: u64, name: String, face: String) -> bool {
        if let Some(pos) = self.state.special_care_ups.iter().position(|u| u.mid == mid) {
            self.state.special_care_ups.remove(pos);
            self.save();
            false
        } else {
            self.state.special_care_ups.insert(
                0,
                SpecialCareUp {
                    mid,
                    name,
                    face,
                    notify_live: true,
                    notify_video: true,
                    last_live_status: 0,
                    last_room_id: 0,
                    last_bvid: String::new(),
                },
            );
            self.state.special_care_ups.truncate(50);
            self.save();
            true
        }
    }

    pub fn save_skip_rule(&mut self, rule: SeriesSkipRule) {
        if rule.skip_intro_sec == 0 && rule.skip_outro_sec == 0 {
            self.state.skip_rules.remove(&rule.key);
        } else {
            self.state.skip_rules.insert(rule.key.clone(), rule);
        }
        self.save();
    }

    pub fn delete_skip_rule(&mut self, key: &str) {
        self.state.skip_rules.remove(key);
        self.save();
    }

    pub fn add_video_note(&mut self, note: VideoNote) {
        self.state.video_notes.retain(|n| n.id != note.id);
        self.state.video_notes.insert(0, note);
        self.state.video_notes.truncate(500);
        self.save();
    }

    pub fn delete_video_note(&mut self, id: &str) -> Option<VideoNote> {
        if let Some(pos) = self.state.video_notes.iter().position(|n| n.id == id) {
            let removed = self.state.video_notes.remove(pos);
            self.save();
            Some(removed)
        } else {
            None
        }
    }

    pub fn upsert_offline_cache(&mut self, item: OfflineCacheItem) {
        self.state
            .offline_caches
            .retain(|c| !(c.bvid == item.bvid && (c.cid == item.cid || item.cid == 0 || c.cid == 0)));
        self.state.offline_caches.insert(0, item);
        self.save();
    }

    pub fn remove_offline_cache(&mut self, bvid: &str, cid: Option<u64>) -> Option<OfflineCacheItem> {
        let pos = self.state.offline_caches.iter().position(|c| {
            c.bvid == bvid && cid.map(|id| id == 0 || c.cid == id).unwrap_or(true)
        });
        if let Some(pos) = pos {
            let removed = self.state.offline_caches.remove(pos);
            self.save();
            Some(removed)
        } else {
            None
        }
    }

    pub fn record_history(&mut self, item: LocalHistoryItem) {
        if self.state.prefs.ghost_mode {
            return;
        }
        self.state.history.retain(|h| h.bvid != item.bvid);
        self.state.history.insert(0, item);
        self.state.history.truncate(120);
        self.save();
    }

    pub fn upsert_fav_snapshots(&mut self, items: Vec<FavSnapshotItem>) -> usize {
        let mut inserted = 0usize;
        for item in items {
            if item.bvid.is_empty() || item.title.is_empty() || item.title == "已失效视频" {
                continue;
            }
            if let Some(existing) = self.state.fav_snapshots.get_mut(&item.bvid) {
                existing.title = item.title;
                if !item.cover.is_empty() {
                    existing.cover = item.cover;
                }
                if !item.owner_name.is_empty() {
                    existing.owner_name = item.owner_name;
                }
                if item.owner_mid > 0 {
                    existing.owner_mid = item.owner_mid;
                }
                if !item.intro.is_empty() {
                    existing.intro = item.intro;
                }
                if item.duration > 0 {
                    existing.duration = item.duration;
                }
                if item.folder_id > 0 {
                    existing.folder_id = item.folder_id;
                }
                if !item.folder_title.is_empty() {
                    existing.folder_title = item.folder_title;
                }
                existing.captured_at = item.captured_at;
                existing.invalid = false;
            } else {
                self.state.fav_snapshots.insert(item.bvid.clone(), item);
                inserted += 1;
            }
        }
        if self.state.fav_snapshots.len() > 8000 {
            let mut entries: Vec<(String, u64, bool)> = self
                .state
                .fav_snapshots
                .iter()
                .map(|(k, v)| (k.clone(), v.captured_at, v.invalid))
                .collect();
            // Always prioritize keeping invalidated snapshots! Evict oldest valid entries first.
            entries.sort_by_key(|(_, ts, inv)| (*inv, *ts));
            for (k, _, _) in entries.into_iter().take(500) {
                self.state.fav_snapshots.remove(&k);
            }
        }
        inserted
    }

    pub fn record_sponsor_saved(&mut self, seconds: u64) -> (u64, u64) {
        self.state.sponsor_saved_seconds = self.state.sponsor_saved_seconds.saturating_add(seconds);
        self.state.sponsor_skipped_count = self.state.sponsor_skipped_count.saturating_add(1);
        self.save();
        (self.state.sponsor_saved_seconds, self.state.sponsor_skipped_count)
    }

    pub fn revert_sponsor_saved(&mut self, seconds: u64) -> (u64, u64) {
        self.state.sponsor_saved_seconds = self.state.sponsor_saved_seconds.saturating_sub(seconds);
        self.state.sponsor_skipped_count = self.state.sponsor_skipped_count.saturating_sub(1);
        self.save();
        (self.state.sponsor_saved_seconds, self.state.sponsor_skipped_count)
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
