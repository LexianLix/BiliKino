import { invoke } from "@tauri-apps/api/core";

export interface VideoCard {
  bvid: string;
  aid: number;
  cid: number;
  title: string;
  cover: string;
  owner_name: string;
  owner_mid: number;
  owner_face: string;
  views: number;
  danmaku: number;
  duration: number;
  pubdate: number;
  badge: string;
  likes?: number;
  is_charging_arc?: boolean;
  invalid?: boolean;
  snapshot_restored?: boolean;
}

export interface VideoPagePart {
  cid: number;
  page: number;
  title: string;
  duration: number;
}

export interface UgcSeason {
  title: string;
  episodes: VideoCard[];
}

export interface VideoDetail {
  bvid: string;
  aid: number;
  cid: number;
  title: string;
  desc: string;
  cover: string;
  owner_name: string;
  owner_mid: number;
  owner_face: string;
  views: number;
  danmaku: number;
  likes: number;
  coins: number;
  favorites: number;
  duration: number;
  pubdate: number;
  pages: VideoPagePart[];
  related: VideoCard[];
  tags: string[];
  ugc_season: UgcSeason | null;
  following?: boolean;
  liked?: boolean;
  coined?: boolean;
  favorited?: boolean;
}

export interface BangumiTimelineItem {
  season_id: number;
  ep_id: number;
  title: string;
  cover: string;
  pub_index: string;
  pub_time: string;
  published: boolean;
  follows: string;
  badge: string;
}

export interface BangumiDay {
  date: string;
  day_of_week: number;
  is_today: boolean;
  episodes: BangumiTimelineItem[];
}

export interface BangumiEpisode {
  ep_id: number;
  aid: number;
  cid: number;
  bvid: string;
  title: string;
  long_title: string;
  cover: string;
  badge: string;
  duration: number;
}

export interface BangumiDetail {
  season_id: number;
  title: string;
  evaluate: string;
  cover: string;
  rating: number;
  total_text: string;
  is_followed: boolean;
  episodes: BangumiEpisode[];
}

export interface HistoryPage {
  items: LocalHistoryItem[];
  max_oid: number;
  view_at: number;
  has_more: boolean;
}

export interface LiveRoom {
  room_id: number;
  uid: number;
  uname: string;
  face: string;
  title: string;
  cover: string;
  area_name: string;
  online: number;
  is_following: boolean;
}

export interface LiveBundle {
  following: LiveRoom[];
  popular: LiveRoom[];
}

export interface QualityOption {
  qn: number;
  label: string;
}

export interface PlayInfo {
  bvid: string;
  cid: number;
  current_qn: number;
  codec: string;
  cdn_host?: string;
  mpd_url: string | null;
  mp4_url: string | null;
  audio_url: string | null;
  qualities: QualityOption[];
  duration_sec: number;
}

export interface BiliAiOutlinePoint {
  content: string;
  timestamp: number;
}

export interface BiliAiOutlineItem {
  title: string;
  timestamp: number;
  points: BiliAiOutlinePoint[];
}

export interface BiliAiSummary {
  summary: string;
  outline: BiliAiOutlineItem[];
}

export interface UpCollection {
  id: number;
  kind: string;
  title: string;
  cover: string;
  total: number;
  videos: VideoCard[];
}

export interface LiveRoomDetail {
  room_id: number;
  uid: number;
  title: string;
  description: string;
  tags: string;
  area_name: string;
  attention: number;
  online: number;
  live_time: string;
  is_following?: boolean;
}

export interface PublicAccountInfo {
  mid: number;
  uname: string;
  face: string;
  vip_label: string;
  active: boolean;
}

export interface EpisodeResume {
  cid: number;
  ep_id: number;
  ep_index: number;
  time: number;
  updated_at: number;
}

export interface VideoshotData {
  images: string[];
  img_x_len: number;
  img_y_len: number;
  img_x_size: number;
  img_y_size: number;
  index: number[];
}

export interface FavFolder {
  id: number;
  title: string;
  media_count: number;
  fav_state: boolean;
}

export interface UpProfile {
  mid: number;
  name: string;
  face: string;
  sign: string;
  followers: number;
  following: boolean;
}

export interface UpSpaceBundle {
  profile: UpProfile;
  videos: VideoCard[];
  total: number;
}

export interface UpSearchItem {
  mid: number;
  uname: string;
  face: string;
  sign: string;
  fans: number;
  videos: number;
}

export interface DanmakuItem {
  time: number;
  mode: number;
  font_size: number;
  color: string;
  text: string;
}

export interface CommentItem {
  rpid: number;
  mid: number;
  uname: string;
  avatar: string;
  message: string;
  likes: number;
  ctime: number;
  replies_count: number;
  sub_replies: CommentItem[];
  emotes: Record<string, string>;
  pictures: string[];
  is_up_owner: boolean;
  up_liked: boolean;
}

export interface HotSearchItem {
  keyword: string;
  show_name: string;
}

export interface FollowingTag {
  tagid: number;
  name: string;
  count: number;
}

export interface DynamicRichNode {
  kind:
    | "text"
    | "emoji"
    | "web"
    | "bv"
    | "at"
    | "topic"
    | "view_picture"
    | "goods"
    | "lottery";
  text: string;
  jump_url?: string;
  icon_url?: string;
  rid?: string;
  pics?: string[];
}

export interface DynamicExtraCard {
  kind:
    | "common"
    | "reserve"
    | "vote"
    | "ugc"
    | "goods"
    | "music"
    | "medialist"
    | "courses"
    | "blocked"
    | "article";
  title: string;
  desc: string;
  cover?: string;
  jump_url?: string;
  bvid?: string;
  badge?: string;
}

