import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import type * as DashJsTypes from "dashjs";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { toast } from "sonner";
import {
  ChevronLeft,
  ChevronDown,
  ChevronUp,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
  MessageSquareText,
  Gauge,
  SlidersHorizontal,
  ThumbsUp,
  Coins,
  Bookmark,
  Clock,
  Maximize2,
  Minimize2,
  Headphones,
  Pin,
  PinOff,
  Minus,
  Square,
  X,
  Send,
  Sparkles,
  UserPlus,
  Check,
  Loader2,
  ShieldAlert,
  FastForward,
  Flame,
  Camera,
  Wand2,
  Repeat,
  Repeat1,
  Search,
  Copy,
  FileText,
  StepBack,
  StepForward,
  Download,
  Subtitles,
  Heart,
  MessageCircle,
  SkipForward,
  Expand,
  Shuffle,
  ListMusic,
  PictureInPicture2,
  BookmarkPlus,
  Share2,
  Trash2,
  ChevronRight,
  Users,
  Lamp,
  FlipHorizontal2,
  Activity,
  Languages,
  Layers,
  Utensils,
  ExternalLink,
  HardDrive,
  Scissors,
  NotebookPen,
  BellRing,
} from "lucide-react";
import { listen } from "@tauri-apps/api/event";
import {
  api,
  probeCodecSupport,
  type AiChapter,
  type AudioProfile,
  type BangumiDetail,
  type BiliAiSummary,
  type CommentItem,
  type DanmakuItem,
  type OfflineCacheProgressEvent,
  type OfflinePlayBundle,
  type PlayInfo,
  type SeriesSkipRule,
  type SponsorSegment,
  type SubtitleCue,
  type SubtitleTrack,
  type TranslatedCue,
  type UserPreferences,
  type VideoBookmark,
  type VideoCard,
  type VideoDetail,
  type VideoFilter,
  type VideoshotData,
} from "../lib/api";
import { CinemaAudioDsp } from "../lib/audioDsp";
import {
  buildAiSummaryMarkdown,
  buildAssDanmaku,
  buildSrtContent,
  copyImageToClipboard,
  parseExternalSubtitles,
  stitchSubtitleCollage,
  type CollageFrame,
} from "../lib/exportUtils";
import { formatCount, formatDuration, formatRelativeTime } from "../lib/format";
import { DanmakuCanvas } from "./DanmakuCanvas";
import { ImageLightbox } from "./ImageLightbox";
import { FavFolderModal } from "./Modals";
import {
  ClipGifStudioBar,
  PictureAndEqPanel,
  SkipRulePopover,
} from "./PlayerStudioModals";
import { VideoNotesPanel } from "./VideoNotesPanel";
import { PlayerCommentsSection } from "./player/PlayerCommentsSection";
import { DanmakuHistoryControl } from "./player/DanmakuHistoryControl";
import { AiAssistantPanel } from "./player/AiAssistantPanel";
import { ExternalPlayerMenu } from "./player/ExternalPlayerMenu";
import {
  BatchCacheModal,
  type BatchCacheCandidate,
} from "./player/BatchCacheModal";

const appWindow = getCurrentWindow();

export interface PlaylistContext {
  title: string;
  items: VideoCard[];
  currentIndex: number;
}

interface CinemaPlayerProps {
  video: VideoCard;
  selfMid?: number;
  bangumiSeason?: BangumiDetail | null;
  offlineBundle?: OfflinePlayBundle | null;
  playlist?: PlaylistContext | null;
  onSelectPlaylistIndex?: (index: number) => void;
  minimized?: boolean;
  onToggleMinimize?: () => void;
  initialTime?: number;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onBack?: () => void;
  onClose: () => void;
  onSwitchVideo: (video: VideoCard) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onSearchTag: (tag: string) => void;
  onEnterAudioCompanion: (payload: {
    bvid: string;
    title: string;
    cover: string;
    audioUrl: string;
    currentTime: number;
  }) => void;
  onNextMealVideo?: () => void;
  onEnqueueBatchCache?: (items: BatchCacheCandidate[], qn: number) => void;
  onProgressTick?: (bvid: string, timeSec: number) => void;
  onRequireLogin: () => void;
}

function parseTimestampToSec(ts: string): number | null {
  const norm = ts.replace(/：/g, ":");
  const parts = norm.split(":").map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60 || m > 300) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60 || h > 24) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

const SPONSOR_CATEGORY_META: Record<string, { label: string; color: string }> = {
  sponsor: { label: "恰饭广告", color: "#f59e0b" },
  selfpromo: { label: "自我推广", color: "#eab308" },
  intro: { label: "片头过场", color: "#06b6d4" },
  outro: { label: "片尾鸣谢", color: "#3b82f6" },
  interaction: { label: "一键三连提醒", color: "#ec4899" },
  poi_highlight: { label: "高能空降点", color: "#10b981" },
  exclusive_access: { label: "独家植入", color: "#a855f7" },
  filler: { label: "水时长片段", color: "#8b5cf6" },
};

function getSponsorMeta(category: string): { label: string; color: string } {
  return (
    SPONSOR_CATEGORY_META[category] ?? {
      label: "赞助/跳过段",
      color: "#f59e0b",
    }
  );
}

function renderCommentWithEmotes(
  message: string,
  emotes?: Record<string, string>,
  onJumpTime?: (sec: number, label: string) => void,
) {
  const tokenRegex = /(\[[^\[\]]+\]|(?:\d{1,2}[:：])?\d{1,2}[:：]\d{2})/g;
  const parts = message.split(tokenRegex);
  return parts.map((part, idx) => {
    if (!part) return null;
    if (emotes && emotes[part]) {
      return (
        <img
          key={`${idx}-${part}`}
          src={emotes[part]}
          alt={part}
          title={part}
          className="inline-block w-5 h-5 align-[-4px] mx-0.5 object-contain"
        />
      );
    }
    if (
      onJumpTime &&
      /^(?:\d{1,2}[:：])?\d{1,2}[:：]\d{2}$/.test(part)
    ) {
      const sec = parseTimestampToSec(part);
      if (sec !== null) {
        const cleanLabel = part.replace(/：/g, ":");
        return (
          <button
            key={`${idx}-${part}`}
            type="button"
            onClick={() => onJumpTime(sec, cleanLabel)}
            title={`空降到 ${cleanLabel}`}
            className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded-md font-mono text-[12px] font-semibold pressable align-baseline"
            style={{
              background: "var(--brand-soft)",
              color: "var(--brand-ink)",
            }}
          >
            {cleanLabel}
          </button>
        );
      }
    }
    return <span key={idx}>{part}</span>;
  });
}

type InspectorTab = "episodes" | "related" | "danmaku" | "transcript" | "notes";
type ActivePopover = "danmaku" | "subtitle" | "speed" | "quality" | "studio" | null;
type AspectMode = "contain" | "cover" | "4:3";

const SPEEDS = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0, 3.0];
const DANMAKU_COLORS = [
  { hex: "#FFFFFF", dec: 16777215, label: "纯白" },
  { hex: "#00AEEC", dec: 44780, label: "天蓝" },
  { hex: "#FB7299", dec: 16478873, label: "樱粉" },
  { hex: "#FACC15", dec: 16436245, label: "明黄" },
  { hex: "#4ADE80", dec: 4906624, label: "青绿" },
];

