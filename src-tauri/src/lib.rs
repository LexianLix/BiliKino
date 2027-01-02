mod bili;
mod proxy;

use bili::client::{
    AiChapter, BangumiDay, BangumiDetail, BangumiTimelineItem, BiliAiSummary, BiliClient,
    CommentItem, DanmakuItem, DynamicPost, FavFolder, FollowingTag, HistoryPage, HotSearchItem,
    LibraryBundle, LiveBundle, LivePlayInfo, LiveRoomDetail, MessagesBundle, PlayInfo,
    QrPollStatus, QrSession, ResolvedInput, SponsorSegment, SubtitleBundle, SubtitleCue,
    UpCollection,
    UpSearchItem, UpSpaceBundle, UserProfile, VideoCard, VideoDetail, VideoshotData,
};
use bili::extras::{
    detect_ffmpeg_path, OfflineCacheView, OfflinePlayBundle, SpecialCareAlertEvent,
    UpdateCheckResult, VideoNoteView,
};
use bili::live_recorder::{LiveRecordResult, LiveRecorderManager, LiveRecorderStatus};
use bili::live_ws::LiveWsManager;
use bili::store::{
    EpisodeResume, FavSnapshotItem, LocalHistoryItem, PublicAccountInfo, SeriesSkipRule,
    SpecialCareUp, StateStore, UserPreferences, VideoBookmark, WindowBounds,
};
use bili::v120::{
    set_windows_autostart, set_windows_protocol_handler, EmotePackage, TranslatedCue,
    WatchAnalyticsSummary, WhisperMessage, WhisperSession,
};
use bili::v130::{
    detect_external_players, download_and_launch_update, launch_external_player_exe, AiChatMessage,
    DanmakuMaskFrame, DanmakuMaskIndex, ExternalPlayersInfo, WebMaskManager,
};
use bili::v150::{
    CommentVisibilityResult, FavSnapshotSyncResult, PostedCommentResult, SponsorStats,
};
use std::str::FromStr;
use std::sync::{Arc, Mutex as StdMutex};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};

struct AppState {
    bili: Arc<BiliClient>,
    live_ws: Arc<LiveWsManager>,
    live_rec: Arc<LiveRecorderManager>,
    web_mask: Arc<WebMaskManager>,
    boss_shortcut: Arc<StdMutex<Option<Shortcut>>>,
    startup_deep_link: Arc<StdMutex<Option<String>>>,
}

fn sync_global_shortcuts(app: &AppHandle, prefs: &UserPreferences, boss_slot: &Arc<StdMutex<Option<Shortcut>>>) {
    let gs = app.global_shortcut();
    let _ = gs.unregister_all();
    let mut parsed_boss = None;
    if prefs.boss_key_enabled {
        let raw = if prefs.boss_key_shortcut.trim().is_empty() {
            "Alt+Q"
        } else {
            prefs.boss_key_shortcut.trim()
        };
        if let Ok(sc) = Shortcut::from_str(raw) {
            if gs.register(sc).is_ok() {
                parsed_boss = Some(sc);
            }
        }
    }
    if let Ok(mut guard) = boss_slot.lock() {
        *guard = parsed_boss;
    }
    if prefs.media_hotkeys_enabled {
        for combo in ["Control+Alt+Space", "Control+Alt+ArrowRight", "Control+Alt+ArrowLeft"] {
            if let Ok(sc) = Shortcut::from_str(combo) {
                let _ = gs.register(sc);
            }
        }
    }
}

static BOSS_HIDDEN_WINDOWS: std::sync::OnceLock<StdMutex<Vec<String>>> =
    std::sync::OnceLock::new();

fn handle_boss_key_toggle(app: &AppHandle) {
    let slot = BOSS_HIDDEN_WINDOWS.get_or_init(|| StdMutex::new(Vec::new()));
    let visible_labels: Vec<String> = app
        .webview_windows()
        .iter()
        .filter_map(|(label, w)| {
            if w.is_visible().unwrap_or(false) {
                Some(label.clone())
            } else {
                None
            }
        })
        .collect();
    if !visible_labels.is_empty() {
        let _ = app.emit("bilikino-boss-mute", true);
        if let Ok(mut saved) = slot.lock() {
            *saved = visible_labels.clone();
        }
        for label in visible_labels {
            if let Some(w) = app.get_webview_window(&label) {
                let _ = w.hide();
            }
        }
    } else {
        let to_restore: Vec<String> = slot
            .lock()
            .map(|mut s| std::mem::take(&mut *s))
            .unwrap_or_default();
        let mut restored_any = false;
        for label in to_restore {
            if let Some(w) = app.get_webview_window(&label) {
                let _ = w.show();
                let _ = w.unminimize();
                if label == "main" {
                    let _ = w.set_focus();
                }
                restored_any = true;
            }
        }
        if !restored_any {
            if let Some(main_w) = app.get_webview_window("main") {
                let _ = main_w.show();
                let _ = main_w.unminimize();
                let _ = main_w.set_focus();
            }
        }
        let _ = app.emit("bilikino-boss-mute", false);
    }
}

#[tauri::command]
async fn get_recommend(state: State<'_, AppState>, fresh_idx: u32) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_recommend(fresh_idx).await
}

#[tauri::command]
async fn get_popular(state: State<'_, AppState>, pn: u32) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_popular(pn).await
}

#[tauri::command]
async fn get_ranking(state: State<'_, AppState>, rid: u32) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_ranking(rid).await
}

#[tauri::command]
async fn get_bangumi(state: State<'_, AppState>) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_bangumi().await
}

#[tauri::command]
async fn get_dynamic(
    state: State<'_, AppState>,
    offset: Option<String>,
) -> Result<(Vec<VideoCard>, String), String> {
    state.bili.fetch_dynamic(offset).await
}

#[tauri::command]
async fn search_videos(
    state: State<'_, AppState>,
    keyword: String,
    page: u32,
    order: String,
    duration: Option<u8>,
    tids: Option<u32>,
) -> Result<Vec<VideoCard>, String> {
    state
        .bili
        .fetch_search(
            &keyword,
            page,
            &order,
            duration.unwrap_or(0),
            tids.unwrap_or(0),
        )
        .await
}

#[tauri::command]
async fn get_hot_search(state: State<'_, AppState>) -> Result<Vec<HotSearchItem>, String> {
    Ok(state.bili.fetch_hot_search().await)
}

#[tauri::command]
async fn get_partition_feed(
    state: State<'_, AppState>,
    rid: u32,
    page: u32,
) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_partition_feed(rid, page).await
}