export interface DynamicPost {
  id_str: string;
  kind: "video" | "draw" | "word" | "forward" | "pgc" | "live" | "article";
  author_mid: number;
  author_name: string;
  author_face: string;
  pub_time: string;
  pub_action: string;
  text: string;
  emotes: Record<string, string>;
  rich_nodes?: DynamicRichNode[];
  images: string[];
  video: VideoCard | null;
  bangumi_season_id: number;
  bangumi_ep_id: number;
  live_room: LiveRoom | null;
  origin: DynamicPost | null;
  like_count: number;
  comment_count: number;
  forward_count: number;
  liked: boolean;
  comment_id_str: string;
  comment_type: number;
  extra_title: string;
  extra_desc: string;
  extra_cards?: DynamicExtraCard[];
  opus_url?: string;
}

export interface VideoBookmark {
  id: string;
  bvid: string;
  cid: number;
  title: string;
  cover: string;
  time: number;
  note: string;
  created_at: number;
}

export interface LiveLineOption {
  name: string;
  stream_url: string;
  protocol: "hls" | "flv" | string;
  host: string;
}

export interface LivePlayInfo {
  room_id: number;
  stream_url: string;
  current_qn: number;
  qualities: QualityOption[];
  lines?: LiveLineOption[];
}

export interface LiveDanmakuEvent {
  room_id: number;
  kind: "chat" | "gift" | "superchat" | "watched" | "status";
  uname: string;
  text: string;
  color: string;
  price: number;
  watched_text: string;
}

export interface ResolvedInput {
  kind: "video" | "bangumi" | "live" | "search";
  bvid: string;
  season_id: number;
  ep_id: number;
  room_id: number;
  keyword: string;
}

export interface MessageNotice {
  id: number;
  uname: string;
  avatar: string;
  text: string;
  source_title: string;
  bvid: string;
  uri: string;
  time: number;
  kind: "reply" | "like";
}

export interface MessagesBundle {
  unread_reply: number;
  unread_like: number;
  unread_at: number;
  replies: MessageNotice[];
  likes: MessageNotice[];
}

export interface DownloadProgressEvent {
  task_id: string;
  title: string;
  kind: "mp4" | "m4a";
  downloaded: number;
  total: number;
  speed_bps: number;
  status: "downloading" | "done" | "error";
  file_path: string;
  error: string;
}

export interface BlockedUp {
  mid: number;
  name: string;
}

export interface SpecialCareUp {
  mid: number;
  name: string;
  face: string;
  notify_live: boolean;
  notify_video: boolean;
  last_live_status: number;
  last_room_id: number;
  last_bvid: string;
}

export interface SpecialCareAlertEvent {
  kind: "live" | "video";
  mid: number;
  up_name: string;
  face: string;
  title: string;
  room_id: number;
  bvid: string;
  cover: string;
}

export interface SeriesSkipRule {
  key: string;
  title: string;
  skip_intro_sec: number;
  skip_outro_sec: number;
}

export interface VideoNoteView {
  id: string;
  bvid: string;
  cid: number;
  title: string;
  owner: string;
  time_sec: number;
  content: string;
  image_url: string;
  image_file: string;
  created_at: number;
}

export interface OfflineCacheItem {
  bvid: string;
  cid: number;
  title: string;
  owner: string;
  duration: number;
  cover_file: string;
  video_file: string;
  audio_file: string;
  danmaku_file: string;
  subtitle_file: string;
  size_bytes: number;
  muxed_mp4: boolean;
  qn: number;
  cached_at: number;
}

export interface OfflineCacheView {
  item: OfflineCacheItem;
  cover_url: string;
  video_url: string;
  audio_url: string;
}

export interface OfflinePlayBundle {
  item: OfflineCacheItem;
  cover_url: string;
  video_url: string;
  audio_url: string;
  danmaku: DanmakuItem[];
  subtitles: SubtitleCue[];
}

export interface OfflineCacheProgressEvent {
  bvid: string;
  title: string;
  stage: string;
  pct: number;
  status: "caching" | "muxing" | "done" | "error";
  error: string;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  release_name: string;
  notes: string;
  html_url: string;
  setup_url: string;
  portable_url: string;
  mirror_setup_url: string;
  mirror_portable_url: string;
}

export interface EmoteItem {
  text: string;
  url: string;
}

export interface EmotePackage {
  id: number;
  text: string;
  url: string;
  emotes: EmoteItem[];
}

export interface WhisperSession {
  talker_id: number;
  session_type: number;
  uname: string;
  face: string;
  unread_count: number;
  last_msg: string;
  last_ts: number;
}

export interface WhisperMessage {
  msg_key: string;
  sender_uid: number;
  receiver_id: number;
  msg_type: number;
  content: string;
  image_url: string;
  timestamp: number;
  is_self: boolean;
}

export interface TranslatedCue {
  from: number;
  to: number;
  original: string;
  translated: string;
}

export interface DailyHeatPoint {
  date: string;
  minutes: number;
  count: number;
}

export interface TopUpStat {
  mid: number;
  name: string;
  minutes: number;
  count: number;
}

export interface TopTagStat {
  tag: string;
  minutes: number;
  count: number;
}

export interface WatchAnalyticsSummary {
  today_minutes: number;
  week_minutes: number;
  month_minutes: number;
  total_minutes: number;
  total_videos: number;
  streak_days: number;
  hourly_minutes: number[];
  heatmap: DailyHeatPoint[];
  top_ups: TopUpStat[];
  top_tags: TopTagStat[];
}

export interface LiveRecordTickEvent {
  room_id: number;
  recording: boolean;
  duration_sec: number;
  size_bytes: number;
}