export function CinemaPlayer({
  video,
  selfMid,
  bangumiSeason,
  offlineBundle = null,
  playlist,
  onSelectPlaylistIndex,
  minimized = false,
  onToggleMinimize,
  initialTime,
  prefs,
  onUpdatePrefs,
  onBack,
  onClose,
  onSwitchVideo,
  onOpenUpSpace,
  onSearchTag,
  onEnterAudioCompanion,
  onNextMealVideo,
  onEnqueueBatchCache,
  onProgressTick,
  onRequireLogin,
}: CinemaPlayerProps) {
  const ghostModeRef = useRef(Boolean(prefs.ghost_mode));
  ghostModeRef.current = Boolean(prefs.ghost_mode);
  const onProgressTickRef = useRef(onProgressTick);
  onProgressTickRef.current = onProgressTick;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const offlineAudioRef = useRef<HTMLAudioElement | null>(null);
  const ambientCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [clipStudioOpen, setClipStudioOpen] = useState(false);
  const [skipPopoverOpen, setSkipPopoverOpen] = useState(false);
  const [activeSkipRule, setActiveSkipRule] = useState<SeriesSkipRule | null>(null);
  const [noteCaptureTick, setNoteCaptureTick] = useState(0);
  const [cachingOffline, setCachingOffline] = useState<OfflineCacheProgressEvent | null>(null);
  const dashRef = useRef<DashJsTypes.MediaPlayerClass | null>(null);
  const dspRef = useRef<CinemaAudioDsp | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const skippedRef = useRef<Set<number>>(new Set());
  const resumeAppliedRef = useRef<boolean>(false);
  const autoResumedEpRef = useRef<boolean>(false);
  const savedProgressRef = useRef<number>(initialTime ?? 0);
  const latestTimeRef = useRef<number>(initialTime ?? 0);
  const pendingSeekRef = useRef<number | null>(null);
  const userPickedQnRef = useRef<boolean>(false);

  const rightHoldTimerRef = useRef<number | null>(null);
  const rightHoldingBoostRef = useRef<boolean>(false);
  const [tempBoost, setTempBoost] = useState(false);

  const codecCaps = useMemo(() => probeCodecSupport(), []);

  // Bangumi vs Regular Video state
  const [activeEpIdx, setActiveEpIdx] = useState(0);
  const currentBgEp = bangumiSeason?.episodes[activeEpIdx] ?? null;
  const [bgFollowed, setBgFollowed] = useState(
    bangumiSeason?.is_followed ?? false,
  );

  const [detail, setDetail] = useState<VideoDetail | null>(null);
  const [activeCid, setActiveCid] = useState<number>(
    currentBgEp?.cid || video.cid || 0,
  );
  const [playInfo, setPlayInfo] = useState<PlayInfo | null>(null);
  const [requestedQn, setRequestedQn] = useState<number>(prefs.default_qn || 80);
  const [danmaku, setDanmaku] = useState<DanmakuItem[]>([]);
  const [videoBookmarks, setVideoBookmarks] = useState<VideoBookmark[]>([]);
  const introSkippedRef = useRef(false);
  const outroSkippedRef = useRef(false);
  const [dmSearch, setDmSearch] = useState("");
  const [injectedBullet, setInjectedBullet] = useState<{
    id: number;
    item: DanmakuItem;
  } | null>(null);
  const [videoshot, setVideoshot] = useState<VideoshotData | null>(null);
  const [sponsors, setSponsors] = useState<SponsorSegment[]>([]);
  const [sponsorUndoBanner, setSponsorUndoBanner] = useState<{
    label: string;
    color: string;
    savedSec: number;
    originTime: number;
  } | null>(null);
  const sponsorUndoTimerRef = useRef<number | null>(null);
  const [episodeSearch, setEpisodeSearch] = useState("");

  useEffect(() => {
    setEpisodeSearch("");
    setSponsorUndoBanner(null);
    if (sponsorUndoTimerRef.current) {
      window.clearTimeout(sponsorUndoTimerRef.current);
      sponsorUndoTimerRef.current = null;
    }
    return () => {
      if (sponsorUndoTimerRef.current) {
        window.clearTimeout(sponsorUndoTimerRef.current);
        sponsorUndoTimerRef.current = null;
      }
    };
  }, [video.bvid]);
  const [subtitles, setSubtitles] = useState<SubtitleCue[]>([]);
  const [subtitleTracks, setSubtitleTracks] = useState<SubtitleTrack[]>([]);
  const [activeSubtitleTrackId, setActiveSubtitleTrackId] = useState<string>("");
  const [loadingSubTrack, setLoadingSubTrack] = useState(false);
  const [actionMenu, setActionMenu] = useState<"playback" | "tools" | null>(null);
  const [transcriptQuery, setTranscriptQuery] = useState("");
  const [aiChapters, setAiChapters] = useState<AiChapter[]>([]);
  const [aiLoading, setAiLoading] = useState(false);

  // Complete Comment Section state (Sort + Pagination + Like + Reply + Sub-Replies!)
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentMode, setCommentMode] = useState<3 | 2>(3); // 3=Hot, 2=Latest
  const [commentPage, setCommentPage] = useState(1);
  const [loadingComments, setLoadingComments] = useState(false);
  const [likedComments, setLikedComments] = useState<Set<number>>(new Set());
  const [expandedReplies, setExpandedReplies] = useState<
    Record<number, CommentItem[]>
  >({});
  const [subRepliesPage, setSubRepliesPage] = useState<Record<number, number>>(
    {},
  );
  const [subRepliesHasMore, setSubRepliesHasMore] = useState<
    Record<number, boolean>
  >({});
  const [replyingTo, setReplyingTo] = useState<{
    root: number;
    parent: number;
    uname: string;
  } | null>(null);
  const [replyText, setReplyText] = useState("");
  const [commentInput, setCommentInput] = useState("");
  const [sendingComment, setSendingComment] = useState(false);
  const [commentsHasMore, setCommentsHasMore] = useState(true);
  const [commentUpOnly, setCommentUpOnly] = useState(false);
  const commentSentinelRef = useRef<HTMLDivElement | null>(null);
  const playerScrollRef = useRef<HTMLDivElement | null>(null);
  const [dmWordInput, setDmWordInput] = useState("");
  const [biliAiSummary, setBiliAiSummary] = useState<BiliAiSummary | null>(null);
  const [aiCardOpen, setAiCardOpen] = useState(true);
  const [lightsOff, setLightsOff] = useState(false);
  const [mirrorX, setMirrorX] = useState(false);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [showStats, setShowStats] = useState(false);
  const [collageFrames, setCollageFrames] = useState<CollageFrame[]>([]);
  // v1.2.0 Flagship states: Auto CDN Failover, Historical Danmaku, Bilingual Subtitles, Batch Cache
  const [cdnOffset, setCdnOffset] = useState(0);
  const [dmHistoryDate, setDmHistoryDate] = useState<string | null>(null);
  const [translatedSubs, setTranslatedSubs] = useState<TranslatedCue[]>([]);
  const [translatingSubs, setTranslatingSubs] = useState(false);
  const [batchCacheOpen, setBatchCacheOpen] = useState(false);
  const stallTimerRef = useRef<number | null>(null);
  const watchSecondsRef = useRef(0);
  // Boss / Slacker Draggable & Translucent Mini Floating Window state
  const [miniPos, setMiniPos] = useState<{ x: number; y: number } | null>(null);
  const [miniWidth, setMiniWidth] = useState<number>(368);
  const [miniOpacity, setMiniOpacity] = useState<number>(1);
  const miniDragRef = useRef({ active: false, dx: 0, dy: 0 });
  const [autoNextCountdown, setAutoNextCountdown] = useState<{
    sec: number;
    title: string;
    run: () => void;
  } | null>(null);
  const [lightbox, setLightbox] = useState<{
    images: string[];
    index: number;
  } | null>(null);
  const [shufflePlaylist, setShufflePlaylist] = useState(false);
  const [onlineCount, setOnlineCount] = useState("");
  const [coinMenuOpen, setCoinMenuOpen] = useState(false);

  // Playback state
  const [loadingStream, setLoadingStream] = useState(true);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(
    currentBgEp?.duration || video.duration || 0,
  );
  const [volume, setVolume] = useState(() =>
    typeof prefs.player_volume === "number"
      ? Math.max(0, Math.min(1, prefs.player_volume))
      : 0.85,
  );
  const [muted, setMuted] = useState(() => Boolean(prefs.player_muted));
  const userTouchedVolRef = useRef(false);
  const volPersistTimerRef = useRef<number | null>(null);
  const persistVolumeState = useCallback(
    (nextVol: number, nextMuted: boolean) => {
      userTouchedVolRef.current = true;
      if (volPersistTimerRef.current) {
        window.clearTimeout(volPersistTimerRef.current);
      }
      volPersistTimerRef.current = window.setTimeout(() => {
        onUpdatePrefs({
          player_volume: +Math.max(0, Math.min(1, nextVol)).toFixed(2),
          player_muted: nextMuted,
        });
      }, 180);
    },
    [onUpdatePrefs],
  );
  useEffect(() => {
    // Sync persisted volume if getPrefs() resolves asynchronously on cold start
    if (userTouchedVolRef.current) return;
    if (typeof prefs.player_volume === "number") {
      setVolume(Math.max(0, Math.min(1, prefs.player_volume)));
    }
    if (typeof prefs.player_muted === "boolean") {
      setMuted(prefs.player_muted);
    }
  }, [prefs.player_volume, prefs.player_muted]);
  useEffect(() => {
    return () => {
      if (volPersistTimerRef.current) {
        window.clearTimeout(volPersistTimerRef.current);
      }
    };
  }, []);
  const [speed, setSpeed] = useState(prefs.default_speed || 1.0);
  const [singleLoop, setSingleLoop] = useState(false);
  const [aspectMode, setAspectMode] = useState<AspectMode>("contain");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [theaterFull, setTheaterFull] = useState(false); // Web-cinema full-bleed mode
  const [isPip, setIsPip] = useState(false);
  const [downloading, setDownloading] = useState<string | null>(null);

  const [abLoop, setAbLoop] = useState<{ a: number | null; b: number | null }>({
    a: null,
    b: null,
  });

  const [hudVisible, setHudVisible] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("episodes");
  const [descExpanded, setDescExpanded] = useState(false);
  const [popover, setPopover] = useState<ActivePopover>(null);
  const [favOpen, setFavOpen] = useState(false);
  const [osdText, setOsdText] = useState<string | null>(null);

  const scrubberRef = useRef<HTMLDivElement | null>(null);
  const [draggingScrub, setDraggingScrub] = useState(false);
  const [hoverScrub, setHoverScrub] = useState<{
    pct: number;
    time: number;
  } | null>(null);

  const [dmInput, setDmInput] = useState("");
  const [dmColorIdx, setDmColorIdx] = useState(0);
  const [dmMode, setDmMode] = useState<1 | 5 | 4>(1);
  const [sendingDm, setSendingDm] = useState(false);

  const [liked, setLiked] = useState(false);
  const [coined, setCoined] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [followed, setFollowed] = useState(false);
  const [specialCare, setSpecialCare] = useState(false);
  const [tripleCharge, setTripleCharge] = useState(0);
  const tripleTimerRef = useRef<number | null>(null);
  const actionBarRef = useRef<HTMLDivElement | null>(null);

  // Close action dropdowns when clicking anywhere outside the action bar
  useEffect(() => {
    if (!actionMenu && !coinMenuOpen && !skipPopoverOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (
        actionBarRef.current &&
        !actionBarRef.current.contains(e.target as Node)
      ) {
        setActionMenu(null);
        setCoinMenuOpen(false);
        setSkipPopoverOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocDown);
    return () => document.removeEventListener("mousedown", onDocDown);
  }, [actionMenu, coinMenuOpen, skipPopoverOpen]);

  // Sync Special Care Bell status for current UP owner
  useEffect(() => {
    const mid = detail?.owner_mid || 0;
    if (!mid) {
      setSpecialCare(false);
      return;
    }
    let alive = true;
    api
      .getSpecialCareUps()
      .then((list) => {
        if (alive) setSpecialCare(list.some((u) => u.mid === mid));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [detail?.owner_mid]);

  const isImmersive = !minimized && (isFullscreen || theaterFull || isPip);
  const activeAid = currentBgEp?.aid || detail?.aid || video.aid;
  const activeBvid = currentBgEp?.bvid || detail?.bvid || video.bvid;

  useEffect(() => {
    introSkippedRef.current = false;
    outroSkippedRef.current = false;
    api
      .getBookmarks()
      .then((all) => setVideoBookmarks(all.filter((b) => b.bvid === activeBvid)))
      .catch(() => {});
  }, [activeBvid, activeCid]);

  // Real-time Bilibili "XXX 人正在看" online watching counter (disabled in offline mode)
  useEffect(() => {
    if (offlineBundle || !activeBvid || !activeCid) {
      setOnlineCount("");
      return;
    }
    let alive = true;
    const poll = () => {
      api
        .getOnlineCount(activeBvid, activeCid)
        .then((n) => alive && setOnlineCount(n))
        .catch(() => {});
    };
    poll();
    const id = window.setInterval(poll, 60000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [offlineBundle, activeBvid, activeCid]);

  // Automatic Infinite Scroll for Comments (Zero manual clicking!)
  useEffect(() => {
    const el = commentSentinelRef.current;
    if (!el || !activeAid || !commentsHasMore || loadingComments || minimized)
      return;
    let triggered = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          loadComments(activeAid, commentPage + 1, commentMode, true);
        }
      },
      { rootMargin: "500px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    activeAid,
    commentsHasMore,
    loadingComments,
    commentPage,
    commentMode,
    comments.length,
    minimized,
  ]);

  const handleAddBookmark = useCallback(async () => {
    const t = videoRef.current?.currentTime || currentTime;
    const bm: VideoBookmark = {
      id: `bm-${activeBvid}-${Math.round(t * 10)}-${Date.now()}`,
      bvid: activeBvid,
      cid: activeCid,
      title: bangumiSeason?.title || detail?.title || video.title,
      cover: detail?.cover || video.cover,
      time: t,
      note: `书签 @${formatDuration(t)}`,
      created_at: Math.floor(Date.now() / 1000),
    };
    await api.addBookmark(bm).catch(() => {});
    setVideoBookmarks((prev) => [bm, ...prev]);
    toast.success(`已记录时间戳书签 ${formatDuration(t)}`);
    flashOsd(`已记书签 ${formatDuration(t)}`);
  }, [
    activeBvid,
    activeCid,
    bangumiSeason?.title,
    detail?.title,
    detail?.cover,
    video.title,
    video.cover,
    currentTime,
  ]);

  const flashOsd = useCallback((text: string) => {
    setOsdText(text);
    window.setTimeout(() => {
      setOsdText((cur) => (cur === text ? null : cur));
    }, 760);
  }, []);

  const revealHud = useCallback(() => {
    setHudVisible(true);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setPopover((cur) => {
        if (cur === null) setHudVisible(false);
        return cur;
      });
    }, 2600);
  }, []);

  // High-Energy Danmaku Density Heatmap
  const heatmap = useMemo(() => {
    const BINS = 96;
    if (danmaku.length < 10 || duration <= 5) {
      return {
        bins: [] as number[],
        peaks: [] as number[],
        quotes: [] as string[],
        pathD: "",
        strokeD: "",
      };
    }
    const counts = new Array<number>(BINS).fill(0);
    const wordMaps: Map<string, number>[] = Array.from(
      { length: BINS },
      () => new Map(),
    );
    for (const d of danmaku) {
      const idx = Math.min(
        BINS - 1,
        Math.max(0, Math.floor((d.time / duration) * BINS)),
      );
      counts[idx] += 1;
      const t = d.text.trim();
      if (t.length >= 2 && t.length <= 22) {
        wordMaps[idx].set(t, (wordMaps[idx].get(t) || 0) + 1);
      }
    }
    const smooth = counts.map((_, i) => {
      const prev = counts[Math.max(0, i - 1)];
      const cur = counts[i];
      const next = counts[Math.min(BINS - 1, i + 1)];
      return prev * 0.25 + cur * 0.5 + next * 0.25;
    });
    const maxVal = Math.max(1, ...smooth);
    const norm = smooth.map((v) => v / maxVal);
    const quotes = wordMaps.map((m) => {
      let best = "";
      let bestCnt = 0;
      for (const [k, c] of m.entries()) {
        if (c > bestCnt) {
          bestCnt = c;
          best = k;
        }
      }
      return best;
    });
    const peaks: number[] = [];
    for (let i = 1; i < BINS - 1; i++) {
      if (norm[i] >= 0.55 && norm[i] >= norm[i - 1] && norm[i] >= norm[i + 1]) {
        const ts = ((i + 0.5) / BINS) * duration;
        if (peaks.length === 0 || ts - peaks[peaks.length - 1] >= 12) {
          peaks.push(ts);
        }
      }
    }
    const pts = norm.map(
      (v, i) => [(i / (BINS - 1)) * 100, 21 - v * 19] as const,
    );
    let strokeD = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      const [px, py] = pts[i - 1];
      const [cx, cy] = pts[i];
      strokeD += ` Q ${px.toFixed(2)} ${py.toFixed(2)} ${((px + cx) / 2).toFixed(2)} ${((py + cy) / 2).toFixed(2)}`;
    }
    const last = pts[pts.length - 1];
    strokeD += ` L ${last[0].toFixed(2)} ${last[1].toFixed(2)}`;
    return {
      bins: norm,
      peaks,
      quotes,
      pathD: `${strokeD} L 100 22 L 0 22 Z`,
      strokeD,
    };
  }, [danmaku, duration]);

  const jumpToNextPeak = useCallback(() => {
    const el = videoRef.current;
    if (!el || heatmap.peaks.length === 0) {
      flashOsd("暂无显著高能峰值");
      return;
    }
    const nextPeak =
      heatmap.peaks.find((t) => t > el.currentTime + 2.5) ?? heatmap.peaks[0];
    el.currentTime = nextPeak;
    latestTimeRef.current = nextPeak;
    setCurrentTime(nextPeak);
    flashOsd(`跳至高能 ${formatDuration(nextPeak)}`);
  }, [heatmap.peaks, flashOsd]);

  const stepFrame = useCallback(
    (dir: -1 | 1) => {
      const el = videoRef.current;
      if (!el) return;
      if (!el.paused) el.pause();
      const next = Math.max(
        0,
        Math.min(el.duration || duration, el.currentTime + dir * (1 / 30)),
      );
      el.currentTime = next;
      latestTimeRef.current = next;
      setCurrentTime(next);
      flashOsd(dir > 0 ? "+1 帧" : "-1 帧");
    },
    [duration, flashOsd],
  );

  // Clean Raw-Frame Screenshot or Cinematic Quote Card
  const captureFrame = useCallback(
    async (withQuoteCard = false) => {
      const el = videoRef.current;
      if (!el || el.videoWidth === 0 || el.videoHeight === 0) {
        toast.error("画面尚未就绪");
        return;
      }
      const w = el.videoWidth;
      const h = el.videoHeight;
      const footerH = withQuoteCard ? Math.round(h * 0.14) : 0;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h + footerH;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.fillStyle = "#101218";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(el, 0, 0, w, h);

      if (withQuoteCard) {
        const activeSub = subtitles.find(
          (c) => el.currentTime >= c.from && el.currentTime <= c.to,
        );
        if (activeSub) {
          const subSize = Math.max(22, Math.round(h * 0.036));
          ctx.font = `600 ${subSize}px "PingFang SC", "Microsoft YaHei UI", sans-serif`;
          ctx.textAlign = "center";
          ctx.shadowColor = "rgba(0,0,0,0.85)";
          ctx.shadowBlur = 10;
          ctx.fillStyle = "#ffffff";
          ctx.fillText(activeSub.content, w / 2, h - Math.round(h * 0.045));
          ctx.shadowBlur = 0;
        }
        const pad = Math.round(w * 0.032);
        ctx.textAlign = "left";
        ctx.fillStyle = "#f5f7fb";
        ctx.font = `600 ${Math.max(18, Math.round(footerH * 0.25))}px "PingFang SC", "Microsoft YaHei UI", sans-serif`;
        ctx.fillText(
          (bangumiSeason?.title || detail?.title || video.title).slice(0, 44),
          pad,
          h + Math.round(footerH * 0.44),
        );
        ctx.fillStyle = "rgba(255,255,255,0.58)";
        ctx.font = `500 ${Math.max(14, Math.round(footerH * 0.17))}px "SF Pro Text", "Microsoft YaHei UI", sans-serif`;
        ctx.fillText(
          `${detail?.owner_name || video.owner_name || "BiliKino"} · ${formatDuration(el.currentTime)}`,
          pad,
          h + Math.round(footerH * 0.76),
        );
      }

      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          if (navigator.clipboard && typeof ClipboardItem !== "undefined") {
            await navigator.clipboard.write([
              new ClipboardItem({ "image/png": blob }),
            ]);
            toast.success(
              withQuoteCard ? "电影剧照卡已复制到剪贴板" : "净帧截图已复制到剪贴板",
            );
            flashOsd(withQuoteCard ? "剧照卡已复制" : "净帧截图已复制");
            return;
          }
        } catch {
          // fallback
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `BiliKino_${activeBvid}_${Math.floor(el.currentTime)}s.png`;
        a.click();
        URL.revokeObjectURL(url);
        toast.success("截图已保存下载");
      }, "image/png");
    },
    [bangumiSeason, detail, video, activeBvid, subtitles, flashOsd],
  );

  // Sync WebAudio DSP + 5-Band Parametric EQ (attaches to offline audio track when unmuxed!)
  useEffect(() => {
    const el =
      offlineBundle?.audio_url && offlineAudioRef.current
        ? offlineAudioRef.current
        : videoRef.current;
    if (!el) return;
    const eq = prefs.eq_gains?.length === 5 ? prefs.eq_gains : ([0, 0, 0, 0, 0] as [number, number, number, number, number]);
    const hasEq = eq.some((g) => Math.abs(g) > 0.05);
    const boost = prefs.volume_boost || 1.0;
    if (!dspRef.current && (boost > 1.01 || prefs.audio_profile !== "normal" || hasEq)) {
      dspRef.current = new CinemaAudioDsp();
    }
    if (dspRef.current) {
      dspRef.current.attach(el, prefs.audio_profile || "normal", boost, eq);
    }
  }, [prefs.audio_profile, prefs.volume_boost, prefs.eq_gains, playInfo?.mpd_url, playInfo?.mp4_url, offlineBundle?.audio_url]);

  // Listen for live Offline Cache progress events for current video
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<OfflineCacheProgressEvent>("offline-cache-progress", (e) => {
      if (e.payload.bvid !== video.bvid) return;
      if (e.payload.status === "done" || e.payload.status === "error") {
        setCachingOffline(null);
      } else {
        setCachingOffline(e.payload);
      }
    })
      .then((fn) => {
        if (disposed) fn();
        else unlisten = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [video.bvid]);

  // Sync dual-track offline audio when playing an unmuxed offline cache
  useEffect(() => {
    const v = videoRef.current;
    const a = offlineAudioRef.current;
    if (!offlineBundle || !offlineBundle.audio_url || !v || !a) return;
    // Apply initial volume, mute & rate immediately before first play!
    a.volume = v.volume;
    a.muted = v.muted;
    a.playbackRate = v.playbackRate;
    const onPlay = () => {
      dspRef.current?.resume();
      a.currentTime = v.currentTime;
      a.playbackRate = v.playbackRate;
      a.volume = v.volume;
      a.muted = v.muted;
      a.play().catch(() => {});
    };
    const onPause = () => a.pause();
    const onSeeked = () => {
      a.currentTime = v.currentTime;
    };
    const onRate = () => {
      a.playbackRate = v.playbackRate;
    };
    const onVol = () => {
      a.volume = v.volume;
      a.muted = v.muted;
    };
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    v.addEventListener("seeked", onSeeked);
    v.addEventListener("ratechange", onRate);
    v.addEventListener("volumechange", onVol);
    return () => {
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
      v.removeEventListener("seeked", onSeeked);
      v.removeEventListener("ratechange", onRate);
      v.removeEventListener("volumechange", onVol);
    };
  }, [offlineBundle]);

  useEffect(() => {
    return () => {
      dspRef.current?.dispose();
      dspRef.current = null;
    };
  }, []);

  // Load Comments helper (Hot/New + Deduplicated Pagination)
  const loadComments = useCallback(
    async (oid: number, page: number, mode: 3 | 2, append: boolean) => {
      if (!oid) return;
      setLoadingComments(true);
      try {
        const list = await api.getComments(oid, page, mode);
        setComments((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((x) => x.rpid));
          const fresh = list.filter((x) => !seen.has(x.rpid));
          return [...prev, ...fresh];
        });
        setCommentPage(page);
        setCommentsHasMore(list.length >= 10);
      } catch {
        setCommentsHasMore(false);
      } finally {
        setLoadingComments(false);
      }
    },
    [],
  );

  // Load detail when bvid or bangumi ep changes
  useEffect(() => {
    let alive = true;
    skippedRef.current.clear();
    resumeAppliedRef.current = false;
    pendingSeekRef.current = null;
    userPickedQnRef.current = false;
    if (autoResumedEpRef.current) {
      autoResumedEpRef.current = false;
    } else {
      savedProgressRef.current = initialTime ?? 0;
    }
    latestTimeRef.current = savedProgressRef.current;
    setComments([]);
    setExpandedReplies({});
    setSubRepliesPage({});
    setSubRepliesHasMore({});
    setSponsors([]);
    setAiChapters([]);
    setVideoshot(null);
    setAbLoop({ a: null, b: null });

    if (offlineBundle) {
      setDetail(null);
      setActiveCid(offlineBundle.item.cid || 1);
      setDuration(offlineBundle.item.duration);
      setDanmaku(offlineBundle.danmaku || []);
      setSubtitles(offlineBundle.subtitles || []);
      setPlayInfo({
        bvid: offlineBundle.item.bvid,
        cid: offlineBundle.item.cid,
        current_qn: offlineBundle.item.qn || 80,
        codec: offlineBundle.item.muxed_mp4 ? "离线 MP4" : "离线双轨",
        cdn_host: "本地离线片库",
        mpd_url: null,
        mp4_url: offlineBundle.video_url,
        audio_url: offlineBundle.audio_url || null,
        qualities: [{ qn: offlineBundle.item.qn || 80, label: "离线原画" }],
        duration_sec: offlineBundle.item.duration,
      });
      setLoadingStream(false);
      return;
    }

    if (bangumiSeason && currentBgEp) {
      setDetail(null);
      setActiveCid(currentBgEp.cid);
      setDuration(currentBgEp.duration);
      if (currentBgEp.aid) {
        loadComments(currentBgEp.aid, 1, commentMode, false);
      }
      return;
    }

    setDetail(null);
    setBiliAiSummary(null);
    setLiked(false);
    setCoined(false);
    setFavorited(false);
    setFollowed(false);

    (async () => {
      try {
        const [d, saved, epRes] = await Promise.all([
          api.getVideoDetail(video.bvid),
          initialTime && initialTime > 2
            ? Promise.resolve(initialTime)
            : api.getSavedProgress(video.bvid).catch(() => 0),
          api.getEpisodeResume(video.bvid).catch(() => null),
        ]);
        if (!alive) return;
        const targetCid =
          epRes && d.pages.some((p) => p.cid === epRes.cid)
            ? epRes.cid
            : d.pages[0]?.cid || d.cid;
        savedProgressRef.current =
          initialTime && initialTime > 2
            ? initialTime
            : epRes && epRes.time > 5
              ? epRes.time
              : saved;
        setDetail(d);
        setFollowed(Boolean(d.following));
        setLiked(Boolean(d.liked));
        setCoined(Boolean(d.coined));
        setFavorited(Boolean(d.favorited));
        setActiveCid(targetCid);
        setDuration(d.duration);
        loadComments(d.aid, 1, commentMode, false);
        api
          .getSponsorSegments(d.bvid)
          .then((segs) => alive && setSponsors(segs))
          .catch(() => {});
        api
          .getBiliAiSummary(d.bvid, targetCid, d.owner_mid)
          .then((sum) => alive && setBiliAiSummary(sum))
          .catch(() => {});
      } catch (e) {
        if (alive) setStreamError(String(e));
      }
    })();

    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [video.bvid, bangumiSeason?.season_id, activeEpIdx]);

  // Restore last watched Bangumi episode automatically!
  useEffect(() => {
    if (!bangumiSeason) return;
    let alive = true;
    api
      .getEpisodeResume(`ss_${bangumiSeason.season_id}`)
      .then((res) => {
        if (!alive || !res) return;
        if (
          res.ep_index > 0 &&
          res.ep_index < bangumiSeason.episodes.length
        ) {
          savedProgressRef.current = res.time || 0;
          autoResumedEpRef.current = true;
          setActiveEpIdx(res.ep_index);
          toast.info(
            `已自动续播至第 ${bangumiSeason.episodes[res.ep_index].title} 话`,
          );
        } else if (res.time > 5) {
          savedProgressRef.current = res.time;
          // If stream already mounted at 0s before getEpisodeResume returned, apply resume seek immediately
          const el = videoRef.current;
          if (el && resumeAppliedRef.current && el.currentTime < 3) {
            const total = el.duration || duration;
            if (!total || res.time < total - 12) {
              el.currentTime = res.time;
              latestTimeRef.current = res.time;
              setCurrentTime(res.time);
              toast(`已从 ${formatDuration(res.time)} 继续播放`);
            }
          }
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bangumiSeason]);

  // Reload comments when user switches Hot/Time sort
  useEffect(() => {
    if (activeAid) {
      loadComments(activeAid, 1, commentMode, false);
    }
  }, [commentMode, activeAid, loadComments]);

  // Load stream (PGC or UGC) + danmaku + subtitles + videoshot (reset stale multi-P tracks cleanly!)
  useEffect(() => {
    if (offlineBundle || !activeCid) return;
    let alive = true;
    setLoadingStream(true);
    setStreamError(null);
    setVideoshot(null);
    setDmHistoryDate(null);
    setDanmaku([]);
    setSubtitles([]);
    setSubtitleTracks([]);
    setActiveSubtitleTrackId("");
    setTranslatedSubs([]);
    skippedRef.current.clear();
    setSponsorUndoBanner(null);

    if (detail?.bvid && detail.owner_mid) {
      setBiliAiSummary(null);
      api
        .getBiliAiSummary(detail.bvid, activeCid, detail.owner_mid)
        .then((sum) => alive && setBiliAiSummary(sum))
        .catch(() => {});
    }

    (async () => {
      try {
        const info =
          bangumiSeason && currentBgEp
            ? await api.getPgcPlayInfo(
                currentBgEp.ep_id,
                activeCid,
                requestedQn,
                codecCaps.allowAv1,
                codecCaps.allowHevc,
                cdnOffset,
              )
            : await api.getPlayInfo(
                video.bvid,
                activeCid,
                requestedQn,
                codecCaps.allowAv1,
                codecCaps.allowHevc,
                cdnOffset,
              );
        if (!alive) return;
        setPlayInfo(info);
        if (info.duration_sec > 0) setDuration(info.duration_sec);

        if (userPickedQnRef.current && info.current_qn !== requestedQn) {
          const actual =
            info.qualities.find((q) => q.qn === info.current_qn)?.label ||
            `${info.current_qn}`;
          toast.info(`当前账号最高支持 ${actual}（登录或大会员可解锁更高画质）`);
        }
        userPickedQnRef.current = false;

        api
          .getDanmaku(activeCid, info.duration_sec || video.duration || undefined)
          .then((list) => alive && setDanmaku(list))
          .catch(() => {});
        if (activeBvid) {
          setSubtitleTracks([]);
          setActiveSubtitleTrackId("");
          api
            .getSubtitleBundle(activeBvid, activeCid)
            .then((bundle) => {
              if (!alive) return;
              setSubtitleTracks(bundle.tracks || []);
              setActiveSubtitleTrackId(bundle.active_id || "");
              setSubtitles(bundle.cues || []);
            })
            .catch(() => {});
          api
            .getVideoshot(activeBvid, activeCid)
            .then((shot) => alive && setVideoshot(shot))
            .catch(() => {});
        }
      } catch (e) {
        if (alive) {
          setStreamError(String(e));
          setLoadingStream(false);
        }
      }
    })();

    return () => {
      alive = false;
    };
  }, [
    video.bvid,
    bangumiSeason,
    currentBgEp,
    activeBvid,
    activeCid,
    requestedQn,
    codecCaps.allowAv1,
    codecCaps.allowHevc,
    prefs.preferred_codec,
    prefs.block_pcdn,
    cdnOffset,
  ]);

  // Reset CDN offset cleanly when switching video/cid
  useEffect(() => {
    setCdnOffset(0);
  }, [activeBvid, activeCid, requestedQn]);

  // Real-Time Bilingual Subtitle Translation (auto-cached on disk in Rust!)
  useEffect(() => {
    if (!prefs.bilingual_subtitle || subtitles.length === 0 || !activeBvid || !activeCid) {
      return;
    }
    let alive = true;
    setTranslatingSubs(true);
    api
      .translateSubtitles(
        activeBvid,
        activeCid,
        subtitles,
        prefs.subtitle_target_lang || "zh-CN",
      )
      .then((res) => {
        if (alive) setTranslatedSubs(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setTranslatingSubs(false);
      });
    return () => {
      alive = false;
    };
  }, [
    prefs.bilingual_subtitle,
    prefs.subtitle_target_lang,
    subtitles,
    activeBvid,
    activeCid,
  ]);

  // Lightweight Watch Analytics Telemetry (flushes every 30s of active playback & on unmount)
  useEffect(() => {
    watchSecondsRef.current = 0;
    const flush = () => {
      const sec = watchSecondsRef.current;
      if (sec >= 10 && activeBvid) {
        watchSecondsRef.current = 0;
        api
          .recordWatchSession({
            bvid: activeBvid,
            title: detail?.title || video.title,
            upMid: detail?.owner_mid || video.owner_mid || 0,
            upName: detail?.owner_name || video.owner_name || "",
            tag: detail?.tags?.[0] || (bangumiSeason ? "番剧" : ""),
            durationSec: sec,
          })
          .catch(() => {});
      }
    };
    const id = window.setInterval(() => {
      if (videoRef.current && !videoRef.current.paused && !videoRef.current.ended) {
        watchSecondsRef.current += 5;
        if (watchSecondsRef.current >= 30) flush();
      }
    }, 5000);
    return () => {
      window.clearInterval(id);
      flush();
    };
  }, [
    activeBvid,
    detail?.title,
    detail?.owner_mid,
    detail?.owner_name,
    detail?.tags,
    video.title,
    video.owner_mid,
    video.owner_name,
    bangumiSeason,
  ]);

  // Mount DASH MSE / MP4
  useEffect(() => {
    const el = videoRef.current;
    if (!el || !playInfo) return;

    let resumeAt = pendingSeekRef.current ?? 0;
    pendingSeekRef.current = null;
    let didAutoResume = false;
    if (!resumeAppliedRef.current && resumeAt === 0) {
      resumeAppliedRef.current = true;
      const saved = savedProgressRef.current;
      const total = playInfo.duration_sec || duration;
      if (saved > 5 && (!total || saved < total - 12)) {
        resumeAt = saved;
        didAutoResume = true;
      }
    }

    if (dashRef.current) {
      try {
        dashRef.current.reset();
      } catch {
        // ignore
      }
      dashRef.current = null;
    }

    const notifyResume = () => {
      if (!didAutoResume) return;
      toast(`已从 ${formatDuration(resumeAt)} 继续播放`, {
        action: {
          label: "从头看",
          onClick: () => {
            if (videoRef.current) {
              videoRef.current.currentTime = 0;
              setCurrentTime(0);
            }
          },
        },
      });
    };

    const applyResumeSeek = (targetEl: HTMLVideoElement, pos: number) => {
      if (pos <= 0.5) return;
      if (targetEl.readyState >= 1) {
        targetEl.currentTime = pos;
        latestTimeRef.current = pos;
        setCurrentTime(pos);
      } else {
        const onMeta = () => {
          if (cancelled) return;
          targetEl.currentTime = pos;
          latestTimeRef.current = pos;
          setCurrentTime(pos);
          targetEl.removeEventListener("loadedmetadata", onMeta);
        };
        targetEl.addEventListener("loadedmetadata", onMeta);
      }
    };

    const fallbackToMp4 = () => {
      if (!playInfo.mp4_url) {
        setStreamError("当前清晰度解码失败，请切换画质或扫码登录。");
        setLoadingStream(false);
        return;
      }
      if (dashRef.current) {
        try {
          dashRef.current.reset();
        } catch {
          // ignore
        }
        dashRef.current = null;
      }
      el.src = playInfo.mp4_url;
      applyResumeSeek(el, resumeAt);
      el.play().catch(() => {});
      setLoadingStream(false);
      notifyResume();
    };

    let cancelled = false;
    if (playInfo.mpd_url && typeof MediaSource !== "undefined") {
      import("dashjs")
        .then((dashMod) => {
          if (cancelled || !videoRef.current || !playInfo.mpd_url) return;
          try {
            const player = dashMod.MediaPlayer().create();
            player.updateSettings({
              debug: { logLevel: dashMod.Debug.LOG_LEVEL_NONE },
              streaming: { buffer: { fastSwitchEnabled: true } },
            });
            player.on(dashMod.MediaPlayer.events.ERROR, fallbackToMp4);
            player.initialize(el, playInfo.mpd_url, true, resumeAt);
            dashRef.current = player;
            setLoadingStream(false);
            notifyResume();
          } catch {
            fallbackToMp4();
          }
        })
        .catch(() => fallbackToMp4());
    } else {
      fallbackToMp4();
    }

    return () => {
      cancelled = true;
      if (dashRef.current) {
        try {
          dashRef.current.reset();
        } catch {
          // ignore
        }
        dashRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playInfo?.mpd_url, playInfo?.mp4_url]);

  // History persistence (strictly disabled in Ghost Mode via live ref; uses latestTimeRef so React 19 unmount never overwrites progress with 0!)
  useEffect(() => {
    const save = () => {
      if (!activeBvid) return;
      const livePos = videoRef.current?.currentTime;
      const pos =
        typeof livePos === "number" && livePos > 0.5
          ? livePos
          : latestTimeRef.current || 0;
      if (pos > 0.5) {
        onProgressTickRef.current?.(activeBvid, pos);
      }
      if (ghostModeRef.current) return;
      if (pos > 0.5) {
        api
          .recordHistory({
            aid: activeAid,
            bvid: activeBvid,
            cid: activeCid,
            title: bangumiSeason
              ? `${bangumiSeason.title} · ${currentBgEp?.title || ""}`
              : detail?.title || video.title,
            cover: currentBgEp?.cover || detail?.cover || video.cover,
            owner_name:
              bangumiSeason?.title || detail?.owner_name || video.owner_name,
            duration: Math.round(duration || video.duration),
            progress: pos,
            updated_at: Math.floor(Date.now() / 1000),
          })
          .catch(() => {});
      }
      if (!offlineBundle && activeAid && activeCid && pos > 2) {
        api
          .reportCloudHistory(activeAid, activeCid, Math.floor(pos))
          .catch(() => {});
      }
      const resumeKey = bangumiSeason
        ? `ss_${bangumiSeason.season_id}`
        : video.bvid;
      if (resumeKey && pos > 3) {
        api
          .saveEpisodeResume(resumeKey, {
            cid: activeCid,
            ep_id: currentBgEp?.ep_id || 0,
            ep_index: activeEpIdx,
            time: pos,
            updated_at: Math.floor(Date.now() / 1000),
          })
          .catch(() => {});
      }
    };
    const id = window.setInterval(save, 15000);
    return () => {
      window.clearInterval(id);
      save();
    };
  }, [
    video,
    bangumiSeason,
    currentBgEp,
    detail,
    activeAid,
    activeBvid,
    activeCid,
    activeEpIdx,
    offlineBundle,
    duration,
  ]);

  // Restore OS window state ONLY on unmount
  useEffect(() => {
    appWindow
      .isFullscreen()
      .then((fs) => setIsFullscreen(fs))
      .catch(() => {});
    const onResize = () => {
      appWindow
        .isFullscreen()
        .then((fs) => setIsFullscreen(fs))
        .catch(() => {});
    };
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
      appWindow.setAlwaysOnTop(false).catch(() => {});
      api.setWindowFullscreen(false).catch(() => {
        appWindow.setFullscreen(false).catch(() => {});
      });
    };
  }, []);

  const effectiveSingleLoop =
    singleLoop || prefs.season_play_mode === "loop_one";

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.playbackRate = tempBoost ? 3.0 : speed;
    el.loop = effectiveSingleLoop;
  }, [volume, muted, speed, tempBoost, effectiveSingleLoop]);

  // Always disable native HTML5 <video> textTracks so BiliKino's own toggleable subtitle layer has 100% control
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    const disableNativeTracks = () => {
      try {
        for (let i = 0; i < el.textTracks.length; i++) {
          el.textTracks[i].mode = "disabled";
        }
      } catch {
        // ignore
      }
    };
    disableNativeTracks();
    el.addEventListener("loadedmetadata", disableNativeTracks);
    return () => el.removeEventListener("loadedmetadata", disableNativeTracks);
  }, [playInfo?.mpd_url, playInfo?.mp4_url, prefs.subtitle_on_video]);

  // Per-Series OP/ED Skip Rule Loader + Shortcut `N` for quick note capture
  const activeTitle =
    bangumiSeason && currentBgEp
      ? `${bangumiSeason.title} ${currentBgEp.title}`
      : detail?.title || video.title;
  const seriesKey = bangumiSeason
    ? `ss_${bangumiSeason.season_id}`
    : detail?.ugc_season
      ? `col_${detail.ugc_season.title}`
      : detail?.owner_mid
        ? `up_${detail.owner_mid}`
        : `bv_${activeBvid}`;
  const seriesTitle = bangumiSeason
    ? bangumiSeason.title
    : detail?.ugc_season
      ? detail.ugc_season.title
      : detail?.owner_name
        ? `${detail.owner_name} 的视频`
        : video.title;

  useEffect(() => {
    let alive = true;
    api
      .getSkipRules()
      .then((rules) => {
        if (!alive) return;
        const found = rules.find((r) => r.key === seriesKey) || null;
        setActiveSkipRule(found);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [seriesKey]);

  useEffect(() => {
    const onNoteKey = (e: KeyboardEvent) => {
      if (minimized) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.shiftKey ||
        document.querySelector('[data-bilikino-modal="true"]')
      ) {
        return;
      }
      if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        setInspectorTab("notes");
        setNoteCaptureTick((t) => t + 1);
      }
    };
    window.addEventListener("keydown", onNoteKey);
    return () => window.removeEventListener("keydown", onNoteKey);
  }, [minimized]);

  // Real-time Ambient Glow (流光溢彩) 4fps low-cost video color sampler
  useEffect(() => {
    if (prefs.ambient_glow === false || isImmersive || minimized) return;
    const id = window.setInterval(() => {
      const v = videoRef.current;
      const c = ambientCanvasRef.current;
      if (!v || !c || v.paused || v.readyState < 2 || v.videoWidth === 0) return;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      try {
        ctx.drawImage(v, 0, 0, c.width, c.height);
      } catch {
        // ignore cross-origin edge
      }
    }, 260);
    return () => window.clearInterval(id);
  }, [prefs.ambient_glow, isImmersive, minimized]);

  // Capture a frame + active subtitle into Movie Subtitle Long-Image Collage!
  const handleAddCollageFrame = useCallback(() => {
    const el = videoRef.current;
    if (!el || el.videoWidth === 0) {
      toast.error("画面尚未就绪");
      return;
    }
    const c = document.createElement("canvas");
    c.width = Math.min(1280, el.videoWidth);
    c.height = Math.round((el.videoHeight / el.videoWidth) * c.width);
    c.getContext("2d")?.drawImage(el, 0, 0, c.width, c.height);
    const activeSub =
      subtitles.find((s) => el.currentTime >= s.from && el.currentTime <= s.to)
        ?.content || "";
    setCollageFrames((prev) => [
      ...prev,
      { dataUrl: c.toDataURL("image/jpeg", 0.9), subtitle: activeSub, time: el.currentTime },
    ]);
    flashOsd(`已收进台词拼图 (第 ${collageFrames.length + 1} 帧)`);
  }, [subtitles, collageFrames.length, flashOsd]);

  const handleExportCollage = useCallback(async () => {
    if (collageFrames.length === 0) return;
    try {
      const blob = await stitchSubtitleCollage(
        collageFrames,
        bangumiSeason?.title || detail?.title || video.title,
      );
      if (!blob) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        toast.success(`已拼接 ${collageFrames.length} 帧电影台词长图到剪贴板！`);
      } catch {
        const u = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = u;
        a.download = `${activeBvid}_台词长图.png`;
        a.click();
        URL.revokeObjectURL(u);
        toast.success("已导出电影台词长图 PNG");
      }
      setCollageFrames([]);
    } catch (e) {
      toast.error(`生成台词长图失败: ${String(e)}`);
    }
  }, [collageFrames, bangumiSeason?.title, detail?.title, video.title, activeBvid]);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    dspRef.current?.resume();
    if (el.paused) {
      el.play().catch(() => {});
      flashOsd("播放");
    } else {
      el.pause();
      flashOsd("已暂停");
    }
  }, [flashOsd]);

  const seekBy = useCallback(
    (delta: number) => {
      const el = videoRef.current;
      if (!el) return;
      const next = Math.max(
        0,
        Math.min(el.duration || duration, el.currentTime + delta),
      );
      el.currentTime = next;
      latestTimeRef.current = next;
      setCurrentTime(next);
      flashOsd(delta > 0 ? `+${delta}s` : `${delta}s`);
    },
    [duration, flashOsd],
  );

  const toggleFullscreen = useCallback(async () => {
    try {
      const current = await appWindow.isFullscreen().catch(() => isFullscreen);
      const target = !current;
      if (target && isPip) {
        setIsPip(false);
        await appWindow.setAlwaysOnTop(false).catch(() => {});
      }
      let actual = await api.setWindowFullscreen(target).catch(async () => {
        await appWindow.setFullscreen(target);
        return target;
      });
      if (target && !actual && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen().catch(() => {});
        actual = Boolean(document.fullscreenElement);
      } else if (!target && document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(actual);
      flashOsd(actual ? "全屏播放" : "退出全屏");
    } catch (err) {
      toast.error(`切换全屏失败: ${String(err)}`);
    }
  }, [isFullscreen, isPip, flashOsd]);

  const togglePip = useCallback(async () => {
    const next = !isPip;
    if (next && isFullscreen) {
      await api.setWindowFullscreen(false).catch(() => {});
      setIsFullscreen(false);
    }
    setIsPip(next);
    await appWindow.setAlwaysOnTop(next).catch(() => {});
    if (next) {
      await appWindow.setSize(new LogicalSize(520, 304)).catch(() => {});
      flashOsd("悬浮置顶迷你窗");
    } else {
      await appWindow.setSize(new LogicalSize(1340, 840)).catch(() => {});
      flashOsd("恢复标准影院窗口");
    }
  }, [isPip, isFullscreen, flashOsd]);

  // Play next episode (Respects custom season_play_mode: order / reverse / loop_one / stop_after!)
  const getNextEpisodeCandidate = useCallback(
    (manual = false): {
      title: string;
      run: () => void;
    } | null => {
      const mode = prefs.season_play_mode || "order";
      if (mode === "loop_one" && !manual) {
        // Native `<video loop>` handles seamless single-episode looping without 5s countdown
        return null;
      }
      const step = mode === "reverse" ? -1 : 1;

    if (playlist && playlist.items.length > 1 && onSelectPlaylistIndex) {
      let nextIdx = playlist.currentIndex + step;
      if (shufflePlaylist) {
        const candidates = playlist.items
          .map((_, i) => i)
          .filter((i) => i !== playlist.currentIndex);
        nextIdx =
          candidates[Math.floor(Math.random() * candidates.length)] ?? 0;
      }
      if (nextIdx >= 0 && nextIdx < playlist.items.length) {
        const target = playlist.items[nextIdx];
        return {
          title: target.title,
          run: () => {
            onSelectPlaylistIndex(nextIdx);
            toast.info(`播单连播：${target.title}`);
          },
        };
      }
      if (mode === "stop_after") return null;
    }
    if (bangumiSeason) {
      const nextIdx = activeEpIdx + step;
      if (nextIdx >= 0 && nextIdx < bangumiSeason.episodes.length) {
        const nextEp = bangumiSeason.episodes[nextIdx];
        return {
          title: `第${nextEp.title}话 ${nextEp.long_title}`,
          run: () => {
            setActiveEpIdx(nextIdx);
            setCurrentTime(0);
            toast.info(`连播番剧：${nextEp.title}`);
          },
        };
      }
      if (mode === "stop_after") return null;
    }
    if (detail && detail.pages.length > 1) {
      const idx = detail.pages.findIndex((p) => p.cid === activeCid);
      const nextIdx = idx + step;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < detail.pages.length) {
        const next = detail.pages[nextIdx];
        return {
          title: `P${next.page} ${next.title}`,
          run: () => {
            pendingSeekRef.current = 0;
            setCurrentTime(0);
            setActiveCid(next.cid);
            toast.info(`连播分 P：P${next.page} ${next.title}`);
          },
        };
      }
      if (mode === "stop_after") return null;
    }
    if (detail?.ugc_season) {
      const eps = detail.ugc_season.episodes;
      const idx = eps.findIndex((e) => e.bvid === video.bvid);
      const nextIdx = idx + step;
      if (idx >= 0 && nextIdx >= 0 && nextIdx < eps.length) {
        const nextEp = eps[nextIdx];
        return {
          title: nextEp.title,
          run: () => {
            onSwitchVideo(nextEp);
            toast.info(`连播合集：${nextEp.title}`);
          },
        };
      }
      if (mode === "stop_after") return null;
    }
    if (mode === "stop_after") return null;
    if (detail && detail.related.length > 0) {
      const nextRel = detail.related[0];
      return {
        title: nextRel.title,
        run: () => {
          onSwitchVideo(nextRel);
          toast.info(`连播推荐：${nextRel.title}`);
        },
      };
    }
    return null;
  }, [
    prefs.season_play_mode,
    playlist,
    onSelectPlaylistIndex,
    shufflePlaylist,
    bangumiSeason,
    activeEpIdx,
    detail,
    activeCid,
    video.bvid,
    onSwitchVideo,
  ]);

  const playNextEpisode = useCallback(
    (manual = false) => {
      const next = getNextEpisodeCandidate(manual);
      if (!next) return false;
      next.run();
      return true;
    },
    [getNextEpisodeCandidate],
  );

  // 5-Second Cancelable Auto-Play Next Countdown ticker
  useEffect(() => {
    if (!autoNextCountdown) return;
    if (autoNextCountdown.sec <= 0) {
      const run = autoNextCountdown.run;
      setAutoNextCountdown(null);
      run();
      return;
    }
    const tid = window.setTimeout(() => {
      setAutoNextCountdown((prev) =>
        prev ? { ...prev, sec: prev.sec - 1 } : null,
      );
    }, 1000);
    return () => window.clearTimeout(tid);
  }, [autoNextCountdown]);

  const jumpToCommentTime = useCallback(
    (sec: number, label: string) => {
      const el = videoRef.current;
      if (!el) return;
      const clamped = Math.max(0, Math.min(el.duration || duration || sec, sec));
      el.currentTime = clamped;
      latestTimeRef.current = clamped;
      setCurrentTime(clamped);
      if (el.paused) el.play().catch(() => {});
      playerScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      flashOsd(`空降 ${label}`);
    },
    [duration, flashOsd],
  );

  // Windows SMTC Native Media Keys & Lock-Screen / Taskbar Media Card Integration
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    const title = bangumiSeason?.title || detail?.title || video.title;
    const artist = detail?.owner_name || video.owner_name || "BiliKino";
    const cover = detail?.cover || video.cover;
    try {
      ms.metadata = new MediaMetadata({
        title,
        artist,
        album: playlist?.title || "BiliKino · 哔哩映社",
        artwork: cover ? [{ src: cover, sizes: "512x288", type: "image/webp" }] : [],
      });
      ms.setActionHandler("play", () => videoRef.current?.play().catch(() => {}));
      ms.setActionHandler("pause", () => videoRef.current?.pause());
      ms.setActionHandler("seekbackward", (d) => {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.max(
            0,
            videoRef.current.currentTime - (d.seekOffset || 10),
          );
        }
      });
      ms.setActionHandler("seekforward", (d) => {
        if (videoRef.current) {
          videoRef.current.currentTime = Math.min(
            videoRef.current.duration || 99999,
            videoRef.current.currentTime + (d.seekOffset || 10),
          );
        }
      });
      ms.setActionHandler("nexttrack", () => {
        playNextEpisode();
      });
      ms.setActionHandler("previoustrack", () => {
        if (playlist && onSelectPlaylistIndex && playlist.currentIndex > 0) {
          onSelectPlaylistIndex(playlist.currentIndex - 1);
        } else if (videoRef.current) {
          videoRef.current.currentTime = 0;
        }
      });
    } catch {
      // ignore unsupported mediaSession actions
    }
    return () => {
      try {
        ms.setActionHandler("play", null);
        ms.setActionHandler("pause", null);
        ms.setActionHandler("nexttrack", null);
        ms.setActionHandler("previoustrack", null);
      } catch {
        // ignore
      }
    };
  }, [
    bangumiSeason?.title,
    detail?.title,
    detail?.owner_name,
    detail?.cover,
    video.title,
    video.owner_name,
    video.cover,
    playlist,
    onSelectPlaylistIndex,
    playNextEpisode,
  ]);

  const handleVideoClick = () => {
    if (popover) {
      setPopover(null);
      return;
    }
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      togglePlay();
    }, 185);
  };

  const handleVideoDoubleClick = () => {
    if (clickTimerRef.current) {
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
    }
    toggleFullscreen();
  };

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (minimized) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        document.querySelector('[data-bilikino-modal="true"]')
      ) {
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        seekBy(-5);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        if (!e.repeat && !rightHoldTimerRef.current) {
          rightHoldTimerRef.current = window.setTimeout(() => {
            rightHoldingBoostRef.current = true;
            setTempBoost(true);
          }, 260);
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setMuted(false);
        setVolume((v) => {
          const nv = Math.min(1, +(v + 0.08).toFixed(2));
          persistVolumeState(nv, false);
          flashOsd(`音量 ${Math.round(nv * 100)}%`);
          return nv;
        });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setVolume((v) => {
          const nv = Math.max(0, +(v - 0.08).toFixed(2));
          persistVolumeState(nv, muted);
          flashOsd(`音量 ${Math.round(nv * 100)}%`);
          return nv;
        });
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "w") {
        e.preventDefault();
        setTheaterFull((t) => !t);
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        const next = !prefs.danmaku_enabled;
        onUpdatePrefs({ danmaku_enabled: next });
        flashOsd(next ? "弹幕已开启" : "弹幕已关闭");
      } else if (e.key.toLowerCase() === "k") {
        e.preventDefault();
        jumpToNextPeak();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        captureFrame(e.shiftKey);
      } else if (e.key.toLowerCase() === "b") {
        e.preventDefault();
        handleAddBookmark();
      } else if (e.key === ",") {
        e.preventDefault();
        stepFrame(-1);
      } else if (e.key === ".") {
        e.preventDefault();
        stepFrame(1);
      } else if (e.key === "[") {
        e.preventDefault();
        const t = videoRef.current?.currentTime || 0;
        setAbLoop((prev) => ({
          a: t,
          b: prev.b !== null && prev.b > t ? prev.b : null,
        }));
        flashOsd(`复读起点 A: ${formatDuration(t)}`);
      } else if (e.key === "]") {
        e.preventDefault();
        const t = videoRef.current?.currentTime || 0;
        setAbLoop((prev) => {
          if (prev.a !== null && prev.b !== null) {
            flashOsd("已取消 A-B 复读");
            return { a: null, b: null };
          }
          const a = prev.a ?? Math.max(0, t - 5);
          if (t > a + 0.5) {
            flashOsd(`A-B 复读 ${formatDuration(a)} → ${formatDuration(t)}`);
            return { a, b: t };
          }
          return prev;
        });
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => {
          const next = !m;
          persistVolumeState(volume, next);
          flashOsd(next ? "已静音" : `取消静音 (${Math.round(volume * 100)}%)`);
          return next;
        });
      } else if (e.key.toLowerCase() === "i") {
        e.preventDefault();
        setShowStats((s) => !s);
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        setLightsOff((v) => !v);
      } else if (e.key === "Escape") {
        if (lightsOff) setLightsOff(false);
        else if (favOpen) setFavOpen(false);
        else if (actionMenu) setActionMenu(null);
        else if (isFullscreen) toggleFullscreen();
        else if (theaterFull) setTheaterFull(false);
        else if (popover) setPopover(null);
        else if (onBack) onBack();
        else onClose();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (minimized || document.querySelector('[data-bilikino-modal="true"]'))
        return;
      if (e.key === "ArrowRight") {
        if (rightHoldTimerRef.current) {
          window.clearTimeout(rightHoldTimerRef.current);
          rightHoldTimerRef.current = null;
        }
        if (rightHoldingBoostRef.current) {
          rightHoldingBoostRef.current = false;
          setTempBoost(false);
        } else {
          const tag = (e.target as HTMLElement)?.tagName;
          if (tag !== "INPUT" && tag !== "TEXTAREA") seekBy(5);
        }
      }
    };

    const onBlur = () => {
      if (rightHoldTimerRef.current) {
        window.clearTimeout(rightHoldTimerRef.current);
        rightHoldTimerRef.current = null;
      }
      if (rightHoldingBoostRef.current) {
        rightHoldingBoostRef.current = false;
        setTempBoost(false);
      }
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (rightHoldTimerRef.current)
        window.clearTimeout(rightHoldTimerRef.current);
    };
  }, [
    togglePlay,
    seekBy,
    toggleFullscreen,
    jumpToNextPeak,
    captureFrame,
    handleAddBookmark,
    stepFrame,
    minimized,
    prefs.danmaku_enabled,
    onUpdatePrefs,
    flashOsd,
    isFullscreen,
    theaterFull,
    lightsOff,
    actionMenu,
    popover,
    favOpen,
    onBack,
    onClose,
  ]);

  const handleTimeUpdate = () => {
    const el = videoRef.current;
    if (!el) return;
    const t = el.currentTime;
    if (t > 0.5) latestTimeRef.current = t;
    if (!draggingScrub) setCurrentTime(t);
    if (el.duration && Number.isFinite(el.duration)) setDuration(el.duration);

    if (abLoop.a !== null && abLoop.b !== null && t >= abLoop.b) {
      el.currentTime = abLoop.a;
      return;
    }

    // Auto-skip Intro (OP) — per-series rule takes precedence over global default!
    const effIntro = activeSkipRule?.skip_intro_sec || prefs.skip_intro_sec;
    const effOutro = activeSkipRule?.skip_outro_sec || prefs.skip_outro_sec;
    if (
      effIntro > 0 &&
      !introSkippedRef.current &&
      t >= 0.4 &&
      t < Math.min(5, effIntro - 2) &&
      duration > effIntro + 20
    ) {
      introSkippedRef.current = true;
      el.currentTime = effIntro;
      latestTimeRef.current = effIntro;
      toast(`已自动跳过 ${effIntro}s 片头`, {
        action: {
          label: "从头看",
          onClick: () => {
            if (videoRef.current) videoRef.current.currentTime = 0;
          },
        },
      });
      return;
    }

    if (outroSkippedRef.current && duration > effOutro + 45 && duration - t > effOutro + 5) {
      outroSkippedRef.current = false;
    }

    // Auto-skip Outro (ED) -> advance to next episode
    if (
      effOutro > 0 &&
      !outroSkippedRef.current &&
      !effectiveSingleLoop &&
      duration > effOutro + 45 &&
      duration - t <= effOutro
    ) {
      outroSkippedRef.current = true;
      if (playNextEpisode(false)) {
        toast.info(`已跳过 ${effOutro}s 片尾并连播下一集`);
        return;
      }
    }

    if (prefs.sponsor_block && sponsors.length > 0) {
      sponsors.forEach((seg, idx) => {
        if (
          seg.category !== "poi_highlight" &&
          t >= seg.start &&
          t < seg.end - 1.2 &&
          !skippedRef.current.has(idx)
        ) {
          skippedRef.current.add(idx);
          const origin = t;
          const savedSec = Math.max(1, Math.round(seg.end - seg.start));
          const meta = getSponsorMeta(seg.category);
          el.currentTime = seg.end;
          api.recordSponsorSaved(savedSec).catch(() => {});
          setSponsorUndoBanner({
            label: meta.label,
            color: meta.color,
            savedSec,
            originTime: origin,
          });
          if (sponsorUndoTimerRef.current) {
            window.clearTimeout(sponsorUndoTimerRef.current);
          }
          sponsorUndoTimerRef.current = window.setTimeout(() => {
            setSponsorUndoBanner(null);
          }, 6000);
        }
      });
    }
  };

  // Pointer-capture scrubber
  const calcScrub = (clientX: number) => {
    const el = scrubberRef.current;
    if (!el || duration <= 0) return null;
    const r = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return { pct: ratio * 100, time: ratio * duration };
  };

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const info = calcScrub(e.clientX);
    if (!info) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingScrub(true);
    setHoverScrub(info);
    setCurrentTime(info.time);
    latestTimeRef.current = info.time;
    if (videoRef.current) videoRef.current.currentTime = info.time;
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const info = calcScrub(e.clientX);
    if (!info) return;
    setHoverScrub(info);
    if (draggingScrub) {
      setCurrentTime(info.time);
      latestTimeRef.current = info.time;
      if (videoRef.current) videoRef.current.currentTime = info.time;
    }
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingScrub) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    const info = calcScrub(e.clientX);
    if (info && videoRef.current) {
      videoRef.current.currentTime = info.time;
      latestTimeRef.current = info.time;
      setCurrentTime(info.time);
    }
    setDraggingScrub(false);
  };

  // Interactions
  const startTriple = () => {
    setTripleCharge(0);
    const start = performance.now();
    if (tripleTimerRef.current) window.clearInterval(tripleTimerRef.current);
    tripleTimerRef.current = window.setInterval(async () => {
      const pct = Math.min(100, ((performance.now() - start) / 1100) * 100);
      setTripleCharge(pct);
      if (pct >= 100) {
        if (tripleTimerRef.current) window.clearInterval(tripleTimerRef.current);
        try {
          await api.actionTriple(activeBvid);
          setDetail((prev) =>
            prev
              ? {
                  ...prev,
                  likes: prev.likes + (liked ? 0 : 1),
                  coins: prev.coins + (coined ? 0 : 2),
                  favorites: prev.favorites + (favorited ? 0 : 1),
                }
              : prev,
          );
          setLiked(true);
          setCoined(true);
          setFavorited(true);
          toast.success("一键三连成功");
          flashOsd("一键三连");
        } catch (err) {
          const msg = String(err);
          toast.error(msg);
          if (msg.includes("登录")) onRequireLogin();
        }
      }
    }, 16);
  };

  const endTriple = async () => {
    if (tripleTimerRef.current) window.clearInterval(tripleTimerRef.current);
    if (tripleCharge < 100) {
      setTripleCharge(0);
      try {
        const nextLiked = !liked;
        await api.actionLike(activeBvid, nextLiked);
        setLiked(nextLiked);
        setDetail((prev) =>
          prev
            ? { ...prev, likes: Math.max(0, prev.likes + (nextLiked ? 1 : -1)) }
            : prev,
        );
        toast.success(nextLiked ? "已点赞" : "已取消点赞");
      } catch (err) {
        const msg = String(err);
        toast.error(msg);
        if (msg.includes("登录")) onRequireLogin();
      }
    }
  };

  const cancelTriple = () => {
    if (tripleTimerRef.current) window.clearInterval(tripleTimerRef.current);
    if (tripleCharge < 100) setTripleCharge(0);
  };

  const handleCoin = async (multiply: 1 | 2 = 1) => {
    setCoinMenuOpen(false);
    try {
      await api.actionCoin(activeBvid, multiply);
      setCoined(true);
      setDetail((prev) =>
        prev ? { ...prev, coins: prev.coins + multiply } : prev,
      );
      toast.success(`投币 ×${multiply} 成功`);
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    }
  };

  const handleDeleteOwnComment = async (rpid: number) => {
    if (!activeAid) return;
    try {
      await api.deleteComment(activeAid, 1, rpid);
      setComments((prev) =>
        prev
          .filter((x) => x.rpid !== rpid)
          .map((x) => ({
            ...x,
            sub_replies: x.sub_replies.filter((sr) => sr.rpid !== rpid),
          })),
      );
      setExpandedReplies((prev) => {
        const next: Record<number, CommentItem[]> = {};
        for (const [k, list] of Object.entries(prev)) {
          next[Number(k)] = list.filter((sr) => sr.rpid !== rpid);
        }
        return next;
      });
      toast.success("已删除评论");
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleFollowUp = async () => {
    if (!detail) return;
    try {
      const msg = await api.actionFollow(detail.owner_mid, !followed);
      setFollowed(!followed);
      toast.success(msg);
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    }
  };

  const handleFollowBangumi = async () => {
    if (!bangumiSeason) return;
    try {
      const msg = await api.actionFollowBangumi(
        bangumiSeason.season_id,
        !bgFollowed,
      );
      setBgFollowed(!bgFollowed);
      toast.success(msg);
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    }
  };

  const handleDownload = async (kind: "mp4" | "m4a") => {
    const url = kind === "mp4" ? playInfo?.mp4_url : playInfo?.audio_url;
    if (!url) {
      toast.info(kind === "mp4" ? "当前流暂无直链 MP4" : "当前流暂无独立 M4A 音轨");
      return;
    }
    setDownloading(kind);
    const taskId = `dl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const baseTitle = (
      bangumiSeason?.title ||
      detail?.title ||
      video.title
    ).slice(0, 60);
    toast.info(`已加入下载队列：${baseTitle}（右上角可看实时进度）`);
    try {
      await api.downloadMedia(url, `${baseTitle}_${activeBvid}.${kind}`, {
        taskId,
        title: baseTitle,
        kind,
      });
      toast.success(`下载完成：${baseTitle}.${kind}`, {
        action: {
          label: "打开目录",
          onClick: () => api.openDownloadsFolder(),
        },
      });
    } catch (e) {
      toast.error(String(e));
    } finally {
      setDownloading(null);
    }
  };

  const handleSendDanmaku = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = dmInput.trim();
    if (!activeAid || !activeCid || !text || sendingDm) return;
    setSendingDm(true);
    const chosenColor = DANMAKU_COLORS[dmColorIdx] || DANMAKU_COLORS[0];
    const posMs = Math.max(
      0,
      Math.round((videoRef.current?.currentTime || 0) * 1000),
    );
    try {
      await api.sendDanmaku(
        activeAid,
        activeCid,
        posMs,
        text,
        chosenColor.dec,
        dmMode,
      );
      setDmInput("");
      if (!prefs.danmaku_enabled) onUpdatePrefs({ danmaku_enabled: true });
      setInjectedBullet({
        id: Date.now(),
        item: {
          time: posMs / 1000,
          mode: dmMode,
          font_size: prefs.danmaku_font_size,
          color: chosenColor.hex,
          text,
        },
      });
      toast.success("弹幕已发射");
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    } finally {
      setSendingDm(false);
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAid || !commentInput.trim() || sendingComment) return;
    setSendingComment(true);
    try {
      const posted = await api.postCommentWithRpid(activeAid, commentInput.trim());
      if (posted.rpid > 0) {
        const aidForCheck = activeAid;
        const rpidForCheck = posted.rpid;
        toast.success("评论已发布", {
          description: "可点击右侧按钮验证是否被阿瓦隆系统隐性吞评",
          action: {
            label: "防吞评自检",
            onClick: () => {
              const tid = toast.loading("正在用无 Cookie 游客视角检测可见性…");
              api
                .checkCommentVisibility(aidForCheck, rpidForCheck)
                .then((res) => {
                  if (res.status === "visible") {
                    toast.success("检测通过：全网正常可见！", { id: tid });
                  } else if (res.status === "shadow_hidden") {
                    toast.warning(res.detail, { id: tid });
                  } else {
                    toast.info(res.detail, { id: tid });
                  }
                })
                .catch((err) => toast.error(String(err), { id: tid }));
            },
          },
        });
      } else {
        toast.success("评论已发布");
      }
      setCommentInput("");
      setCommentMode(2);
      loadComments(activeAid, 1, 2, false);
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    } finally {
      setSendingComment(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAid || !replyingTo || !replyText.trim()) return;
    try {
      await api.replyComment(
        activeAid,
        replyingTo.root,
        replyingTo.parent,
        replyText.trim(),
      );
      toast.success("回复已发布");
      const rootId = replyingTo.root;
      setReplyingTo(null);
      setReplyText("");
      const fresh = await api.getCommentReplies(activeAid, rootId, 1);
      setExpandedReplies((prev) => ({ ...prev, [rootId]: fresh }));
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    }
  };

  const handleLikeComment = async (rpid: number) => {
    if (!activeAid) return;
    const isLiked = likedComments.has(rpid);
    try {
      await api.actionLikeComment(activeAid, rpid, !isLiked);
      setLikedComments((prev) => {
        const next = new Set(prev);
        if (isLiked) next.delete(rpid);
        else next.add(rpid);
        return next;
      });
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onRequireLogin();
    }
  };

  const handleExpandSubReplies = async (rpid: number, loadMore = false) => {
    if (!activeAid) return;
    const nextPage = loadMore ? (subRepliesPage[rpid] ?? 1) + 1 : 1;
    try {
      const list = await api.getCommentReplies(activeAid, rpid, nextPage);
      setSubRepliesPage((prev) => ({ ...prev, [rpid]: nextPage }));
      setSubRepliesHasMore((prev) => ({ ...prev, [rpid]: list.length >= 10 }));
      setExpandedReplies((prev) => {
        if (!loadMore) return { ...prev, [rpid]: list };
        const cur = prev[rpid] ?? [];
        const seen = new Set(cur.map((x) => x.rpid));
        return {
          ...prev,
          [rpid]: [...cur, ...list.filter((x) => !seen.has(x.rpid))],
        };
      });
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleGenerateChapters = async () => {
    setAiLoading(true);
    try {
      if (
        prefs.ai_api_base.trim() &&
        prefs.ai_api_key.trim() &&
        subtitles.length > 0
      ) {
        const chapters = await api.generateAiDigest(
          bangumiSeason?.title || detail?.title || video.title,
          subtitles,
        );
        setAiChapters(chapters);
        return;
      }
      const localChapters: AiChapter[] = [];
      if (heatmap.peaks.length > 0) {
        heatmap.peaks.slice(0, 6).forEach((t, idx) => {
          const bin = Math.min(
            heatmap.quotes.length - 1,
            Math.max(
              0,
              Math.floor((t / Math.max(1, duration)) * heatmap.quotes.length),
            ),
          );
          const hot = heatmap.quotes[bin];
          const nearSub = subtitles.find((s) => Math.abs(s.from - t) < 6);
          localChapters.push({
            time: t,
            label: `高能片段 #${idx + 1}${hot ? ` · 「${hot}」` : ""}`,
            summary: nearSub ? nearSub.content : "弹幕密度飙升的高能名场面",
          });
        });
      } else if (subtitles.length > 0) {
        const count = Math.min(
          6,
          Math.max(3, Math.floor(subtitles.length / 18)),
        );
        for (let i = 0; i < count; i++) {
          const cue = subtitles[Math.floor((i * subtitles.length) / count)];
          localChapters.push({
            time: cue.from,
            label: `段落 ${i + 1}`,
            summary: cue.content,
          });
        }
      }
      if (localChapters.length === 0) toast.info("暂无足够弹幕峰值或字幕");
      else {
        setAiChapters(localChapters);
        toast.success("已免费生成高能与字幕章节");
      }
    } catch (err) {
      toast.error(String(err));
    } finally {
      setAiLoading(false);
    }
  };

  const activeSubtitleCue = useMemo(() => {
    if (!prefs.subtitle_on_video || subtitles.length === 0) return null;
    if (prefs.bilingual_subtitle && translatedSubs.length > 0) {
      const foundBi = translatedSubs.find(
        (c) => currentTime >= c.from && currentTime <= c.to,
      );
      if (foundBi) {
        return {
          primary: foundBi.translated,
          secondary:
            foundBi.original.trim() !== foundBi.translated.trim()
              ? foundBi.original
              : "",
        };
      }
    }
    const found = subtitles.find(
      (c) => currentTime >= c.from && currentTime <= c.to,
    );
    return found ? { primary: found.content, secondary: "" } : null;
  }, [
    prefs.subtitle_on_video,
    prefs.bilingual_subtitle,
    subtitles,
    translatedSubs,
    currentTime,
  ]);

  const batchCandidates = useMemo<BatchCacheCandidate[]>(() => {
    if (bangumiSeason && bangumiSeason.episodes.length > 0) {
      return bangumiSeason.episodes.map((ep) => ({
        bvid: ep.bvid || video.bvid,
        cid: ep.cid,
        title: `第${ep.title}话 ${ep.long_title}`.trim(),
        owner: bangumiSeason.title,
        coverUrl: ep.cover || bangumiSeason.cover,
        duration: ep.duration,
        badge: ep.badge,
      }));
    }
    if (detail?.ugc_season && detail.ugc_season.episodes.length > 0) {
      return detail.ugc_season.episodes.map((ep) => ({
        bvid: ep.bvid,
        cid: ep.cid,
        title: ep.title,
        owner: ep.owner_name || detail.owner_name,
        coverUrl: ep.cover || detail.cover,
        duration: ep.duration,
      }));
    }
    if (detail && detail.pages.length > 1) {
      return detail.pages.map((p) => ({
        bvid: detail.bvid,
        cid: p.cid,
        title: `P${p.page} · ${p.title}`,
        owner: detail.owner_name,
        coverUrl: detail.cover,
        duration: p.duration,
      }));
    }
    return [];
  }, [bangumiSeason, detail, video.bvid]);

  const filteredSubtitles = useMemo(() => {
    const q = transcriptQuery.trim().toLowerCase();
    if (!q) return subtitles;
    return subtitles.filter((c) => c.content.toLowerCase().includes(q));
  }, [subtitles, transcriptQuery]);

  const filteredDanmaku = useMemo(() => {
    const q = dmSearch.trim().toLowerCase();
    const list = q
      ? danmaku.filter((d) => d.text.toLowerCase().includes(q))
      : danmaku;
    return list.slice(0, 200);
  }, [danmaku, dmSearch]);

  const previewSprite = useMemo(() => {
    if (!hoverScrub || !videoshot || videoshot.images.length === 0) return null;
    const perSheet = Math.max(1, videoshot.img_x_len * videoshot.img_y_len);
    let frameIdx = 0;
    if (videoshot.index.length > 0) {
      for (let i = 0; i < videoshot.index.length; i++) {
        if (videoshot.index[i] <= hoverScrub.time) frameIdx = i;
        else break;
      }
    } else if (duration > 0) {
      const approxTotal = videoshot.images.length * perSheet;
      frameIdx = Math.min(
        approxTotal - 1,
        Math.floor((hoverScrub.time / duration) * approxTotal),
      );
    }
    const sheetIdx = Math.min(
      videoshot.images.length - 1,
      Math.floor(frameIdx / perSheet),
    );
    const offset = frameIdx % perSheet;
    const col = offset % videoshot.img_x_len;
    const row = Math.floor(offset / videoshot.img_x_len);
    const w = videoshot.img_x_size || 160;
    const h = videoshot.img_y_size || 90;
    return {
      url: videoshot.images[sheetIdx],
      w,
      h,
      bgPos: `${-col * w}px ${-row * h}px`,
      bgSize: `${videoshot.img_x_len * w}px ${videoshot.img_y_len * h}px`,
    };
  }, [hoverScrub, videoshot, duration]);

  const hoverHotQuote = useMemo(() => {
    if (!hoverScrub || heatmap.quotes.length === 0 || duration <= 0) return "";
    const bin = Math.min(
      heatmap.quotes.length - 1,
      Math.max(
        0,
        Math.floor((hoverScrub.time / duration) * heatmap.quotes.length),
      ),
    );
    return heatmap.bins[bin] >= 0.35 ? heatmap.quotes[bin] : "";
  }, [hoverScrub, heatmap, duration]);

  const progressPct =
    duration > 0
      ? Math.min(100, Math.max(0, (currentTime / duration) * 100))
      : 0;
  const currentQualityLabel =
    playInfo?.qualities.find((q) => q.qn === playInfo.current_qn)?.label ||
    "高清";
  const displayTitle = bangumiSeason
    ? `${bangumiSeason.title}${currentBgEp ? ` · 第${currentBgEp.title}话 ${currentBgEp.long_title}` : ""}`
    : detail?.title || video.title;
  const hideCursor =
    isImmersive && !hudVisible && !popover && !favOpen && !draggingScrub;
  const videoFilterClass = `vf-${prefs.video_filter || "normal"}`;
  const aspectClass =
    aspectMode === "cover"
      ? "object-cover"
      : aspectMode === "4:3"
        ? "object-contain scale-x-[0.75]"
        : "object-contain";

  // Reusable Scrubber + Popovers + Control Bar
  const renderPopovers = () => (
    <AnimatePresence>
      {popover === "danmaku" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 5 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.15 }}
          className={`lg-cinema-drawer origin-bottom-right absolute right-12 bottom-[calc(100%+10px)] w-[308px] overflow-y-auto kino-scroll rounded-[18px] p-3.5 space-y-2.5 text-[12px] z-50 ${
            isImmersive ? "max-h-[min(470px,70vh)]" : "max-h-[min(335px,54vh)]"
          }`}
        >
          <div className="flex items-center justify-between font-medium">
            <span>弹幕设置 ({danmaku.length})</span>
            <button
              onClick={() =>
                onUpdatePrefs({ danmaku_enabled: !prefs.danmaku_enabled })
              }
              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold pressable"
              style={{
                background: prefs.danmaku_enabled
                  ? "#ffffff"
                  : "rgba(255,255,255,0.14)",
                color: prefs.danmaku_enabled ? "#0b0d12" : "#ffffff",
              }}
            >
              {prefs.danmaku_enabled ? "已开启" : "已关闭"}
            </button>
          </div>

          {/* Per-Type Danmaku Shield (Scroll / Top / Bottom / Color) */}
          <div className="grid grid-cols-4 gap-1 text-[11px]">
            {(
              [
                ["danmaku_block_scroll", "滚动", prefs.danmaku_block_scroll],
                ["danmaku_block_top", "顶部", prefs.danmaku_block_top],
                ["danmaku_block_bottom", "底部", prefs.danmaku_block_bottom],
                ["danmaku_block_color", "彩色", prefs.danmaku_block_color],
              ] as [keyof UserPreferences, string, boolean][]
            ).map(([key, label, blocked]) => (
              <button
                key={key}
                onClick={() => onUpdatePrefs({ [key]: !blocked })}
                className="h-7 rounded-lg pressable"
                style={{
                  background: blocked
                    ? "rgba(251, 114, 153, 0.28)"
                    : "rgba(255,255,255,0.10)",
                  color: blocked ? "#ff98b6" : "rgba(255,255,255,0.85)",
                  textDecoration: blocked ? "line-through" : "none",
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <button
              onClick={() =>
                onUpdatePrefs({ danmaku_merge: !prefs.danmaku_merge })
              }
              className="h-7.5 px-2.5 rounded-xl flex items-center justify-between pressable"
              style={{
                background: prefs.danmaku_merge
                  ? "rgba(0, 174, 236, 0.24)"
                  : "rgba(255,255,255,0.08)",
                color: prefs.danmaku_merge ? "#6ad4ff" : "rgba(255,255,255,0.7)",
              }}
            >
              <span>重复聚合 ×N</span>
              <span>{prefs.danmaku_merge ? "开" : "关"}</span>
            </button>
            <button
              onClick={() =>
                onUpdatePrefs({
                  danmaku_anti_spoiler: !prefs.danmaku_anti_spoiler,
                })
              }
              className="h-7.5 px-2.5 rounded-xl flex items-center justify-between pressable"
              style={{
                background: prefs.danmaku_anti_spoiler
                  ? "rgba(0, 174, 236, 0.24)"
                  : "rgba(255,255,255,0.08)",
                color: prefs.danmaku_anti_spoiler
                  ? "#6ad4ff"
                  : "rgba(255,255,255,0.7)",
              }}
            >
              <span>防剧透盾</span>
              <span>{prefs.danmaku_anti_spoiler ? "开" : "关"}</span>
            </button>
          </div>

          <button
            onClick={() =>
              onUpdatePrefs({
                danmaku_smart_mask: !(prefs.danmaku_smart_mask !== false),
              })
            }
            className="w-full h-7.5 px-2.5 rounded-xl flex items-center justify-between text-[11px] pressable"
            style={{
              background:
                prefs.danmaku_smart_mask !== false
                  ? "rgba(0, 174, 236, 0.24)"
                  : "rgba(255,255,255,0.08)",
              color:
                prefs.danmaku_smart_mask !== false
                  ? "#6ad4ff"
                  : "rgba(255,255,255,0.7)",
            }}
          >
            <span>智能防挡人像（官方 WebMask）</span>
            <span>{prefs.danmaku_smart_mask !== false ? "开" : "关"}</span>
          </button>

          <label className="block space-y-1">
            <div className="flex justify-between text-white/70 tabular">
              <span>不透明度</span>
              <span>{Math.round(prefs.danmaku_opacity * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.25}
              max={1}
              step={0.05}
              value={prefs.danmaku_opacity}
              onChange={(e) =>
                onUpdatePrefs({ danmaku_opacity: Number(e.target.value) })
              }
              className="kino-slider w-full"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-white/70 tabular">
              <span>字号</span>
              <span>{prefs.danmaku_font_size}px</span>
            </div>
            <input
              type="range"
              min={16}
              max={28}
              step={1}
              value={prefs.danmaku_font_size}
              onChange={(e) =>
                onUpdatePrefs({ danmaku_font_size: Number(e.target.value) })
              }
              className="kino-slider w-full"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-white/70 tabular">
              <span>速度</span>
              <span>{prefs.danmaku_speed.toFixed(1)}×</span>
            </div>
            <input
              type="range"
              min={0.6}
              max={1.6}
              step={0.1}
              value={prefs.danmaku_speed}
              onChange={(e) =>
                onUpdatePrefs({ danmaku_speed: Number(e.target.value) })
              }
              className="kino-slider w-full"
            />
          </label>

          {/* Display Area Selector */}
          <div className="space-y-1">
            <div className="text-white/70">显示区域</div>
            <div className="grid grid-cols-4 gap-1 text-[11px]">
              {(
                [
                  [0.25, "1/4屏"],
                  [0.5, "半屏"],
                  [0.75, "3/4屏"],
                  [1.0, "满屏"],
                ] as [number, string][]
              ).map(([ratio, label]) => {
                const active = Math.abs((prefs.danmaku_area ?? 0.75) - ratio) < 0.05;
                return (
                  <button
                    key={ratio}
                    onClick={() => onUpdatePrefs({ danmaku_area: ratio })}
                    className="h-6.5 rounded-lg pressable"
                    style={{
                      background: active
                        ? "rgba(0, 174, 236, 0.34)"
                        : "rgba(255,255,255,0.09)",
                      color: active ? "#7cdbff" : "rgba(255,255,255,0.8)",
                    }}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Blocked Keywords Manager */}
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <div className="text-white/70">屏蔽关键词</div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const word = dmWordInput.trim();
                if (!word) return;
                const existing = (prefs.danmaku_blocked_words || "")
                  .split(/[,，\n]+/)
                  .map((s) => s.trim())
                  .filter(Boolean);
                if (!existing.includes(word)) {
                  onUpdatePrefs({
                    danmaku_blocked_words: [...existing, word].join(", "),
                  });
                }
                setDmWordInput("");
              }}
              className="flex items-center gap-1.5"
            >
              <input
                value={dmWordInput}
                onChange={(e) => setDmWordInput(e.target.value)}
                placeholder="输入屏蔽词后回车…"
                className="flex-1 h-7 px-2.5 rounded-lg bg-white/10 text-white placeholder:text-white/40 outline-none text-[11.5px] min-w-0"
              />
              <button
                type="submit"
                className="h-7 px-2.5 rounded-lg bg-white/16 hover:bg-white/24 text-[11px] font-medium shrink-0 pressable"
              >
                添加
              </button>
            </form>
            {Boolean((prefs.danmaku_blocked_words || "").trim()) && (
              <div className="flex flex-wrap gap-1 max-h-16 overflow-y-auto kino-scroll">
                {(prefs.danmaku_blocked_words || "")
                  .split(/[,，\n]+/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .map((word) => (
                    <span
                      key={word}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/12 text-[10.5px] text-white/85"
                    >
                      <span>{word}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = (prefs.danmaku_blocked_words || "")
                            .split(/[,，\n]+/)
                            .map((s) => s.trim())
                            .filter((w) => w && w !== word);
                          onUpdatePrefs({
                            danmaku_blocked_words: next.join(", "),
                          });
                        }}
                        className="hover:text-rose-400"
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>

          {/* Historical Danmaku Time Machine */}
          {activeCid > 0 && !offlineBundle && (
            <DanmakuHistoryControl
              cid={activeCid}
              activeDate={dmHistoryDate}
              onLoadedHistory={(items, date) => {
                setDanmaku(items);
                setDmHistoryDate(date);
              }}
              onRestoreLive={() => {
                setDmHistoryDate(null);
                api
                  .getDanmaku(activeCid, duration || video.duration || undefined)
                  .then((list) => {
                    setDanmaku(list);
                    toast.success("已恢复实时弹幕");
                  })
                  .catch(() => {});
              }}
            />
          )}
        </motion.div>
      )}

      {popover === "subtitle" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 5 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.14 }}
          className={`lg-cinema-drawer origin-bottom-right absolute right-14 bottom-[calc(100%+10px)] w-[292px] overflow-y-auto kino-scroll rounded-[18px] p-3.5 space-y-3 text-[12px] z-50 ${
            isImmersive ? "max-h-[min(440px,68vh)]" : "max-h-[min(330px,54vh)]"
          }`}
        >
          <div className="flex items-center justify-between font-medium">
            <span className="flex items-center gap-1.5">
              <Subtitles size={14} style={{ color: "#7cdbff" }} />
              <span>字幕控制（自动记忆开关）</span>
            </span>
            <button
              onClick={() => {
                const next = !prefs.subtitle_on_video;
                onUpdatePrefs({
                  subtitle_on_video: next,
                  ...(next ? {} : { bilingual_subtitle: false }),
                });
                flashOsd(next ? "字幕已开启" : "字幕已关闭");
              }}
              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold pressable"
              style={{
                background: prefs.subtitle_on_video
                  ? "#ffffff"
                  : "rgba(255,255,255,0.16)",
                color: prefs.subtitle_on_video ? "#0b0d12" : "#ffffff",
              }}
            >
              {prefs.subtitle_on_video ? "已开启" : "已关闭"}
            </button>
          </div>

          {/* Subtitle Track Selector (Includes explicit OFF option + all Bilibili CC/AI tracks) */}
          <div className="space-y-1">
            <button
              onClick={() => {
                onUpdatePrefs({
                  subtitle_on_video: false,
                  bilingual_subtitle: false,
                });
                flashOsd("已关闭 B站字幕（下次将保持关闭）");
              }}
              className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-left hover:bg-white/10 pressable"
              style={{
                background: !prefs.subtitle_on_video
                  ? "rgba(251, 114, 153, 0.22)"
                  : "rgba(255,255,255,0.06)",
                color: !prefs.subtitle_on_video ? "#ffb4ca" : "rgba(255,255,255,0.85)",
              }}
            >
              <span>关闭字幕</span>
              {!prefs.subtitle_on_video && <Check size={13} />}
            </button>

            {subtitleTracks.length > 0 ? (
              subtitleTracks.map((tr) => {
                const active =
                  prefs.subtitle_on_video && activeSubtitleTrackId === tr.id;
                return (
                  <button
                    key={tr.id}
                    disabled={loadingSubTrack}
                    onClick={async () => {
                      setLoadingSubTrack(true);
                      try {
                        const cues = await api.fetchSubtitleTrack(tr.url);
                        setSubtitles(cues);
                        setActiveSubtitleTrackId(tr.id);
                        setTranslatedSubs([]);
                        onUpdatePrefs({ subtitle_on_video: true });
                        flashOsd(`字幕：${tr.lan_doc}`);
                      } catch {
                        toast.error("加载该字幕轨失败");
                      } finally {
                        setLoadingSubTrack(false);
                      }
                    }}
                    className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-left hover:bg-white/10 pressable"
                    style={{
                      background: active
                        ? "rgba(0, 174, 236, 0.28)"
                        : "rgba(255,255,255,0.06)",
                      color: active ? "#7cdbff" : "rgba(255,255,255,0.88)",
                    }}
                  >
                    <span className="truncate flex items-center gap-1.5">
                      <span>{tr.lan_doc}</span>
                      {tr.is_ai && (
                        <span className="px-1 py-0.2 rounded bg-white/12 text-[9.5px] text-white/75">
                          AI
                        </span>
                      )}
                    </span>
                    {active && <Check size={13} />}
                  </button>
                );
              })
            ) : subtitles.length > 0 ? (
              <button
                onClick={() => {
                  onUpdatePrefs({ subtitle_on_video: true });
                  flashOsd("已开启当前外挂/离线字幕");
                }}
                className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-left hover:bg-white/10 pressable"
                style={{
                  background: prefs.subtitle_on_video
                    ? "rgba(0, 174, 236, 0.28)"
                    : "rgba(255,255,255,0.06)",
                  color: prefs.subtitle_on_video ? "#7cdbff" : "rgba(255,255,255,0.88)",
                }}
              >
                <span>外挂 / 已载入字幕 ({subtitles.length} 条)</span>
                {prefs.subtitle_on_video && <Check size={13} />}
              </button>
            ) : (
              <div className="px-2 py-1.5 text-[11px] text-white/55">
                该视频暂无 B站 CC / AI 软字幕（支持拖入 .srt / .vtt / .ass 外挂字幕；画面自带硬字幕属于视频画面无法关闭）
              </div>
            )}
          </div>

          {/* Bilingual translation toggle */}
          {subtitles.length > 0 && (
            <button
              onClick={() => {
                const next = !prefs.bilingual_subtitle;
                onUpdatePrefs({
                  bilingual_subtitle: next,
                  subtitle_on_video: next ? true : prefs.subtitle_on_video,
                });
                flashOsd(next ? "双语实时字幕已开启" : "已关闭双语翻译");
              }}
              className="w-full h-8 px-2.5 rounded-xl flex items-center justify-between text-[11.5px] pressable"
              style={{
                background: prefs.bilingual_subtitle
                  ? "rgba(0, 174, 236, 0.26)"
                  : "rgba(255,255,255,0.08)",
                color: prefs.bilingual_subtitle ? "#7cdbff" : "rgba(255,255,255,0.8)",
              }}
            >
              <span className="flex items-center gap-1.5">
                {translatingSubs ? (
                  <Loader2 size={12.5} className="animate-spin" />
                ) : (
                  <Languages size={12.5} />
                )}
                <span>双语实时对照翻译</span>
              </span>
              <span>{prefs.bilingual_subtitle ? "开" : "关"}</span>
            </button>
          )}

          {/* Subtitle Style Sliders */}
          <div className="space-y-2 pt-2 border-t border-white/12">
            <label className="block space-y-1">
              <div className="flex justify-between text-white/75 tabular text-[11px]">
                <span>字幕字号</span>
                <span>{prefs.subtitle_font_size || 18}px</span>
              </div>
              <input
                type="range"
                min={14}
                max={28}
                step={1}
                value={prefs.subtitle_font_size || 18}
                onChange={(e) =>
                  onUpdatePrefs({ subtitle_font_size: Number(e.target.value) })
                }
                className="kino-slider w-full"
              />
            </label>
            <label className="block space-y-1">
              <div className="flex justify-between text-white/75 tabular text-[11px]">
                <span>底部位置</span>
                <span>{prefs.subtitle_bottom_offset || 72}px</span>
              </div>
              <input
                type="range"
                min={20}
                max={160}
                step={4}
                value={prefs.subtitle_bottom_offset || 72}
                onChange={(e) =>
                  onUpdatePrefs({
                    subtitle_bottom_offset: Number(e.target.value),
                  })
                }
                className="kino-slider w-full"
              />
            </label>
          </div>
        </motion.div>
      )}

      {popover === "speed" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 5 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.14 }}
          className="lg-cinema-drawer origin-bottom-right absolute right-24 bottom-[calc(100%+10px)] w-28 rounded-[14px] p-1.5 space-y-0.5 text-[12px] z-50"
        >
          {SPEEDS.map((s) => (
            <button
              key={s}
              onClick={() => {
                setSpeed(s);
                onUpdatePrefs({ default_speed: s });
                setPopover(null);
                flashOsd(`${s}× 倍速`);
              }}
              className="w-full h-8 px-3 rounded-lg flex items-center justify-between pressable hover:bg-white/10 tabular"
            >
              <span>{s}×</span>
              {speed === s && (
                <Check size={13} style={{ color: "#7cdbff" }} />
              )}
            </button>
          ))}
        </motion.div>
      )}

      {popover === "quality" && playInfo && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 5 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.14 }}
          className="lg-cinema-drawer origin-bottom-right absolute right-14 bottom-[calc(100%+10px)] w-48 rounded-[14px] p-1.5 space-y-0.5 text-[12px] z-50"
        >
          {playInfo.qualities.map((q) => (
            <button
              key={q.qn}
              onClick={() => {
                pendingSeekRef.current = videoRef.current?.currentTime || 0;
                userPickedQnRef.current = true;
                setRequestedQn(q.qn);
                onUpdatePrefs({ default_qn: q.qn });
                setPopover(null);
                flashOsd(`切换 ${q.label}`);
              }}
              className="w-full h-8 px-3 rounded-lg flex items-center justify-between pressable hover:bg-white/10"
            >
              <span>{q.label}</span>
              {playInfo.current_qn === q.qn && (
                <Check size={13} style={{ color: "#7cdbff" }} />
              )}
            </button>
          ))}
          <div className="pt-1.5 mt-1 border-t border-white/10 px-1.5 space-y-1">
            <div className="text-[10.5px] text-white/55 flex items-center justify-between">
              <span>编码器偏好</span>
              <span className="font-mono text-[#7cdbff]">{playInfo.codec}</span>
            </div>
            <div className="grid grid-cols-4 gap-1 text-[10.5px]">
              {(
                [
                  ["auto", "自动"],
                  ["h264", "AVC"],
                  ["hevc", "HEVC"],
                  ["av1", "AV1"],
                ] as const
              ).map(([cid, label]) => (
                <button
                  key={cid}
                  onClick={() => {
                    pendingSeekRef.current = videoRef.current?.currentTime || 0;
                    onUpdatePrefs({ preferred_codec: cid });
                    setPopover(null);
                    flashOsd(`偏好编码：${label}`);
                  }}
                  className="h-6 rounded-md pressable"
                  style={{
                    background:
                      (prefs.preferred_codec || "auto") === cid
                        ? "rgba(0, 174, 236, 0.34)"
                        : "rgba(255,255,255,0.10)",
                    color:
                      (prefs.preferred_codec || "auto") === cid
                        ? "#7cdbff"
                        : "rgba(255,255,255,0.8)",
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </motion.div>
      )}

      {popover === "studio" && (
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 5 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 4 }}
          transition={{ duration: 0.15 }}
          className={`lg-cinema-drawer origin-bottom-right absolute right-6 bottom-[calc(100%+10px)] w-[336px] overflow-y-auto kino-scroll rounded-[24px] p-4 space-y-3.5 text-[12px] z-50 ${
            isImmersive ? "max-h-[min(480px,70vh)]" : "max-h-[min(350px,54vh)]"
          }`}
        >
          <PictureAndEqPanel
            prefs={prefs}
            onUpdatePrefs={onUpdatePrefs}
          />
          <div className="h-px bg-white/12" />
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span>响度增益（突破 100% 音量）</span>
              <span className="font-mono text-[#7cdbff]">
                {Math.round((prefs.volume_boost || 1) * 100)}%
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[1, 1.5, 2, 3].map((b) => (
                <button
                  key={b}
                  onClick={() => {
                    onUpdatePrefs({ volume_boost: b });
                    flashOsd(`音量增益 ${Math.round(b * 100)}%`);
                  }}
                  className="h-7 rounded-lg font-mono text-[11px] pressable"
                  style={{
                    background:
                      Math.abs((prefs.volume_boost || 1) - b) < 0.05
                        ? "rgba(0, 174, 236, 0.36)"
                        : "rgba(255,255,255,0.10)",
                    color:
                      Math.abs((prefs.volume_boost || 1) - b) < 0.05
                        ? "#7cdbff"
                        : undefined,
                  }}
                >
                  {Math.round(b * 100)}%
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-white/55">WebAudio 声效</div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["normal", "标准"],
                  ["night", "夜间均衡"],
                  ["voice", "人声清晰"],
                ] as [AudioProfile, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => {
                    onUpdatePrefs({ audio_profile: id });
                    flashOsd(`声效：${label}`);
                  }}
                  className="h-7.5 rounded-lg font-medium pressable"
                  style={{
                    background:
                      prefs.audio_profile === id
                        ? "rgba(0, 174, 236, 0.36)"
                        : "rgba(255,255,255,0.10)",
                    color: prefs.audio_profile === id ? "#7cdbff" : undefined,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[11px] text-white/55">画面变换 · 护眼 · 统计</div>
            <div className="grid grid-cols-3 gap-1">
              <button
                onClick={() => {
                  setMirrorX((m) => !m);
                  flashOsd(!mirrorX ? "已开启水平镜像" : "已恢复正常方向");
                }}
                className="h-7 rounded-lg flex items-center justify-center gap-1 pressable"
                style={{
                  background: mirrorX
                    ? "rgba(0, 174, 236, 0.36)"
                    : "rgba(255,255,255,0.10)",
                  color: mirrorX ? "#7cdbff" : undefined,
                }}
              >
                <FlipHorizontal2 size={12} /> 镜像
              </button>
              <button
                onClick={() => {
                  const next = (rotateDeg + 90) % 360;
                  setRotateDeg(next);
                  flashOsd(next === 0 ? "画面归正" : `旋转 ${next}°`);
                }}
                className="h-7 rounded-lg flex items-center justify-center gap-1 pressable"
                style={{
                  background:
                    rotateDeg !== 0
                      ? "rgba(0, 174, 236, 0.36)"
                      : "rgba(255,255,255,0.10)",
                  color: rotateDeg !== 0 ? "#7cdbff" : undefined,
                }}
              >
                <RotateCw size={12} /> 旋转{rotateDeg ? ` ${rotateDeg}°` : ""}
              </button>
              <button
                onClick={() => setShowStats((s) => !s)}
                className="h-7 rounded-lg flex items-center justify-center gap-1 pressable"
                style={{
                  background: showStats
                    ? "rgba(0, 174, 236, 0.36)"
                    : "rgba(255,255,255,0.10)",
                  color: showStats ? "#7cdbff" : undefined,
                }}
              >
                <Activity size={12} /> 实时信息
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {(
                [
                  ["normal", "标准"],
                  ["vivid", "鲜艳"],
                  ["soft", "护眼"],
                  ["dim", "暗室"],
                ] as [VideoFilter, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => onUpdatePrefs({ video_filter: id })}
                  className="h-7 rounded-lg pressable"
                  style={{
                    background:
                      prefs.video_filter === id
                        ? "rgba(0, 174, 236, 0.36)"
                        : "rgba(255,255,255,0.10)",
                    color: prefs.video_filter === id ? "#7cdbff" : undefined,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-1">
              {(
                [
                  ["contain", "默认适应"],
                  ["cover", "铺满画面"],
                  ["4:3", "经典 4:3"],
                ] as [AspectMode, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setAspectMode(id)}
                  className="h-7 rounded-lg pressable"
                  style={{
                    background:
                      aspectMode === id
                        ? "rgba(0, 174, 236, 0.36)"
                        : "rgba(255,255,255,0.10)",
                    color: aspectMode === id ? "#7cdbff" : undefined,
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Intro / Outro Auto-Skip Controls */}
          <div className="space-y-1.5 pt-1 border-t border-white/10">
            <div className="flex items-center justify-between text-[11px] text-white/60">
              <span>番剧 / 连播跳过片头</span>
              <span className="font-mono">
                {prefs.skip_intro_sec > 0 ? `${prefs.skip_intro_sec}s` : "关闭"}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[0, 45, 90, 120].map((sec) => (
                <button
                  key={`in-${sec}`}
                  onClick={() => {
                    onUpdatePrefs({ skip_intro_sec: sec });
                    flashOsd(sec > 0 ? `自动跳过 ${sec}s 片头` : "已关闭跳过片头");
                  }}
                  className="h-6.5 rounded-lg text-[11px] font-medium pressable"
                  style={{
                    background:
                      prefs.skip_intro_sec === sec
                        ? "#ffffff"
                        : "rgba(255,255,255,0.10)",
                    color:
                      prefs.skip_intro_sec === sec ? "#0b0d12" : "#ffffff",
                  }}
                >
                  {sec === 0 ? "关闭" : `${sec}s`}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-between text-[11px] text-white/60 pt-1">
              <span>番剧 / 连播跳过片尾</span>
              <span className="font-mono">
                {prefs.skip_outro_sec > 0 ? `${prefs.skip_outro_sec}s` : "关闭"}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {[0, 60, 90, 120].map((sec) => (
                <button
                  key={`out-${sec}`}
                  onClick={() => {
                    onUpdatePrefs({ skip_outro_sec: sec });
                    flashOsd(sec > 0 ? `自动跳过 ${sec}s 片尾` : "已关闭跳过片尾");
                  }}
                  className="h-6.5 rounded-lg text-[11px] font-medium pressable"
                  style={{
                    background:
                      prefs.skip_outro_sec === sec
                        ? "#ffffff"
                        : "rgba(255,255,255,0.10)",
                    color:
                      prefs.skip_outro_sec === sec ? "#0b0d12" : "#ffffff",
                  }}
                >
                  {sec === 0 ? "关闭" : `${sec}s`}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
            <button
              onClick={() => {
                captureFrame(true);
                setPopover(null);
              }}
              className="h-8 rounded-lg bg-white/10 hover:bg-white/16 flex items-center justify-center gap-1.5 pressable"
            >
              <Camera size={12.5} /> 电影剧照卡
            </button>
            <button
              onClick={() => {
                const t = videoRef.current?.currentTime || 0;
                if (abLoop.a === null) {
                  setAbLoop({ a: t, b: null });
                  flashOsd(`A 点 ${formatDuration(t)}`);
                } else if (abLoop.b === null && t > abLoop.a + 0.5) {
                  setAbLoop({ a: abLoop.a, b: t });
                  flashOsd("A-B 复读已开启");
                } else {
                  setAbLoop({ a: null, b: null });
                  flashOsd("清除 A-B");
                }
              }}
              className="h-8 rounded-lg bg-white/10 hover:bg-white/16 flex items-center justify-center gap-1.5 pressable"
              style={{ color: abLoop.a !== null ? "#7cdbff" : undefined }}
            >
              <Repeat size={12.5} />
              {abLoop.a === null ? "A-B 复读" : abLoop.b === null ? "设 B 点" : "清 A-B"}
            </button>
            <button
              onClick={() => stepFrame(-1)}
              className="h-7.5 rounded-lg bg-white/10 hover:bg-white/16 flex items-center justify-center gap-1 pressable"
            >
              <StepBack size={12} /> -1帧 (,)
            </button>
            <button
              onClick={() => stepFrame(1)}
              className="h-7.5 rounded-lg bg-white/10 hover:bg-white/16 flex items-center justify-center gap-1 pressable"
            >
              <StepForward size={12} /> +1帧 (.)
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );

  const renderScrubber = () => (
    <div className="flex items-center gap-3">
      <span className="text-[11px] font-mono tabular text-white/80 w-10 text-right">
        {formatDuration(currentTime)}
      </span>
      <div
        ref={scrubberRef}
        onPointerDown={handleScrubDown}
        onPointerMove={handleScrubMove}
        onPointerUp={handleScrubUp}
        onPointerCancel={handleScrubUp}
        onPointerLeave={() => {
          if (!draggingScrub) setHoverScrub(null);
        }}
        className="group/scrub relative flex-1 pt-3.5 pb-2 cursor-pointer touch-none"
      >
        {heatmap.pathD && (
          <svg
            viewBox="0 0 100 22"
            preserveAspectRatio="none"
            className="pointer-events-none absolute left-0 right-0 bottom-[10px] h-[18px] w-full opacity-50 group-hover/scrub:opacity-90 transition-opacity"
          >
            <defs>
              <linearGradient id="kino-heat" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#00aeec" stopOpacity="0.62" />
                <stop offset="100%" stopColor="#00aeec" stopOpacity="0.03" />
              </linearGradient>
            </defs>
            <path d={heatmap.pathD} fill="url(#kino-heat)" />
            <path
              d={heatmap.strokeD}
              fill="none"
              stroke="rgba(104, 214, 255, 0.78)"
              strokeWidth="0.65"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}

        {hoverScrub && (
          <div
            className="pointer-events-none absolute bottom-[calc(100%+4px)] -translate-x-1/2 z-40 flex flex-col items-center gap-1"
            style={{
              left: `${Math.min(88, Math.max(12, hoverScrub.pct))}%`,
            }}
          >
            {previewSprite && (
              <div
                className="rounded-[8px] overflow-hidden shadow-2xl ring-1 ring-white/25 bg-black"
                style={{
                  width: `${previewSprite.w}px`,
                  height: `${previewSprite.h}px`,
                  backgroundImage: `url(${previewSprite.url})`,
                  backgroundPosition: previewSprite.bgPos,
                  backgroundSize: previewSprite.bgSize,
                  backgroundRepeat: "no-repeat",
                }}
              />
            )}
            <div className="flex items-center gap-1.5">
              <span className="lg-cinema px-2.5 py-0.5 rounded-full text-[11px] font-mono tabular">
                {formatDuration(hoverScrub.time)}
              </span>
              {(() => {
                const hit = sponsors.find(
                  (s) => hoverScrub.time >= s.start && hoverScrub.time <= s.end,
                );
                if (!hit) return null;
                const m = getSponsorMeta(hit.category);
                return (
                  <span
                    className="lg-cinema px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold flex items-center gap-1"
                    style={{ color: m.color }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full inline-block"
                      style={{ background: m.color }}
                    />
                    {m.label}
                  </span>
                );
              })()}
              {hoverHotQuote && (
                <span className="lg-cinema px-2.5 py-0.5 rounded-full text-[10.5px] max-w-[160px] truncate text-[#7cdbff]">
                  {hoverHotQuote}
                </span>
              )}
            </div>
          </div>
        )}

        <div
          className={`relative rounded-full bg-white/25 overflow-visible transition-[height] duration-150 ${
            draggingScrub ? "h-[6px]" : "h-[4px] group-hover/scrub:h-[6px]"
          }`}
        >
          {duration > 0 &&
            sponsors.map((seg, i) => {
              const meta = getSponsorMeta(seg.category);
              return (
                <div
                  key={i}
                  title={`${meta.label} (${formatDuration(seg.start)}–${formatDuration(seg.end)})`}
                  className="absolute top-0 bottom-0 rounded-full"
                  style={{
                    left: `${(seg.start / duration) * 100}%`,
                    width: `${Math.max(1, ((seg.end - seg.start) / duration) * 100)}%`,
                    background: meta.color,
                    opacity: 0.92,
                  }}
                />
              );
            })}
          {duration > 0 && abLoop.a !== null && (
            <div
              className="absolute -top-0.5 -bottom-0.5 rounded-full bg-emerald-400/80"
              style={{
                left: `${(abLoop.a / duration) * 100}%`,
                width:
                  abLoop.b !== null
                    ? `${Math.max(0.8, ((abLoop.b - abLoop.a) / duration) * 100)}%`
                    : "3px",
              }}
            />
          )}
          <div
            className="h-full rounded-full relative"
            style={{ width: `${progressPct}%`, background: "#ffffff" }}
          >
            <span
              className={`absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 rounded-full bg-white shadow ${
                draggingScrub
                  ? "w-3.5 h-3.5"
                  : "w-[3.5px] h-3 group-hover/scrub:w-3 group-hover/scrub:h-3"
              }`}
            />
          </div>
        </div>
      </div>
      <span className="text-[11px] font-mono tabular text-white/65 w-10">
        {formatDuration(duration)}
      </span>
    </div>
  );

  // Video Stage + Overlay (Supports External Subtitle Drag&Drop + Mirror/Rotate + Stats + Interactive Danmaku!)
  const videoStage = (
    <div
      onMouseMove={revealHud}
      onMouseDown={revealHud}
      onDragOver={(e) => e.preventDefault()}
      onDrop={async (e) => {
        e.preventDefault();
        const file = e.dataTransfer?.files?.[0];
        if (!file) return;
        if (/\.(srt|vtt|ass|ssa)$/i.test(file.name)) {
          const text = await file.text();
          const parsed = parseExternalSubtitles(file.name, text);
          if (parsed.length > 0) {
            setSubtitles(parsed);
            setTranslatedSubs([]);
            setActiveSubtitleTrackId("");
            onUpdatePrefs({ subtitle_on_video: true });
            toast.success(`已挂载外挂字幕「${file.name}」(${parsed.length} 条)`);
          } else {
            toast.error("未能解析该字幕文件");
          }
        }
      }}
      className={
        isImmersive
          ? `fixed inset-0 z-50 bg-black overflow-hidden select-none ${hideCursor ? "cursor-none" : ""}`
          : "relative aspect-video w-full rounded-[24px] overflow-hidden bg-black select-none"
      }
    >
      {/* Dynamic Real-Time GPU Sharpening SVG Filter */}
      {(prefs.video_sharpen ?? 0) > 0.02 && (() => {
        const s = Math.max(0, Math.min(1, prefs.video_sharpen ?? 0)) * 0.9;
        const center = (1 + 4 * s).toFixed(3);
        const edge = (-s).toFixed(3);
        return (
          <svg className="absolute w-0 h-0 pointer-events-none" aria-hidden="true">
            <defs>
              <filter id="kino-sharpen">
                <feConvolveMatrix
                  order="3"
                  preserveAlpha="true"
                  kernelMatrix={`0 ${edge} 0 ${edge} ${center} ${edge} 0 ${edge} 0`}
                />
              </filter>
            </defs>
          </svg>
        );
      })()}

      {offlineBundle?.audio_url && (
        <audio ref={offlineAudioRef} src={offlineBundle.audio_url} className="hidden" />
      )}

      {offlineBundle && (
        <span className="absolute top-3 right-3 z-25 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/80 text-white backdrop-blur-md pointer-events-none">
          ● 离线片库播放中
        </span>
      )}

      <video
        ref={videoRef}
        crossOrigin="anonymous"
        onClick={handleVideoClick}
        onDoubleClick={handleVideoDoubleClick}
        onPlay={() => {
          dspRef.current?.resume();
          setPlaying(true);
          setAutoNextCountdown(null);
        }}
        onPlaying={() => {
          if (stallTimerRef.current) {
            window.clearTimeout(stallTimerRef.current);
            stallTimerRef.current = null;
          }
        }}
        onWaiting={() => {
          if (
            offlineBundle ||
            prefs.auto_cdn_failover === false ||
            cdnOffset >= 3 ||
            stallTimerRef.current
          ) {
            return;
          }
          stallTimerRef.current = window.setTimeout(() => {
            stallTimerRef.current = null;
            const el = videoRef.current;
            if (!el || el.paused || el.readyState >= 3) return;
            pendingSeekRef.current = el.currentTime || 0;
            setCdnOffset((prev) => prev + 1);
            toast.info("⚡ 当前节点缓冲超时，已自动无感切换高速 CDN");
          }, 4800);
        }}
        onPause={() => {
          setPlaying(false);
          if (stallTimerRef.current) {
            window.clearTimeout(stallTimerRef.current);
            stallTimerRef.current = null;
          }
        }}
        onEnded={() => {
          if (!effectiveSingleLoop && prefs.auto_play_next !== false) {
            const next = getNextEpisodeCandidate(false);
            if (next) {
              setAutoNextCountdown({ sec: 5, title: next.title, run: next.run });
            }
          }
        }}
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={() => {
          if (videoRef.current?.duration) setDuration(videoRef.current.duration);
          setLoadingStream(false);
        }}
        style={{
          transform: `${mirrorX ? "scaleX(-1) " : ""}${rotateDeg ? `rotate(${rotateDeg}deg)` : ""}`.trim() || undefined,
          filter: (() => {
            const parts: string[] = [];
            if ((prefs.video_sharpen ?? 0) > 0.02) parts.push("url(#kino-sharpen)");
            if (Math.abs((prefs.video_brightness ?? 1) - 1) > 0.01)
              parts.push(`brightness(${prefs.video_brightness})`);
            if (Math.abs((prefs.video_contrast ?? 1) - 1) > 0.01)
              parts.push(`contrast(${prefs.video_contrast})`);
            if (Math.abs((prefs.video_saturate ?? 1) - 1) > 0.01)
              parts.push(`saturate(${prefs.video_saturate})`);
            return parts.length > 0 ? parts.join(" ") : undefined;
          })(),
        }}
        className={`w-full h-full bg-black transition-transform duration-200 ${aspectClass} ${videoFilterClass} ${
          hideCursor ? "cursor-none" : "cursor-pointer"
        }`}
        playsInline
      />

      {/* 120Hz Interactive Smart Danmaku Canvas (Official WebMask Face-Avoidance + Hover Pause!) */}
      <DanmakuCanvas
        videoRef={videoRef}
        bvid={activeBvid}
        cid={activeCid}
        smartMask={!offlineBundle && prefs.danmaku_smart_mask !== false}
        items={danmaku}
        injected={injectedBullet}
        enabled={prefs.danmaku_enabled}
        opacity={prefs.danmaku_opacity}
        fontSize={prefs.danmaku_font_size}
        speed={prefs.danmaku_speed}
        mergeDuplicates={prefs.danmaku_merge}
        antiSpoiler={prefs.danmaku_anti_spoiler}
        blockedWords={prefs.danmaku_blocked_words}
        blockTop={prefs.danmaku_block_top}
        blockBottom={prefs.danmaku_block_bottom}
        blockScroll={prefs.danmaku_block_scroll}
        blockColor={prefs.danmaku_block_color}
        areaRatio={prefs.danmaku_area ?? 0.75}
        onCopyBullet={(text) => {
          navigator.clipboard?.writeText(text).then(() => toast.success(`已复制弹幕：${text}`));
        }}
        onBlockBullet={(text) => {
          const existing = (prefs.danmaku_blocked_words || "")
            .split(/[,，\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);
          if (!existing.includes(text)) {
            onUpdatePrefs({
              danmaku_blocked_words: [...existing, text].join(", "),
            });
          }
          toast.success(`已添加弹幕屏蔽词「${text.slice(0, 18)}」`);
        }}
      />

      {/* Stats for Nerds Translucent Glass Telemetry Overlay */}
      {showStats && !minimized && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="lg-cinema-drawer absolute top-3 left-3 z-35 rounded-[14px] px-3.5 py-2.5 text-[11px] font-mono text-white/90 space-y-1 min-w-[230px]"
        >
          <div className="flex items-center justify-between gap-4 border-b border-white/10 pb-1">
            <span className="font-semibold text-[#7cdbff]">Stats for Nerds</span>
            <button onClick={() => setShowStats(false)} className="hover:text-white">×</button>
          </div>
          <div>分辨率: {videoRef.current?.videoWidth || 0}×{videoRef.current?.videoHeight || 0} ({currentQualityLabel})</div>
          <div>编码器: {playInfo?.codec || "MP4"} · 倍速 {speed}×</div>
          <div>响度增益: {Math.round((prefs.volume_boost || 1) * 100)}% ({prefs.audio_profile})</div>
          <div className="truncate max-w-[260px]">
            CDN 节点: {playInfo?.cdn_host || "默认直连"} {prefs.block_pcdn ? "(防PCDN)" : ""}
          </div>
          <div>弹幕池: {danmaku.length} 条 · 字幕: {subtitles.length} 条</div>
        </div>
      )}

      {/* Independent Floating SponsorBlock Undo Capsule (Always visible even when HUD is auto-hidden!) */}
      {sponsorUndoBanner && !minimized && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="lg-cinema absolute left-4 z-40 h-9.5 pl-3.5 pr-1.5 rounded-full flex items-center gap-2 text-[12px] text-white shadow-2xl transition-[bottom] duration-200"
          style={{
            bottom:
              hudVisible || !playing || popover || draggingScrub
                ? isImmersive
                  ? "118px"
                  : "102px"
                : "22px",
          }}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{ background: sponsorUndoBanner.color }}
          />
          <span>
            空降跳过 <strong>{sponsorUndoBanner.label}</strong>（省{" "}
            {sponsorUndoBanner.savedSec}s）
          </span>
          <button
            type="button"
            onClick={() => {
              if (videoRef.current) {
                videoRef.current.currentTime = sponsorUndoBanner.originTime;
                latestTimeRef.current = sponsorUndoBanner.originTime;
              }
              api.revertSponsorSaved(sponsorUndoBanner.savedSec).catch(() => {});
              setSponsorUndoBanner(null);
            }}
            className="h-6.5 px-2.5 rounded-full text-[11px] font-semibold pressable bg-white/18 hover:bg-white/28"
          >
            撤回
          </button>
        </div>
      )}

      {/* 5-Second Cancelable Auto-Play Next Glass Overlay */}
      {autoNextCountdown && !minimized && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute inset-0 z-35 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4"
        >
          <div className="lg-cinema-drawer max-w-sm w-full rounded-[20px] p-5 text-center space-y-3">
            <div className="text-[12px] text-white/70 tabular">
              {autoNextCountdown.sec} 秒后自动连播
            </div>
            <div className="text-[14.5px] font-semibold line-clamp-2 text-white">
              {autoNextCountdown.title}
            </div>
            <div className="flex items-center justify-center gap-2.5 pt-1">
              <button
                onClick={() => {
                  const run = autoNextCountdown.run;
                  setAutoNextCountdown(null);
                  run();
                }}
                className="h-8.5 px-4 rounded-full bg-white text-black text-[12.5px] font-semibold pressable"
              >
                立即播放
              </button>
              <button
                onClick={() => setAutoNextCountdown(null)}
                className="h-8.5 px-4 rounded-full bg-white/16 hover:bg-white/24 text-white text-[12.5px] font-medium pressable"
              >
                取消连播
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real On-Video CC / AI / Bilingual Subtitle Overlay */}
      {activeSubtitleCue && (
        <div
          className="pointer-events-none absolute inset-x-8 z-20 flex justify-center transition-[bottom] duration-200"
          style={{
            bottom: `${
              isImmersive
                ? Math.max(
                    prefs.subtitle_bottom_offset || 72,
                    hudVisible ? 116 : 36,
                  )
                : Math.min(prefs.subtitle_bottom_offset || 72, 120)
            }px`,
          }}
        >
          <div
            className="px-4 py-1.5 rounded-[14px] text-center text-white leading-snug max-w-[86%] shadow-lg backdrop-blur-md space-y-0.5"
            style={{
              background: "rgba(10, 12, 18, 0.72)",
              border: "1px solid rgba(255, 255, 255, 0.14)",
              textShadow: "0 1px 4px rgba(0,0,0,0.85)",
            }}
          >
            <div
              className="font-semibold"
              style={{
                fontSize: `${
                  isImmersive
                    ? (prefs.subtitle_font_size || 18) + 2
                    : Math.max(13, (prefs.subtitle_font_size || 18) - 2)
                }px`,
              }}
            >
              {activeSubtitleCue.primary}
            </div>
            {activeSubtitleCue.secondary && (
              <div
                className="text-white/78 font-normal"
                style={{
                  fontSize: `${Math.max(
                    11,
                    (prefs.subtitle_font_size || 18) - (isImmersive ? 3 : 5),
                  )}px`,
                }}
              >
                {activeSubtitleCue.secondary}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Historical Danmaku Active Badge */}
      {dmHistoryDate && !minimized && (
        <div className="pointer-events-none absolute top-3 right-3 z-25">
          <span className="lg-cinema px-2.5 py-1 rounded-full text-[11px] font-mono text-[#7cdbff]">
            时光机弹幕 · {dmHistoryDate}
          </span>
        </div>
      )}

      {/* Temporary 3.0x Hold Fast-Forward Liquid Glass Pulse Pill */}
      {tempBoost && (
        <div className="pointer-events-none absolute top-5 left-1/2 -translate-x-1/2 z-40">
          <div className="lg-cinema px-4 py-1.5 rounded-full flex items-center gap-1.5 text-[12.5px] font-semibold animate-pulse">
            <FastForward size={14} style={{ color: "#7cdbff" }} />
            <span>3.0× 倍速快进中</span>
          </div>
        </div>
      )}

      {loadingStream && !streamError && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
          <div className="lg-cinema px-4 py-2 rounded-full flex items-center gap-2 text-[12.5px]">
            <Loader2 size={14} className="animate-spin" />
            <span>正在连接 Rust 媒体流…</span>
          </div>
        </div>
      )}

      {streamError && (
        <div className="absolute inset-0 z-20 flex items-center justify-center p-6">
          <div className="lg-cinema-drawer max-w-sm rounded-[18px] p-5 text-center space-y-3">
            <ShieldAlert size={20} className="mx-auto text-amber-400" />
            <div className="text-[13px]">{streamError}</div>
            <button
              onClick={() => {
                pendingSeekRef.current = videoRef.current?.currentTime || 0;
                setRequestedQn(64);
              }}
              className="h-8 px-4 rounded-full bg-white text-black text-[12px] font-semibold pressable"
            >
              切 720P 重试
            </button>
          </div>
        </div>
      )}

      {osdText && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
          <div className="lg-cinema px-4 py-2 rounded-full text-[13px] font-semibold">
            {osdText}
          </div>
        </div>
      )}

      {/* Fullscreen / Immersive Floating Top Header + Floating Liquid Glass OSC */}
      {isImmersive && (
        <>
          <div
            data-tauri-drag-region={!isFullscreen ? "" : undefined}
            className={`absolute top-0 inset-x-0 z-30 px-4 pt-3.5 pb-10 flex items-center justify-between gap-4 transition-opacity duration-200 ${
              hudVisible ? "opacity-100" : "opacity-0 pointer-events-none"
            }`}
            style={{
              background:
                "linear-gradient(to bottom, rgba(0,0,0,0.58) 0%, transparent 100%)",
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => {
                  if (isFullscreen) toggleFullscreen();
                  else if (theaterFull) setTheaterFull(false);
                  else if (isPip) togglePip();
                }}
                className="lg-cinema w-9 h-9 rounded-full flex items-center justify-center pressable shrink-0"
              >
                <ChevronLeft size={19} className="relative z-10" />
              </button>
              <div className="min-w-0 text-white">
                <div className="text-[14px] font-semibold truncate max-w-[56vw]">
                  {displayTitle}
                </div>
                <div className="text-[11px] text-white/70 tabular">
                  {currentQualityLabel}
                  {playInfo?.codec ? ` · ${playInfo.codec}` : ""}
                </div>
              </div>
            </div>

            {!isFullscreen && (
              <div className="flex items-center gap-1 text-white">
                <button
                  onClick={togglePip}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15"
                >
                  {isPip ? <PinOff size={15} /> : <Pin size={15} />}
                </button>
                <button
                  onClick={() => appWindow.minimize()}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15"
                >
                  <Minus size={14} />
                </button>
                <button
                  onClick={() => appWindow.toggleMaximize()}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/15"
                >
                  <Square size={10} />
                </button>
                <button
                  onClick={() => appWindow.close()}
                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-rose-500"
                >
                  <X size={14} />
                </button>
              </div>
            )}
          </div>

          <div
            className={`absolute bottom-5 inset-x-0 z-30 flex justify-center px-4 transition-all duration-200 ${
              hudVisible || draggingScrub
                ? "opacity-100 translate-y-0"
                : "opacity-0 translate-y-3 pointer-events-none"
            }`}
          >
            <div className="relative w-full max-w-[720px]">
              {renderPopovers()}
              <div className="lg-cinema w-full rounded-[20px] px-4 py-3">
                <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => {
                      const next = !muted;
                      setMuted(next);
                      persistVolumeState(volume, next);
                    }}
                    className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/12"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX size={16} />
                    ) : (
                      <Volume2 size={16} />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const nv = Number(e.target.value);
                      setMuted(false);
                      setVolume(nv);
                      persistVolumeState(nv, false);
                    }}
                    className="kino-slider w-20"
                  />
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => seekBy(-10)}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    <RotateCcw size={16} />
                  </button>
                  <button
                    onClick={togglePlay}
                    className="w-9.5 h-9.5 rounded-full flex items-center justify-center hover:bg-white/16"
                  >
                    {playing ? (
                      <Pause size={20} fill="white" strokeWidth={0} />
                    ) : (
                      <Play
                        size={20}
                        fill="white"
                        strokeWidth={0}
                        className="translate-x-[1px]"
                      />
                    )}
                  </button>
                  <button
                    onClick={() => seekBy(10)}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    <RotateCw size={16} />
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  {!isPip && heatmap.peaks.length > 0 && (
                    <button
                      onClick={jumpToNextPeak}
                      title="跳高能 (K)"
                      className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                      style={{ color: "#6ad4ff" }}
                    >
                      <Flame size={15} />
                    </button>
                  )}
                  <button
                    onClick={() =>
                      setPopover((p) => (p === "danmaku" ? null : "danmaku"))
                    }
                    title="弹幕设置"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    <MessageSquareText size={15} />
                  </button>
                  <button
                    onClick={() =>
                      setPopover((p) => (p === "subtitle" ? null : "subtitle"))
                    }
                    title="字幕开关与语言切换"
                    className="h-7 px-2 rounded-full flex items-center gap-1 text-[11px] font-medium hover:bg-white/14"
                    style={{
                      color: prefs.subtitle_on_video
                        ? "#7cdbff"
                        : "rgba(255,255,255,0.72)",
                    }}
                  >
                    <Subtitles size={14} />
                    {!isPip && (
                      <span>{prefs.subtitle_on_video ? "字幕开" : "字幕"}</span>
                    )}
                  </button>
                  <button
                    onClick={() =>
                      setPopover((p) => (p === "speed" ? null : "speed"))
                    }
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    <Gauge size={15} />
                  </button>
                  <button
                    onClick={() =>
                      setPopover((p) => (p === "quality" ? null : "quality"))
                    }
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    <SlidersHorizontal size={15} />
                  </button>
                  {!isPip && (
                    <button
                      onClick={() =>
                        setPopover((p) => (p === "studio" ? null : "studio"))
                      }
                      className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                    >
                      <Wand2 size={15} />
                    </button>
                  )}
                  <button
                    onClick={toggleFullscreen}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/14"
                  >
                    {isFullscreen ? (
                      <Minimize2 size={15} />
                    ) : (
                      <Maximize2 size={15} />
                    )}
                  </button>
                </div>
                </div>
                <div className="relative z-10 mt-1">{renderScrubber()}</div>
              </div>
            </div>
          </div>
        </>
      )}

      {/* 70/30 Theater Mode: Floating Smoked Liquid Glass Control Bar on Hover (Hidden in Mini PiP) */}
      {!isImmersive && !minimized && (
        <div
          onClick={(e) => e.stopPropagation()}
          className={`absolute inset-x-3 bottom-3 z-30 transition-all duration-200 ${
            hudVisible || !playing || popover || draggingScrub
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-1.5 pointer-events-none"
          }`}
        >
          {renderPopovers()}
          <div className="lg-cinema rounded-[18px] px-3.5 pt-1.5 pb-2.5 text-white">
            <div className="relative z-10">{renderScrubber()}</div>
            <div className="relative z-10 mt-1 flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1">
                <button
                  onClick={togglePlay}
                  title="播放/暂停 (Space)"
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  {playing ? (
                    <Pause size={16} fill="white" strokeWidth={0} />
                  ) : (
                    <Play
                      size={16}
                      fill="white"
                      strokeWidth={0}
                      className="translate-x-[1px]"
                    />
                  )}
                </button>
                <button
                  onClick={() => playNextEpisode(true)}
                  title="下一集 / 下一P / 播单下一首"
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <SkipForward size={14.5} />
                </button>
                <button
                  onClick={() => {
                    const next = !muted;
                    setMuted(next);
                    persistVolumeState(volume, next);
                  }}
                  title="静音 (M)"
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  {muted || volume === 0 ? (
                    <VolumeX size={15} />
                  ) : (
                    <Volume2 size={15} />
                  )}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={muted ? 0 : volume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVolume(v);
                    const nextMuted = v <= 0;
                    if (v > 0) setMuted(false);
                    persistVolumeState(v, nextMuted);
                  }}
                  className="kino-slider w-16 hidden sm:block"
                />
              </div>

              <div className="flex items-center gap-0.5 text-[12px]">
                {heatmap.peaks.length > 0 && (
                  <button
                    onClick={jumpToNextPeak}
                    title="跳至下一个高能峰 (K)"
                    className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                    style={{ color: "#6ad4ff" }}
                  >
                    <Flame size={14.5} />
                  </button>
                )}
                <button
                  onClick={() =>
                    setPopover((p) => (p === "subtitle" ? null : "subtitle"))
                  }
                  title="字幕控制（开关 / 切换字幕轨 / 双语对照 / 字号）"
                  className="h-7 px-2 rounded-full flex items-center gap-1 hover:bg-white/15 text-[11.5px] font-medium pressable"
                  style={{
                    color: prefs.subtitle_on_video
                      ? "#7cdbff"
                      : "rgba(255,255,255,0.68)",
                  }}
                >
                  <Subtitles size={14} />
                  <span>{prefs.subtitle_on_video ? "字幕开" : "字幕"}</span>
                </button>
                <button
                  onClick={() => {
                    const next = !singleLoop;
                    setSingleLoop(next);
                    flashOsd(next ? "单曲循环开启" : "关闭循环");
                  }}
                  title="单曲循环"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  style={{ color: effectiveSingleLoop ? "#7cdbff" : undefined }}
                >
                  <Repeat1 size={14.5} />
                </button>
                <button
                  onClick={() =>
                    setPopover((p) => (p === "quality" ? null : "quality"))
                  }
                  className="h-7 px-2.5 rounded-full hover:bg-white/15 text-[11.5px] font-medium pressable"
                >
                  {currentQualityLabel}
                </button>
                <button
                  onClick={() =>
                    setPopover((p) => (p === "speed" ? null : "speed"))
                  }
                  className="h-7 px-2 rounded-full hover:bg-white/15 text-[11.5px] font-mono tabular pressable"
                  style={{ color: speed !== 1 ? "#7cdbff" : undefined }}
                >
                  {speed}×
                </button>
                <button
                  onClick={() =>
                    setPopover((p) => (p === "studio" ? null : "studio"))
                  }
                  title="声效 DSP · 护眼滤镜 · 比例 · A-B 复读 · 逐帧"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <Wand2 size={14} />
                </button>
                <button
                  onClick={() => captureFrame(false)}
                  title="净帧截图到剪贴板 (S)"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <Camera size={14} />
                </button>
                <button
                  onClick={() => setTheaterFull(true)}
                  title="无边宽屏影院 (W)"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <Expand size={14} />
                </button>
                {onToggleMinimize && (
                  <button
                    onClick={onToggleMinimize}
                    title="缩为应用内小窗（边逛首页/动态边看）"
                    className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    <PictureInPicture2 size={14} />
                  </button>
                )}
                <button
                  onClick={togglePip}
                  title="桌面置顶迷你窗"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <Pin size={14} />
                </button>
                <button
                  onClick={toggleFullscreen}
                  title="全屏播放 (F)"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                >
                  <Maximize2 size={14} />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP DRAGGABLE, RESIZABLE & TRANSLUCENT BOSS/SLACKER MINI FLOATING OVERLAY */}
      {minimized && (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => {
            if ((e.target as HTMLElement).closest("button,input")) return;
            const host = e.currentTarget.closest("[data-mini-host]") as HTMLElement | null;
            if (!host) return;
            const rect = host.getBoundingClientRect();
            miniDragRef.current = {
              active: true,
              dx: e.clientX - rect.left,
              dy: e.clientY - rect.top,
            };
            const onMove = (ev: MouseEvent) => {
              if (!miniDragRef.current.active) return;
              const nx = Math.max(8, Math.min(window.innerWidth - miniWidth - 8, ev.clientX - miniDragRef.current.dx));
              const ny = Math.max(8, Math.min(window.innerHeight - 160, ev.clientY - miniDragRef.current.dy));
              setMiniPos({ x: nx, y: ny });
            };
            const onUp = () => {
              miniDragRef.current.active = false;
              window.removeEventListener("mousemove", onMove);
              window.removeEventListener("mouseup", onUp);
            };
            window.addEventListener("mousemove", onMove);
            window.addEventListener("mouseup", onUp);
          }}
          className="absolute inset-0 z-30 flex flex-col justify-between p-2.5 bg-gradient-to-b from-black/72 via-transparent to-black/78 opacity-0 hover:opacity-100 transition-opacity duration-150 text-white cursor-move"
        >
          <div className="flex items-center justify-between gap-1.5">
            <span className="text-[11px] font-semibold truncate drop-shadow">
              拖拽移动 · {displayTitle}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() =>
                  setMiniWidth((w) => (w <= 300 ? 380 : w <= 400 ? 480 : 280))
                }
                title="切换小窗尺寸（小 / 中 / 大）"
                className="h-6.5 px-2 rounded-full bg-black/55 hover:bg-white/25 text-[10px] font-mono pressable"
              >
                {miniWidth <= 300 ? "S" : miniWidth <= 400 ? "M" : "L"}
              </button>
              <button
                onClick={() =>
                  setMiniOpacity((o) => (o > 0.8 ? 0.55 : o > 0.45 ? 0.35 : 1))
                }
                title="摸鱼半透明调节"
                className="h-6.5 px-2 rounded-full bg-black/55 hover:bg-white/25 text-[10px] font-mono pressable"
              >
                {Math.round(miniOpacity * 100)}%
              </button>
              {onToggleMinimize && (
                <button
                  onClick={onToggleMinimize}
                  title="回到影院播放页"
                  className="w-6.5 h-6.5 rounded-full bg-black/55 hover:bg-white/25 flex items-center justify-center pressable"
                >
                  <Maximize2 size={12.5} />
                </button>
              )}
              <button
                onClick={onClose}
                title="关闭视频"
                className="w-6.5 h-6.5 rounded-full bg-black/55 hover:bg-rose-500 flex items-center justify-center pressable"
              >
                <X size={12.5} />
              </button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                onClick={togglePlay}
                className="w-8 h-8 rounded-full bg-black/55 hover:bg-white/25 flex items-center justify-center pressable"
              >
                {playing ? (
                  <Pause size={14} fill="white" strokeWidth={0} />
                ) : (
                  <Play size={14} fill="white" strokeWidth={0} className="translate-x-[1px]" />
                )}
              </button>
              <button
                onClick={() => setMuted((m) => !m)}
                className="w-7.5 h-7.5 rounded-full bg-black/55 hover:bg-white/25 flex items-center justify-center pressable"
              >
                {muted || volume === 0 ? <VolumeX size={13.5} /> : <Volume2 size={13.5} />}
              </button>
            </div>
            <span className="text-[10.5px] font-mono tabular text-white/85">
              {formatDuration(currentTime)} / {formatDuration(duration)}
            </span>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div
      ref={playerScrollRef}
      data-mini-host={minimized ? "true" : undefined}
      className={
        isImmersive
          ? "fixed inset-0 z-50 overflow-hidden bg-black"
          : minimized
            ? "fixed z-40 rounded-[16px] overflow-hidden shadow-2xl ring-1 ring-white/25 transition-opacity"
            : "fixed top-[68px] inset-x-0 bottom-0 z-20 overflow-y-auto kino-scroll transition-colors duration-300"
      }
      style={
        minimized
          ? {
              width: `${miniWidth}px`,
              opacity: miniOpacity,
              background: "#000000",
              ...(miniPos
                ? { left: `${miniPos.x}px`, top: `${miniPos.y}px` }
                : { right: "20px", bottom: "72px" }),
            }
          : {
              background: isImmersive ? "#000000" : "transparent",
            }
      }
    >
      {/* True Cinema Lights-Off Dim Curtain (Click anywhere outside video to turn lights back on — works cleanly in Light & Dark modes!) */}
      {lightsOff && !isImmersive && !minimized && (
        <div
          onClick={() => setLightsOff(false)}
          title="点击空白处开灯 (L / Esc)"
          className="fixed inset-0 z-25 bg-black/84 backdrop-blur-[4px] transition-opacity duration-300 cursor-pointer"
        />
      )}
      <div
        className={
          minimized
            ? "w-full"
            : "max-w-[1460px] mx-auto px-5 md:px-7 py-2 pb-16"
        }
      >
        {/* Clean 70/30 Desktop Theater Grid */}
        <div
          className={
            minimized
              ? "w-full"
              : "grid grid-cols-1 lg:grid-cols-[1fr_348px] gap-6 items-start"
          }
        >
          {/* LEFT 70% COLUMN */}
          <div className={minimized ? "w-full" : "min-w-0 space-y-3.5"}>
            <div
              className={
                minimized
                  ? "w-full bg-black"
                  : lightsOff
                    ? "relative z-30"
                    : "relative"
              }
            >
              {/* Live Real-Time Ambient Glow (流光溢彩) */}
              {!isImmersive && !minimized && prefs.ambient_glow !== false && (
                <canvas
                  ref={ambientCanvasRef}
                  width={16}
                  height={9}
                  className="pointer-events-none absolute -inset-4 w-[calc(100%+32px)] h-[calc(100%+32px)] rounded-[28px] blur-[68px] saturate-[1.85] opacity-42 -z-10"
                />
              )}
              <div
                className={
                  minimized
                    ? "w-full bg-black"
                    : "rounded-[24px] overflow-hidden bg-black shadow-2xl relative z-10"
                }
              >
                {videoStage}
              </div>
            </div>

            {/* Detached Floating Liquid Glass Danmaku Composer Capsule */}
            {!isImmersive && !minimized && (
              <div className="lg-capsule h-11 px-2.5 rounded-full flex items-center justify-between gap-2.5">
                <div className="relative z-10 flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() =>
                      onUpdatePrefs({ danmaku_enabled: !prefs.danmaku_enabled })
                    }
                    title="开关弹幕 (D)"
                    className={`h-7 px-2.5 rounded-full text-[11.5px] font-bold pressable ${
                      prefs.danmaku_enabled ? "lg-accent-btn" : "lg-surface"
                    }`}
                    style={
                      prefs.danmaku_enabled
                        ? { color: "var(--surface-active-fg)" }
                        : { color: "var(--fg-secondary)" }
                    }
                  >
                    弹
                  </button>
                  <button
                    onClick={() =>
                      setPopover((p) => (p === "danmaku" ? null : "danmaku"))
                    }
                    title="弹幕设置 · 屏蔽 · 防剧透"
                    className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    <MessageSquareText size={14.5} />
                  </button>
                  <span
                    className="text-[11.5px] tabular hidden sm:inline pr-1"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    已装填 {danmaku.length} 条弹幕
                  </span>
                </div>

                <form
                  onSubmit={handleSendDanmaku}
                  className="relative z-10 flex-1 h-8 px-2.5 rounded-full flex items-center gap-2 min-w-0"
                  style={{ background: "var(--input-bg)" }}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setDmMode((m) => (m === 1 ? 5 : m === 5 ? 4 : 1))
                    }
                    title="切换弹幕位置（滚动 / 顶部 / 底部）"
                    className="h-5.5 px-2 rounded-full text-[10.5px] font-semibold shrink-0 pressable"
                    style={{
                      background: "var(--surface)",
                      color: "var(--fg-secondary)",
                    }}
                  >
                    {dmMode === 1 ? "滚动" : dmMode === 5 ? "顶部" : "底部"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDmColorIdx((i) => (i + 1) % DANMAKU_COLORS.length)
                    }
                    title="切换弹幕颜色"
                    className="w-3.5 h-3.5 rounded-full shrink-0"
                    style={{
                      background: DANMAKU_COLORS[dmColorIdx].hex,
                      boxShadow: "0 0 0 1px rgba(15,23,42,0.22)",
                    }}
                  />
                  <input
                    value={dmInput}
                    onChange={(e) => setDmInput(e.target.value)}
                    placeholder="发个友善的弹幕见证当下…"
                    maxLength={80}
                    className="flex-1 bg-transparent outline-none text-[12.5px] min-w-0"
                    style={{ color: "var(--fg)" }}
                  />
                  <button
                    type="submit"
                    disabled={!dmInput.trim() || sendingDm}
                    className="lg-accent-btn h-6 px-3 rounded-full text-[11.5px] font-semibold disabled:opacity-40 pressable shrink-0"
                  >
                    发送
                  </button>
                </form>
              </div>
            )}

            {/* Video Title, Meta, Actions, Tags & Expandable Description (Dedicated full-width title row — NEVER squished!) */}
            <div className={minimized ? "hidden" : "space-y-3 pt-1"}>
              <div className="space-y-2.5">
                <div className="space-y-1.5">
                  <h1 className="text-[19px] font-bold leading-snug tracking-[-0.02em] break-words">
                    {displayTitle}
                  </h1>
                  <div
                    className="text-[12px] flex items-center flex-wrap gap-x-3.5 gap-y-1 tabular"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {detail && (
                      <>
                        <span>{formatCount(detail.views)} 播放</span>
                        <span>{formatCount(detail.danmaku)} 弹幕</span>
                        {onlineCount && (
                          <span
                            className="inline-flex items-center gap-1 font-medium"
                            style={{ color: "var(--brand-ink)" }}
                          >
                            <Users size={11.5} /> {onlineCount} 人正在看
                          </span>
                        )}
                        {detail.pubdate > 0 && (
                          <span>{formatRelativeTime(detail.pubdate)}</span>
                        )}
                      </>
                    )}
                    <span>
                      {currentQualityLabel}
                      {playInfo?.codec ? ` · ${playInfo.codec}` : ""}
                    </span>
                  </div>
                </div>

                {/* Action Bar: Dedicated Horizontal Glass Row */}
                <div
                  ref={actionBarRef}
                  className="flex items-center flex-wrap gap-1.5 text-[12.5px] tabular"
                >
                  <button
                    onMouseDown={startTriple}
                    onMouseUp={endTriple}
                    onMouseLeave={cancelTriple}
                    title="单击点赞 · 长按 1.1 秒一键三连"
                    className="relative h-8.5 px-3.5 rounded-full flex items-center gap-1.5 font-medium pressable overflow-hidden"
                    style={{
                      background: liked ? "var(--accent-soft)" : "var(--surface)",
                      color: liked ? "var(--accent)" : "var(--fg)",
                    }}
                  >
                    {tripleCharge > 0 && (
                      <span
                        className="pointer-events-none absolute inset-y-0 left-0"
                        style={{
                          width: `${tripleCharge}%`,
                          background: "rgba(251, 114, 153, 0.35)",
                        }}
                      />
                    )}
                    <ThumbsUp
                      size={14}
                      fill={liked ? "currentColor" : "none"}
                      className="relative z-10"
                    />
                    <span className="relative z-10">
                      {tripleCharge > 5
                        ? "三连充能…"
                        : formatCount(detail?.likes || 0) || "点赞"}
                    </span>
                  </button>

                  {!bangumiSeason && (
                    <div className="relative">
                      <button
                        onClick={() => setCoinMenuOpen((o) => !o)}
                        title="点击选择投 1 币或 2 币"
                        className="h-8.5 px-3.5 rounded-full flex items-center gap-1.5 font-medium pressable"
                        style={{
                          background: coined
                            ? "var(--accent-soft)"
                            : "var(--surface)",
                          color: coined ? "var(--accent)" : "var(--fg)",
                        }}
                      >
                        <Coins size={14} />
                        <span>{formatCount(detail?.coins || 0) || "投币"}</span>
                      </button>
                      {coinMenuOpen && (
                        <div className="lg-popover absolute left-0 top-[calc(100%+6px)] p-1 rounded-full flex items-center gap-1 z-40">
                          <button
                            onClick={() => handleCoin(1)}
                            className="h-7 px-3 rounded-full text-[11.5px] font-semibold hover:bg-[var(--surface-hover)] whitespace-nowrap pressable"
                          >
                            投 1 币
                          </button>
                          <button
                            onClick={() => handleCoin(2)}
                            className="h-7 px-3 rounded-full text-[11.5px] font-semibold hover:bg-[var(--surface-hover)] whitespace-nowrap pressable"
                            style={{ color: "var(--brand)" }}
                          >
                            投 2 币
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {bangumiSeason ? (
                    <button
                      onClick={handleFollowBangumi}
                      className="h-8.5 px-4 rounded-full flex items-center gap-1.5 font-semibold pressable"
                      style={{
                        background: bgFollowed
                          ? "var(--surface)"
                          : "var(--accent)",
                        color: bgFollowed ? "var(--fg)" : "#ffffff",
                      }}
                    >
                      <Heart
                        size={14}
                        fill={bgFollowed ? "currentColor" : "none"}
                      />
                      <span>{bgFollowed ? "已追番" : "追番"}</span>
                    </button>
                  ) : (
                    <button
                      onClick={() => setFavOpen(true)}
                      className="h-8.5 px-3.5 rounded-full flex items-center gap-1.5 font-medium pressable"
                      style={{
                        background: favorited
                          ? "var(--accent-soft)"
                          : "var(--surface)",
                        color: favorited ? "var(--accent)" : "var(--fg)",
                      }}
                    >
                      <Bookmark
                        size={14}
                        fill={favorited ? "currentColor" : "none"}
                      />
                      <span>
                        {formatCount(detail?.favorites || 0) || "收藏"}
                      </span>
                    </button>
                  )}

                  <button
                    onClick={async () => {
                      await api.syncWatchLater(activeBvid, true, {
                        aid: activeAid,
                        bvid: activeBvid,
                        cid: activeCid,
                        title: displayTitle,
                        cover: detail?.cover || video.cover,
                        owner_name: detail?.owner_name || video.owner_name,
                        duration: Math.round(duration),
                        progress: currentTime,
                        updated_at: Math.floor(Date.now() / 1000),
                      });
                      toast.success("已同步加入 B站云端稍后再看");
                    }}
                    className="h-8.5 px-3 rounded-full flex items-center gap-1.5 pressable"
                    style={{
                      background: "var(--surface)",
                      color: "var(--fg-secondary)",
                    }}
                  >
                    <Clock size={14} />
                    <span>稍后再看</span>
                  </button>

                  <button
                    onClick={() => {
                      const sec = Math.max(0, Math.floor(currentTime));
                      const url = `https://www.bilibili.com/video/${activeBvid}${sec > 3 ? `?t=${sec}` : ""}`;
                      navigator.clipboard
                        ?.writeText(url)
                        .then(() =>
                          toast.success(
                            sec > 3
                              ? `已复制精准空降链接 (@${formatDuration(sec)})`
                              : `已复制视频链接`,
                          ),
                        );
                    }}
                    title="复制当前时间点空降链接 (?t=秒数)"
                    className="h-8.5 px-3 rounded-full flex items-center gap-1.5 pressable"
                    style={{
                      background: "var(--surface)",
                      color: "var(--fg-secondary)",
                    }}
                  >
                    <Share2 size={13.5} />
                    <span>分享</span>
                  </button>

                  <div className="flex-1 min-w-[8px]" />

                  {/* Active Background Status Badges (only shown when actively caching or collaging) */}
                  {cachingOffline && (
                    <span
                      className="h-8.5 px-3 rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium"
                      style={{
                        background: "var(--brand-soft)",
                        color: "var(--brand-ink)",
                      }}
                    >
                      <Loader2 size={13} className="animate-spin" />
                      <span>缓存 {cachingOffline.pct}%</span>
                    </span>
                  )}
                  {collageFrames.length > 0 && (
                    <button
                      onClick={handleExportCollage}
                      className="lg-accent-btn h-8.5 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold pressable"
                    >
                      生成台词长图 ({collageFrames.length})
                    </button>
                  )}

                  {/* Grouped Menu 1: Playback, Window & External Player */}
                  <div className="relative">
                    <button
                      onClick={() => {
                        setSkipPopoverOpen(false);
                        setActionMenu((m) => (m === "playback" ? null : "playback"));
                      }}
                      className={`h-8.5 px-3 rounded-full flex items-center gap-1.5 pressable ${
                        actionMenu === "playback" || lightsOff || activeSkipRule
                          ? "lg-accent-btn"
                          : ""
                      }`}
                      style={{
                        background:
                          actionMenu === "playback" || lightsOff || activeSkipRule
                            ? undefined
                            : "var(--surface)",
                        color:
                          actionMenu === "playback" || lightsOff || activeSkipRule
                            ? "var(--surface-active-fg)"
                            : "var(--fg-secondary)",
                      }}
                    >
                      <SlidersHorizontal size={13.5} />
                      <span>播控 · 窗口</span>
                      <ChevronDown size={12.5} />
                    </button>

                    {actionMenu === "playback" && (
                      <div className="lg-popover absolute right-0 top-[calc(100%+6px)] w-56 p-1.5 rounded-[20px] space-y-0.5 text-[12.5px] z-50">
                        {playInfo?.audio_url && (
                          <button
                            onClick={() => {
                              setActionMenu(null);
                              onEnterAudioCompanion({
                                bvid: activeBvid,
                                title: displayTitle,
                                cover: detail?.cover || video.cover,
                                audioUrl: playInfo.audio_url!,
                                currentTime: videoRef.current?.currentTime || 0,
                              });
                            }}
                            className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                          >
                            <Headphones size={14} style={{ color: "var(--brand)" }} />
                            <span>后台伴听模式</span>
                          </button>
                        )}
                        {onToggleMinimize && (
                          <button
                            onClick={() => {
                              setActionMenu(null);
                              onToggleMinimize();
                            }}
                            className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                          >
                            <PictureInPicture2 size={14} />
                            <span>缩为应用内小窗</span>
                          </button>
                        )}
                        {!offlineBundle && (
                          <button
                            onClick={async () => {
                              setActionMenu(null);
                              try {
                                await api.openPopoutWindow(
                                  "video",
                                  activeBvid,
                                  activeTitle,
                                  currentTime,
                                  activeCid,
                                );
                                videoRef.current?.pause();
                                toast.success("已拆出独立置顶液态玻璃小窗");
                              } catch (e) {
                                toast.error(String(e));
                              }
                            }}
                            className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                          >
                            <ExternalLink size={14} style={{ color: "var(--brand)" }} />
                            <span>拆出独立置顶小窗</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            setLightsOff((l) => !l);
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center justify-between hover:bg-[var(--surface-hover)] pressable"
                        >
                          <span className="flex items-center gap-2.5">
                            <Lamp size={14} />
                            <span>{lightsOff ? "开灯恢复" : "关灯看电影 (L)"}</span>
                          </span>
                        </button>
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            setSkipPopoverOpen((o) => !o);
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center justify-between hover:bg-[var(--surface-hover)] pressable"
                        >
                          <span className="flex items-center gap-2.5">
                            <FastForward size={14} />
                            <span>跳过片头片尾 (OP/ED)</span>
                          </span>
                          {activeSkipRule && (
                            <span className="text-[10.5px] font-mono" style={{ color: "var(--brand)" }}>
                              {activeSkipRule.skip_intro_sec}s
                            </span>
                          )}
                        </button>
                        <div className="pt-1 mt-1 border-t border-[var(--divider)]">
                          <ExternalPlayerMenu
                            variant="inline-items"
                            title={displayTitle}
                            playInfo={playInfo}
                            danmaku={danmaku}
                            currentTime={currentTime}
                            preferredPlayer={prefs.preferred_external_player}
                            onLaunched={() => {
                              setActionMenu(null);
                              if (videoRef.current && !videoRef.current.paused) {
                                videoRef.current.pause();
                              }
                            }}
                          />
                        </div>
                      </div>
                    )}

                    {skipPopoverOpen && (
                      <div className="lg-cinema-drawer absolute right-0 top-[calc(100%+8px)] w-80 rounded-[24px] p-4 z-50">
                        <SkipRulePopover
                          seriesKey={seriesKey}
                          seriesTitle={seriesTitle}
                          currentTime={currentTime}
                          duration={duration}
                          rule={activeSkipRule}
                          onSaved={(r) => setActiveSkipRule(r)}
                          onClose={() => setSkipPopoverOpen(false)}
                        />
                      </div>
                    )}
                  </div>

                  {/* Grouped Menu 2: Create, Offline Cache & Export Toolkit */}
                  <div className="relative">
                    <button
                      onClick={() => {
                        setSkipPopoverOpen(false);
                        setActionMenu((m) => (m === "tools" ? null : "tools"));
                      }}
                      className={`h-8.5 px-3 rounded-full flex items-center gap-1.5 pressable ${
                        actionMenu === "tools" || clipStudioOpen ? "lg-accent-btn" : ""
                      }`}
                      style={{
                        background:
                          actionMenu === "tools" || clipStudioOpen
                            ? undefined
                            : "var(--surface)",
                        color:
                          actionMenu === "tools" || clipStudioOpen
                            ? "var(--surface-active-fg)"
                            : "var(--fg-secondary)",
                      }}
                    >
                      <Download size={13.5} />
                      <span>创作 · 导出</span>
                      <ChevronDown size={12.5} />
                    </button>

                    {actionMenu === "tools" && (
                      <div className="lg-popover absolute right-0 top-[calc(100%+6px)] w-56 p-1.5 rounded-[20px] space-y-0.5 text-[12.5px] z-50">
                        {!offlineBundle && (
                          <button
                            disabled={Boolean(cachingOffline)}
                            onClick={async () => {
                              setActionMenu(null);
                              try {
                                toast.info("开始离线缓存（画质 + 弹幕 + 字幕）…");
                                const res = await api.cacheVideoOffline({
                                  bvid: activeBvid,
                                  cid: activeCid,
                                  title: activeTitle,
                                  owner: detail?.owner_name || video.owner_name,
                                  coverUrl: detail?.cover || video.cover,
                                  duration: Math.round(duration || video.duration || 0),
                                  qn: requestedQn || 80,
                                });
                                toast.success(
                                  res.item.muxed_mp4
                                    ? "离线无损 MP4 缓存完成！可在「片库 → 离线缓存」断网播放"
                                    : "离线缓存完成（双轨模式）！可在「片库 → 离线缓存」断网播放",
                                );
                              } catch (e) {
                                toast.error(String(e));
                              }
                            }}
                            className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable disabled:opacity-60"
                          >
                            <HardDrive size={14} style={{ color: "var(--brand)" }} />
                            <span>离线缓存到片库</span>
                          </button>
                        )}
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            handleDownload("mp4");
                          }}
                          disabled={downloading !== null}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable disabled:opacity-50"
                        >
                          <Download size={14} />
                          <span>{downloading === "mp4" ? "正在下载 MP4…" : "下载 MP4 视频"}</span>
                        </button>
                        {playInfo?.audio_url && (
                          <button
                            onClick={() => {
                              setActionMenu(null);
                              handleDownload("m4a");
                            }}
                            disabled={downloading !== null}
                            className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable disabled:opacity-50"
                          >
                            <Headphones size={14} />
                            <span>{downloading === "m4a" ? "正在导出音频…" : "提取纯音频 (M4A)"}</span>
                          </button>
                        )}

                        <div className="my-1 border-t border-[var(--divider)]" />

                        <button
                          onClick={() => {
                            setActionMenu(null);
                            setClipStudioOpen((o) => !o);
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                        >
                          <Scissors size={14} />
                          <span>截 GIF / 短视频片段</span>
                        </button>
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            setInspectorTab("notes");
                            setNoteCaptureTick((t) => t + 1);
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                        >
                          <NotebookPen size={14} style={{ color: "var(--brand)" }} />
                          <span>记图文笔记 (N)</span>
                        </button>
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            handleAddBookmark();
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                        >
                          <BookmarkPlus size={14} />
                          <span>记时间戳书签 (B)</span>
                        </button>
                        <button
                          onClick={() => {
                            setActionMenu(null);
                            handleAddCollageFrame();
                          }}
                          className="w-full h-8.5 px-3 rounded-xl flex items-center gap-2.5 hover:bg-[var(--surface-hover)] pressable"
                        >
                          <Layers size={14} />
                          <span>
                            {collageFrames.length > 0
                              ? `拼台词长图 (+1 · 已截 ${collageFrames.length} 帧)`
                              : "拼电影台词长图"}
                          </span>
                        </button>

                        <div className="my-1 border-t border-[var(--divider)]" />

                        <button
                          onClick={async () => {
                            setActionMenu(null);
                            try {
                              const p = await api.saveHdCover(
                                detail?.cover || video.cover,
                                `${activeBvid}_cover.jpg`,
                              );
                              toast.success("已保存无水印高清原图封面", {
                                action: {
                                  label: "打开目录",
                                  onClick: () => api.revealInExplorer(p),
                                },
                              });
                            } catch (e) {
                              toast.error(String(e));
                            }
                          }}
                          className="w-full h-8 px-3 rounded-xl flex items-center gap-2.5 text-left hover:bg-[var(--surface-hover)] pressable text-[12px]"
                        >
                          <FileText size={13} />
                          <span>下载无水印原图封面</span>
                        </button>
                        <button
                          onClick={async () => {
                            setActionMenu(null);
                            if (danmaku.length === 0) {
                              toast.info("当前视频暂无弹幕可导出");
                              return;
                            }
                            const p = await api.exportTextFile(
                              `${activeBvid}_danmaku.ass`,
                              buildAssDanmaku(displayTitle, danmaku),
                            );
                            toast.success("已导出 ASS 格式弹幕文件", {
                              action: {
                                label: "定位文件",
                                onClick: () => api.revealInExplorer(p),
                              },
                            });
                          }}
                          className="w-full h-8 px-3 rounded-xl flex items-center gap-2.5 text-left hover:bg-[var(--surface-hover)] pressable text-[12px]"
                        >
                          <FileText size={13} />
                          <span>导出 ASS 弹幕 ({danmaku.length})</span>
                        </button>
                        <button
                          onClick={async () => {
                            setActionMenu(null);
                            if (subtitles.length === 0) {
                              toast.info("当前视频暂无可用字幕");
                              return;
                            }
                            const p = await api.exportTextFile(
                              `${activeBvid}_subtitles.srt`,
                              buildSrtContent(subtitles),
                            );
                            toast.success("已导出 SRT 字幕文件", {
                              action: {
                                label: "定位文件",
                                onClick: () => api.revealInExplorer(p),
                              },
                            });
                          }}
                          className="w-full h-8 px-3 rounded-xl flex items-center gap-2.5 text-left hover:bg-[var(--surface-hover)] pressable text-[12px]"
                        >
                          <FileText size={13} />
                          <span>导出 SRT 字幕 ({subtitles.length})</span>
                        </button>
                        {biliAiSummary && (
                          <button
                            onClick={async () => {
                              setActionMenu(null);
                              const p = await api.exportTextFile(
                                `${activeBvid}_AI笔记.md`,
                                buildAiSummaryMarkdown(
                                  displayTitle,
                                  activeBvid,
                                  biliAiSummary,
                                ),
                              );
                              toast.success("已导出 AI 省流笔记 Markdown", {
                                action: {
                                  label: "定位文件",
                                  onClick: () => api.revealInExplorer(p),
                                },
                              });
                            }}
                            className="w-full h-8 px-3 rounded-xl flex items-center gap-2.5 text-left hover:bg-[var(--surface-hover)] pressable text-[12px]"
                          >
                            <Sparkles size={13} />
                            <span>导出 AI 省流笔记 (.md)</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Meal Blind Box Quick Reroll */}
                  {onNextMealVideo && (
                    <button
                      onClick={onNextMealVideo}
                      className="lg-accent-btn h-8.5 px-3.5 rounded-full flex items-center gap-1.5 font-semibold pressable"
                    >
                      <Utensils size={13.5} /> 换个下饭菜
                    </button>
                  )}
                </div>
              </div>

              {/* A-B Clip & Animated GIF Maker Studio Drawer */}
              {clipStudioOpen && (
                <ClipGifStudioBar
                  videoRef={videoRef}
                  title={activeTitle}
                  currentTime={currentTime}
                  duration={duration}
                  onClose={() => setClipStudioOpen(false)}
                />
              )}

              {/* Zero-Config Free Official Bilibili AI Summary Card (省流总结 + 章节空降!) */}
              {biliAiSummary && (
                <div className="lg-surface rounded-[22px] p-3.5 space-y-2.5">
                  <button
                    type="button"
                    onClick={() => setAiCardOpen((o) => !o)}
                    className="w-full flex items-center justify-between gap-2 text-left"
                  >
                    <span className="flex items-center gap-2 text-[13px] font-semibold">
                      <Sparkles size={14.5} style={{ color: "var(--brand)" }} />
                      <span>AI 省流总结（B站官方免费 · 点击要点直接空降）</span>
                    </span>
                    <span
                      className="text-[11.5px] flex items-center gap-0.5"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {aiCardOpen ? "收起" : "展开"}
                      {aiCardOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                    </span>
                  </button>

                  {aiCardOpen && (
                    <div className="space-y-2.5 text-[12.5px] leading-relaxed">
                      {biliAiSummary.summary && (
                        <p style={{ color: "var(--fg)" }}>
                          {biliAiSummary.summary}
                        </p>
                      )}
                      {biliAiSummary.outline.length > 0 && (
                        <div className="space-y-1.5 pt-1 border-t border-[var(--divider)]">
                          {biliAiSummary.outline.map((sec, si) => (
                            <div key={si} className="space-y-1">
                              <button
                                type="button"
                                onClick={() =>
                                  jumpToCommentTime(
                                    sec.timestamp,
                                    formatDuration(sec.timestamp),
                                  )
                                }
                                className="flex items-center gap-2 text-left font-semibold hover:text-[var(--brand)] pressable"
                              >
                                <span
                                  className="px-1.5 py-0.2 rounded font-mono text-[11px] shrink-0"
                                  style={{
                                    background: "var(--brand-soft)",
                                    color: "var(--brand-ink)",
                                  }}
                                >
                                  {formatDuration(sec.timestamp)}
                                </span>
                                <span>{sec.title}</span>
                              </button>
                              {sec.points.length > 0 && (
                                <div className="pl-3 space-y-1">
                                  {sec.points.map((pt, pi) => (
                                    <button
                                      key={pi}
                                      type="button"
                                      onClick={() =>
                                        jumpToCommentTime(
                                          pt.timestamp,
                                          formatDuration(pt.timestamp),
                                        )
                                      }
                                      className="flex items-start gap-2 text-left text-[12px] hover:text-[var(--brand)] pressable"
                                      style={{ color: "var(--fg-secondary)" }}
                                    >
                                      <span className="font-mono text-[10.5px] opacity-70 mt-0.5 shrink-0">
                                        {formatDuration(pt.timestamp)}
                                      </span>
                                      <span>{pt.content}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Clickable Video Tags */}
              {detail && detail.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {detail.tags.map((tag) => (
                    <button
                      key={tag}
                      onClick={() => {
                        onSearchTag(tag);
                      }}
                      className="px-2.5 py-1 rounded-full text-[11.5px] pressable hover:text-[var(--brand)]"
                      style={{
                        background: "var(--surface)",
                        color: "var(--fg-secondary)",
                      }}
                    >
                      #{tag}
                    </button>
                  ))}
                </div>
              )}

              {/* Expandable Description / Bangumi Evaluate */}
              {(bangumiSeason?.evaluate || (detail?.desc && detail.desc.trim() !== "-")) && (
                <div
                  className="lg-surface p-3.5 rounded-[14px] text-[12.5px] leading-relaxed"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <p
                    className={`whitespace-pre-wrap break-words ${
                      descExpanded ? "" : "line-clamp-2"
                    }`}
                  >
                    {bangumiSeason?.evaluate || detail?.desc}
                  </p>
                  <button
                    onClick={() => setDescExpanded((e) => !e)}
                    className="mt-1 inline-flex items-center gap-0.5 text-[11.5px] font-medium"
                    style={{ color: "var(--brand)" }}
                  >
                    {descExpanded ? (
                      <>
                        收起简介 <ChevronUp size={12} />
                      </>
                    ) : (
                      <>
                        展开简介 <ChevronDown size={12} />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* COMPLETE INTERACTIVE COMMENT SECTION (React.memo Isolated — Zero 1Hz Re-Render!) */}
            <PlayerCommentsSection
              oid={activeAid}
              minimized={minimized}
              selfMid={selfMid}
              commentBlockedWords={prefs.comment_blocked_words || ""}
              comments={comments}
              commentsHasMore={commentsHasMore}
              loadingComments={loadingComments}
              commentMode={commentMode}
              commentUpOnly={commentUpOnly}
              commentInput={commentInput}
              sendingComment={sendingComment}
              likedComments={likedComments}
              expandedReplies={expandedReplies}
              subRepliesHasMore={subRepliesHasMore}
              replyingTo={replyingTo}
              replyText={replyText}
              commentSentinelRef={commentSentinelRef}
              renderCommentWithEmotes={renderCommentWithEmotes}
              onSetCommentMode={setCommentMode}
              onToggleUpOnly={() => setCommentUpOnly((v) => !v)}
              onSetCommentInput={setCommentInput}
              onSendComment={handleSendComment}
              onLikeComment={handleLikeComment}
              onDeleteOwnComment={handleDeleteOwnComment}
              onSetReplyingTo={setReplyingTo}
              onSetReplyText={setReplyText}
              onSendReply={handleSendReply}
              onExpandSubReplies={handleExpandSubReplies}
              onJumpTime={jumpToCommentTime}
              onOpenUpSpace={(mid, name) => {
                onOpenUpSpace(mid, name);
              }}
              onOpenLightbox={(images, index) => setLightbox({ images, index })}
            />
          </div>

          {/* RIGHT 30% INSPECTOR COLUMN */}
          <aside className={minimized ? "hidden" : "space-y-4 lg:sticky lg:top-[16px]"}>
            {/* UP Author or Bangumi Info Card (Clear Liquid Glass) */}
            {detail && !bangumiSeason && (
              <div className="lg-surface p-3.5 rounded-[22px] flex items-center justify-between gap-2.5">
                <button
                  onClick={() => {
                    onOpenUpSpace(detail.owner_mid, detail.owner_name);
                  }}
                  className="flex items-center gap-2.5 min-w-0 text-left group"
                >
                  {detail.owner_face && (
                    <img
                      src={detail.owner_face}
                      alt=""
                      className="w-10 h-10 rounded-full object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-semibold truncate group-hover:text-[var(--brand)]">
                      {detail.owner_name}
                    </div>
                    <div
                      className="text-[11.5px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      进入 UP 主空间
                    </div>
                  </div>
                </button>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={async () => {
                      try {
                        const next = await api.toggleSpecialCareUp(
                          detail.owner_mid,
                          detail.owner_name,
                          detail.owner_face || "",
                        );
                        setSpecialCare(next);
                        toast.success(
                          next
                            ? `已开启「${detail.owner_name}」开播与新稿桌面推送`
                            : `已取消特别关心「${detail.owner_name}」`,
                        );
                      } catch (e) {
                        toast.error(String(e));
                      }
                    }}
                    title={
                      specialCare
                        ? "已开启特别关心（点击取消）"
                        : "开启特别关心（开播/新视频弹桌面通知）"
                    }
                    className="lg-surface w-8 h-8 rounded-full flex items-center justify-center pressable"
                    style={{
                      background: specialCare
                        ? "rgba(244, 63, 94, 0.16)"
                        : undefined,
                      color: specialCare ? "#f43f5e" : "var(--fg-secondary)",
                    }}
                  >
                    <BellRing size={13} fill={specialCare ? "currentColor" : "none"} />
                  </button>
                  <button
                    onClick={handleFollowUp}
                    className={`h-8 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1 pressable ${
                      followed ? "lg-surface" : "lg-accent-btn"
                    }`}
                    style={{
                      color: followed ? "var(--fg)" : "var(--surface-active-fg)",
                    }}
                  >
                    {followed ? <Check size={12} /> : <UserPlus size={12} />}
                    {followed ? "已关注" : "关注"}
                  </button>
                </div>
              </div>
            )}

            {bangumiSeason && (
              <div className="lg-surface p-3.5 rounded-[16px] flex items-center gap-3">
                {bangumiSeason.cover && (
                  <img
                    src={bangumiSeason.cover}
                    alt=""
                    className="w-14 aspect-[3/4] rounded-lg object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[14px] font-bold truncate">
                    {bangumiSeason.title}
                  </div>
                  <div
                    className="text-[12px] tabular"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    {bangumiSeason.rating > 0
                      ? `${bangumiSeason.rating.toFixed(1)} 分 · `
                      : ""}
                    {bangumiSeason.total_text ||
                      `共 ${bangumiSeason.episodes.length} 话`}
                  </div>
                </div>
              </div>
            )}

            {/* Inspector Tabs — Recessed Liquid Glass Capsule + Raised Crystal Lens */}
            {(() => {
              const hasList = Boolean(
                (playlist && playlist.items.length > 0) ||
                  bangumiSeason ||
                  detail?.ugc_season ||
                  (detail && detail.pages.length > 1),
              );
              const tabs: [InspectorTab, string][] = hasList
                ? [
                    [
                      "episodes",
                      playlist && playlist.items.length > 0
                        ? `播单 (${playlist.items.length})`
                        : bangumiSeason
                          ? `选集 (${bangumiSeason.episodes.length})`
                          : detail?.ugc_season
                            ? `合集 (${detail.ugc_season.episodes.length})`
                            : `分P (${detail?.pages.length ?? 0})`,
                    ],
                    ["related", "推荐"],
                    ["danmaku", "弹幕"],
                    ["transcript", "台本"],
                    ["notes", "笔记"],
                  ]
                : [
                    ["episodes", "推荐"],
                    ["danmaku", "弹幕"],
                    ["transcript", "台本"],
                    ["notes", "图文笔记"],
                  ];
              return (
                <div
                  className={`lg-capsule p-1 rounded-full grid gap-0.5 text-[11px] ${
                    tabs.length === 5 ? "grid-cols-5" : "grid-cols-4"
                  }`}
                >
                  {tabs.map(([id, label]) => {
                    const active = inspectorTab === id;
                    return (
                      <button
                        key={id}
                        onClick={() => setInspectorTab(id)}
                        className="relative z-10 h-8 rounded-full font-medium truncate px-1.5 pressable"
                        style={{
                          color: active
                            ? "var(--lens-fg)"
                            : "var(--fg-secondary)",
                          fontWeight: active ? 600 : 500,
                        }}
                      >
                        {active && (
                          <motion.span
                            layoutId="inspector-tab-lens"
                            transition={{
                              type: "spring",
                              stiffness: 500,
                              damping: 36,
                            }}
                            className="lg-lens absolute inset-0 rounded-full"
                          />
                        )}
                        <span className="relative z-10">{label}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Inspector Content */}
            <div className="max-h-[68vh] overflow-y-auto kino-scroll pr-1 space-y-2.5">
              {inspectorTab === "related" && (
                <div className="space-y-2">
                  {detail && detail.related.length > 0 ? (
                    detail.related.map((rel) => (
                      <button
                        key={`rel-tab-${rel.bvid}`}
                        onClick={() => onSwitchVideo(rel)}
                        className="lg-surface w-full flex items-start gap-2.5 p-2 rounded-xl text-left pressable hover:scale-[1.01] transition-transform"
                      >
                        <img
                          src={rel.cover}
                          alt=""
                          className="w-28 aspect-[16/9] rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-medium line-clamp-2 leading-snug">
                            {rel.title}
                          </div>
                          <div
                            className="text-[11px] mt-1 truncate"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {rel.owner_name} · {formatCount(rel.views)} 播放
                          </div>
                        </div>
                      </button>
                    ))
                  ) : (
                    <div
                      className="py-12 text-center text-[12px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      暂无相关推荐视频
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === "episodes" && (
                <>
                  {/* 0. Active Playlist Queue (收藏夹 / 稍后再看一键连播) */}
                  {playlist && playlist.items.length > 0 && (
                    <div className="space-y-1.5 pb-2">
                      <div className="flex items-center justify-between px-1">
                        <span
                          className="text-[12px] font-semibold flex items-center gap-1.5 truncate"
                          style={{ color: "var(--brand)" }}
                        >
                          <ListMusic size={13.5} />
                          <span className="truncate">{playlist.title}</span>
                        </span>
                        <button
                          onClick={() => setShufflePlaylist((s) => !s)}
                          title="切换顺序 / 随机连播"
                          className="h-6 px-2 rounded-full text-[11px] flex items-center gap-1 pressable shrink-0"
                          style={{
                            background: shufflePlaylist
                              ? "var(--brand-soft)"
                              : "var(--surface)",
                            color: shufflePlaylist
                              ? "var(--brand)"
                              : "var(--fg-secondary)",
                          }}
                        >
                          <Shuffle size={11} />
                          {shufflePlaylist ? "随机" : "顺序"}
                        </button>
                      </div>
                      {playlist.items.map((item, idx) => {
                        const active = idx === playlist.currentIndex;
                        return (
                          <button
                            key={`${item.bvid}-${idx}`}
                            onClick={() => onSelectPlaylistIndex?.(idx)}
                            className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left pressable"
                            style={{
                              background: active
                                ? "var(--brand-soft)"
                                : "var(--surface)",
                              boxShadow: active
                                ? "inset 0 0 0 1.5px var(--brand)"
                                : undefined,
                            }}
                          >
                            {item.cover && (
                              <img
                                src={item.cover}
                                alt=""
                                className="w-20 aspect-[16/9] rounded-lg object-cover shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div
                                className="text-[12px] font-semibold line-clamp-2 leading-snug"
                                style={{
                                  color: active ? "var(--brand)" : "var(--fg)",
                                }}
                              >
                                {idx + 1}. {item.title}
                              </div>
                              <div
                                className="text-[11px] mt-0.5 truncate"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {item.owner_name}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Batch Offline Cache Trigger for Multi-Episode Series */}
                  {onEnqueueBatchCache && batchCandidates.length > 1 && (
                    <div className="flex items-center justify-between gap-2 pb-1">
                      <span
                        className="text-[11.5px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        共 {batchCandidates.length} 集可离线缓存
                      </span>
                      <button
                        type="button"
                        onClick={() => setBatchCacheOpen(true)}
                        className="lg-accent-btn h-7 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1.5 pressable"
                      >
                        <HardDrive size={12} /> 批量缓存
                      </button>
                    </div>
                  )}

                  {/* 1. PGC Bangumi Episodes */}
                  {bangumiSeason && (
                    <div className="space-y-1.5">
                      {bangumiSeason.episodes.map((ep, idx) => {
                        const active = idx === activeEpIdx;
                        return (
                          <button
                            key={ep.ep_id}
                            onClick={() => {
                              setActiveEpIdx(idx);
                              setCurrentTime(0);
                            }}
                            className="w-full p-2 rounded-xl flex items-center gap-2.5 text-left pressable"
                            style={{
                              background: active
                                ? "var(--brand-soft)"
                                : "var(--surface)",
                              boxShadow: active
                                ? "inset 0 0 0 1.5px var(--brand)"
                                : undefined,
                            }}
                          >
                            {ep.cover && (
                              <img
                                src={ep.cover}
                                alt=""
                                className="w-22 aspect-[16/9] rounded-lg object-cover shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="text-[12.5px] font-semibold line-clamp-1">
                                第{ep.title}话 {ep.long_title}
                              </div>
                              <div
                                className="text-[11px] mt-0.5 flex items-center gap-2 tabular"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {ep.duration > 0 && (
                                  <span>{formatDuration(ep.duration)}</span>
                                )}
                                {ep.badge && (
                                  <span style={{ color: "var(--accent)" }}>
                                    {ep.badge}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* 2. UGC Season 合集 + Search + Custom Play Strategy */}
                  {detail?.ugc_season && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 px-1">
                        <div
                          className="text-[12px] font-semibold truncate"
                          style={{ color: "var(--fg-secondary)" }}
                        >
                          合集 · {detail.ugc_season.title}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap text-[11px]">
                        {(
                          [
                            ["order", "顺序连播"],
                            ["reverse", "倒序"],
                            ["loop_one", "单集循环"],
                            ["stop_after", "播完合集停"],
                          ] as const
                        ).map(([m, label]) => {
                          const active = (prefs.season_play_mode || "order") === m;
                          return (
                            <button
                              key={m}
                              type="button"
                              onClick={() => onUpdatePrefs({ season_play_mode: m })}
                              className={`h-6.5 px-2.5 rounded-full pressable ${
                                active ? "lg-accent-btn font-semibold" : "lg-surface"
                              }`}
                              style={{
                                color: active
                                  ? "var(--surface-active-fg)"
                                  : "var(--fg-muted)",
                              }}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                      {detail.ugc_season.episodes.length >= 6 && (
                        <input
                          value={episodeSearch}
                          onChange={(e) => setEpisodeSearch(e.target.value)}
                          placeholder={`在 ${detail.ugc_season.episodes.length} 集内搜索标题…`}
                          className="w-full h-8 px-3 rounded-full text-[12px] outline-none"
                          style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                        />
                      )}
                      {detail.ugc_season.episodes
                        .map((ep, idx) => ({ ep, idx }))
                        .filter(({ ep }) =>
                          !episodeSearch.trim()
                            ? true
                            : ep.title
                                .toLowerCase()
                                .includes(episodeSearch.trim().toLowerCase()),
                        )
                        .map(({ ep, idx }) => {
                          const active = ep.bvid === video.bvid;
                          return (
                            <button
                              key={ep.bvid}
                              onClick={() => onSwitchVideo(ep)}
                              className="w-full p-2.5 rounded-xl flex items-center justify-between gap-2 text-left text-[12.5px] pressable"
                              style={{
                                background: active
                                  ? "var(--brand-soft)"
                                  : "var(--surface)",
                                color: active ? "var(--brand)" : "var(--fg)",
                                fontWeight: active ? 600 : 400,
                              }}
                            >
                              <span className="truncate">
                                {idx + 1}. {ep.title}
                              </span>
                              <span
                                className="font-mono text-[11px] tabular shrink-0"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {formatDuration(ep.duration)}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {/* 3. Multi-P Pages + Instant Search + Custom Play Strategy */}
                  {detail && detail.pages.length > 1 && (
                    <div className="space-y-2">
                      <div
                        className="text-[12px] font-semibold px-1"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        视频分 P ({detail.pages.length})
                      </div>
                      {!detail.ugc_season && (
                        <div className="flex items-center gap-1 flex-wrap text-[11px]">
                          {(
                            [
                              ["order", "顺序连播"],
                              ["reverse", "倒序"],
                              ["loop_one", "单 P 循环"],
                              ["stop_after", "播完分 P 停"],
                            ] as const
                          ).map(([m, label]) => {
                            const active = (prefs.season_play_mode || "order") === m;
                            return (
                              <button
                                key={m}
                                type="button"
                                onClick={() => onUpdatePrefs({ season_play_mode: m })}
                                className={`h-6.5 px-2.5 rounded-full pressable ${
                                  active ? "lg-accent-btn font-semibold" : "lg-surface"
                                }`}
                                style={{
                                  color: active
                                    ? "var(--surface-active-fg)"
                                    : "var(--fg-muted)",
                                }}
                              >
                                {label}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {detail.pages.length >= 6 && (
                        <input
                          value={episodeSearch}
                          onChange={(e) => setEpisodeSearch(e.target.value)}
                          placeholder={`在 ${detail.pages.length} 个分 P 中搜索章节/课时…`}
                          className="w-full h-8 px-3 rounded-full text-[12px] outline-none"
                          style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                        />
                      )}
                      {detail.pages
                        .filter((p) =>
                          !episodeSearch.trim()
                            ? true
                            : p.title
                                .toLowerCase()
                                .includes(episodeSearch.trim().toLowerCase()) ||
                              `p${p.page}`.includes(episodeSearch.trim().toLowerCase()),
                        )
                        .map((p) => {
                          const active = p.cid === activeCid;
                          return (
                            <button
                              key={p.cid}
                              onClick={() => {
                                pendingSeekRef.current = 0;
                                setActiveCid(p.cid);
                                setCurrentTime(0);
                              }}
                              className="w-full p-2.5 rounded-xl flex items-center justify-between gap-2 text-left text-[12.5px] pressable"
                              style={{
                                background: active
                                  ? "var(--brand-soft)"
                                  : "var(--surface)",
                                color: active ? "var(--brand)" : "var(--fg)",
                                fontWeight: active ? 600 : 400,
                              }}
                            >
                              <span className="truncate">
                                P{p.page} · {p.title}
                              </span>
                              <span
                                className="font-mono text-[11px] tabular shrink-0"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {formatDuration(p.duration)}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  )}

                  {/* 4. Related Videos */}
                  {detail && detail.related.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div
                        className="text-[12px] font-semibold px-1"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        接下来播放
                      </div>
                      {detail.related.map((rel) => (
                        <button
                          key={rel.bvid}
                          onClick={() => onSwitchVideo(rel)}
                          className="w-full flex items-start gap-2.5 p-1.5 rounded-xl hover:bg-[var(--surface)] text-left pressable"
                        >
                          <img
                            src={rel.cover}
                            alt=""
                            className="w-28 aspect-[16/9] rounded-lg object-cover shrink-0"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-[12.5px] font-medium line-clamp-2 leading-snug">
                              {rel.title}
                            </div>
                            <div
                              className="text-[11px] mt-1 truncate"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {rel.owner_name} · {formatCount(rel.views)}
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}

              {/* Searchable Full Timestamped Danmaku Table */}
              {inspectorTab === "danmaku" && (
                <div className="space-y-2">
                  <div
                    className="h-9 px-3 rounded-full flex items-center gap-2"
                    style={{ background: "var(--input-bg)" }}
                  >
                    <Search size={13} style={{ color: "var(--fg-muted)" }} />
                    <input
                      value={dmSearch}
                      onChange={(e) => setDmSearch(e.target.value)}
                      placeholder="搜索弹幕并点击跳至那一秒…"
                      className="flex-1 bg-transparent outline-none text-[12px]"
                    />
                  </div>
                  <div className="space-y-1">
                    {filteredDanmaku.map((d, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          if (videoRef.current) {
                            videoRef.current.currentTime = d.time;
                            setCurrentTime(d.time);
                          }
                        }}
                        className="w-full px-2.5 py-1.5 rounded-lg flex items-center gap-2 text-left text-[12px] hover:bg-[var(--surface)]"
                      >
                        <span
                          className="font-mono text-[11px] tabular shrink-0"
                          style={{ color: "var(--brand)" }}
                        >
                          {formatDuration(d.time)}
                        </span>
                        <span className="truncate flex-1">{d.text}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Transcript + AI Assistant + Chapters + Notes */}
              {inspectorTab === "transcript" && (
                <div className="space-y-3">
                  <AiAssistantPanel
                    bvid={activeBvid}
                    cid={activeCid}
                    title={displayTitle}
                    owner={detail?.owner_name || video.owner_name || ""}
                    desc={bangumiSeason?.evaluate || detail?.desc || ""}
                    subtitles={subtitles}
                    biliSummary={biliAiSummary}
                    topComments={comments.slice(0, 15)}
                    commentMode={commentMode}
                    hasCustomAiConfig={Boolean(
                      prefs.ai_api_key.trim() || prefs.ai_api_base.trim(),
                    )}
                    onJumpTime={(sec, label) => jumpToCommentTime(sec, label)}
                  />

                  <div
                    className="p-3 rounded-xl space-y-2"
                    style={{ background: "var(--surface)" }}
                  >
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="font-semibold flex items-center gap-1.5">
                        <Sparkles size={13.5} style={{ color: "var(--brand)" }} />
                        章节提炼 & 字幕台本
                      </span>
                      <span style={{ color: "var(--fg-muted)" }}>
                        {subtitles.length > 0
                          ? `${subtitles.length} 句`
                          : `${heatmap.peaks.length} 高能`}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        onClick={handleGenerateChapters}
                        disabled={aiLoading}
                        className="lg-accent-btn flex-1 h-8 rounded-full text-[11.5px] font-semibold pressable disabled:opacity-50"
                      >
                        {aiLoading ? "生成中…" : "生成时间戳章节"}
                      </button>
                      {subtitles.length > 0 && (
                        <button
                          onClick={() => {
                            const md = filteredSubtitles
                              .map(
                                (c) =>
                                  `- \`[${formatDuration(c.from)}]\` ${c.content}`,
                              )
                              .join("\n");
                            navigator.clipboard
                              ?.writeText(`# ${displayTitle}\n\n${md}`)
                              .then(() => toast.success("已复制 Markdown 笔记"));
                          }}
                          className="h-8 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1 pressable"
                          style={{ background: "var(--input-bg)" }}
                        >
                          <FileText size={12} /> 笔记
                        </button>
                      )}
                    </div>
                  </div>

                  {aiChapters.map((ch, idx) => (
                    <button
                      key={idx}
                      onClick={() => {
                        if (videoRef.current) {
                          videoRef.current.currentTime = ch.time;
                          setCurrentTime(ch.time);
                        }
                      }}
                      className="w-full p-2.5 rounded-xl text-left space-y-1 hover:bg-[var(--surface)] pressable"
                      style={{ border: "1px solid var(--divider)" }}
                    >
                      <div className="flex items-center gap-2 text-[12px]">
                        <span
                          className="font-mono font-semibold tabular"
                          style={{ color: "var(--brand)" }}
                        >
                          {formatDuration(ch.time)}
                        </span>
                        <span className="font-semibold truncate">{ch.label}</span>
                      </div>
                      <p
                        className="text-[11.5px] leading-relaxed"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        {ch.summary}
                      </p>
                    </button>
                  ))}

                  {videoBookmarks.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <div
                        className="text-[11.5px] font-semibold px-1"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        本视频书签 ({videoBookmarks.length})
                      </div>
                      {videoBookmarks.map((bm) => (
                        <div
                          key={bm.id}
                          onClick={() => {
                            if (videoRef.current) {
                              videoRef.current.currentTime = bm.time;
                              setCurrentTime(bm.time);
                            }
                          }}
                          className="p-2 rounded-xl flex items-center justify-between gap-2 cursor-pointer text-[12px] hover:bg-[var(--surface)]"
                          style={{ border: "1px solid var(--divider)" }}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="font-mono font-semibold tabular shrink-0"
                              style={{ color: "var(--brand)" }}
                            >
                              {formatDuration(bm.time)}
                            </span>
                            <span className="truncate">{bm.note}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              api.deleteBookmark(bm.id);
                              setVideoBookmarks((prev) =>
                                prev.filter((x) => x.id !== bm.id),
                              );
                            }}
                            className="p-1 rounded hover:bg-[var(--surface-hover)] shrink-0"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            <X size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {subtitles.length > 0 && (
                    <div className="space-y-1.5">
                      <div
                        className="h-8.5 px-3 rounded-full flex items-center gap-2"
                        style={{ background: "var(--input-bg)" }}
                      >
                        <Search size={12.5} style={{ color: "var(--fg-muted)" }} />
                        <input
                          value={transcriptQuery}
                          onChange={(e) => setTranscriptQuery(e.target.value)}
                          placeholder="视频内搜词直达那一秒…"
                          className="flex-1 bg-transparent outline-none text-[12px]"
                        />
                      </div>
                      {filteredSubtitles.slice(0, 140).map((cue, idx) => {
                        const active =
                          currentTime >= cue.from && currentTime <= cue.to;
                        return (
                          <div
                            key={idx}
                            onClick={() => {
                              if (videoRef.current) {
                                videoRef.current.currentTime = cue.from;
                                setCurrentTime(cue.from);
                              }
                            }}
                            className="group p-2 rounded-lg flex items-start gap-2 cursor-pointer text-[12px]"
                            style={{
                              background: active
                                ? "var(--brand-soft)"
                                : "transparent",
                            }}
                          >
                            <span
                              className="font-mono text-[11px] tabular shrink-0"
                              style={{
                                color: active
                                  ? "var(--brand)"
                                  : "var(--fg-muted)",
                              }}
                            >
                              {formatDuration(cue.from)}
                            </span>
                            <span className="flex-1 leading-snug">
                              {cue.content}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigator.clipboard
                                  ?.writeText(
                                    `[${formatDuration(cue.from)}] ${cue.content}`,
                                  )
                                  .then(() => toast.success("已复制"));
                              }}
                              className="opacity-0 group-hover:opacity-100 p-0.5"
                            >
                              <Copy size={11} />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {inspectorTab === "notes" && (
                <VideoNotesPanel
                  bvid={activeBvid}
                  cid={activeCid}
                  title={activeTitle}
                  owner={detail?.owner_name || video.owner_name}
                  videoRef={videoRef}
                  captureTrigger={noteCaptureTick}
                  onCaptureConsumed={() => setNoteCaptureTick(0)}
                  onJumpTo={(sec, noteCid) => {
                    if (
                      noteCid &&
                      noteCid !== activeCid &&
                      detail?.pages.some((p) => p.cid === noteCid)
                    ) {
                      pendingSeekRef.current = sec;
                      setActiveCid(noteCid);
                      return;
                    }
                    if (videoRef.current) {
                      videoRef.current.currentTime = sec;
                      latestTimeRef.current = sec;
                      setCurrentTime(sec);
                    }
                  }}
                />
              )}
            </div>
          </aside>
        </div>
      </div>

      {/* Real Bilibili Multi-Folder Favorite Picker */}
      <FavFolderModal
        open={favOpen}
        aid={activeAid}
        onClose={() => setFavOpen(false)}
        onSaved={(msg, hasAny) => {
          setDetail((prev) =>
            prev && hasAny !== favorited
              ? {
                  ...prev,
                  favorites: Math.max(0, prev.favorites + (hasAny ? 1 : -1)),
                }
              : prev,
          );
          setFavorited(hasAny);
          toast.success(msg);
        }}
        onRequireLogin={onRequireLogin}
      />

      {/* Comment Picture Multi-Photo Portal Lightbox */}
      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onChangeIndex={(nextIdx) =>
            setLightbox((lb) => (lb ? { ...lb, index: nextIdx } : null))
          }
          onClose={() => setLightbox(null)}
        />
      )}
      {onEnqueueBatchCache && (
        <BatchCacheModal
          open={batchCacheOpen}
          seriesTitle={seriesTitle}
          items={batchCandidates}
          defaultQn={prefs.default_qn || 80}
          onClose={() => setBatchCacheOpen(false)}
          onEnqueue={onEnqueueBatchCache}
        />
      )}
    </div>
  );
}