#[tauri::command]
async fn get_online_count(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<String, String> {
    Ok(state.bili.fetch_online_count(&bvid, cid).await)
}

#[tauri::command]
async fn publish_dynamic(state: State<'_, AppState>, text: String) -> Result<String, String> {
    state.bili.publish_dynamic(&text).await
}

#[tauri::command]
async fn repost_dynamic(
    state: State<'_, AppState>,
    dyn_id: String,
    text: String,
) -> Result<String, String> {
    state.bili.repost_dynamic(&dyn_id, &text).await
}

#[tauri::command]
async fn get_bangumi_index(
    state: State<'_, AppState>,
    season_type: u32,
    order: i32,
    area: i32,
    is_finish: i32,
    year: String,
    page: u32,
) -> Result<(Vec<BangumiTimelineItem>, bool), String> {
    state
        .bili
        .fetch_bangumi_index(season_type, order, area, is_finish, &year, page)
        .await
}

#[tauri::command]
async fn post_comment_generic(
    state: State<'_, AppState>,
    oid: String,
    rtype: u32,
    message: String,
) -> Result<String, String> {
    state
        .bili
        .post_comment_generic(&oid, rtype, &message)
        .await
}

#[tauri::command]
async fn delete_comment(
    state: State<'_, AppState>,
    oid: String,
    rtype: u32,
    rpid: u64,
) -> Result<String, String> {
    state.bili.delete_comment(&oid, rtype, rpid).await
}

#[tauri::command]
async fn action_like_comment_generic(
    state: State<'_, AppState>,
    oid: String,
    rtype: u32,
    rpid: u64,
    like: bool,
) -> Result<String, String> {
    state
        .bili
        .action_like_comment_generic(&oid, rtype, rpid, like)
        .await
}

#[tauri::command]
async fn create_fav_folder(
    state: State<'_, AppState>,
    title: String,
    intro: Option<String>,
    privacy: Option<u8>,
) -> Result<FavFolder, String> {
    state
        .bili
        .create_fav_folder(&title, intro.as_deref().unwrap_or(""), privacy.unwrap_or(0))
        .await
}

#[tauri::command]
async fn clear_watched_watch_later(state: State<'_, AppState>) -> Result<String, String> {
    state.bili.clear_watched_watch_later().await
}

#[tauri::command]
async fn get_following_tags(state: State<'_, AppState>) -> Result<Vec<FollowingTag>, String> {
    Ok(state.bili.fetch_following_tags().await)
}

#[tauri::command]
async fn get_followings_by_tag(
    state: State<'_, AppState>,
    tag_id: i64,
    page: u32,
) -> Result<Vec<UpSearchItem>, String> {
    state.bili.fetch_followings_by_tag(tag_id, page).await
}

#[tauri::command]
async fn search_suggest(state: State<'_, AppState>, term: String) -> Result<Vec<String>, String> {
    Ok(state.bili.fetch_search_suggest(&term).await)
}

#[tauri::command]
async fn get_video_detail(state: State<'_, AppState>, bvid: String) -> Result<VideoDetail, String> {
    state.bili.fetch_video_detail(&bvid).await
}

#[tauri::command]
async fn get_play_info(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
    qn: u64,
    allow_av1: Option<bool>,
    allow_hevc: Option<bool>,
    cdn_offset: Option<usize>,
) -> Result<PlayInfo, String> {
    state
        .bili
        .fetch_play_info(
            &bvid,
            cid,
            qn,
            allow_av1.unwrap_or(false),
            allow_hevc.unwrap_or(false),
            cdn_offset.unwrap_or(0),
        )
        .await
}

#[tauri::command]
async fn get_videoshot(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<Option<VideoshotData>, String> {
    Ok(state.bili.fetch_videoshot(&bvid, cid).await)
}

#[tauri::command]
async fn send_danmaku(
    state: State<'_, AppState>,
    aid: u64,
    cid: u64,
    progress_ms: u64,
    msg: String,
    color: u32,
    mode: u8,
) -> Result<String, String> {
    state
        .bili
        .send_danmaku(aid, cid, progress_ms, &msg, color, mode)
        .await
}

#[tauri::command]
async fn get_saved_progress(state: State<'_, AppState>, bvid: String) -> Result<f64, String> {
    Ok(state.bili.get_saved_progress(&bvid).await)
}

#[tauri::command]
async fn report_cloud_history(
    state: State<'_, AppState>,
    aid: u64,
    cid: u64,
    progress: u64,
) -> Result<(), String> {
    state.bili.report_cloud_history(aid, cid, progress).await;
    Ok(())
}

#[tauri::command]
async fn get_fav_folders(state: State<'_, AppState>, aid: u64) -> Result<Vec<FavFolder>, String> {
    state.bili.fetch_fav_folders(aid).await
}

#[tauri::command]
async fn update_fav_folders(
    state: State<'_, AppState>,
    aid: u64,
    add_ids: Vec<u64>,
    del_ids: Vec<u64>,
) -> Result<String, String> {
    state.bili.update_fav_folders(aid, add_ids, del_ids).await
}

#[tauri::command]
async fn get_up_space(
    state: State<'_, AppState>,
    mid: u64,
    page: u32,
    order: Option<String>,
    keyword: Option<String>,
) -> Result<UpSpaceBundle, String> {
    state
        .bili
        .fetch_up_space(
            mid,
            page,
            order.as_deref().unwrap_or("pubdate"),
            keyword.as_deref().unwrap_or(""),
        )
        .await
}

#[tauri::command]
async fn get_up_collections(
    state: State<'_, AppState>,
    mid: u64,
) -> Result<Vec<UpCollection>, String> {
    state.bili.fetch_up_collections(mid).await
}

#[tauri::command]
async fn get_bili_ai_summary(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
    up_mid: u64,
) -> Result<Option<BiliAiSummary>, String> {
    state.bili.fetch_bili_ai_summary(&bvid, cid, up_mid).await
}

#[tauri::command]
async fn get_live_room_detail(
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<LiveRoomDetail, String> {
    state.bili.fetch_live_room_detail(room_id).await
}

#[tauri::command]
async fn action_dislike_rcmd(state: State<'_, AppState>, aid: u64) -> Result<String, String> {
    state.bili.action_dislike_rcmd(aid).await
}

#[tauri::command]
async fn list_accounts(state: State<'_, AppState>) -> Result<Vec<PublicAccountInfo>, String> {
    Ok(state.bili.list_accounts().await)
}

#[tauri::command]
async fn switch_account(state: State<'_, AppState>, mid: u64) -> Result<UserProfile, String> {
    state.bili.switch_account(mid).await
}

#[tauri::command]
async fn remove_account(state: State<'_, AppState>, mid: u64) -> Result<(), String> {
    state.bili.remove_account(mid).await;
    Ok(())
}

#[tauri::command]
async fn save_episode_resume(
    state: State<'_, AppState>,
    key: String,
    item: EpisodeResume,
) -> Result<(), String> {
    state.bili.save_episode_resume(key, item).await;
    Ok(())
}

#[tauri::command]
async fn get_episode_resume(
    state: State<'_, AppState>,
    key: String,
) -> Result<Option<EpisodeResume>, String> {
    Ok(state.bili.get_episode_resume(&key).await)
}

#[tauri::command]
async fn export_backup_json(state: State<'_, AppState>) -> Result<String, String> {
    state.bili.export_backup_json().await
}

#[tauri::command]
async fn import_backup_json(
    state: State<'_, AppState>,
    raw: String,
) -> Result<UserPreferences, String> {
    state.bili.import_backup_json(&raw).await
}

#[tauri::command]
async fn clear_img_cache(state: State<'_, AppState>) -> Result<usize, String> {
    Ok(state.bili.clear_img_cache().await)
}

#[tauri::command]
async fn export_text_file(
    state: State<'_, AppState>,
    filename: String,
    content: String,
) -> Result<String, String> {
    state.bili.export_text_file(&filename, &content).await
}

#[tauri::command]
async fn save_hd_cover(
    state: State<'_, AppState>,
    cover_url: String,
    filename: String,
) -> Result<String, String> {
    state.bili.save_hd_cover(&cover_url, &filename).await
}

#[tauri::command]
fn set_window_click_through(app: AppHandle, ignore: bool) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window
            .set_ignore_cursor_events(ignore)
            .map_err(|e| format!("切换鼠标穿透失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn save_current_window_bounds(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let is_max = window.is_maximized().unwrap_or(false);
        let is_fs = window.is_fullscreen().unwrap_or(false);
        let is_min = window.is_minimized().unwrap_or(false);
        if !is_max && !is_fs && !is_min {
            if let (Ok(pos), Ok(size)) = (window.outer_position(), window.outer_size()) {
                if size.width >= 900 && size.height >= 600 {
                    state
                        .bili
                        .save_window_bounds(WindowBounds {
                            x: pos.x,
                            y: pos.y,
                            width: size.width,
                            height: size.height,
                        })
                        .await;
                }
            }
        }
    }
    Ok(())
}

#[tauri::command]
async fn get_dynamic_feed(
    state: State<'_, AppState>,
    feed_type: Option<String>,
    offset: Option<String>,
    host_mid: Option<u64>,
) -> Result<(Vec<DynamicPost>, String), String> {
    state
        .bili
        .fetch_dynamic_feed(feed_type.as_deref().unwrap_or("all"), offset, host_mid)
        .await
}

#[tauri::command]
async fn action_like_dynamic(
    state: State<'_, AppState>,
    dyn_id: String,
    like: bool,
) -> Result<String, String> {
    state.bili.action_like_dynamic(&dyn_id, like).await
}

#[tauri::command]
async fn get_comments_generic(
    state: State<'_, AppState>,
    oid: String,
    rtype: u32,
    page: u32,
    mode: u32,
) -> Result<Vec<CommentItem>, String> {
    state
        .bili
        .fetch_comments_generic(&oid, rtype, page, mode)
        .await
}

#[tauri::command]
async fn get_bookmarks(state: State<'_, AppState>) -> Result<Vec<VideoBookmark>, String> {
    Ok(state.bili.get_bookmarks().await)
}

#[tauri::command]
async fn add_bookmark(state: State<'_, AppState>, bookmark: VideoBookmark) -> Result<(), String> {
    state.bili.add_bookmark(bookmark).await;
    Ok(())
}

#[tauri::command]
async fn delete_bookmark(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.bili.delete_bookmark(&id).await;
    Ok(())
}

#[tauri::command]
async fn search_users(
    state: State<'_, AppState>,
    keyword: String,
    page: u32,
) -> Result<Vec<UpSearchItem>, String> {
    state.bili.search_users(&keyword, page).await
}

#[tauri::command]
async fn get_danmaku(
    state: State<'_, AppState>,
    cid: u64,
    duration_sec: Option<f64>,
) -> Result<Vec<DanmakuItem>, String> {
    state.bili.fetch_danmaku(cid, duration_sec).await
}

#[tauri::command]
async fn get_comments(
    state: State<'_, AppState>,
    oid: u64,
    page: u32,
    mode: u32,
) -> Result<Vec<CommentItem>, String> {
    state.bili.fetch_comments(oid, page, mode).await
}

#[tauri::command]
async fn get_sponsor_segments(
    state: State<'_, AppState>,
    bvid: String,
) -> Result<Vec<SponsorSegment>, String> {
    Ok(state.bili.fetch_sponsor_segments(&bvid).await)
}

#[tauri::command]
async fn get_subtitles(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<Vec<SubtitleCue>, String> {
    Ok(state.bili.fetch_subtitles(&bvid, cid).await)
}

#[tauri::command]
async fn get_subtitle_bundle(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<SubtitleBundle, String> {
    Ok(state.bili.fetch_subtitle_bundle(&bvid, cid).await)
}

#[tauri::command]
async fn fetch_subtitle_track(
    state: State<'_, AppState>,
    url: String,
) -> Result<Vec<SubtitleCue>, String> {
    Ok(state.bili.fetch_subtitle_track(&url).await)
}

#[tauri::command]
async fn generate_ai_digest(
    state: State<'_, AppState>,
    title: String,
    cues: Vec<SubtitleCue>,
) -> Result<Vec<AiChapter>, String> {
    state.bili.generate_ai_digest(&title, cues).await
}

#[tauri::command]
async fn qr_generate(state: State<'_, AppState>) -> Result<QrSession, String> {
    state.bili.qr_generate().await
}

#[tauri::command]
async fn qr_poll(state: State<'_, AppState>, qrcode_key: String) -> Result<QrPollStatus, String> {
    state.bili.qr_poll(&qrcode_key).await
}

#[tauri::command]
async fn get_profile(state: State<'_, AppState>) -> Result<UserProfile, String> {
    state.bili.fetch_profile().await
}

#[tauri::command]
async fn logout(state: State<'_, AppState>) -> Result<(), String> {
    state.bili.logout().await;
    Ok(())
}

#[tauri::command]
async fn action_like(
    state: State<'_, AppState>,
    bvid: String,
    like: bool,
) -> Result<String, String> {
    state.bili.action_like(&bvid, like).await
}

#[tauri::command]
async fn action_coin(
    state: State<'_, AppState>,
    bvid: String,
    multiply: u8,
) -> Result<String, String> {
    state.bili.action_coin(&bvid, multiply).await
}

#[tauri::command]
async fn action_triple(state: State<'_, AppState>, bvid: String) -> Result<String, String> {
    state.bili.action_triple(&bvid).await
}

#[tauri::command]
async fn action_follow(
    state: State<'_, AppState>,
    mid: u64,
    follow: bool,
) -> Result<String, String> {
    state.bili.action_follow(mid, follow).await
}

#[tauri::command]
async fn post_comment(
    state: State<'_, AppState>,
    oid: u64,
    message: String,
) -> Result<String, String> {
    state.bili.post_comment(oid, &message).await
}

#[tauri::command]
async fn record_history(state: State<'_, AppState>, item: LocalHistoryItem) -> Result<(), String> {
    state.bili.store.lock().await.record_history(item);
    Ok(())
}

#[tauri::command]
async fn toggle_watch_later(
    state: State<'_, AppState>,
    item: LocalHistoryItem,
) -> Result<bool, String> {
    Ok(state.bili.store.lock().await.toggle_watch_later(item))
}

#[tauri::command]
async fn get_library(state: State<'_, AppState>) -> Result<LibraryBundle, String> {
    state.bili.fetch_library().await
}

#[tauri::command]
async fn get_popular_weekly(
    state: State<'_, AppState>,
) -> Result<(String, Vec<VideoCard>), String> {
    state.bili.fetch_popular_weekly().await
}

#[tauri::command]
async fn get_popular_precious(state: State<'_, AppState>) -> Result<Vec<VideoCard>, String> {
    state.bili.fetch_popular_precious().await
}

#[tauri::command]
async fn get_bangumi_timeline(
    state: State<'_, AppState>,
    types: u8,
) -> Result<Vec<BangumiDay>, String> {
    state.bili.fetch_bangumi_timeline(types).await
}

#[tauri::command]
async fn get_my_bangumi(
    state: State<'_, AppState>,
    page: u32,
) -> Result<Vec<BangumiTimelineItem>, String> {
    state.bili.fetch_my_bangumi(page).await
}

#[tauri::command]
async fn get_bangumi_detail(
    state: State<'_, AppState>,
    season_id: u64,
) -> Result<BangumiDetail, String> {
    state.bili.fetch_bangumi_detail(season_id).await
}

#[tauri::command]
async fn get_pgc_play_info(
    state: State<'_, AppState>,
    ep_id: u64,
    cid: u64,
    qn: u64,
    allow_av1: Option<bool>,
    allow_hevc: Option<bool>,
    cdn_offset: Option<usize>,
) -> Result<PlayInfo, String> {
    state
        .bili
        .fetch_pgc_play_info(
            ep_id,
            cid,
            qn,
            allow_av1.unwrap_or(false),
            allow_hevc.unwrap_or(false),
            cdn_offset.unwrap_or(0),
        )
        .await
}

#[tauri::command]
async fn action_follow_bangumi(
    state: State<'_, AppState>,
    season_id: u64,
    follow: bool,
) -> Result<String, String> {
    state.bili.action_follow_bangumi(season_id, follow).await
}

#[tauri::command]
async fn get_comment_replies(
    state: State<'_, AppState>,
    oid: u64,
    root: u64,
    page: u32,
) -> Result<Vec<CommentItem>, String> {
    state.bili.fetch_comment_replies(oid, root, page).await
}

#[tauri::command]
async fn action_like_comment(
    state: State<'_, AppState>,
    oid: u64,
    rpid: u64,
    like: bool,
) -> Result<String, String> {
    state.bili.action_like_comment(oid, rpid, like).await
}

#[tauri::command]
async fn reply_comment(
    state: State<'_, AppState>,
    oid: u64,
    root: u64,
    parent: u64,
    message: String,
) -> Result<String, String> {
    state.bili.reply_comment(oid, root, parent, &message).await
}

#[tauri::command]
async fn get_all_fav_folders(state: State<'_, AppState>) -> Result<Vec<FavFolder>, String> {
    state.bili.fetch_all_fav_folders().await
}

#[tauri::command]
async fn get_fav_folder_medias(
    state: State<'_, AppState>,
    media_id: u64,
    page: u32,
    keyword: String,
) -> Result<(Vec<VideoCard>, bool), String> {
    state
        .bili
        .fetch_fav_folder_medias(media_id, page, &keyword)
        .await
}

#[tauri::command]
async fn get_cloud_history(
    state: State<'_, AppState>,
    max_oid: u64,
    view_at: u64,
    keyword: String,
) -> Result<HistoryPage, String> {
    state
        .bili
        .fetch_cloud_history(max_oid, view_at, &keyword)
        .await
}

#[tauri::command]
async fn delete_history_item(
    state: State<'_, AppState>,
    aid: u64,
    bvid: String,
) -> Result<String, String> {
    state.bili.delete_history_item(aid, &bvid).await
}

#[tauri::command]
async fn sync_watch_later(
    state: State<'_, AppState>,
    bvid: String,
    add: bool,
    item: Option<LocalHistoryItem>,
) -> Result<bool, String> {
    state.bili.sync_watch_later(&bvid, add, item).await
}

#[tauri::command]
async fn get_followings(
    state: State<'_, AppState>,
    page: u32,
) -> Result<Vec<UpSearchItem>, String> {
    state.bili.fetch_followings(page).await
}

#[tauri::command]
async fn get_live_rooms(
    state: State<'_, AppState>,
    page: u32,
    parent_area_id: Option<u32>,
    sort_type: Option<String>,
) -> Result<LiveBundle, String> {
    state
        .bili
        .fetch_live_rooms(
            page,
            parent_area_id.unwrap_or(0),
            sort_type.as_deref().unwrap_or("online"),
        )
        .await
}

#[tauri::command]
async fn get_live_play_url(
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<String, String> {
    state.bili.fetch_live_play_url(room_id).await
}

#[tauri::command]
async fn get_live_play_info(
    state: State<'_, AppState>,
    room_id: u64,
    qn: Option<u64>,
) -> Result<LivePlayInfo, String> {
    state
        .bili
        .fetch_live_play_info(room_id, qn.unwrap_or(10000))
        .await
}

#[tauri::command]
async fn start_live_danmaku(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<(), String> {
    let (uid, buvid, ws_url, token) = state.bili.fetch_live_danmu_info(room_id).await?;
    state
        .live_ws
        .start(app, room_id, uid, buvid, ws_url, token)
        .await;
    Ok(())
}

#[tauri::command]
async fn stop_live_danmaku(state: State<'_, AppState>) -> Result<(), String> {
    state.live_ws.stop().await;
    Ok(())
}

#[tauri::command]
async fn send_live_danmaku(
    state: State<'_, AppState>,
    room_id: u64,
    msg: String,
) -> Result<String, String> {
    state.bili.send_live_danmaku(room_id, &msg).await
}

#[tauri::command]
async fn resolve_input(
    state: State<'_, AppState>,
    input: String,
) -> Result<ResolvedInput, String> {
    state.bili.resolve_input(&input).await
}

#[tauri::command]
async fn search_bangumi(
    state: State<'_, AppState>,
    keyword: String,
    page: u32,
) -> Result<Vec<BangumiTimelineItem>, String> {
    state.bili.search_bangumi(&keyword, page).await
}

#[tauri::command]
async fn search_live(
    state: State<'_, AppState>,
    keyword: String,
    page: u32,
) -> Result<Vec<bili::client::LiveRoom>, String> {
    state.bili.search_live(&keyword, page).await
}

#[tauri::command]
async fn get_messages(state: State<'_, AppState>) -> Result<MessagesBundle, String> {
    state.bili.fetch_messages().await
}

#[tauri::command]
async fn download_media(
    app: AppHandle,
    state: State<'_, AppState>,
    task_id: Option<String>,
    title: Option<String>,
    kind: Option<String>,
    media_url: String,
    filename: String,
) -> Result<String, String> {
    let tid = task_id.unwrap_or_else(|| format!("dl-{}", filename));
    let t = title.unwrap_or_else(|| filename.clone());
    let k = kind.unwrap_or_else(|| {
        if filename.ends_with(".m4a") {
            "m4a".into()
        } else {
            "mp4".into()
        }
    });
    state
        .bili
        .download_media_to_downloads(&app, &tid, &t, &k, &media_url, &filename)
        .await
}

#[tauri::command]
fn open_downloads_folder() -> Result<(), String> {
    let base_dir = dirs::download_dir()
        .or_else(dirs::desktop_dir)
        .unwrap_or_else(|| std::path::PathBuf::from("."))
        .join("BiliKino");
    let _ = std::fs::create_dir_all(&base_dir);
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&base_dir)
            .spawn()
            .map_err(|e| format!("无法打开目录: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        let p = std::path::Path::new(&path);
        if p.exists() {
            std::process::Command::new("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| format!("无法定位文件: {}", e))?;
        } else {
            open_downloads_folder()?;
        }
    }
    Ok(())
}

#[tauri::command]
fn hide_to_tray(window: tauri::WebviewWindow) -> Result<(), String> {
    window.hide().map_err(|e| format!("隐藏到托盘失败: {}", e))
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn set_window_fullscreen(
    window: tauri::WebviewWindow,
    fullscreen: bool,
) -> Result<bool, String> {
    if fullscreen && window.is_maximized().unwrap_or(false) {
        let _ = window.unmaximize();
    }
    window
        .set_fullscreen(fullscreen)
        .map_err(|e| format!("切换全屏失败: {}", e))?;
    Ok(window.is_fullscreen().unwrap_or(fullscreen))
}

fn apply_native_backdrop(window: &tauri::WebviewWindow, mode: &str, dark: bool, opacity: f64) {
    #[cfg(target_os = "windows")]
    {
        let _ = window_vibrancy::clear_acrylic(window);
        let _ = window_vibrancy::clear_mica(window);
        let _ = window_vibrancy::clear_tabbed(window);
        match mode {
            "acrylic" => {
                let a = if dark {
                    (opacity.clamp(0.06, 0.78) * 140.0).round().clamp(16.0, 118.0) as u8
                } else {
                    (opacity.clamp(0.06, 0.78) * 95.0).round().clamp(10.0, 76.0) as u8
                };
                let tint = if dark {
                    Some((14, 16, 22, a))
                } else {
                    Some((244, 248, 255, a))
                };
                if window_vibrancy::apply_acrylic(window, tint).is_err() {
                    let _ = window_vibrancy::apply_tabbed(window, Some(dark))
                        .or_else(|_| window_vibrancy::apply_mica(window, Some(dark)));
                }
            }
            "mica" if window_vibrancy::apply_tabbed(window, Some(dark)).is_err() => {
                let _ = window_vibrancy::apply_mica(window, Some(dark));
            }
            _ => {}
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (window, mode, dark, opacity);
    }
}

#[tauri::command]
fn set_window_backdrop(
    app: AppHandle,
    mode: String,
    dark: bool,
    opacity: f64,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        apply_native_backdrop(&window, &mode, dark, opacity);
    }
    Ok(())
}

#[tauri::command]
async fn get_prefs(state: State<'_, AppState>) -> Result<UserPreferences, String> {
    Ok(state.bili.get_prefs().await)
}

#[tauri::command]
async fn save_prefs(
    app: AppHandle,
    state: State<'_, AppState>,
    prefs: UserPreferences,
) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let mode = if prefs.wallpaper == "custom" && !prefs.custom_wallpaper.is_empty() {
            "wallpaper"
        } else {
            prefs.backdrop_mode.as_str()
        };
        apply_native_backdrop(&window, mode, prefs.theme == "dark", prefs.glass_opacity);
    }
    sync_global_shortcuts(&app, &prefs, &state.boss_shortcut);
    state.bili.save_prefs(prefs).await;
    Ok(())
}

/* ---------------- v1.1.0 Flagship Commands ---------------- */

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn cache_video_offline(
    app: AppHandle,
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
    title: String,
    owner: String,
    cover_url: String,
    duration: u64,
    qn: u64,
) -> Result<OfflineCacheView, String> {
    state
        .bili
        .cache_video_offline(&app, &bvid, cid, &title, &owner, &cover_url, duration, qn)
        .await
}

#[tauri::command]
async fn list_offline_caches(state: State<'_, AppState>) -> Result<Vec<OfflineCacheView>, String> {
    Ok(state.bili.list_offline_caches().await)
}

#[tauri::command]
async fn delete_offline_cache(
    state: State<'_, AppState>,
    bvid: String,
    cid: Option<u64>,
) -> Result<(), String> {
    state.bili.delete_offline_cache(&bvid, cid).await
}

#[tauri::command]
async fn mux_offline_cache(
    state: State<'_, AppState>,
    bvid: String,
    cid: Option<u64>,
) -> Result<OfflineCacheView, String> {
    state.bili.mux_offline_cache(&bvid, cid).await
}

#[tauri::command]
async fn get_offline_play_bundle(
    state: State<'_, AppState>,
    bvid: String,
    cid: Option<u64>,
) -> Result<OfflinePlayBundle, String> {
    state.bili.get_offline_play_bundle(&bvid, cid).await
}

#[tauri::command]
fn check_ffmpeg_available() -> bool {
    detect_ffmpeg_path().is_some()
}

#[tauri::command]
fn open_offline_cache_folder() -> Result<(), String> {
    let dir = StateStore::offline_cache_dir();
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&dir)
            .spawn()
            .map_err(|e| format!("无法打开离线缓存目录: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn get_special_care_ups(state: State<'_, AppState>) -> Result<Vec<SpecialCareUp>, String> {
    Ok(state.bili.get_special_care_ups().await)
}

#[tauri::command]
async fn toggle_special_care_up(
    state: State<'_, AppState>,
    mid: u64,
    name: String,
    face: String,
) -> Result<bool, String> {
    Ok(state.bili.toggle_special_care_up(mid, name, face).await)
}

#[tauri::command]
async fn poll_special_care_now(
    app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<SpecialCareAlertEvent>, String> {
    Ok(state.bili.poll_special_care_once(&app, true).await)
}

#[tauri::command]
async fn get_skip_rules(state: State<'_, AppState>) -> Result<Vec<SeriesSkipRule>, String> {
    Ok(state.bili.get_skip_rules().await)
}

#[tauri::command]
async fn save_skip_rule(state: State<'_, AppState>, rule: SeriesSkipRule) -> Result<(), String> {
    state.bili.save_skip_rule(rule).await;
    Ok(())
}

#[tauri::command]
async fn delete_skip_rule(state: State<'_, AppState>, key: String) -> Result<(), String> {
    state.bili.delete_skip_rule(&key).await;
    Ok(())
}

#[tauri::command]
async fn get_video_notes(
    state: State<'_, AppState>,
    bvid: Option<String>,
) -> Result<Vec<VideoNoteView>, String> {
    Ok(state.bili.get_video_notes(bvid).await)
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn add_video_note(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
    title: String,
    owner: String,
    time_sec: f64,
    content: String,
    image_base64: Option<String>,
) -> Result<VideoNoteView, String> {
    state
        .bili
        .add_video_note(bvid, cid, title, owner, time_sec, content, image_base64)
        .await
}

#[tauri::command]
async fn delete_video_note(state: State<'_, AppState>, id: String) -> Result<(), String> {
    state.bili.delete_video_note(&id).await;
    Ok(())
}

#[tauri::command]
async fn export_notes_markdown(
    state: State<'_, AppState>,
    bvid: String,
    title: String,
    owner: String,
) -> Result<String, String> {
    state.bili.export_notes_markdown(&bvid, &title, &owner).await
}

#[tauri::command]
fn save_media_clip_bytes(
    filename: String,
    base64_data: String,
    copy_to_clipboard: bool,
) -> Result<String, String> {
    BiliClient::save_media_clip_bytes(&filename, &base64_data, copy_to_clipboard)
}

#[tauri::command]
async fn check_app_update(state: State<'_, AppState>) -> Result<UpdateCheckResult, String> {
    state.bili.check_app_update().await
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("仅支持打开 http/https 链接".into());
    }
    #[cfg(target_os = "windows")]
    {
        std::process::Command::new("explorer")
            .arg(&url)
            .spawn()
            .map_err(|e| format!("打开链接失败: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
async fn open_popout_window(
    app: AppHandle,
    state: State<'_, AppState>,
    kind: String,
    target_id: String,
    title: String,
    initial_time: Option<f64>,
    cid: Option<u64>,
) -> Result<String, String> {
    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let label = format!("popout-{}-{}", kind, ts);
    let mut url_str = format!(
        "index.html?popout={}&target={}&title={}",
        urlencoding::encode(&kind),
        urlencoding::encode(&target_id),
        urlencoding::encode(&title),
    );
    if let Some(t) = initial_time {
        if t > 1.0 {
            url_str.push_str(&format!("&t={:.1}", t));
        }
    }
    if let Some(c) = cid {
        if c > 0 {
            url_str.push_str(&format!("&cid={}", c));
        }
    }
    let prefs = state.bili.get_prefs().await;
    let win = WebviewWindowBuilder::new(&app, &label, WebviewUrl::App(url_str.into()))
        .title(format!("{} · BiliKino", title))
        .inner_size(780.0, 468.0)
        .min_inner_size(420.0, 260.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .resizable(true)
        .build()
        .map_err(|e| format!("创建独立小窗失败: {}", e))?;

    let _ = win.set_shadow(true);
    let mode = if prefs.wallpaper == "custom" && !prefs.custom_wallpaper.is_empty() {
        "pure"
    } else {
        prefs.backdrop_mode.as_str()
    };
    apply_native_backdrop(&win, mode, prefs.theme == "dark", prefs.glass_opacity);
    Ok(label)
}

/* ---------------- v1.2.0 Flagship Commands ---------------- */

#[tauri::command]
async fn get_danmaku_history_dates(
    state: State<'_, AppState>,
    cid: u64,
    month: String,
) -> Result<Vec<String>, String> {
    state.bili.fetch_danmaku_history_dates(cid, &month).await
}

#[tauri::command]
async fn get_danmaku_history(
    state: State<'_, AppState>,
    cid: u64,
    date: String,
) -> Result<Vec<DanmakuItem>, String> {
    state.bili.fetch_danmaku_history(cid, &date).await
}

#[tauri::command]
async fn get_reply_emotes(state: State<'_, AppState>) -> Result<Vec<EmotePackage>, String> {
    Ok(state.bili.fetch_reply_emotes().await)
}

#[tauri::command]
async fn get_whisper_sessions(state: State<'_, AppState>) -> Result<Vec<WhisperSession>, String> {
    state.bili.fetch_whisper_sessions().await
}

#[tauri::command]
async fn get_whisper_messages(
    state: State<'_, AppState>,
    talker_id: u64,
    session_type: Option<u8>,
) -> Result<Vec<WhisperMessage>, String> {
    state
        .bili
        .fetch_whisper_messages(talker_id, session_type.unwrap_or(1))
        .await
}

#[tauri::command]
async fn send_whisper_message(
    state: State<'_, AppState>,
    receiver_id: u64,
    content: String,
) -> Result<String, String> {
    state.bili.send_whisper_message(receiver_id, &content).await
}

#[tauri::command]
async fn translate_subtitles(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
    cues: Vec<SubtitleCue>,
    target_lang: Option<String>,
) -> Result<Vec<TranslatedCue>, String> {
    state
        .bili
        .translate_subtitles(
            &bvid,
            cid,
            cues,
            target_lang.as_deref().unwrap_or("zh-CN"),
        )
        .await
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn record_watch_session(
    state: State<'_, AppState>,
    bvid: String,
    title: String,
    up_mid: u64,
    up_name: String,
    tag: String,
    duration_sec: u64,
) -> Result<(), String> {
    state
        .bili
        .record_watch_session(bvid, title, up_mid, up_name, tag, duration_sec)
        .await;
    Ok(())
}

#[tauri::command]
async fn get_watch_analytics(state: State<'_, AppState>) -> Result<WatchAnalyticsSummary, String> {
    Ok(state.bili.get_watch_analytics().await)
}

#[tauri::command]
async fn get_hover_preview_url(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<String, String> {
    state.bili.fetch_hover_preview_url(&bvid, cid).await
}

#[tauri::command]
async fn start_live_record(
    app: AppHandle,
    state: State<'_, AppState>,
    room_id: u64,
    title: String,
    stream_url: String,
) -> Result<String, String> {
    state
        .live_rec
        .start_record(app, room_id, title, stream_url)
        .await
}

#[tauri::command]
async fn stop_live_record(
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<LiveRecordResult, String> {
    state.live_rec.stop_record(room_id).await
}

#[tauri::command]
async fn get_live_recorder_status(
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<LiveRecorderStatus, String> {
    Ok(state.live_rec.status(room_id).await)
}

#[tauri::command]
async fn start_live_replay_buffer(
    state: State<'_, AppState>,
    room_id: u64,
    stream_url: String,
) -> Result<(), String> {
    state.live_rec.start_replay_buffer(room_id, stream_url).await
}

#[tauri::command]
async fn stop_live_replay_buffer(
    state: State<'_, AppState>,
    room_id: u64,
) -> Result<(), String> {
    state.live_rec.stop_replay_buffer(room_id).await;
    Ok(())
}

#[tauri::command]
async fn save_live_replay_clip(
    state: State<'_, AppState>,
    room_id: u64,
    title: String,
    copy_to_clipboard: Option<bool>,
) -> Result<LiveRecordResult, String> {
    state
        .live_rec
        .save_replay_clip(room_id, title, copy_to_clipboard.unwrap_or(true))
        .await
}

#[tauri::command]
fn set_autostart_enabled(enable: bool) -> Result<bool, String> {
    set_windows_autostart(enable)
}

#[tauri::command]
fn set_protocol_handler_enabled(enable: bool) -> Result<bool, String> {
    set_windows_protocol_handler(enable)
}

#[tauri::command]
fn consume_startup_deep_link(state: State<'_, AppState>) -> Option<String> {
    state.startup_deep_link.lock().ok().and_then(|mut g| g.take())
}

#[tauri::command]
fn trigger_boss_key_now(app: AppHandle) {
    handle_boss_key_toggle(&app);
}

/* ==================== v1.3.0 Flagship Commands ==================== */

#[tauri::command]
async fn init_danmaku_mask(
    state: State<'_, AppState>,
    bvid: String,
    cid: u64,
) -> Result<DanmakuMaskIndex, String> {
    state.web_mask.init_mask(&state.bili, &bvid, cid).await
}

#[tauri::command]
async fn get_danmaku_mask_segment(
    state: State<'_, AppState>,
    cid: u64,
    seg_idx: usize,
) -> Result<Vec<DanmakuMaskFrame>, String> {
    state
        .web_mask
        .fetch_segment(&state.bili.http, cid, seg_idx)
        .await
}

#[tauri::command]
async fn get_external_players(state: State<'_, AppState>) -> Result<ExternalPlayersInfo, String> {
    let custom = state.bili.get_prefs().await.external_player_path;
    Ok(detect_external_players(&custom))
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
async fn launch_external_player(
    state: State<'_, AppState>,
    kind: String,
    title: String,
    video_url: String,
    audio_url: Option<String>,
    ass_content: Option<String>,
    start_sec: Option<f64>,
) -> Result<String, String> {
    let custom = state.bili.get_prefs().await.external_player_path;
    let aud = audio_url.unwrap_or_default();
    let ass = ass_content.unwrap_or_default();
    let st = start_sec.unwrap_or(0.0);
    // For PotPlayer (which lacks --referrer CLI flag), route upstream URL through our local Axum Referer proxy!
    let effective_video = if kind == "potplayer"
        && (video_url.starts_with("https://") || video_url.starts_with("http://"))
        && !video_url.starts_with("http://127.0.0.1:")
    {
        state.bili.proxy.media_url(&video_url)
    } else {
        video_url
    };
    tokio::task::spawn_blocking(move || {
        launch_external_player_exe(&kind, &custom, &title, &effective_video, &aud, &ass, st)
    })
    .await
    .map_err(|e| format!("启动外置播放器线程异常: {}", e))?
}

#[tauri::command]
fn pick_external_player_exe() -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let ps = "Add-Type -AssemblyName System.Windows.Forms;\
                  $d = New-Object System.Windows.Forms.OpenFileDialog;\
                  $d.Filter = '播放器可执行文件 (*.exe)|*.exe|所有文件 (*.*)|*.*';\
                  if ($d.ShowDialog() -eq 'OK') { Write-Output $d.FileName }";
        let out = std::process::Command::new("powershell")
            .args(["-NoProfile", "-STA", "-WindowStyle", "Hidden", "-Command", ps])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("打开文件选择器失败: {}", e))?;
        let s = String::from_utf8_lossy(&out.stdout).trim().to_string();
        if s.is_empty() {
            Ok(None)
        } else {
            Ok(Some(s))
        }
    }
    #[cfg(not(target_os = "windows"))]
    Ok(None)
}

#[tauri::command]
async fn ask_ai_video_assistant(
    state: State<'_, AppState>,
    title: String,
    owner: String,
    context_text: String,
    history: Vec<AiChatMessage>,
    question: String,
) -> Result<String, String> {
    state
        .bili
        .ask_ai_video_assistant(&title, &owner, &context_text, history, &question)
        .await
}

// ============================================================================
// v1.5.0 Commercial-Grade Desktop & 2026 Pain-Point Commands
// ============================================================================

#[tauri::command]
async fn post_comment_with_rpid(
    state: State<'_, AppState>,
    oid: u64,
    message: String,
) -> Result<PostedCommentResult, String> {
    state.bili.post_comment_with_rpid(oid, &message).await
}

#[tauri::command]
async fn check_comment_visibility(
    state: State<'_, AppState>,
    oid: u64,
    rpid: u64,
    root: Option<u64>,
) -> Result<CommentVisibilityResult, String> {
    state.bili.check_comment_visibility(oid, rpid, root).await
}

#[tauri::command]
async fn get_fav_snapshots(
    state: State<'_, AppState>,
    keyword: Option<String>,
    invalid_only: Option<bool>,
) -> Result<Vec<FavSnapshotItem>, String> {
    Ok(state.bili.get_fav_snapshots(keyword, invalid_only).await)
}

#[tauri::command]
async fn sync_all_fav_snapshots(
    state: State<'_, AppState>,
) -> Result<FavSnapshotSyncResult, String> {
    state.bili.sync_all_fav_snapshots().await
}

#[tauri::command]
async fn recover_invalid_video_meta(
    state: State<'_, AppState>,
    bvid: String,
    aid: u64,
) -> Result<Option<FavSnapshotItem>, String> {
    state.bili.recover_invalid_video_meta(&bvid, aid).await
}

#[tauri::command]
async fn export_fav_snapshots(
    state: State<'_, AppState>,
    format: String,
) -> Result<String, String> {
    state.bili.export_fav_snapshots(&format).await
}

#[tauri::command]
async fn record_sponsor_saved(
    state: State<'_, AppState>,
    seconds: u64,
) -> Result<SponsorStats, String> {
    Ok(state.bili.record_sponsor_saved(seconds).await)
}

#[tauri::command]
async fn revert_sponsor_saved(
    state: State<'_, AppState>,
    seconds: u64,
) -> Result<SponsorStats, String> {
    Ok(state.bili.revert_sponsor_saved(seconds).await)
}

#[tauri::command]
async fn get_sponsor_stats(state: State<'_, AppState>) -> Result<SponsorStats, String> {
    Ok(state.bili.get_sponsor_stats().await)
}

#[tauri::command]
async fn export_diagnostic_report(state: State<'_, AppState>) -> Result<String, String> {
    state.bili.export_diagnostic_report().await
}

#[tauri::command]
async fn download_and_install_update(
    app: AppHandle,
    primary_url: String,
    fallback_url: Option<String>,
) -> Result<String, String> {
    download_and_launch_update(app, primary_url, fallback_url.unwrap_or_default()).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let boss_shortcut: Arc<StdMutex<Option<Shortcut>>> = Arc::new(StdMutex::new(None));
    let boss_for_handler = boss_shortcut.clone();

    let startup_arg = std::env::args().skip(1).find(|a| {
        let lower = a.to_lowercase();
        lower.starts_with("bilikino://")
            || lower.starts_with("bilibili://")
            || lower.contains("bilibili.com")
            || lower.starts_with("bv")
    });
    let startup_deep_link = Arc::new(StdMutex::new(startup_arg));

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.unminimize();
                let _ = w.show();
                let _ = w.set_focus();
            }
            if let Some(arg) = args.into_iter().skip(1).find(|a| {
                let lower = a.to_lowercase();
                lower.starts_with("bilikino://")
                    || lower.starts_with("bilibili://")
                    || lower.contains("bilibili.com")
                    || lower.starts_with("bv")
            }) {
                let _ = app.emit("bilikino-deep-link", arg);
            }
        }))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if event.state != ShortcutState::Pressed {
                        return;
                    }
                    let is_boss = boss_for_handler
                        .lock()
                        .ok()
                        .and_then(|g| *g)
                        .map(|b| b == *shortcut)
                        .unwrap_or(false);
                    if is_boss {
                        handle_boss_key_toggle(app);
                        return;
                    }
                    if Shortcut::from_str("Control+Alt+Space").ok().as_ref() == Some(shortcut) {
                        let _ = app.emit("bilikino-media-hotkey", "toggle");
                    } else if Shortcut::from_str("Control+Alt+ArrowRight").ok().as_ref()
                        == Some(shortcut)
                    {
                        let _ = app.emit("bilikino-media-hotkey", "next");
                    } else if Shortcut::from_str("Control+Alt+ArrowLeft").ok().as_ref()
                        == Some(shortcut)
                    {
                        let _ = app.emit("bilikino-media-hotkey", "prev");
                    }
                })
                .build(),
        )
        .setup(move |app| {
            let proxy = tauri::async_runtime::block_on(proxy::start_proxy_server());
            let bili = Arc::new(BiliClient::new(proxy));
            let initial_prefs = tauri::async_runtime::block_on(bili.get_prefs());
            let initial_bounds = tauri::async_runtime::block_on(bili.get_window_bounds());
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_shadow(true);
                if let Some(b) = initial_bounds {
                    if b.width >= 900 && b.height >= 600 && b.width <= 3840 && b.height <= 2160 {
                        let _ = window.set_size(tauri::PhysicalSize::new(b.width, b.height));
                        if b.x > -200 && b.y > -100 && b.x < 3400 && b.y < 1800 {
                            let _ = window.set_position(tauri::PhysicalPosition::new(b.x, b.y));
                        }
                    }
                }
                let mode = if initial_prefs.wallpaper == "custom"
                    && !initial_prefs.custom_wallpaper.is_empty()
                {
                    "wallpaper"
                } else {
                    initial_prefs.backdrop_mode.as_str()
                };
                apply_native_backdrop(
                    &window,
                    mode,
                    initial_prefs.theme == "dark",
                    initial_prefs.glass_opacity,
                );
            }
            sync_global_shortcuts(app.handle(), &initial_prefs, &boss_shortcut);
            let live_ws = Arc::new(LiveWsManager::new());
            let live_rec = Arc::new(LiveRecorderManager::new());
            let web_mask = Arc::new(WebMaskManager::new());
            let bili_radar = bili.clone();
            let app_radar = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                tokio::time::sleep(std::time::Duration::from_secs(18)).await;
                loop {
                    let _ = bili_radar.poll_special_care_once(&app_radar, false).await;
                    tokio::time::sleep(std::time::Duration::from_secs(90)).await;
                }
            });
            app.manage(AppState {
                bili,
                live_ws,
                live_rec,
                web_mask,
                boss_shortcut,
                startup_deep_link,
            });

            // Native Windows System Tray Icon (show / toggle audio / quit)
            let show_i = MenuItem::with_id(app, "show", "打开 BiliKino 主窗口", true, None::<&str>)?;
            let toggle_audio_i =
                MenuItem::with_id(app, "toggle_audio", "暂停 / 继续伴听电台", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "彻底退出 BiliKino", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &toggle_audio_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::with_id("bilikino-tray")
                .menu(&menu)
                .tooltip("BiliKino · 哔哩映社")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                    "toggle_audio" => {
                        let _ = app.emit("tray-toggle-audio", ());
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.unminimize();
                            let _ = w.set_focus();
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            let _ = tray_builder.build(app);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_recommend,
            get_popular,
            get_ranking,
            get_bangumi,
            get_dynamic,
            get_dynamic_feed,
            action_like_dynamic,
            get_comments_generic,
            get_bookmarks,
            add_bookmark,
            delete_bookmark,
            search_videos,
            get_hot_search,
            get_partition_feed,
            get_online_count,
            publish_dynamic,
            repost_dynamic,
            get_bangumi_index,
            set_window_backdrop,
            post_comment_generic,
            delete_comment,
            action_like_comment_generic,
            create_fav_folder,
            clear_watched_watch_later,
            get_following_tags,
            get_followings_by_tag,
            search_suggest,
            get_video_detail,
            get_play_info,
            get_videoshot,
            send_danmaku,
            get_saved_progress,
            report_cloud_history,
            get_fav_folders,
            update_fav_folders,
            get_up_space,
            get_up_collections,
            get_bili_ai_summary,
            get_live_room_detail,
            action_dislike_rcmd,
            list_accounts,
            switch_account,
            remove_account,
            save_episode_resume,
            get_episode_resume,
            export_backup_json,
            import_backup_json,
            clear_img_cache,
            export_text_file,
            save_hd_cover,
            set_window_click_through,
            save_current_window_bounds,
            search_users,
            get_danmaku,
            get_comments,
            get_sponsor_segments,
            get_subtitles,
            get_subtitle_bundle,
            fetch_subtitle_track,
            generate_ai_digest,
            qr_generate,
            qr_poll,
            get_profile,
            logout,
            action_like,
            action_coin,
            action_triple,
            action_follow,
            post_comment,
            record_history,
            toggle_watch_later,
            get_library,
            get_prefs,
            save_prefs,
            get_popular_weekly,
            get_popular_precious,
            get_bangumi_timeline,
            get_my_bangumi,
            get_bangumi_detail,
            get_pgc_play_info,
            action_follow_bangumi,
            get_comment_replies,
            action_like_comment,
            reply_comment,
            get_all_fav_folders,
            get_fav_folder_medias,
            get_cloud_history,
            delete_history_item,
            sync_watch_later,
            get_followings,
            get_live_rooms,
            get_live_play_url,
            get_live_play_info,
            start_live_danmaku,
            stop_live_danmaku,
            send_live_danmaku,
            resolve_input,
            search_bangumi,
            search_live,
            get_messages,
            download_media,
            open_downloads_folder,
            reveal_in_explorer,
            hide_to_tray,
            quit_app,
            set_window_fullscreen,
            cache_video_offline,
            list_offline_caches,
            delete_offline_cache,
            mux_offline_cache,
            get_offline_play_bundle,
            check_ffmpeg_available,
            open_offline_cache_folder,
            get_special_care_ups,
            toggle_special_care_up,
            poll_special_care_now,
            get_skip_rules,
            save_skip_rule,
            delete_skip_rule,
            get_video_notes,
            add_video_note,
            delete_video_note,
            export_notes_markdown,
            save_media_clip_bytes,
            check_app_update,
            open_external_url,
            open_popout_window,
            get_danmaku_history_dates,
            get_danmaku_history,
            get_reply_emotes,
            get_whisper_sessions,
            get_whisper_messages,
            send_whisper_message,
            translate_subtitles,
            record_watch_session,
            get_watch_analytics,
            get_hover_preview_url,
            start_live_record,
            stop_live_record,
            get_live_recorder_status,
            start_live_replay_buffer,
            stop_live_replay_buffer,
            save_live_replay_clip,
            set_autostart_enabled,
            set_protocol_handler_enabled,
            consume_startup_deep_link,
            trigger_boss_key_now,
            init_danmaku_mask,
            get_danmaku_mask_segment,
            get_external_players,
            launch_external_player,
            pick_external_player_exe,
            ask_ai_video_assistant,
            download_and_install_update,
            post_comment_with_rpid,
            check_comment_visibility,
            get_fav_snapshots,
            sync_all_fav_snapshots,
            recover_invalid_video_meta,
            export_fav_snapshots,
            record_sponsor_saved,
            revert_sponsor_saved,
            get_sponsor_stats,
            export_diagnostic_report,
        ])
        .run(tauri::generate_context!())
        .expect("error while running BiliKino");
}