export interface LiveRecordResult {
  file_path: string;
  size_bytes: number;
  duration_sec: number;
  remuxed_mp4: boolean;
}

export interface LiveRecorderStatus {
  recording: boolean;
  record_duration_sec: number;
  record_bytes: number;
  replay_enabled: boolean;
  replay_buffered_sec: number;
  replay_bytes: number;
}

export interface DanmakuMaskIndex {
  available: boolean;
  cid: number;
  fps: number;
  segment_count: number;
  segment_times: number[];
}

export interface DanmakuMaskFrame {
  time_ms: number;
  svg: string;
}

export interface ExternalPlayersInfo {
  mpv_path: string;
  potplayer_path: string;
  custom_path: string;
}

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface UpdateDownloadProgress {
  pct: number;
  downloaded: number;
  total: number;
  stage: string;
  done: boolean;
  error: string;
}

export interface PostedCommentResult {
  rpid: number;
  message: string;
}

export interface CommentVisibilityResult {
  status: "visible" | "shadow_hidden" | "uncertain" | string;
  detail: string;
  checked_at: number;
}

export interface FavSnapshotItem {
  bvid: string;
  aid: number;
  title: string;
  cover: string;
  owner_name: string;
  owner_mid: number;
  intro: string;
  duration: number;
  folder_id: number;
  folder_title: string;
  captured_at: number;
  invalid: boolean;
}

export interface FavSnapshotSyncResult {
  folders_scanned: number;
  items_snapshotted: number;
  invalid_detected: number;
  total_snapshots: number;
}

export interface SponsorStats {
  total_saved_seconds: number;
  total_skipped_count: number;
}

export interface UserProfile {
  logged_in: boolean;
  mid: number;
  uname: string;
  face: string;
  vip_label: string;
  coins: number;
  level: number;
  sign: string;
  following_count: number;
  follower_count: number;
  dynamic_count: number;
}

export interface QrSession {
  qrcode_key: string;
  url: string;
  svg: string;
}

export interface QrPollStatus {
  code: number;
  message: string;
  profile: UserProfile | null;
}

export interface SponsorSegment {
  start: number;
  end: number;
  category: string;
}

export interface LocalHistoryItem {
  aid?: number;
  bvid: string;
  cid: number;
  title: string;
  cover: string;
  owner_name: string;
  duration: number;
  progress: number;
  updated_at: number;
}

export interface LibraryBundle {
  history: LocalHistoryItem[];
  watch_later: LocalHistoryItem[];
  favorites: VideoCard[];
}

export interface SubtitleCue {
  from: number;
  to: number;
  content: string;
}

export interface SubtitleTrack {
  id: string;
  lan: string;
  lan_doc: string;
  url: string;
  is_ai: boolean;
}

export interface SubtitleBundle {
  tracks: SubtitleTrack[];
  active_id: string;
  cues: SubtitleCue[];
}

export interface AiChapter {
  time: number;
  label: string;
  summary: string;
}

export type AudioProfile = "normal" | "night" | "voice";
export type VideoFilter = "normal" | "vivid" | "soft" | "dim";
export type WallpaperMode = "none" | "custom";

export interface UserPreferences {
  theme: "dark" | "light";
  sponsor_block: boolean;
  danmaku_enabled: boolean;
  danmaku_opacity: number;
  danmaku_font_size: number;
  danmaku_speed: number;
  ai_api_base: string;
  ai_api_key: string;
  ai_model: string;
  zen_mode: boolean;
  danmaku_merge: boolean;
  danmaku_anti_spoiler: boolean;
  danmaku_blocked_words: string;
  danmaku_block_top: boolean;
  danmaku_block_bottom: boolean;
  danmaku_block_scroll: boolean;
  danmaku_block_color: boolean;
  danmaku_area: number;
  audio_profile: AudioProfile;
  video_filter: VideoFilter;
  subtitle_on_video: boolean;
  wallpaper: string;
  custom_wallpaper: string;
  backdrop_mode: "acrylic" | "mica" | "wallpaper" | "pure";
  theme_preset: "acrylic" | "mica" | "dark_cinema" | "sky" | "sakura" | "custom";
  glass_opacity: number;
  ambient_glow: boolean;
  block_pcdn: boolean;
  preferred_codec: "auto" | "h264" | "hevc" | "av1";
  volume_boost: number;
  min_rcmd_duration: number;
  hide_short_vertical: boolean;
  grid_columns: number;
  blocked_ups: BlockedUp[];
  blocked_keywords: string;
  minimize_to_tray: boolean;
  default_qn: number;
  default_speed: number;
  skip_intro_sec: number;
  skip_outro_sec: number;
  auto_play_next: boolean;
  clipboard_sniff: boolean;
  nav_dock_position: "bottom" | "left";
  nav_dock_autohide: boolean;
  min_rcmd_views: number;
  hide_dynamic_ads: boolean;
  eq_preset: "flat" | "cinema" | "concert" | "vocal" | "night" | "custom";
  eq_gains: [number, number, number, number, number];
  video_sharpen: number;
  video_brightness: number;
  video_contrast: number;
  video_saturate: number;
  auto_check_update: boolean;
  update_mirror: boolean;
  boss_key_enabled: boolean;
  boss_key_shortcut: string;
  media_hotkeys_enabled: boolean;
  hover_video_preview: boolean;
  bilingual_subtitle: boolean;
  subtitle_target_lang: string;
  auto_cdn_failover: boolean;
  launch_at_startup: boolean;
  protocol_handler_enabled: boolean;
  danmaku_smart_mask?: boolean;
  preferred_external_player?: "mpv" | "potplayer" | "custom";
  external_player_path?: string;
  player_volume?: number;
  player_muted?: boolean;
  subtitle_font_size?: number;
  subtitle_bottom_offset?: number;
  live_danmaku_enabled?: boolean;
  live_danmaku_opacity?: number;
  live_danmaku_font_size?: number;
  live_danmaku_speed?: number;
  live_danmaku_area?: number;
  live_danmaku_blocked_words?: string;
  live_hide_gifts?: boolean;
  live_low_latency?: boolean;
  live_default_qn?: number;
  // v1.5.0 Commercial-Grade Desktop & 2026 Pain-Point Controls
  ghost_mode?: boolean;
  hide_charging_videos?: boolean;
  min_like_ratio?: number;
  min_rcmd_likes?: number;
  exempt_followed_ups?: boolean;
  search_purify_enabled?: boolean;
  season_play_mode?: "order" | "reverse" | "loop_one" | "stop_after";
  comment_blocked_words?: string;
  strip_comment_blue_words?: boolean;
}

export const DEFAULT_PREFS: UserPreferences = {
  theme: "light",
  sponsor_block: true,
  danmaku_enabled: true,
  danmaku_opacity: 0.85,
  danmaku_font_size: 21,
  danmaku_speed: 1.0,
  ai_api_base: "",
  ai_api_key: "",
  ai_model: "gpt-4o-mini",
  zen_mode: false,
  danmaku_merge: true,
  danmaku_anti_spoiler: false,
  danmaku_blocked_words: "",
  danmaku_block_top: false,
  danmaku_block_bottom: false,
  danmaku_block_scroll: false,
  danmaku_block_color: false,
  danmaku_area: 0.75,
  audio_profile: "normal",
  video_filter: "normal",
  subtitle_on_video: false,
  wallpaper: "none",
  custom_wallpaper: "",
  backdrop_mode: "acrylic",
  theme_preset: "acrylic",
  glass_opacity: 0.68,
  ambient_glow: true,
  block_pcdn: true,
  preferred_codec: "auto",
  volume_boost: 1.0,
  min_rcmd_duration: 0,
  hide_short_vertical: false,
  grid_columns: 0,
  blocked_ups: [],
  blocked_keywords: "",
  minimize_to_tray: true,
  default_qn: 80,
  default_speed: 1.0,
  skip_intro_sec: 0,
  skip_outro_sec: 0,
  auto_play_next: true,
  clipboard_sniff: false,
  nav_dock_position: "left",
  nav_dock_autohide: true,
  min_rcmd_views: 0,
  hide_dynamic_ads: true,
  eq_preset: "flat",
  eq_gains: [0, 0, 0, 0, 0],
  video_sharpen: 0,
  video_brightness: 1.0,
  video_contrast: 1.0,
  video_saturate: 1.0,
  auto_check_update: true,
  update_mirror: false,
  boss_key_enabled: true,
  boss_key_shortcut: "Alt+Q",
  media_hotkeys_enabled: true,
  hover_video_preview: true,
  bilingual_subtitle: false,
  subtitle_target_lang: "zh-CN",
  auto_cdn_failover: true,
  launch_at_startup: false,
  protocol_handler_enabled: false,
  danmaku_smart_mask: true,
  preferred_external_player: "mpv",
  external_player_path: "",
  player_volume: 0.85,
  player_muted: false,
  subtitle_font_size: 18,
  subtitle_bottom_offset: 72,
  live_danmaku_enabled: true,
  live_danmaku_opacity: 0.90,
  live_danmaku_font_size: 18,
  live_danmaku_speed: 1.0,
  live_danmaku_area: 0.75,
  live_danmaku_blocked_words: "",
  live_hide_gifts: false,
  live_low_latency: true,
  live_default_qn: 10000,
  ghost_mode: false,
  hide_charging_videos: false,
  min_like_ratio: 0,
  min_rcmd_likes: 0,
  exempt_followed_ups: true,
  search_purify_enabled: false,
  season_play_mode: "order",
  comment_blocked_words: "",
  strip_comment_blue_words: true,
};

export function probeCodecSupport(): { allowAv1: boolean; allowHevc: boolean } {
  if (
    typeof MediaSource === "undefined" ||
    typeof MediaSource.isTypeSupported !== "function"
  ) {
    return { allowAv1: false, allowHevc: false };
  }
  const allowAv1 = MediaSource.isTypeSupported(
    'video/mp4; codecs="av01.0.08M.08"',
  );
  const allowHevc =
    MediaSource.isTypeSupported('video/mp4; codecs="hvc1.1.6.L120.90"') ||
    MediaSource.isTypeSupported('video/mp4; codecs="hev1.1.6.L120.90"');
  return { allowAv1, allowHevc };
}

export const api = {
  getRecommend: (freshIdx: number) =>
    invoke<VideoCard[]>("get_recommend", { freshIdx }),
  getPopular: (pn: number) => invoke<VideoCard[]>("get_popular", { pn }),
  getPopularWeekly: () =>
    invoke<[string, VideoCard[]]>("get_popular_weekly"),
  getPopularPrecious: () => invoke<VideoCard[]>("get_popular_precious"),
  getRanking: (rid: number) => invoke<VideoCard[]>("get_ranking", { rid }),
  getBangumi: () => invoke<VideoCard[]>("get_bangumi"),
  getBangumiTimeline: (types: 1 | 4 = 1) =>
    invoke<BangumiDay[]>("get_bangumi_timeline", { types }),
  getBangumiIndex: (
    seasonType = 1,
    order = 3,
    area = -1,
    isFinish = -1,
    year = "-1",
    page = 1,
  ) =>
    invoke<[BangumiTimelineItem[], boolean]>("get_bangumi_index", {
      seasonType,
      order,
      area,
      isFinish,
      year,
      page,
    }),
  publishDynamic: (text: string) =>
    invoke<string>("publish_dynamic", { text }),
  repostDynamic: (dynId: string, text = "") =>
    invoke<string>("repost_dynamic", { dynId, text }),
  setWindowBackdrop: (mode: string, dark: boolean, opacity: number) =>
    invoke<void>("set_window_backdrop", { mode, dark, opacity }),
  getMyBangumi: (page = 1) =>
    invoke<BangumiTimelineItem[]>("get_my_bangumi", { page }),
  getBangumiDetail: (seasonId: number) =>
    invoke<BangumiDetail>("get_bangumi_detail", { seasonId }),
  getPgcPlayInfo: (
    epId: number,
    cid: number,
    qn = 80,
    allowAv1 = false,
    allowHevc = false,
    cdnOffset = 0,
  ) =>
    invoke<PlayInfo>("get_pgc_play_info", {
      epId,
      cid,
      qn,
      allowAv1,
      allowHevc,
      cdnOffset,
    }),
  actionFollowBangumi: (seasonId: number, follow: boolean) =>
    invoke<string>("action_follow_bangumi", { seasonId, follow }),
  getDynamic: (offset?: string | null) =>
    invoke<[VideoCard[], string]>("get_dynamic", { offset: offset ?? null }),
  getDynamicFeed: (
    feedType: "all" | "video" | "draw" | "pgc" = "all",
    offset?: string | null,
    hostMid?: number | null,
  ) =>
    invoke<[DynamicPost[], string]>("get_dynamic_feed", {
      feedType,
      offset: offset ?? null,
      hostMid: hostMid ?? null,
    }),
  actionLikeDynamic: (dynId: string, like: boolean) =>
    invoke<string>("action_like_dynamic", { dynId, like }),
  getCommentsGeneric: (oid: string | number, rtype: number, page = 1, mode = 3) =>
    invoke<CommentItem[]>("get_comments_generic", {
      oid: String(oid),
      rtype,
      page,
      mode,
    }),
  getBookmarks: () => invoke<VideoBookmark[]>("get_bookmarks"),
  addBookmark: (bookmark: VideoBookmark) =>
    invoke<void>("add_bookmark", { bookmark }),
  deleteBookmark: (id: string) => invoke<void>("delete_bookmark", { id }),
  searchVideos: (
    keyword: string,
    page = 1,
    order = "totalrank",
    duration = 0,
    tids = 0,
  ) =>
    invoke<VideoCard[]>("search_videos", {
      keyword,
      page,
      order,
      duration,
      tids,
    }),
  getHotSearch: () => invoke<HotSearchItem[]>("get_hot_search"),
  getPartitionFeed: (rid: number, page = 1) =>
    invoke<VideoCard[]>("get_partition_feed", { rid, page }),
  getOnlineCount: (bvid: string, cid: number) =>
    invoke<string>("get_online_count", { bvid, cid }),
  postCommentGeneric: (oid: string | number, rtype: number, message: string) =>
    invoke<string>("post_comment_generic", {
      oid: String(oid),
      rtype,
      message,
    }),
  deleteComment: (oid: string | number, rtype: number, rpid: number) =>
    invoke<string>("delete_comment", { oid: String(oid), rtype, rpid }),
  actionLikeCommentGeneric: (
    oid: string | number,
    rtype: number,
    rpid: number,
    like: boolean,
  ) =>
    invoke<string>("action_like_comment_generic", {
      oid: String(oid),
      rtype,
      rpid,
      like,
    }),
  createFavFolder: (title: string, intro = "", privacy = 0) =>
    invoke<FavFolder>("create_fav_folder", { title, intro, privacy }),
  clearWatchedWatchLater: () => invoke<string>("clear_watched_watch_later"),
  getFollowingTags: () => invoke<FollowingTag[]>("get_following_tags"),
  getFollowingsByTag: (tagId: number, page = 1) =>
    invoke<UpSearchItem[]>("get_followings_by_tag", { tagId, page }),
  searchUsers: (keyword: string, page = 1) =>
    invoke<UpSearchItem[]>("search_users", { keyword, page }),
  searchBangumi: (keyword: string, page = 1) =>
    invoke<BangumiTimelineItem[]>("search_bangumi", { keyword, page }),
  searchLive: (keyword: string, page = 1) =>
    invoke<LiveRoom[]>("search_live", { keyword, page }),
  resolveInput: (input: string) =>
    invoke<ResolvedInput>("resolve_input", { input }),
  searchSuggest: (term: string) =>
    invoke<string[]>("search_suggest", { term }),
  getVideoDetail: (bvid: string) =>
    invoke<VideoDetail>("get_video_detail", { bvid }),
  getPlayInfo: (
    bvid: string,
    cid: number,
    qn = 80,
    allowAv1 = false,
    allowHevc = false,
    cdnOffset = 0,
  ) =>
    invoke<PlayInfo>("get_play_info", {
      bvid,
      cid,
      qn,
      allowAv1,
      allowHevc,
      cdnOffset,
    }),
  getVideoshot: (bvid: string, cid: number) =>
    invoke<VideoshotData | null>("get_videoshot", { bvid, cid }),
  getDanmaku: (cid: number, durationSec?: number) =>
    invoke<DanmakuItem[]>("get_danmaku", {
      cid,
      durationSec: durationSec ?? null,
    }),
  sendDanmaku: (
    aid: number,
    cid: number,
    progressMs: number,
    msg: string,
    color = 16777215,
    mode = 1,
  ) =>
    invoke<string>("send_danmaku", {
      aid,
      cid,
      progressMs,
      msg,
      color,
      mode,
    }),
  getSavedProgress: (bvid: string) =>
    invoke<number>("get_saved_progress", { bvid }),
  reportCloudHistory: (aid: number, cid: number, progress: number) =>
    invoke<void>("report_cloud_history", { aid, cid, progress }),
  getFavFolders: (aid: number) =>
    invoke<FavFolder[]>("get_fav_folders", { aid }),
  updateFavFolders: (aid: number, addIds: number[], delIds: number[]) =>
    invoke<string>("update_fav_folders", { aid, addIds, delIds }),
  getAllFavFolders: () => invoke<FavFolder[]>("get_all_fav_folders"),
  getFavFolderMedias: (mediaId: number, page = 1, keyword = "") =>
    invoke<[VideoCard[], boolean]>("get_fav_folder_medias", {
      mediaId,
      page,
      keyword,
    }),
  getCloudHistory: (maxOid = 0, viewAt = 0, keyword = "") =>
    invoke<HistoryPage>("get_cloud_history", { maxOid, viewAt, keyword }),
  deleteHistoryItem: (aid: number, bvid: string) =>
    invoke<string>("delete_history_item", { aid, bvid }),
  syncWatchLater: (
    bvid: string,
    add: boolean,
    item?: LocalHistoryItem | null,
  ) => invoke<boolean>("sync_watch_later", { bvid, add, item: item ?? null }),
  getFollowings: (page = 1) =>
    invoke<UpSearchItem[]>("get_followings", { page }),
  getLiveRooms: (page = 1, parentAreaId = 0, sortType = "online") =>
    invoke<LiveBundle>("get_live_rooms", { page, parentAreaId, sortType }),
  getLivePlayUrl: (roomId: number) =>
    invoke<string>("get_live_play_url", { roomId }),
  getLivePlayInfo: (roomId: number, qn = 10000) =>
    invoke<LivePlayInfo>("get_live_play_info", { roomId, qn }),
  startLiveDanmaku: (roomId: number) =>
    invoke<void>("start_live_danmaku", { roomId }),
  stopLiveDanmaku: () => invoke<void>("stop_live_danmaku"),
  sendLiveDanmaku: (roomId: number, msg: string) =>
    invoke<string>("send_live_danmaku", { roomId, msg }),
  getMessages: () => invoke<MessagesBundle>("get_messages"),
  downloadMedia: (
    mediaUrl: string,
    filename: string,
    meta?: { taskId: string; title: string; kind: "mp4" | "m4a" },
  ) =>
    invoke<string>("download_media", {
      mediaUrl,
      filename,
      taskId: meta?.taskId ?? null,
      title: meta?.title ?? null,
      kind: meta?.kind ?? null,
    }),
  openDownloadsFolder: () => invoke<void>("open_downloads_folder"),
  revealInExplorer: (path: string) =>
    invoke<void>("reveal_in_explorer", { path }),
  hideToTray: () => invoke<void>("hide_to_tray"),
  quitApp: () => invoke<void>("quit_app"),
  getUpSpace: (
    mid: number,
    page = 1,
    order: "pubdate" | "click" | "stow" = "pubdate",
    keyword = "",
  ) => invoke<UpSpaceBundle>("get_up_space", { mid, page, order, keyword }),
  getUpCollections: (mid: number) =>
    invoke<UpCollection[]>("get_up_collections", { mid }),
  getBiliAiSummary: (bvid: string, cid: number, upMid: number) =>
    invoke<BiliAiSummary | null>("get_bili_ai_summary", { bvid, cid, upMid }),
  getLiveRoomDetail: (roomId: number) =>
    invoke<LiveRoomDetail>("get_live_room_detail", { roomId }),
  actionDislikeRcmd: (aid: number) =>
    invoke<string>("action_dislike_rcmd", { aid }),
  listAccounts: () => invoke<PublicAccountInfo[]>("list_accounts"),
  switchAccount: (mid: number) =>
    invoke<UserProfile>("switch_account", { mid }),
  removeAccount: (mid: number) => invoke<void>("remove_account", { mid }),
  saveEpisodeResume: (key: string, item: EpisodeResume) =>
    invoke<void>("save_episode_resume", { key, item }),
  getEpisodeResume: (key: string) =>
    invoke<EpisodeResume | null>("get_episode_resume", { key }),
  exportBackupJson: () => invoke<string>("export_backup_json"),
  importBackupJson: (raw: string) =>
    invoke<UserPreferences>("import_backup_json", { raw }),
  clearImgCache: () => invoke<number>("clear_img_cache"),
  exportTextFile: (filename: string, content: string) =>
    invoke<string>("export_text_file", { filename, content }),
  saveHdCover: (coverUrl: string, filename: string) =>
    invoke<string>("save_hd_cover", { coverUrl, filename }),
  setWindowClickThrough: (ignore: boolean) =>
    invoke<void>("set_window_click_through", { ignore }),
  saveCurrentWindowBounds: () => invoke<void>("save_current_window_bounds"),
  getComments: (oid: number, page = 1, mode = 3) =>
    invoke<CommentItem[]>("get_comments", { oid, page, mode }),
  getCommentReplies: (oid: number, root: number, page = 1) =>
    invoke<CommentItem[]>("get_comment_replies", { oid, root, page }),
  actionLikeComment: (oid: number, rpid: number, like: boolean) =>
    invoke<string>("action_like_comment", { oid, rpid, like }),
  replyComment: (
    oid: number,
    root: number,
    parent: number,
    message: string,
  ) => invoke<string>("reply_comment", { oid, root, parent, message }),
  getSponsorSegments: (bvid: string) =>
    invoke<SponsorSegment[]>("get_sponsor_segments", { bvid }),
  getSubtitles: (bvid: string, cid: number) =>
    invoke<SubtitleCue[]>("get_subtitles", { bvid, cid }),
  generateAiDigest: (title: string, cues: SubtitleCue[]) =>
    invoke<AiChapter[]>("generate_ai_digest", { title, cues }),
  qrGenerate: () => invoke<QrSession>("qr_generate"),
  qrPoll: (qrcodeKey: string) =>
    invoke<QrPollStatus>("qr_poll", { qrcodeKey }),
  getProfile: () => invoke<UserProfile>("get_profile"),
  logout: () => invoke<void>("logout"),
  actionLike: (bvid: string, like: boolean) =>
    invoke<string>("action_like", { bvid, like }),
  actionCoin: (bvid: string, multiply = 1) =>
    invoke<string>("action_coin", { bvid, multiply }),
  actionTriple: (bvid: string) => invoke<string>("action_triple", { bvid }),
  actionFollow: (mid: number, follow: boolean) =>
    invoke<string>("action_follow", { mid, follow }),
  postComment: (oid: number, message: string) =>
    invoke<string>("post_comment", { oid, message }),
  recordHistory: (item: LocalHistoryItem) =>
    invoke<void>("record_history", { item }),
  toggleWatchLater: (item: LocalHistoryItem) =>
    invoke<boolean>("toggle_watch_later", { item }),
  getLibrary: () => invoke<LibraryBundle>("get_library"),
  getPrefs: () => invoke<UserPreferences>("get_prefs"),
  savePrefs: (prefs: UserPreferences) => invoke<void>("save_prefs", { prefs }),
  setWindowFullscreen: (fullscreen: boolean) =>
    invoke<boolean>("set_window_fullscreen", { fullscreen }),
  // v1.1.0 Flagship APIs
  cacheVideoOffline: (params: {
    bvid: string;
    cid: number;
    title: string;
    owner: string;
    coverUrl: string;
    duration: number;
    qn: number;
  }) => invoke<OfflineCacheView>("cache_video_offline", params),
  listOfflineCaches: () => invoke<OfflineCacheView[]>("list_offline_caches"),
  deleteOfflineCache: (bvid: string, cid?: number) =>
    invoke<void>("delete_offline_cache", { bvid, cid: cid ?? null }),
  muxOfflineCache: (bvid: string, cid?: number) =>
    invoke<OfflineCacheView>("mux_offline_cache", { bvid, cid: cid ?? null }),
  getOfflinePlayBundle: (bvid: string, cid?: number) =>
    invoke<OfflinePlayBundle>("get_offline_play_bundle", {
      bvid,
      cid: cid ?? null,
    }),
  checkFfmpegAvailable: () => invoke<boolean>("check_ffmpeg_available"),
  openOfflineCacheFolder: () => invoke<void>("open_offline_cache_folder"),
  getSpecialCareUps: () => invoke<SpecialCareUp[]>("get_special_care_ups"),
  toggleSpecialCareUp: (mid: number, name: string, face: string) =>
    invoke<boolean>("toggle_special_care_up", { mid, name, face }),
  pollSpecialCareNow: () =>
    invoke<SpecialCareAlertEvent[]>("poll_special_care_now"),
  getSkipRules: () => invoke<SeriesSkipRule[]>("get_skip_rules"),
  saveSkipRule: (rule: SeriesSkipRule) =>
    invoke<void>("save_skip_rule", { rule }),
  deleteSkipRule: (key: string) => invoke<void>("delete_skip_rule", { key }),
  getVideoNotes: (bvid?: string | null) =>
    invoke<VideoNoteView[]>("get_video_notes", { bvid: bvid ?? null }),
  addVideoNote: (params: {
    bvid: string;
    cid: number;
    title: string;
    owner: string;
    timeSec: number;
    content: string;
    imageBase64?: string | null;
  }) =>
    invoke<VideoNoteView>("add_video_note", {
      ...params,
      imageBase64: params.imageBase64 ?? null,
    }),
  deleteVideoNote: (id: string) => invoke<void>("delete_video_note", { id }),
  exportNotesMarkdown: (bvid: string, title: string, owner: string) =>
    invoke<string>("export_notes_markdown", { bvid, title, owner }),
  saveMediaClipBytes: (
    filename: string,
    base64Data: string,
    copyToClipboard = true,
  ) =>
    invoke<string>("save_media_clip_bytes", {
      filename,
      base64Data,
      copyToClipboard,
    }),
  checkAppUpdate: () => invoke<UpdateCheckResult>("check_app_update"),
  openExternalUrl: (url: string) => invoke<void>("open_external_url", { url }),
  openPopoutWindow: (
    kind: "video" | "live",
    targetId: string,
    title: string,
    initialTime?: number,
    cid?: number,
  ) =>
    invoke<string>("open_popout_window", {
      kind,
      targetId,
      title,
      initialTime: initialTime ?? null,
      cid: cid ?? null,
    }),
  // v1.2.0 Flagship APIs
  getDanmakuHistoryDates: (cid: number, month: string) =>
    invoke<string[]>("get_danmaku_history_dates", { cid, month }),
  getDanmakuHistory: (cid: number, date: string) =>
    invoke<DanmakuItem[]>("get_danmaku_history", { cid, date }),
  getReplyEmotes: () => invoke<EmotePackage[]>("get_reply_emotes"),
  getWhisperSessions: () => invoke<WhisperSession[]>("get_whisper_sessions"),
  getWhisperMessages: (talkerId: number, sessionType = 1) =>
    invoke<WhisperMessage[]>("get_whisper_messages", { talkerId, sessionType }),
  sendWhisperMessage: (receiverId: number, content: string) =>
    invoke<string>("send_whisper_message", { receiverId, content }),
  translateSubtitles: (
    bvid: string,
    cid: number,
    cues: SubtitleCue[],
    targetLang = "zh-CN",
  ) =>
    invoke<TranslatedCue[]>("translate_subtitles", {
      bvid,
      cid,
      cues,
      targetLang,
    }),
  recordWatchSession: (params: {
    bvid: string;
    title: string;
    upMid: number;
    upName: string;
    tag: string;
    durationSec: number;
  }) => invoke<void>("record_watch_session", params),
  getWatchAnalytics: () => invoke<WatchAnalyticsSummary>("get_watch_analytics"),
  getHoverPreviewUrl: (bvid: string, cid: number) =>
    invoke<string>("get_hover_preview_url", { bvid, cid }),
  startLiveRecord: (roomId: number, title: string, streamUrl: string) =>
    invoke<string>("start_live_record", { roomId, title, streamUrl }),
  stopLiveRecord: (roomId: number) =>
    invoke<LiveRecordResult>("stop_live_record", { roomId }),
  getLiveRecorderStatus: (roomId: number) =>
    invoke<LiveRecorderStatus>("get_live_recorder_status", { roomId }),
  startLiveReplayBuffer: (roomId: number, streamUrl: string) =>
    invoke<void>("start_live_replay_buffer", { roomId, streamUrl }),
  stopLiveReplayBuffer: (roomId: number) =>
    invoke<void>("stop_live_replay_buffer", { roomId }),
  saveLiveReplayClip: (
    roomId: number,
    title: string,
    copyToClipboard = true,
  ) =>
    invoke<LiveRecordResult>("save_live_replay_clip", {
      roomId,
      title,
      copyToClipboard,
    }),
  setAutostartEnabled: (enable: boolean) =>
    invoke<boolean>("set_autostart_enabled", { enable }),
  setProtocolHandlerEnabled: (enable: boolean) =>
    invoke<boolean>("set_protocol_handler_enabled", { enable }),
  consumeStartupDeepLink: () =>
    invoke<string | null>("consume_startup_deep_link"),
  triggerBossKeyNow: () => invoke<void>("trigger_boss_key_now"),
  // v1.3.0 Flagship APIs
  initDanmakuMask: (bvid: string, cid: number) =>
    invoke<DanmakuMaskIndex>("init_danmaku_mask", { bvid, cid }),
  getDanmakuMaskSegment: (cid: number, segIdx: number) =>
    invoke<DanmakuMaskFrame[]>("get_danmaku_mask_segment", { cid, segIdx }),
  getExternalPlayers: () =>
    invoke<ExternalPlayersInfo>("get_external_players"),
  launchExternalPlayer: (params: {
    kind: string;
    title: string;
    videoUrl: string;
    audioUrl?: string | null;
    assContent?: string | null;
    startSec?: number | null;
  }) =>
    invoke<string>("launch_external_player", {
      kind: params.kind,
      title: params.title,
      videoUrl: params.videoUrl,
      audioUrl: params.audioUrl ?? null,
      assContent: params.assContent ?? null,
      startSec: params.startSec ?? null,
    }),
  pickExternalPlayerExe: () =>
    invoke<string | null>("pick_external_player_exe"),
  askAiVideoAssistant: (params: {
    title: string;
    owner: string;
    contextText: string;
    history: AiChatMessage[];
    question: string;
  }) => invoke<string>("ask_ai_video_assistant", params),
  downloadAndInstallUpdate: (primaryUrl: string, fallbackUrl?: string | null) =>
    invoke<string>("download_and_install_update", {
      primaryUrl,
      fallbackUrl: fallbackUrl ?? null,
    }),
  getSubtitleBundle: (bvid: string, cid: number) =>
    invoke<SubtitleBundle>("get_subtitle_bundle", { bvid, cid }),
  fetchSubtitleTrack: (url: string) =>
    invoke<SubtitleCue[]>("fetch_subtitle_track", { url }),
  // v1.5.0 Commercial-Grade Desktop & 2026 Pain-Point APIs
  postCommentWithRpid: (oid: number, message: string) =>
    invoke<PostedCommentResult>("post_comment_with_rpid", { oid, message }),
  checkCommentVisibility: (oid: number, rpid: number, root?: number | null) =>
    invoke<CommentVisibilityResult>("check_comment_visibility", {
      oid,
      rpid,
      root: root ?? null,
    }),
  getFavSnapshots: (keyword?: string | null, invalidOnly?: boolean) =>
    invoke<FavSnapshotItem[]>("get_fav_snapshots", {
      keyword: keyword ?? null,
      invalidOnly: invalidOnly ?? false,
    }),
  syncAllFavSnapshots: () =>
    invoke<FavSnapshotSyncResult>("sync_all_fav_snapshots"),
  recoverInvalidVideoMeta: (bvid: string, aid = 0) =>
    invoke<FavSnapshotItem | null>("recover_invalid_video_meta", { bvid, aid }),
  exportFavSnapshots: (format: "csv" | "json") =>
    invoke<string>("export_fav_snapshots", { format }),
  recordSponsorSaved: (seconds: number) =>
    invoke<SponsorStats>("record_sponsor_saved", { seconds }),
  revertSponsorSaved: (seconds: number) =>
    invoke<SponsorStats>("revert_sponsor_saved", { seconds }),
  getSponsorStats: () => invoke<SponsorStats>("get_sponsor_stats"),
  exportDiagnosticReport: () => invoke<string>("export_diagnostic_report"),
};
