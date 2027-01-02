import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { motion, MotionConfig } from "motion/react";
import { listen } from "@tauri-apps/api/event";
import { Toaster, toast } from "sonner";
import { Utensils, Loader2 } from "lucide-react";
import {
  api,
  DEFAULT_PREFS,
  type BangumiDetail,
  type DownloadProgressEvent,
  type LiveRoom,
  type LocalHistoryItem,
  type MessagesBundle,
  type OfflineCacheProgressEvent,
  type OfflinePlayBundle,
  type PublicAccountInfo,
  type SpecialCareAlertEvent,
  type UpSearchItem,
  type UpdateCheckResult,
  type UserPreferences,
  type UserProfile,
  type VideoCard,
} from "./lib/api";
import { CinemaAudioDsp } from "./lib/audioDsp";
import {
  TopGlassDock,
  type NavTab,
  type VideoTabItem,
} from "./components/TopGlassDock";
import { FloatingNavDock } from "./components/FloatingNavDock";
import {
  DownloadQueueDrawer,
  type BatchCacheTask,
} from "./components/DownloadQueueDrawer";
import type { BatchCacheCandidate } from "./components/player/BatchCacheModal";
import {
  BottomAudioPill,
  type AudioQueueTrack,
} from "./components/BottomAudioPill";
import { ALL_PARTITIONS, VideoWall } from "./components/VideoWall";
import { HorizontalRail } from "./components/HorizontalRail";
import { ZenHomeView } from "./components/ZenHomeView";
import { FeedPurifyControls, purifyVideoList } from "./components/FeedPurifyBar";
import {
  QrLoginModal,
  UpdateAvailableModal,
} from "./components/Modals";
import { SettingsCenterModal } from "./components/SettingsCenterModal";
import type { PlaylistContext } from "./components/CinemaPlayer";

// Route & heavy player code-splitting so initial bundle boots lightning-fast!
const CinemaPlayer = lazy(() =>
  import("./components/CinemaPlayer").then((m) => ({ default: m.CinemaPlayer })),
);
const DynamicFeedView = lazy(() =>
  import("./components/DynamicFeedView").then((m) => ({
    default: m.DynamicFeedView,
  })),
);
const BangumiView = lazy(() =>
  import("./components/BangumiView").then((m) => ({ default: m.BangumiView })),
);
const LiveView = lazy(() =>
  import("./components/LiveView").then((m) => ({ default: m.LiveView })),
);
const LiveTheaterOverlay = lazy(() =>
  import("./components/LiveView").then((m) => ({
    default: m.LiveTheaterOverlay,
  })),
);
const LibraryView = lazy(() =>
  import("./components/LibraryView").then((m) => ({ default: m.LibraryView })),
);
const UpSpaceView = lazy(() =>
  import("./components/UpSpaceView").then((m) => ({ default: m.UpSpaceView })),
);
const SearchResultsView = lazy(() =>
  import("./components/SearchResultsView").then((m) => ({
    default: m.SearchResultsView,
  })),
);
const MusicRoomView = lazy(() =>
  import("./components/MusicRoomView").then((m) => ({
    default: m.MusicRoomView,
  })),
);
const MultiScreenView = lazy(() =>
  import("./components/MultiScreenView").then((m) => ({
    default: m.MultiScreenView,
  })),
);
const CommandPalette = lazy(() =>
  import("./components/CommandPalette").then((m) => ({
    default: m.CommandPalette,
  })),
);
const PlayQueueDrawer = lazy(() =>
  import("./components/PlayQueueDrawer").then((m) => ({
    default: m.PlayQueueDrawer,
  })),
);

function LazyFallback() {
  return (
    <div
      className="h-[52vh] flex items-center justify-center gap-2 text-[13px]"
      style={{ color: "var(--fg-muted)" }}
    >
      <Loader2 size={16} className="animate-spin" style={{ color: "var(--brand)" }} />
      <span>正在载入视图…</span>
    </div>
  );
}

interface FeedCacheEntry {
  videos: VideoCard[];
  page: number;
  offset: string;
  subtitle?: string;
}

interface ActivePlayerState {
  card: VideoCard;
  bangumiSeason?: BangumiDetail | null;
  offlineBundle?: OfflinePlayBundle | null;
  playlist?: PlaylistContext | null;
  initialTime?: number;
  fromMealBox?: boolean;
}

type HotSub = "popular" | "weekly" | "precious";

const SLEEP_CYCLE_MINUTES: (number | null)[] = [15, 30, 60, null];

export default function App() {
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [accounts, setAccounts] = useState<PublicAccountInfo[]>([]);

  const [activeTab, setActiveTab] = useState<NavTab>("recommend");
  const [homeRid, setHomeRid] = useState<number>(0);
  const [hotSub, setHotSub] = useState<HotSub>("popular");
  const [rankRid, setRankRid] = useState<number>(0);

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [inSearch, setInSearch] = useState(false);
  const [upSpace, setUpSpace] = useState<{
    mid: number;
    name?: string;
  } | null>(null);
  const [refreshToken, setRefreshToken] = useState(0);

  // Per-view zero-flicker cache
  const [feedCache, setFeedCache] = useState<Record<string, FeedCacheEntry>>(
    {},
  );
  const [loadingKeys, setLoadingKeys] = useState<Record<string, boolean>>({});
  const [errorKeys, setErrorKeys] = useState<Record<string, string | null>>({});
  const [loadingMore, setLoadingMore] = useState(false);
  const feedCacheRef = useRef(feedCache);
  feedCacheRef.current = feedCache;

  const [continueItems, setContinueItems] = useState<LocalHistoryItem[]>([]);
  const [followingUps, setFollowingUps] = useState<UpSearchItem[]>([]);

  // Scroll restoration
  const mainRef = useRef<HTMLElement | null>(null);
  const handleGlobalRefreshRef = useRef<() => void>(() => {});
  const playMusicTrackByIndexRef = useRef<(idx: number) => void>(() => {});
  const audioQueueLenRef = useRef(0);
  const audioIdxRef = useRef(0);
  const scrollMapRef = useRef<Record<string, number>>({});
  const prevViewKeyRef = useRef<string>("recommend");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Active Player + Multi-Step Back Navigation History Stack (Video C -> Video B -> Video A -> Origin!)
  const [activePlayer, setActivePlayer] = useState<ActivePlayerState | null>(null);
  const [playerBackStack, setPlayerBackStack] = useState<ActivePlayerState[]>([]);
  const [upSpaceReturnPlayer, setUpSpaceReturnPlayer] =
    useState<ActivePlayerState | null>(null);
  const [searchReturnPlayer, setSearchReturnPlayer] =
    useState<ActivePlayerState | null>(null);
  const activePlayerRef = useRef<ActivePlayerState | null>(null);
  activePlayerRef.current = activePlayer;

  // v1.1.0 Multi-Tab Background Video Tabs, v1.5.0 Closed-Tab Restore Stack & Recommend Batch Back/Forward History
  const [videoTabs, setVideoTabs] = useState<
    { id: string; card: VideoCard; state: ActivePlayerState; initialTime?: number }[]
  >([]);
  const [closedVideoTabs, setClosedVideoTabs] = useState<
    { id: string; card: VideoCard; state: ActivePlayerState; initialTime?: number }[]
  >([]);
  const closedVideoTabsRef = useRef(closedVideoTabs);
  closedVideoTabsRef.current = closedVideoTabs;
  const [libraryInitialSection, setLibraryInitialSection] = useState<
    "history" | "watch_later" | "offline" | "stats" | "fav" | "bookmarks"
  >("history");
  const [rcmdHistory, setRcmdHistory] = useState<
    Record<string, { batches: VideoCard[][]; idx: number }>
  >({});
  const tabTimeMapRef = useRef<Record<string, number>>({});
  const bossMutedElsRef = useRef<Set<HTMLMediaElement>>(new Set());
  const musicReqIdRef = useRef(0);
  const [scrolledDown, setScrolledDown] = useState(false);
  const [subBarScrolledOut, setSubBarScrolledOut] = useState(false);
  const lastScrollTopRef = useRef(0);
  const [specialCareCount, setSpecialCareCount] = useState(0);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [batchTasks, setBatchTasks] = useState<BatchCacheTask[]>([]);
  const [batchPaused, setBatchPaused] = useState(false);
  const [batchDrawerOpen, setBatchDrawerOpen] = useState(false);
  const batchRunningRef = useRef(false);

  const [directLiveRoom, setDirectLiveRoom] = useState<LiveRoom | null>(null);
  const [playerMinimized, setPlayerMinimized] = useState(false);
  const [downloads, setDownloads] = useState<DownloadProgressEvent[]>([]);
  const [messages, setMessages] = useState<MessagesBundle | null>(null);

  // v1.0.0 Flagship Interactive States: Command Palette, Play Queue, Music Room, Multi-Screen!
  const [cmdOpen, setCmdOpen] = useState(false);
  const [playQueue, setPlayQueue] = useState<VideoCard[]>([]);
  const [playQueueOpen, setPlayQueueOpen] = useState(false);
  const [musicRoomOpen, setMusicRoomOpen] = useState(false);
  const [musicShuffle, setMusicShuffle] = useState(false);
  const [musicRepeat, setMusicRepeat] = useState<"all" | "one">("all");
  const [multiScreen, setMultiScreen] = useState<{
    open: boolean;
    initial: LiveRoom[];
    suggested: LiveRoom[];
  }>({ open: false, initial: [], suggested: [] });
  const lastClipboardSeenRef = useRef<string>("");

  const [loginOpen, setLoginOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  // Companion Audio Radio Queue + WebAudio DSP + Sleep Timer
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioDspRef = useRef<CinemaAudioDsp | null>(null);
  const [audioQueue, setAudioQueue] = useState<AudioQueueTrack[]>([]);
  const [audioIdx, setAudioIdx] = useState(0);
  audioQueueLenRef.current = audioQueue.length;
  audioIdxRef.current = audioIdx;
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [sleepIdx, setSleepIdx] = useState(-1);
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(
    null,
  );

  const feedKey =
    activeTab === "recommend" && homeRid > 0
      ? `region:${homeRid}`
      : activeTab === "hot"
        ? `hot:${hotSub}`
        : activeTab === "ranking"
          ? `rank:${rankRid}`
          : activeTab;
  const viewKey = upSpace
    ? `up:${upSpace.mid}`
    : inSearch
      ? `search:${searchQuery}`
      : prefs.zen_mode && activeTab === "recommend"
        ? "zen"
        : feedKey;

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    if (prevViewKeyRef.current !== viewKey) {
      scrollMapRef.current[prevViewKeyRef.current] = el.scrollTop;
      prevViewKeyRef.current = viewKey;
      const restored = scrollMapRef.current[viewKey] ?? 0;
      el.scrollTop = restored;
      setSubBarScrolledOut(restored > 110);
      setScrolledDown(false);
    }
  }, [viewKey]);

  const applyThemeDom = useCallback((p: UserPreferences) => {
    document.documentElement.setAttribute("data-theme", p.theme);
    const hasWp = p.wallpaper === "custom" && Boolean(p.custom_wallpaper);
    const preset = hasWp
      ? "custom"
      : p.theme_preset || p.backdrop_mode || "acrylic";
    document.documentElement.setAttribute("data-preset", preset);
    const mode = hasWp
      ? "wallpaper"
      : preset === "sky" || preset === "sakura" || preset === "dark_cinema"
        ? "pure"
        : p.backdrop_mode === "mica" || p.backdrop_mode === "pure"
          ? p.backdrop_mode
          : p.wallpaper === "pure"
            ? "pure"
            : "acrylic";
    document.documentElement.setAttribute("data-backdrop", mode);
    document.documentElement.setAttribute("data-wallpaper", hasWp ? "on" : "off");
    const veil = Math.max(0.45, Math.min(0.92, p.glass_opacity ?? 0.68));
    document.documentElement.style.setProperty("--glass-veil", String(veil));
    api
      .setWindowBackdrop(mode, p.theme === "dark", veil)
      .catch(() => {});
  }, []);

  const refreshContinueAndFollowings = useCallback(() => {
    api
      .getLibrary()
      .then((b) => setContinueItems(b.history))
      .catch(() => {});
    // Fetch up to 4 pages (200 followed UPs) so users with large following lists can filter anyone in Dynamic rail
    (async () => {
      try {
        const all: UpSearchItem[] = [];
        const seen = new Set<number>();
        for (let p = 1; p <= 4; p++) {
          const batch = await api.getFollowings(p);
          if (!batch || batch.length === 0) break;
          for (const u of batch) {
            if (!seen.has(u.mid)) {
              seen.add(u.mid);
              all.push(u);
            }
          }
          if (batch.length < 40) break;
        }
        setFollowingUps(all);
      } catch {
        // ignore if not logged in
      }
    })();
  }, []);

  const refreshMessages = useCallback(() => {
    api
      .getMessages()
      .then((m) => setMessages(m))
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .getPrefs()
      .then((p) => {
        const merged = { ...DEFAULT_PREFS, ...p };
        setPrefs(merged);
        applyThemeDom(merged);
      })
      .catch(() => {});
    api
      .getProfile()
      .then((p) => {
        setProfile(p);
        if (p?.logged_in) refreshMessages();
        api.listAccounts().then(setAccounts).catch(() => {});
      })
      .catch(() => {});
    api
      .getSpecialCareUps()
      .then((list) => setSpecialCareCount(list.length))
      .catch(() => {});
    refreshContinueAndFollowings();
  }, [applyThemeDom, refreshContinueAndFollowings, refreshMessages]);

  // Listen to Rust Special Care Radar live/video alerts -> Interactive Liquid Glass Toast!
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<SpecialCareAlertEvent>("special-care-alert", (e) => {
      const a = e.payload;
      if (a.kind === "live") {
        toast(`🔴 ${a.up_name} 开播啦！`, {
          description: a.title,
          duration: 7000,
          action: {
            label: "空降直播间",
            onClick: () => {
              setActivePlayer(null);
              setDirectLiveRoom({
                room_id: a.room_id,
                uid: a.mid,
                uname: a.up_name,
                face: a.face,
                title: a.title,
                cover: a.cover,
                area_name: "特别关心",
                online: 0,
                is_following: true,
              });
            },
          },
        });
      } else {
        toast(`🎬 ${a.up_name} 发布了新视频`, {
          description: a.title,
          duration: 7000,
          action: {
            label: "立即观看",
            onClick: () => {
              if (a.bvid) handleOpenBvid(a.bvid);
            },
          },
        });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Silent startup check for newer GitHub Release (5s after boot)
  useEffect(() => {
    if (prefs.auto_check_update === false) return;
    const tid = window.setTimeout(() => {
      api
        .checkAppUpdate()
        .then((res) => {
          if (res.has_update) setUpdateInfo(res);
        })
        .catch(() => {});
    }, 5200);
    return () => window.clearTimeout(tid);
  }, [prefs.auto_check_update]);

  // Sync 5-Band Parametric EQ & Volume Boost into Companion Radio / MusicRoom WebAudio DSP
  useEffect(() => {
    const el = audioRef.current;
    const eq =
      prefs.eq_gains?.length === 5
        ? prefs.eq_gains
        : ([0, 0, 0, 0, 0] as [number, number, number, number, number]);
    const hasEq = eq.some((g) => Math.abs(g) > 0.05);
    const hasBoost = (prefs.volume_boost || 1.0) > 1.01;
    const hasProfile = (prefs.audio_profile || "normal") !== "normal";
    if (el && (audioDspRef.current || hasEq || hasBoost || hasProfile)) {
      if (!audioDspRef.current) audioDspRef.current = new CinemaAudioDsp();
      audioDspRef.current.attach(
        el,
        prefs.audio_profile || "normal",
        prefs.volume_boost || 1.0,
        eq,
      );
    }
  }, [prefs.eq_gains, prefs.audio_profile, prefs.volume_boost, audioQueue.length]);

  // Silently warm up lazy tab chunks 1.2s after boot so switching tabs is 0ms silky instant!
  useEffect(() => {
    const tid = window.setTimeout(() => {
      import("./components/DynamicFeedView").catch(() => {});
      import("./components/BangumiView").catch(() => {});
      import("./components/LiveView").catch(() => {});
      import("./components/LibraryView").catch(() => {});
      import("./components/UpSpaceView").catch(() => {});
      import("./components/SearchResultsView").catch(() => {});
    }, 1200);
    return () => window.clearTimeout(tid);
  }, []);

  // Global Ctrl+K Command Palette & Debounced Window Geometry Persistence
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((o) => !o);
      }
    };
    let resizeTimer: number | null = null;
    const onResize = () => {
      if (resizeTimer) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        api.saveCurrentWindowBounds().catch(() => {});
      }, 650);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      if (resizeTimer) window.clearTimeout(resizeTimer);
    };
  }, []);

  // Listen to real-time Rust Download Progress, Boss Key, Media Hotkeys & System Tray Audio Toggle
  useEffect(() => {
    let disposed = false;
    const unlisteners: (() => void)[] = [];
    const reg = (p: Promise<() => void>) => {
      p.then((fn) => {
        if (disposed) fn();
        else unlisteners.push(fn);
      }).catch(() => {});
    };

    reg(
      listen<DownloadProgressEvent>("download-progress", (ev) => {
        const p = ev.payload;
        setDownloads((prev) => {
          const idx = prev.findIndex((x) => x.task_id === p.task_id);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = p;
            return copy;
          }
          return [p, ...prev].slice(0, 30);
        });
      }),
    );

    reg(
      listen("tray-toggle-audio", () => {
        const el = audioRef.current;
        if (!el || !el.src) return;
        if (el.paused) el.play().catch(() => {});
        else el.pause();
      }),
    );

    reg(
      listen<boolean>("bilikino-boss-mute", (ev) => {
        if (ev.payload) {
          document.querySelectorAll("video, audio").forEach((m) => {
            const media = m as HTMLMediaElement;
            if (!media.muted) {
              bossMutedElsRef.current.add(media);
            }
            media.pause();
            media.muted = true;
          });
        } else {
          bossMutedElsRef.current.forEach((media) => {
            if (media.isConnected) {
              media.muted = false;
            }
          });
          bossMutedElsRef.current.clear();
        }
      }),
    );

    reg(
      listen<string>("bilikino-media-hotkey", (ev) => {
        const action = ev.payload;
        const aEl = audioRef.current;
        if (aEl && aEl.src) {
          if (action === "toggle") {
            if (aEl.paused) aEl.play().catch(() => {});
            else aEl.pause();
          } else if (action === "next" && audioQueueLenRef.current > 1) {
            const nextIdx = (audioIdxRef.current + 1) % audioQueueLenRef.current;
            playMusicTrackByIndexRef.current(nextIdx);
          } else if (action === "prev" && audioQueueLenRef.current > 1) {
            const prevIdx =
              (audioIdxRef.current - 1 + audioQueueLenRef.current) %
              audioQueueLenRef.current;
            playMusicTrackByIndexRef.current(prevIdx);
          }
          return;
        }
        const vEl = document.querySelector("video");
        if (vEl && action === "toggle") {
          if (vEl.paused) vEl.play().catch(() => {});
          else vEl.pause();
        }
      }),
    );

    reg(
      listen<OfflineCacheProgressEvent>("offline-cache-progress", (ev) => {
        const p = ev.payload;
        setBatchTasks((prev) =>
          prev.map((t) =>
            t.bvid === p.bvid &&
            (t.status === "caching" || t.status === "muxing")
              ? {
                  ...t,
                  pct: p.pct,
                  stage: p.stage,
                  status:
                    p.status === "done"
                      ? "done"
                      : p.status === "error"
                        ? "error"
                        : p.status === "muxing"
                          ? "muxing"
                          : "caching",
                  error: p.error || undefined,
                }
              : t,
          ),
        );
      }),
    );

    return () => {
      disposed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, []);

  // Consume startup bilibili:// or bilikino:// deep-link argument + live single-instance deep-link events
  useEffect(() => {
    const dispatchDeepLink = (raw: string | null) => {
      if (!raw) return;
      const cleaned = raw
        .replace(/^bilikino:\/\//i, "")
        .replace(/^bilibili:\/\/video\//i, "https://www.bilibili.com/video/")
        .replace(/^bilibili:\/\/live\//i, "https://live.bilibili.com/");
      if (cleaned.trim()) {
        window.setTimeout(() => {
          handleSmartSearchSubmit(cleaned.trim());
        }, 350);
      }
    };
    api
      .consumeStartupDeepLink()
      .then((raw) => dispatchDeepLink(raw))
      .catch(() => {});

    let disposed = false;
    let unDeep: (() => void) | null = null;
    listen<string>("bilikino-deep-link", (ev) => {
      dispatchDeepLink(ev.payload);
    })
      .then((fn) => {
        if (disposed) fn();
        else unDeep = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unDeep?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sequential Background Batch Offline Cache Queue Runner
  const handleEnqueueBatchCache = useCallback(
    (selected: BatchCacheCandidate[], qn: number) => {
      if (selected.length === 0) return;
      const added: BatchCacheTask[] = selected.map((it, idx) => ({
        id: `${it.bvid}_${it.cid}_${Date.now()}_${idx}`,
        bvid: it.bvid,
        cid: it.cid,
        title: it.title,
        owner: it.owner,
        coverUrl: it.coverUrl,
        duration: it.duration,
        qn,
        status: "queued",
        pct: 0,
        stage: "等待排队…",
      }));
      setBatchTasks((prev) => [...added, ...prev].slice(0, 120));
      setBatchPaused(false);
      setBatchDrawerOpen(true);
      toast.success(`已将 ${added.length} 集加入后台离线缓存队列`);
    },
    [],
  );

  useEffect(() => {
    if (batchPaused || batchRunningRef.current) return;
    const nextTask = batchTasks.find((t) => t.status === "queued");
    if (!nextTask) return;

    batchRunningRef.current = true;
    setBatchTasks((prev) =>
      prev.map((t) =>
        t.id === nextTask.id
          ? { ...t, status: "caching", pct: 4, stage: "准备拉取音视频流…" }
          : t,
      ),
    );

    api
      .cacheVideoOffline({
        bvid: nextTask.bvid,
        cid: nextTask.cid,
        title: nextTask.title,
        owner: nextTask.owner,
        coverUrl: nextTask.coverUrl,
        duration: nextTask.duration,
        qn: nextTask.qn,
      })
      .then(() => {
        setBatchTasks((prev) =>
          prev.map((t) =>
            t.id === nextTask.id
              ? { ...t, status: "done", pct: 100, stage: "已存入离线片库" }
              : t,
          ),
        );
      })
      .catch((err) => {
        setBatchTasks((prev) =>
          prev.map((t) =>
            t.id === nextTask.id
              ? {
                  ...t,
                  status: "error",
                  stage: "缓存失败",
                  error: String(err),
                }
              : t,
          ),
        );
      })
      .finally(() => {
        batchRunningRef.current = false;
      });
  }, [batchTasks, batchPaused]);

  const blockedUpMids = useMemo(
    () => (prefs.blocked_ups || []).map((u) => u.mid),
    [prefs.blocked_ups],
  );

  const updatePrefs = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        applyThemeDom(next);
        api.savePrefs(next).catch(() => {});
        return next;
      });
    },
    [applyThemeDom],
  );

  useEffect(() => {
    if (sleepRemainingSec === null) return;
    const id = window.setInterval(() => {
      setSleepRemainingSec((cur) => {
        if (cur === null) return null;
        if (cur <= 1) {
          audioRef.current?.pause();
          setSleepIdx(-1);
          toast.info("睡眠定时已到，伴听电台已自动暂停");
          return null;
        }
        return cur - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepRemainingSec !== null]);

  useEffect(() => {
    return () => audioDspRef.current?.dispose();
  }, []);

  const pushPlayerSnapshot = useCallback((cur: ActivePlayerState | null) => {
    if (!cur) return;
    const savedTime = tabTimeMapRef.current[cur.card.bvid] ?? cur.initialTime;
    const snapshot: ActivePlayerState = { ...cur, initialTime: savedTime };
    setPlayerBackStack((prev) => {
      if (prev.length > 0 && prev[prev.length - 1].card.bvid === snapshot.card.bvid) {
        return [...prev.slice(0, -1), snapshot];
      }
      return [...prev.slice(-24), snapshot];
    });
  }, []);

  const handleNavigateBack = useCallback(() => {
    if (directLiveRoom) {
      setDirectLiveRoom(null);
      return;
    }
    if (activePlayer && !playerMinimized) {
      if (playerBackStack.length > 0) {
        const prev = playerBackStack[playerBackStack.length - 1];
        setPlayerBackStack((s) => s.slice(0, -1));
        setActivePlayer(prev);
        return;
      }
      setActivePlayer(null);
      setPlayerMinimized(false);
      refreshContinueAndFollowings();
      return;
    }
    if (upSpace) {
      setUpSpace(null);
      if (upSpaceReturnPlayer) {
        setActivePlayer(upSpaceReturnPlayer);
        setPlayerMinimized(false);
        setUpSpaceReturnPlayer(null);
      }
      return;
    }
    if (inSearch) {
      setInSearch(false);
      setSearchQuery("");
      if (searchReturnPlayer) {
        setActivePlayer(searchReturnPlayer);
        setPlayerMinimized(false);
        setSearchReturnPlayer(null);
      }
    }
  }, [
    directLiveRoom,
    activePlayer,
    playerMinimized,
    playerBackStack,
    upSpace,
    upSpaceReturnPlayer,
    inSearch,
    searchReturnPlayer,
    refreshContinueAndFollowings,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.shiftKey &&
        e.key.toLowerCase() === "t"
      ) {
        e.preventDefault();
        const closed = closedVideoTabsRef.current;
        if (closed.length === 0) return;
        const [last, ...rest] = closed;
        setClosedVideoTabs(rest);
        setVideoTabs((tabs) => {
          if (tabs.some((t) => t.id === last.id)) return tabs;
          return [...tabs.slice(-7), last];
        });
        setDirectLiveRoom(null);
        setPlayerMinimized(false);
        setActivePlayer({
          ...last.state,
          initialTime: tabTimeMapRef.current[last.id] ?? last.initialTime,
        });
        toast.success(`已恢复标签页：${last.card.title.slice(0, 22)}`);
      } else if (
        e.key === "/" &&
        !activePlayer &&
        (e.target as HTMLElement)?.tagName !== "INPUT" &&
        (e.target as HTMLElement)?.tagName !== "TEXTAREA"
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "F5" && !activePlayer) {
        e.preventDefault();
        handleGlobalRefreshRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activePlayer]);

  // Windows Mouse Side-Button Back (Thumb button 3) -> Multi-Step Back Navigation!
  useEffect(() => {
    const onMouseUp = (e: MouseEvent) => {
      if (e.button !== 3) return;
      e.preventDefault();
      handleNavigateBack();
    };
    window.addEventListener("mouseup", onMouseUp);
    return () => window.removeEventListener("mouseup", onMouseUp);
  }, [handleNavigateBack]);

  const fetchFeed = useCallback(
    async (
      tab: NavTab,
      subHot: HotSub,
      rid: number,
      opts?: { append?: boolean; force?: boolean; nextPage?: number; regionRid?: number },
    ) => {
      if (
        tab === "dynamic" ||
        tab === "bangumi" ||
        tab === "live" ||
        tab === "library"
      )
        return;
      const rRid = opts?.regionRid ?? 0;
      const key =
        tab === "recommend" && rRid > 0
          ? `region:${rRid}`
          : tab === "hot"
            ? `hot:${subHot}`
            : tab === "ranking"
              ? `rank:${rid}`
              : tab;
      const existing = feedCacheRef.current[key];
      const append = opts?.append ?? false;
      const force = opts?.force ?? false;

      if (!append && !force && existing && existing.videos.length > 0) return;

      const pn = opts?.nextPage ?? (append ? (existing?.page ?? 1) + 1 : 1);
      if (append) setLoadingMore(true);
      else {
        setLoadingKeys((m) => ({ ...m, [key]: true }));
        setErrorKeys((m) => ({ ...m, [key]: null }));
      }

      try {
        let fetched: VideoCard[] = [];
        let nextOffset = existing?.offset ?? "";
        let subtitle: string | undefined;

        if (tab === "recommend") {
          fetched =
            rRid > 0
              ? await api.getPartitionFeed(rRid, pn)
              : await api.getRecommend(pn);
        } else if (tab === "hot") {
          if (subHot === "popular") {
            fetched = await api.getPopular(pn);
          } else if (subHot === "weekly") {
            const [name, list] = await api.getPopularWeekly();
            subtitle = name;
            fetched = list;
          } else {
            fetched = await api.getPopularPrecious();
          }
        } else if (tab === "ranking") {
          fetched = await api.getRanking(rid);
        }

        setFeedCache((prev) => {
          const cur = prev[key];
          const seen = new Set<string>();
          const dedup = (arr: VideoCard[]) =>
            arr.filter((v) => {
              if (!v.bvid || seen.has(v.bvid)) return false;
              seen.add(v.bvid);
              return true;
            });
          const merged =
            append && cur
              ? [...dedup(cur.videos), ...dedup(fetched)]
              : dedup(fetched);
          return {
            ...prev,
            [key]: { videos: merged, page: pn, offset: nextOffset, subtitle },
          };
        });

        // Push non-append Recommend batch into back/forward history stack (up to 15 batches)
        if (tab === "recommend" && !append && fetched.length > 0) {
          const seenBatch = new Set<string>();
          const cleanBatch = fetched.filter((v) => {
            if (!v.bvid || seenBatch.has(v.bvid)) return false;
            seenBatch.add(v.bvid);
            return true;
          });
          setRcmdHistory((prev) => {
            const cur = prev[key];
            const base = cur ? cur.batches.slice(0, cur.idx + 1) : [];
            const nextBatches = [...base, cleanBatch].slice(-15);
            return {
              ...prev,
              [key]: { batches: nextBatches, idx: nextBatches.length - 1 },
            };
          });
        }
      } catch (e) {
        setErrorKeys((m) => ({ ...m, [key]: String(e) }));
      } finally {
        if (append) setLoadingMore(false);
        else setLoadingKeys((m) => ({ ...m, [key]: false }));
      }
    },
    [],
  );

  useEffect(() => {
    if (inSearch || upSpace) return;
    if (prefs.zen_mode && activeTab === "recommend") return;
    fetchFeed(activeTab, hotSub, rankRid, { regionRid: homeRid });
  }, [activeTab, homeRid, hotSub, rankRid, inSearch, upSpace, prefs.zen_mode, fetchFeed]);

  const playAudioTrack = useCallback((track: AudioQueueTrack, startAt = 0) => {
    setTimeout(() => {
      if (!audioRef.current) return;
      audioRef.current.src = track.audioUrl;
      audioRef.current.currentTime = startAt;
      audioRef.current.play().catch(() => {});
    }, 30);
  }, []);

  // Windows SMTC Media Controls for Companion Audio Radio (when CinemaPlayer isn't active)
  useEffect(() => {
    const cur = audioQueue[audioIdx];
    if (activePlayer || !cur || !("mediaSession" in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: cur.title,
        artist: "BiliKino 伴听电台",
        artwork: cur.cover
          ? [{ src: cur.cover, sizes: "512x288", type: "image/webp" }]
          : [],
      });
      ms.setActionHandler("play", () => audioRef.current?.play().catch(() => {}));
      ms.setActionHandler("pause", () => audioRef.current?.pause());
      ms.setActionHandler("previoustrack", () => {
        if (audioQueue.length < 2) return;
        const prevIdx = (audioIdx - 1 + audioQueue.length) % audioQueue.length;
        setAudioIdx(prevIdx);
        playAudioTrack(audioQueue[prevIdx], 0);
      });
      ms.setActionHandler("nexttrack", () => {
        if (audioQueue.length < 2) return;
        const nextIdx = (audioIdx + 1) % audioQueue.length;
        setAudioIdx(nextIdx);
        playAudioTrack(audioQueue[nextIdx], 0);
      });
    } catch {
      // ignore
    }
  }, [activePlayer, audioQueue, audioIdx, playAudioTrack]);

  const handleOpenBangumiSeason = useCallback((season: BangumiDetail) => {
    const first = season.episodes[0];
    if (!first) return;
    audioRef.current?.pause();
    setAudioPlaying(false);
    setDirectLiveRoom(null);
    setPlayerMinimized(false);
    setActivePlayer({
      card: {
        bvid: first.bvid,
        aid: first.aid,
        cid: first.cid,
        title: `${season.title} · 第${first.title}话`,
        cover: first.cover || season.cover,
        owner_name: season.title,
        owner_mid: 0,
        owner_face: "",
        views: 0,
        danmaku: 0,
        duration: first.duration,
        pubdate: 0,
        badge: first.badge,
      },
      bangumiSeason: season,
      playlist: null,
    });
  }, []);

  const handlePlayVideo = useCallback(
    (card: VideoCard, initialTime?: number, opts?: { preserveBackStack?: boolean }) => {
      const cur = activePlayerRef.current;
      if (opts?.preserveBackStack && cur && cur.card.bvid !== card.bvid) {
        pushPlayerSnapshot(cur);
      } else if (!opts?.preserveBackStack) {
        setPlayerBackStack([]);
      }
      audioRef.current?.pause();
      setAudioPlaying(false);
      setDirectLiveRoom(null);
      setPlayerMinimized(false);
      setActivePlayer({ card, bangumiSeason: null, playlist: null, initialTime });
    },
    [pushPlayerSnapshot],
  );

  const handlePlayPlaylist = useCallback(
    (title: string, items: VideoCard[], startIndex = 0) => {
      if (items.length === 0) return;
      const idx = Math.max(0, Math.min(items.length - 1, startIndex));
      setPlayerBackStack([]);
      audioRef.current?.pause();
      setAudioPlaying(false);
      setDirectLiveRoom(null);
      setPlayerMinimized(false);
      setActivePlayer({
        card: items[idx],
        bangumiSeason: null,
        playlist: { title, items, currentIndex: idx },
      });
    },
    [],
  );

  const handleOpenBvid = useCallback(
    async (bvid: string) => {
      const tid = toast.loading(`正在直达 ${bvid}…`);
      try {
        const d = await api.getVideoDetail(bvid);
        toast.dismiss(tid);
        handlePlayVideo(
          {
            bvid: d.bvid,
            aid: d.aid,
            cid: d.cid,
            title: d.title,
            cover: d.cover,
            owner_name: d.owner_name,
            owner_mid: d.owner_mid,
            owner_face: d.owner_face,
            views: d.views,
            danmaku: d.danmaku,
            duration: d.duration,
            pubdate: d.pubdate,
            badge: "",
          },
          undefined,
          { preserveBackStack: Boolean(activePlayerRef.current && !playerMinimized) },
        );
      } catch (e) {
        toast.error(String(e), { id: tid });
      }
    },
    [handlePlayVideo, playerMinimized],
  );

  const handleSmartSearchSubmit = useCallback(
    async (raw: string) => {
      const kw = raw.trim();
      if (!kw) return;
      const looksLikeDirect =
        /BV1[0-9A-Za-z]{9}/i.test(kw) ||
        /\b(av|ss|ep)\d{2,}\b/i.test(kw) ||
        /bilibili\.com|b23\.tv/i.test(kw);

      if (looksLikeDirect) {
        const tid = toast.loading("正在解析 B站链接 / 编号…");
        try {
          const res = await api.resolveInput(kw);
          toast.dismiss(tid);
          if (res.kind === "video" && res.bvid) {
            await handleOpenBvid(res.bvid);
            return;
          }
          if (res.kind === "bangumi" && res.season_id > 0) {
            const season = await api.getBangumiDetail(res.season_id);
            if (season.episodes.length > 0) {
              handleOpenBangumiSeason(season);
              return;
            }
          }
          if (res.kind === "live" && res.room_id > 0) {
            setActivePlayer(null);
            setDirectLiveRoom({
              room_id: res.room_id,
              uid: 0,
              uname: `直播间 #${res.room_id}`,
              face: "",
              title: `直播间 #${res.room_id}`,
              cover: "",
              area_name: "直达直播间",
              online: 0,
              is_following: false,
            });
            return;
          }
        } catch {
          toast.dismiss(tid);
        }
      }

      setActivePlayer(null);
      setPlayerBackStack([]);
      setUpSpaceReturnPlayer(null);
      setSearchReturnPlayer(null);
      setDirectLiveRoom(null);
      setUpSpace(null);
      setSearchQuery(kw);
      setInSearch(true);
    },
    [handleOpenBvid, handleOpenBangumiSeason],
  );

  const handleBlockUp = useCallback(
    (mid: number, name: string) => {
      if (!mid) return;
      const prevList = prefs.blocked_ups || [];
      if (prevList.some((u) => u.mid === mid)) return;
      const nextList = [...prevList, { mid, name: name || `UP #${mid}` }];
      updatePrefs({ blocked_ups: nextList });
      toast.success(`已屏蔽 UP 主「${name}」`, {
        action: {
          label: "撤销",
          onClick: () =>
            updatePrefs({
              blocked_ups: nextList.filter((u) => u.mid !== mid),
            }),
        },
      });
    },
    [prefs.blocked_ups, updatePrefs],
  );

  // One-click Keyword Purity Blocker from right-click menu
  const handleBlockKeyword = useCallback(
    (keyword: string) => {
      const clean = keyword.trim();
      if (!clean) return;
      const existing = (prefs.blocked_keywords || "")
        .split(/[,，\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (existing.some((k) => k.toLowerCase() === clean.toLowerCase())) {
        toast.info(`关键词「${clean}」已在屏蔽列表`);
        return;
      }
      const nextStr = [...existing, clean].join(", ");
      updatePrefs({ blocked_keywords: nextStr });
      toast.success(`已屏蔽关键词「${clean}」`, {
        action: {
          label: "撤销",
          onClick: () => updatePrefs({ blocked_keywords: existing.join(", ") }),
        },
      });
    },
    [prefs.blocked_keywords, updatePrefs],
  );

  // Multi-Tab Background Video Tabs + One-Click Pop-out Glass Window
  const handleOpenInTab = useCallback((v: VideoCard) => {
    setVideoTabs((prev) => {
      if (prev.some((t) => t.id === v.bvid)) {
        toast.info(`「${v.title.slice(0, 18)}」已在后台标签栏`);
        return prev;
      }
      toast.success(`已后台打开标签：${v.title.slice(0, 22)}`, {
        action: {
          label: "立即切入",
          onClick: () => {
            setDirectLiveRoom(null);
            setPlayerMinimized(false);
            setActivePlayer({ card: v, bangumiSeason: null, playlist: null });
          },
        },
      });
      return [
        ...prev.slice(-7),
        { id: v.bvid, card: v, state: { card: v, bangumiSeason: null, playlist: null } },
      ];
    });
  }, []);

  const handlePopoutVideo = useCallback(async (v: VideoCard) => {
    try {
      await api.openPopoutWindow("video", v.bvid, v.title);
      toast.success("已拆出独立置顶液态玻璃小窗");
    } catch (e) {
      toast.error(String(e));
    }
  }, []);

  const handlePlayOfflineBundle = useCallback((bundle: OfflinePlayBundle) => {
    setDirectLiveRoom(null);
    setPlayerMinimized(false);
    setActivePlayer({
      card: {
        bvid: bundle.item.bvid,
        aid: 0,
        cid: bundle.item.cid,
        title: bundle.item.title,
        cover: bundle.cover_url,
        owner_name: bundle.item.owner,
        owner_mid: 0,
        owner_face: "",
        views: 0,
        danmaku: bundle.danmaku.length,
        duration: bundle.item.duration,
        pubdate: bundle.item.cached_at,
        badge: "离线",
      },
      bangumiSeason: null,
      offlineBundle: bundle,
      playlist: null,
    });
  }, []);

  // Opt-in Strict Clipboard Sniffer (OFF by default; only matches a clean single-line Bilibili URL or BV ID!)
  useEffect(() => {
    if (!prefs.clipboard_sniff) return;
    // Capture current clipboard as baseline so pre-existing text never pops up immediately
    navigator.clipboard
      ?.readText()
      .then((t) => {
        if (t && !lastClipboardSeenRef.current) {
          lastClipboardSeenRef.current = t.trim();
        }
      })
      .catch(() => {});

    const onFocus = async () => {
      try {
        const txt = (await navigator.clipboard?.readText())?.trim() || "";
        if (
          !txt ||
          txt.length > 120 ||
          /\s/.test(txt) ||
          txt === lastClipboardSeenRef.current
        )
          return;
        const isPureBiliLink =
          /^BV1[0-9A-Za-z]{9}$/i.test(txt) ||
          /^https?:\/\/(?:www\.|m\.)?(?:bilibili\.com\/(?:video|bangumi\/play)\/|live\.bilibili\.com\/\d+|b23\.tv\/)\S+$/i.test(
            txt,
          );
        if (!isPureBiliLink) return;
        lastClipboardSeenRef.current = txt;
        toast("检测到剪贴板 B站链接", {
          description: txt.slice(0, 56),
          duration: 4500,
          action: {
            label: "立即播放",
            onClick: () => handleSmartSearchSubmit(txt),
          },
        });
      } catch {
        // clipboard permission silently ignored
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [prefs.clipboard_sniff, handleSmartSearchSubmit]);

  // Multi-Account Instant Switcher
  const handleSwitchAccount = useCallback(
    async (mid: number) => {
      const tid = toast.loading("正在切换 B站账号…");
      try {
        const nextProfile = await api.switchAccount(mid);
        setProfile(nextProfile);
        api.listAccounts().then(setAccounts).catch(() => {});
        setFeedCache({});
        refreshContinueAndFollowings();
        refreshMessages();
        toast.success(`已切换至账号：${nextProfile.uname}`, { id: tid });
        setRefreshToken((t) => t + 1);
        fetchFeed(activeTab, hotSub, rankRid, { force: true, regionRid: homeRid });
      } catch (e) {
        toast.error(String(e), { id: tid });
      }
    },
    [
      refreshContinueAndFollowings,
      refreshMessages,
      fetchFeed,
      activeTab,
      hotSub,
      rankRid,
      homeRid,
    ],
  );

  // Point-and-Order Play Queue (点菜式待播队列)
  const handleAddToPlayQueue = useCallback((v: VideoCard) => {
    setPlayQueue((prev) => {
      if (prev.some((x) => x.bvid === v.bvid)) {
        toast.info("已在待播队列中");
        return prev;
      }
      toast.success(`已加入待播队列（共 ${prev.length + 1} 个）`, {
        action: { label: "查看队列", onClick: () => setPlayQueueOpen(true) },
      });
      return [...prev, v];
    });
  }, []);

  // Dislike Feedback to Bilibili Algorithm + Remove Immediately
  const handleDislikeVideo = useCallback(async (v: VideoCard) => {
    setFeedCache((prev) => {
      const copy = { ...prev };
      for (const k of Object.keys(copy)) {
        copy[k] = {
          ...copy[k],
          videos: copy[k].videos.filter((x) => x.bvid !== v.bvid),
        };
      }
      return copy;
    });
    await api.actionDislikeRcmd(v.aid || 0).catch(() => {});
    toast.success("已反馈「不感兴趣」并移除该卡片");
  }, []);

  // Meal Blind Box (下饭盲盒): instant from cache (zero stuck loading toast!), safe in-place replacement when fetching
  const handleMealBlindBox = useCallback(async () => {
    const pool: VideoCard[] = [
      ...(feedCacheRef.current["recommend"]?.videos || []),
      ...(feedCacheRef.current["hot:weekly"]?.videos || []),
      ...(feedCacheRef.current["hot:popular"]?.videos || []),
    ];
    const cachedCandidates = pool.filter(
      (v) => v.duration >= 540 && v.duration <= 1800,
    );
    if (cachedCandidates.length >= 2) {
      const chosen =
        cachedCandidates[Math.floor(Math.random() * cachedCandidates.length)];
      if (activePlayerRef.current && !playerMinimized && activePlayerRef.current.card.bvid !== chosen.bvid) {
        pushPlayerSnapshot(activePlayerRef.current);
      }
      setPlayerMinimized(false);
      setDirectLiveRoom(null);
      setActivePlayer({
        card: chosen,
        bangumiSeason: null,
        playlist: null,
        fromMealBox: true,
      });
      toast.success(`下饭开播：${chosen.title}`, { duration: 2600 });
      return;
    }

    const tid = toast.loading("正在挑一道 10–25 分钟下饭好菜…");
    try {
      const [, weekly] = await api
        .getPopularWeekly()
        .catch(() => ["", []] as [string, VideoCard[]]);
      const fresh = await api
        .getRecommend(Math.floor(Math.random() * 10) + 1)
        .catch(() => [] as VideoCard[]);
      const combined = [...pool, ...weekly, ...fresh];
      let candidates = combined.filter(
        (v) => v.duration >= 480 && v.duration <= 2100,
      );
      if (candidates.length === 0) candidates = combined;
      if (candidates.length === 0) {
        toast.error("暂时没有找到合适视频，请稍后再试", {
          id: tid,
          duration: 2800,
        });
        return;
      }
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      if (activePlayerRef.current && !playerMinimized && activePlayerRef.current.card.bvid !== chosen.bvid) {
        pushPlayerSnapshot(activePlayerRef.current);
      }
      setPlayerMinimized(false);
      setDirectLiveRoom(null);
      setActivePlayer({
        card: chosen,
        bangumiSeason: null,
        playlist: null,
        fromMealBox: true,
      });
      toast.success(`下饭开播：${chosen.title}`, { id: tid, duration: 2600 });
    } catch (e) {
      toast.error(String(e), { id: tid, duration: 3000 });
    }
  }, [playerMinimized, pushPlayerSnapshot]);

  // Turn any VideoCard[] (Favorite Folder / Play Queue) directly into Music Room!
  const handleOpenMusicRoomWithList = useCallback(
    async (items: VideoCard[]) => {
      if (items.length === 0) return;
      const tid = toast.loading("正在为你准备液态玻璃音乐房…");
      try {
        const first = items[0];
        let cid = first.cid;
        if (!cid) {
          const d = await api.getVideoDetail(first.bvid);
          cid = d.pages[0]?.cid || d.cid;
        }
        const info = await api.getPlayInfo(first.bvid, cid, 64, false, false);
        if (!info.audio_url) {
          toast.error("首个视频暂无独立音频流", { id: tid });
          return;
        }
        const tracks: AudioQueueTrack[] = items.slice(0, 40).map((it, idx) => ({
          bvid: it.bvid,
          title: it.title,
          cover: it.cover,
          audioUrl: idx === 0 ? info.audio_url! : "",
        }));
        setActivePlayer(null);
        setDirectLiveRoom(null);
        setPlayerMinimized(false);
        setAudioQueue(tracks);
        setAudioIdx(0);
        setAudioPlaying(true);
        playAudioTrack(tracks[0], 0);
        setMusicRoomOpen(true);
        toast.dismiss(tid);
      } catch (e) {
        toast.error(String(e), { id: tid });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const pickNextMusicIdx = useCallback(
    (curIdx: number, len: number) => {
      if (len <= 1) return 0;
      if (!musicShuffle) return (curIdx + 1) % len;
      let next = Math.floor(Math.random() * (len - 1));
      if (next >= curIdx) next += 1;
      return next;
    },
    [musicShuffle],
  );

  // Resolve audioUrl lazily when switching tracks in Music Room!
  const playMusicTrackByIndex = useCallback(
    async (nextIdx: number) => {
      const target = audioQueue[nextIdx];
      if (!target) return;
      const reqId = ++musicReqIdRef.current;
      setAudioIdx(nextIdx);
      if (target.audioUrl) {
        playAudioTrack(target, 0);
        return;
      }
      try {
        const d = await api.getVideoDetail(target.bvid);
        if (reqId !== musicReqIdRef.current) return;
        const cid = d.pages[0]?.cid || d.cid;
        const info = await api.getPlayInfo(target.bvid, cid, 64, false, false);
        if (reqId !== musicReqIdRef.current) return;
        if (info.audio_url) {
          const updated = { ...target, audioUrl: info.audio_url };
          setAudioQueue((prev) =>
            prev.map((t, i) => (i === nextIdx ? updated : t)),
          );
          playAudioTrack(updated, 0);
        } else {
          toast.error(`《${target.title}》暂无独立音轨，已跳过`);
          if (audioQueue.length > 1) {
            playMusicTrackByIndex(pickNextMusicIdx(nextIdx, audioQueue.length));
          }
        }
      } catch {
        if (reqId === musicReqIdRef.current) {
          toast.error(`无法解析《${target.title}》音轨`);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [audioQueue, pickNextMusicIdx],
  );

  playMusicTrackByIndexRef.current = playMusicTrackByIndex;

  const handleOpenUpSpace = useCallback(
    (mid: number, fallbackName?: string) => {
      const cur = activePlayerRef.current;
      if (cur && !playerMinimized) {
        const savedTime =
          tabTimeMapRef.current[cur.card.bvid] ?? cur.initialTime;
        setUpSpaceReturnPlayer({ ...cur, initialTime: savedTime });
      } else {
        setUpSpaceReturnPlayer(null);
      }
      setActivePlayer(null);
      setUpSpace({ mid, name: fallbackName });
    },
    [playerMinimized],
  );

  const handleToggleWatchLater = async (v: VideoCard) => {
    try {
      await api.syncWatchLater(v.bvid, true, {
        aid: v.aid,
        bvid: v.bvid,
        cid: v.cid,
        title: v.title,
        cover: v.cover,
        owner_name: v.owner_name,
        duration: v.duration,
        progress: 0,
        updated_at: Math.floor(Date.now() / 1000),
      });
      toast.success("已同步加入 B站云端稍后再看");
      refreshContinueAndFollowings();
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleQueueAudio = useCallback(
    async (v: VideoCard) => {
      const loadingId = toast.loading("正在解析纯音频轨…");
      try {
        let cid = v.cid;
        if (!cid) {
          const d = await api.getVideoDetail(v.bvid);
          cid = d.pages[0]?.cid || d.cid;
        }
        const info = await api.getPlayInfo(v.bvid, cid, 64, false, false);
        if (!info.audio_url) {
          toast.error("该视频暂未提供独立纯音频流", { id: loadingId });
          return;
        }
        const track: AudioQueueTrack = {
          bvid: v.bvid,
          title: v.title,
          cover: v.cover,
          audioUrl: info.audio_url,
        };
        setAudioQueue((prev) => {
          const next = [...prev.filter((t) => t.bvid !== track.bvid), track];
          if (prev.length === 0) {
            setAudioIdx(0);
            playAudioTrack(track, 0);
            toast.success(`开始伴听：${v.title}`, { id: loadingId });
          } else {
            toast.success(`已加入伴听队列（共 ${next.length} 首）`, {
              id: loadingId,
            });
          }
          return next;
        });
      } catch (e) {
        toast.error(String(e), { id: loadingId });
      }
    },
    [playAudioTrack],
  );

  const handleEnterAudioCompanion = (payload: {
    bvid: string;
    title: string;
    cover: string;
    audioUrl: string;
    currentTime: number;
  }) => {
    setActivePlayer(null);
    const track: AudioQueueTrack = {
      bvid: payload.bvid,
      title: payload.title,
      cover: payload.cover,
      audioUrl: payload.audioUrl,
    };
    setAudioQueue((prev) => [
      track,
      ...prev.filter((t) => t.bvid !== track.bvid),
    ]);
    setAudioIdx(0);
    setAudioPlaying(true);
    playAudioTrack(track, payload.currentTime);
    toast.success("已切入纯音频伴听电台");
  };

  const handleToggleZenMode = () => {
    const next = !prefs.zen_mode;
    updatePrefs({ zen_mode: next });
    if (next && !["recommend", "dynamic", "library"].includes(activeTab)) {
      setActiveTab("recommend");
    }
    toast.success(next ? "已开启专注模式" : "已恢复推荐主页");
  };

  const handleToggleGhostMode = useCallback(() => {
    const next = !prefs.ghost_mode;
    updatePrefs({ ghost_mode: next });
    if (next) {
      toast.success("已开启无痕幽灵观影：不上报播放历史与心跳，不污染首页算法");
    } else {
      toast.info("已关闭无痕幽灵模式，恢复正常云端进度同步");
    }
  }, [prefs.ghost_mode, updatePrefs]);

  const handleCloseVideoTab = useCallback(
    (id: string) => {
      const savedPos = tabTimeMapRef.current[id];
      const target =
        videoTabs.find((t) => t.id === id) ||
        (activePlayer?.card.bvid === id
          ? {
              id,
              card: activePlayer.card,
              state: activePlayer,
              initialTime: savedPos ?? activePlayer.initialTime,
            }
          : null);
      if (target) {
        const entry = {
          ...target,
          initialTime: savedPos ?? target.initialTime,
        };
        setClosedVideoTabs((prev) =>
          [entry, ...prev.filter((x) => x.id !== entry.id)].slice(0, 12),
        );
      }
      const remaining = videoTabs.filter((t) => t.id !== id);
      setVideoTabs(remaining);
      if (activePlayer?.card.bvid === id) {
        if (remaining.length > 0) {
          const nextTab = remaining[remaining.length - 1];
          setActivePlayer({
            ...nextTab.state,
            initialTime:
              tabTimeMapRef.current[nextTab.id] ?? nextTab.initialTime,
          });
        } else {
          setActivePlayer(null);
          setPlayerMinimized(false);
        }
      }
    },
    [videoTabs, activePlayer],
  );

  const handleCloseAllVideoTabs = useCallback(() => {
    const toArchive = [...videoTabs];
    if (
      activePlayer &&
      !activePlayer.offlineBundle &&
      !toArchive.some((t) => t.id === activePlayer.card.bvid)
    ) {
      toArchive.push({
        id: activePlayer.card.bvid,
        card: activePlayer.card,
        state: activePlayer,
        initialTime:
          tabTimeMapRef.current[activePlayer.card.bvid] ??
          activePlayer.initialTime,
      });
    }
    if (toArchive.length > 0) {
      setClosedVideoTabs((prev) =>
        [...toArchive.slice().reverse(), ...prev].slice(0, 12),
      );
    }
    setVideoTabs([]);
    if (activePlayer && !activePlayer.offlineBundle) {
      setActivePlayer(null);
      setPlayerMinimized(false);
    }
    toast.info("已清空全部视频标签页（Ctrl+Shift+T 可恢复）");
  }, [videoTabs, activePlayer]);

  const handleReopenClosedTab = useCallback(() => {
    const closed = closedVideoTabsRef.current;
    if (closed.length === 0) return;
    const [last, ...rest] = closed;
    setClosedVideoTabs(rest);
    setVideoTabs((tabs) => {
      if (tabs.some((t) => t.id === last.id)) return tabs;
      return [...tabs.slice(-7), last];
    });
    setDirectLiveRoom(null);
    setPlayerMinimized(false);
    setActivePlayer({
      ...last.state,
      initialTime: tabTimeMapRef.current[last.id] ?? last.initialTime,
    });
    toast.success(`已恢复标签页：${last.card.title.slice(0, 22)}`);
  }, []);

  const followedMidSet = useMemo(
    () => new Set(followingUps.map((u) => u.mid)),
    [followingUps],
  );

  const currentEntry = feedCache[feedKey];
  const rawCurrentVideos = currentEntry?.videos ?? [];
  const { items: currentVideos, hiddenCount: currentPurifyHidden } = useMemo(() => {
    if (activeTab !== "recommend") {
      return { items: rawCurrentVideos, hiddenCount: 0 };
    }
    return purifyVideoList(rawCurrentVideos, prefs, followedMidSet);
  }, [activeTab, rawCurrentVideos, prefs, followedMidSet]);

  const activeBatchState = rcmdHistory[feedKey];
  const handlePrevRcmdBatch = useCallback(() => {
    const st = rcmdHistory[feedKey];
    if (!st || st.idx <= 0) return;
    const nextIdx = st.idx - 1;
    const targetBatch = st.batches[nextIdx];
    setRcmdHistory((prev) => ({
      ...prev,
      [feedKey]: { ...prev[feedKey], idx: nextIdx },
    }));
    setFeedCache((prev) => ({
      ...prev,
      [feedKey]: {
        ...(prev[feedKey] ?? { page: 1, offset: "" }),
        videos: targetBatch,
      },
    }));
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [rcmdHistory, feedKey]);

  const handleNextRcmdBatch = useCallback(() => {
    const st = rcmdHistory[feedKey];
    if (!st || st.idx >= st.batches.length - 1) return;
    const nextIdx = st.idx + 1;
    const targetBatch = st.batches[nextIdx];
    setRcmdHistory((prev) => ({
      ...prev,
      [feedKey]: { ...prev[feedKey], idx: nextIdx },
    }));
    setFeedCache((prev) => ({
      ...prev,
      [feedKey]: {
        ...(prev[feedKey] ?? { page: 1, offset: "" }),
        videos: targetBatch,
      },
    }));
    mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [rcmdHistory, feedKey]);
  const currentError = errorKeys[feedKey] ?? null;
  const isCurrentLoading = Boolean(
    activeTab === "dynamic" ||
      activeTab === "bangumi" ||
      activeTab === "live" ||
      activeTab === "library"
      ? false
      : prefs.zen_mode && activeTab === "recommend"
        ? false
        : loadingKeys[feedKey] || (!currentEntry && !currentError),
  );

  const handleGlobalRefresh = () => {
    if (
      upSpace ||
      inSearch ||
      activeTab === "dynamic" ||
      activeTab === "bangumi" ||
      activeTab === "live" ||
      activeTab === "library"
    ) {
      setRefreshToken((t) => t + 1);
      return;
    }
    if (prefs.zen_mode && activeTab === "recommend") {
      refreshContinueAndFollowings();
      return;
    }
    const nextPage =
      activeTab === "recommend" ? (currentEntry?.page ?? 1) + 1 : 1;
    if (activeTab === "recommend") {
      mainRef.current?.scrollTo({ top: 0, behavior: "smooth" });
    }
    fetchFeed(activeTab, hotSub, rankRid, {
      force: true,
      nextPage,
      regionRid: homeRid,
    });
  };
  handleGlobalRefreshRef.current = handleGlobalRefresh;

  const viewingPastBatch = Boolean(
    activeTab === "recommend" &&
      activeBatchState &&
      activeBatchState.idx < activeBatchState.batches.length - 1,
  );

  const canLoadMore =
    !isCurrentLoading &&
    !inSearch &&
    !upSpace &&
    !viewingPastBatch &&
    ((activeTab === "recommend" && !prefs.zen_mode) ||
      (activeTab === "hot" && hotSub === "popular") ||
      (activeTab === "dynamic" && (currentEntry?.offset?.length ?? 0) > 0));

  const isFullPlayer = Boolean(activePlayer && !playerMinimized);
  const canGoBack = Boolean(
    isFullPlayer || Boolean(directLiveRoom) || upSpace || inSearch,
  );
  const contextLabel =
    isFullPlayer && activePlayer
      ? activePlayer.bangumiSeason?.title || activePlayer.card.title
      : directLiveRoom
        ? directLiveRoom.title ||
          directLiveRoom.uname ||
          `直播间 #${directLiveRoom.room_id}`
        : upSpace
          ? upSpace.name || `UP #${upSpace.mid}`
          : inSearch
            ? `搜索「${searchQuery}」`
            : undefined;

  const hasWallpaper =
    prefs.wallpaper === "custom" && Boolean(prefs.custom_wallpaper);

  const topVideoTabs: VideoTabItem[] = useMemo(() => {
    const map = new Map<string, VideoTabItem>();
    for (const t of videoTabs) {
      map.set(t.id, {
        id: t.id,
        bvid: t.card.bvid,
        title: t.card.title,
        cover: t.card.cover,
        active: Boolean(
          isFullPlayer && activePlayer && activePlayer.card.bvid === t.id,
        ),
      });
    }
    if (activePlayer && !activePlayer.offlineBundle && map.size > 0 && !map.has(activePlayer.card.bvid)) {
      map.set(activePlayer.card.bvid, {
        id: activePlayer.card.bvid,
        bvid: activePlayer.card.bvid,
        title: activePlayer.card.title,
        cover: activePlayer.card.cover,
        active: isFullPlayer,
      });
    }
    return Array.from(map.values());
  }, [videoTabs, activePlayer, isFullPlayer]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell relative w-full h-full overflow-hidden">
        {/* Optional Real Local Photo OR Dynamic Looping Video Wallpaper Layer */}
        {hasWallpaper && (
          <div className="pointer-events-none fixed inset-0 z-0">
            {prefs.custom_wallpaper.startsWith("data:video/") ? (
              <video
                src={prefs.custom_wallpaper}
                autoPlay
                loop
                muted
                playsInline
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={prefs.custom_wallpaper}
                alt=""
                className="w-full h-full object-cover"
              />
            )}
            <div
              className="absolute inset-0"
              style={{
                background: "var(--wallpaper-scrim)",
                backdropFilter: "blur(10px)",
              }}
            />
          </div>
        )}

        <audio
          ref={audioRef}
          crossOrigin="anonymous"
          onPlay={() => setAudioPlaying(true)}
          onPause={() => setAudioPlaying(false)}
          onEnded={() => {
            if (musicRepeat === "one" && audioQueue[audioIdx]) {
              playMusicTrackByIndex(audioIdx);
              return;
            }
            if (audioQueue.length > 1) {
              playMusicTrackByIndex(pickNextMusicIdx(audioIdx, audioQueue.length));
            } else {
              setAudioPlaying(false);
            }
          }}
        />

        {/* TOP PROGRESSIVE SCRIM (Whisper-thin edge fade so thumbnails refract vividly through glass!) */}
        {!isFullPlayer && !directLiveRoom && (
          <div className="top-progressive-scrim" />
        )}

        {/* FLOATING LIQUID GLASS CAPSULES TOP BAR */}
        <TopGlassDock
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (activePlayer && !playerMinimized) setActivePlayer(null);
            setPlayerBackStack([]);
            setUpSpaceReturnPlayer(null);
            setSearchReturnPlayer(null);
            setDirectLiveRoom(null);
            setUpSpace(null);
            setInSearch(false);
            if (tab === "library") setLibraryInitialSection("history");
            setActiveTab(tab);
          }}
          zenMode={prefs.zen_mode}
          onToggleZenMode={handleToggleZenMode}
          inPlayer={isFullPlayer || Boolean(directLiveRoom)}
          contextLabel={contextLabel}
          canGoBack={canGoBack}
          backTooltip={
            isFullPlayer && playerBackStack.length > 0
              ? `返回上一个视频：${playerBackStack[playerBackStack.length - 1].card.title}`
              : directLiveRoom
                ? "退出直播间"
                : upSpace && upSpaceReturnPlayer
                  ? `返回视频：${upSpaceReturnPlayer.card.title}`
                  : inSearch && searchReturnPlayer
                    ? `返回视频：${searchReturnPlayer.card.title}`
                    : "返回"
          }
          onGoBack={handleNavigateBack}
          videoTabs={topVideoTabs}
          closedTabsCount={closedVideoTabs.length}
          onSwitchVideoTab={(id) => {
            if (activePlayer && activePlayer.card.bvid === id) {
              setDirectLiveRoom(null);
              setPlayerMinimized(false);
              return;
            }
            // Preserve the currently playing video in tabs along with its full context & live playback position!
            if (
              activePlayer &&
              !activePlayer.offlineBundle &&
              activePlayer.card.bvid !== id
            ) {
              const curBvid = activePlayer.card.bvid;
              const curPos =
                tabTimeMapRef.current[curBvid] ?? activePlayer.initialTime;
              const curSnapshot: ActivePlayerState = {
                ...activePlayer,
                initialTime: curPos,
              };
              setVideoTabs((prev) => {
                if (prev.some((t) => t.id === curBvid)) {
                  return prev.map((t) =>
                    t.id === curBvid
                      ? { ...t, state: curSnapshot, initialTime: curPos }
                      : t,
                  );
                }
                return [
                  ...prev.slice(-7),
                  {
                    id: curBvid,
                    card: activePlayer.card,
                    state: curSnapshot,
                    initialTime: curPos,
                  },
                ];
              });
            }
            const found = videoTabs.find((t) => t.id === id);
            if (found) {
              setDirectLiveRoom(null);
              setPlayerMinimized(false);
              setActivePlayer({
                ...found.state,
                initialTime: tabTimeMapRef.current[id] ?? found.initialTime,
              });
            }
          }}
          onCloseVideoTab={handleCloseVideoTab}
          onCloseAllVideoTabs={handleCloseAllVideoTabs}
          onReopenClosedTab={handleReopenClosedTab}
          onPopoutVideoTab={(id) => {
            const found =
              videoTabs.find((t) => t.id === id)?.card ||
              (activePlayer?.card.bvid === id ? activePlayer.card : null);
            if (found) {
              handlePopoutVideo(found);
              setVideoTabs((prev) => prev.filter((t) => t.id !== id));
              if (activePlayer?.card.bvid === id) {
                setActivePlayer(null);
                setPlayerMinimized(false);
              }
            }
          }}
          ghostMode={Boolean(prefs.ghost_mode)}
          onToggleGhostMode={handleToggleGhostMode}
          specialCareCount={specialCareCount}
          hasUpdate={Boolean(updateInfo?.has_update)}
          onOpenUpdate={() => setUpdateModalOpen(true)}
          searchQuery={inSearch ? searchQuery : ""}
          onSubmitSearch={handleSmartSearchSubmit}
          searchInputRef={searchInputRef}
          showRefresh={Boolean(
            inSearch ||
              upSpace ||
              activeTab !== "recommend" ||
              subBarScrolledOut,
          )}
          refreshTooltip={
            !inSearch && !upSpace && activeTab === "recommend"
              ? "换一批推荐并回到顶部 (F5)"
              : "刷新当前页面 (F5)"
          }
          onRefresh={handleGlobalRefresh}
          refreshing={isCurrentLoading}
          theme={prefs.theme}
          onToggleTheme={() =>
            updatePrefs({ theme: prefs.theme === "light" ? "dark" : "light" })
          }
          profile={profile}
          accounts={accounts}
          onSwitchAccount={handleSwitchAccount}
          playQueueCount={playQueue.length}
          onOpenPlayQueue={() => setPlayQueueOpen(true)}
          batchQueueCount={
            batchTasks.filter(
              (t) =>
                t.status === "queued" ||
                t.status === "caching" ||
                t.status === "muxing",
            ).length
          }
          onOpenBatchQueue={() => setBatchDrawerOpen(true)}
          onOpenCommandPalette={() => setCmdOpen(true)}
          onOpenLogin={() => setLoginOpen(true)}
          onLogout={async () => {
            await api.logout();
            setProfile(null);
            setMessages(null);
            setFollowingUps([]);
            setFeedCache((prev) => {
              const copy = { ...prev };
              delete copy["dynamic"];
              return copy;
            });
            toast.success("已退出登录");
          }}
          onOpenSettings={() => setSettingsOpen(true)}
          onOpenSelfSpace={(mid) =>
            handleOpenUpSpace(mid, profile?.uname || undefined)
          }
          downloads={downloads}
          onClearDoneDownloads={() =>
            setDownloads((prev) => prev.filter((d) => d.status === "downloading"))
          }
          messages={messages}
          onRefreshMessages={refreshMessages}
          onOpenBvid={handleOpenBvid}
          minimizeToTray={prefs.minimize_to_tray}
        />

        {/* SYMMETRIC FULL-WIDTH EDGE-TO-EDGE SCROLL CANVAS (Airy padding for Bottom or Left Floating Dock!) */}
        <main
          ref={mainRef}
          onScroll={(e) => {
            const st = e.currentTarget.scrollTop;
            const delta = st - lastScrollTopRef.current;
            const pastSub = st > 110;
            if (pastSub !== subBarScrolledOut) setSubBarScrolledOut(pastSub);
            if (st < 80) {
              if (scrolledDown) setScrolledDown(false);
            } else if (delta > 10 && st > 140) {
              if (!scrolledDown) setScrolledDown(true);
            } else if (delta < -10) {
              if (scrolledDown) setScrolledDown(false);
            }
            lastScrollTopRef.current = st;
          }}
          className={
            isFullPlayer || Boolean(directLiveRoom)
              ? "hidden"
              : `relative z-10 w-full h-full overflow-y-auto kino-scroll pt-[74px] ${
                  prefs.nav_dock_position === "bottom"
                    ? "px-6 md:px-8 pb-24"
                    : "pl-[90px] pr-6 md:pr-8 pb-12"
                }`
          }
        >
          {/* Contextual Sub-Bar: Floating Liquid Glass Pill Tabs with Crystal Pearl Lens */}
          {!inSearch && !upSpace && (
            <>
              {activeTab === "recommend" && !prefs.zen_mode && (
                <div className="mb-5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="min-w-0 flex-1">
                    <HorizontalRail innerClassName="flex items-center gap-1 py-0.5">
                      <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
                        {[
                          { rid: 0, label: "为你推荐" },
                          { rid: 1, label: "动画" },
                          { rid: 4, label: "游戏" },
                          { rid: 36, label: "知识" },
                          { rid: 188, label: "科技" },
                          { rid: 3, label: "音乐" },
                          { rid: 181, label: "影视" },
                          { rid: 160, label: "生活" },
                          { rid: 211, label: "美食" },
                          { rid: 119, label: "鬼畜" },
                        ].map((p) => {
                          const active = homeRid === p.rid;
                          return (
                            <button
                              key={p.rid}
                              onClick={() => setHomeRid(p.rid)}
                              className="relative z-10 h-7.5 px-3.5 rounded-full text-[12.5px] shrink-0 pressable"
                              style={{
                                color: active
                                  ? "var(--lens-fg)"
                                  : "var(--fg-secondary)",
                                fontWeight: active ? 600 : 500,
                              }}
                            >
                              {active && (
                                <motion.span
                                  layoutId="home-rid-lens"
                                  transition={{
                                    type: "spring",
                                    stiffness: 500,
                                    damping: 35,
                                  }}
                                  className="lg-lens absolute inset-0 rounded-full"
                                />
                              )}
                              <span className="relative z-10">{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </HorizontalRail>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <FeedPurifyControls
                      prefs={prefs}
                      onUpdatePrefs={updatePrefs}
                      hiddenCount={currentPurifyHidden}
                      showBatchNav
                      batchIndex={activeBatchState?.idx ?? 0}
                      batchTotal={activeBatchState?.batches.length ?? 0}
                      loadingBatch={isCurrentLoading}
                      onPrevBatch={handlePrevRcmdBatch}
                      onNextBatch={handleNextRcmdBatch}
                      onFreshBatch={handleGlobalRefresh}
                    />
                    <button
                      type="button"
                      onClick={handleMealBlindBox}
                      title="不知道看什么？随机挑一个 10–25 分钟优质下饭视频"
                      className="lg-capsule h-8.5 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium pressable shrink-0"
                      style={{ color: "var(--fg)" }}
                    >
                      <Utensils size={12.5} className="relative z-10" />
                      <span className="relative z-10">下饭盲盒</span>
                    </button>
                  </div>
                </div>
              )}

              {activeTab === "hot" && (
                <div className="mb-5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5">
                      {(
                        [
                          ["popular", "综合热门"],
                          ["weekly", "每周必看"],
                          ["precious", "入站必刷"],
                        ] as [HotSub, string][]
                      ).map(([id, label]) => {
                        const active = hotSub === id;
                        return (
                          <button
                            key={id}
                            onClick={() => setHotSub(id)}
                            className="relative z-10 h-8 px-3.5 rounded-full text-[12.5px] pressable"
                            style={{
                              color: active
                                ? "var(--lens-fg)"
                                : "var(--fg-secondary)",
                              fontWeight: active ? 600 : 500,
                            }}
                          >
                            {active && (
                              <motion.span
                                layoutId="hot-sub-lens"
                                transition={{
                                  type: "spring",
                                  stiffness: 500,
                                  damping: 35,
                                }}
                                className="lg-lens absolute inset-0 rounded-full"
                              />
                            )}
                            <span className="relative z-10">{label}</span>
                          </button>
                        );
                      })}
                    </div>
                    {hotSub === "weekly" && currentEntry?.subtitle && (
                      <span
                        className="text-[12px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {currentEntry.subtitle}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {activeTab === "ranking" && (
                <div className="mb-5">
                  <HorizontalRail innerClassName="flex items-center gap-1 py-0.5">
                    <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
                      {ALL_PARTITIONS.map((p) => {
                        const active = rankRid === p.rid;
                        return (
                          <button
                            key={p.rid}
                            onClick={() => setRankRid(p.rid)}
                            className="relative z-10 h-8 px-3.5 rounded-full text-[12.5px] shrink-0 pressable"
                            style={{
                              color: active
                                ? "var(--lens-fg)"
                                : "var(--fg-secondary)",
                              fontWeight: active ? 600 : 500,
                            }}
                          >
                            {active && (
                              <motion.span
                                layoutId="rank-rid-lens"
                                transition={{
                                  type: "spring",
                                  stiffness: 500,
                                  damping: 35,
                                }}
                                className="lg-lens absolute inset-0 rounded-full"
                              />
                            )}
                            <span className="relative z-10">{p.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </HorizontalRail>
                </div>
              )}
            </>
          )}

          {/* Active Page View — 120fps GPU Glide Transition + Preloaded Lazy Views */}
          <Suspense fallback={<LazyFallback />}>
            <motion.div
              key={viewKey}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              style={{ willChange: "transform, opacity" }}
            >
            {upSpace ? (
              <UpSpaceView
                key={`up-${upSpace.mid}`}
                mid={upSpace.mid}
                selfProfile={profile}
                fallbackName={upSpace.name}
                refreshToken={refreshToken}
                hideDynamicAds={prefs.hide_dynamic_ads !== false}
                blockedUpMids={blockedUpMids}
                blockedKeywords={prefs.blocked_keywords}
                gridCols={prefs.grid_columns}
                hoverVideoPreview={prefs.hover_video_preview !== false}
                onFollowChanged={refreshContinueAndFollowings}
                onPlayVideo={(v, t) => handlePlayVideo(v, t)}
                onPlayPlaylist={handlePlayPlaylist}
                onOpenBangumi={handleOpenBangumiSeason}
                onOpenLive={(room) => setDirectLiveRoom(room)}
                onOpenUpSpace={handleOpenUpSpace}
                onToggleWatchLater={handleToggleWatchLater}
                onQueueAudio={handleQueueAudio}
                onRequireLogin={() => setLoginOpen(true)}
              />
            ) : inSearch ? (
              <SearchResultsView
                key={`search-${searchQuery}`}
                keyword={searchQuery}
                refreshToken={refreshToken}
                prefs={prefs}
                onUpdatePrefs={updatePrefs}
                followedMids={followedMidSet}
                blockedUpMids={blockedUpMids}
                blockedKeywords={prefs.blocked_keywords}
                onPlayVideo={(v) => handlePlayVideo(v)}
                onOpenInTab={handleOpenInTab}
                onOpenBangumi={handleOpenBangumiSeason}
                onOpenLive={(room) => setDirectLiveRoom(room)}
                onOpenUpSpace={handleOpenUpSpace}
                onToggleWatchLater={handleToggleWatchLater}
                onQueueAudio={handleQueueAudio}
                onBlockUp={handleBlockUp}
              />
            ) : activeTab === "dynamic" ? (
              <DynamicFeedView
                followingUps={followingUps}
                refreshToken={refreshToken}
                hideDynamicAds={prefs.hide_dynamic_ads !== false}
                blockedUpMids={blockedUpMids}
                blockedKeywords={prefs.blocked_keywords}
                onPlayVideo={(v) => handlePlayVideo(v)}
                onOpenBangumi={handleOpenBangumiSeason}
                onOpenLive={(room) => setDirectLiveRoom(room)}
                onOpenUpSpace={handleOpenUpSpace}
                onToggleWatchLater={handleToggleWatchLater}
                onOpenLogin={() => setLoginOpen(true)}
              />
            ) : activeTab === "bangumi" ? (
              <BangumiView
                refreshToken={refreshToken}
                onOpenSeason={handleOpenBangumiSeason}
                onOpenLogin={() => setLoginOpen(true)}
              />
            ) : activeTab === "live" ? (
              <LiveView
                refreshToken={refreshToken}
                onOpenLive={(room) => setDirectLiveRoom(room)}
                onOpenMultiScreen={(seed, suggested) => {
                  setActivePlayer(null);
                  setDirectLiveRoom(null);
                  audioRef.current?.pause();
                  setMultiScreen({ open: true, initial: seed, suggested });
                }}
                onOpenUpSpace={handleOpenUpSpace}
              />
            ) : activeTab === "library" ? (
              <LibraryView
                initialSection={libraryInitialSection}
                refreshToken={refreshToken}
                onPlayVideo={(v, t) => handlePlayVideo(v, t)}
                onPlayOffline={handlePlayOfflineBundle}
                onPlayPlaylist={handlePlayPlaylist}
                onPlayAsMusicRoom={handleOpenMusicRoomWithList}
                onOpenUpSpace={handleOpenUpSpace}
              />
            ) : prefs.zen_mode && activeTab === "recommend" ? (
              <ZenHomeView
                continueItems={continueItems}
                onOpenSearch={() => searchInputRef.current?.focus()}
                onGoDynamic={() => setActiveTab("dynamic")}
                onGoLibrary={() => setActiveTab("library")}
                onExitZen={handleToggleZenMode}
                onPlayVideo={(v) => handlePlayVideo(v)}
              />
            ) : (
              <VideoWall
                videos={currentVideos}
                loading={isCurrentLoading}
                error={currentError}
                gridCols={prefs.grid_columns}
                showRankNumbers={activeTab === "ranking"}
                continueItems={
                  activeTab === "recommend" && homeRid === 0 ? continueItems : []
                }
                blockedUpMids={blockedUpMids}
                blockedKeywords={prefs.blocked_keywords}
                minDuration={0}
                minViews={0}
                purifiedHiddenCount={currentPurifyHidden}
                onResetPurify={() =>
                  updatePrefs({
                    hide_charging_videos: false,
                    min_like_ratio: 0,
                    min_rcmd_likes: 0,
                    min_rcmd_duration: 0,
                    min_rcmd_views: 0,
                    hide_short_vertical: false,
                  })
                }
                onFreshBatch={handleGlobalRefresh}
                hoverVideoPreview={prefs.hover_video_preview !== false}
                onPlayVideo={(v) => handlePlayVideo(v)}
                onOpenInTab={handleOpenInTab}
                onPopoutVideo={handlePopoutVideo}
                onOpenUpSpace={handleOpenUpSpace}
                onToggleWatchLater={handleToggleWatchLater}
                onAddToQueue={handleAddToPlayQueue}
                onDislikeVideo={handleDislikeVideo}
                onQueueAudio={handleQueueAudio}
                onBlockUp={handleBlockUp}
                onBlockKeyword={handleBlockKeyword}
                onOpenHistory={() => setActiveTab("library")}
                onRetry={() =>
                  fetchFeed(activeTab, hotSub, rankRid, {
                    force: true,
                    regionRid: homeRid,
                  })
                }
                onOpenLogin={() => setLoginOpen(true)}
                onLoadMore={
                  canLoadMore
                    ? () =>
                        fetchFeed(activeTab, hotSub, rankRid, {
                          append: true,
                          regionRid: homeRid,
                        })
                    : undefined
                }
                loadingMore={loadingMore}
              />
            )}
            </motion.div>
          </Suspense>
        </main>

        {/* ARCHITECTURAL FROSTED NAVIGATION SIDEBAR (Default: Left 74px Rail; Optional: Bottom Bar) */}
        <FloatingNavDock
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (activePlayer && !playerMinimized) setActivePlayer(null);
            setPlayerBackStack([]);
            setUpSpaceReturnPlayer(null);
            setSearchReturnPlayer(null);
            setDirectLiveRoom(null);
            setUpSpace(null);
            setInSearch(false);
            if (tab === "library") setLibraryInitialSection("history");
            setActiveTab(tab);
          }}
          zenMode={prefs.zen_mode}
          canGoBack={canGoBack}
          hidden={isFullPlayer || Boolean(directLiveRoom)}
          position={prefs.nav_dock_position === "bottom" ? "bottom" : "left"}
          autohide={prefs.nav_dock_autohide !== false}
          scrolledDown={scrolledDown}
          onTogglePosition={() => {
            const next =
              prefs.nav_dock_position === "bottom" ? "left" : "bottom";
            updatePrefs({ nav_dock_position: next });
            toast.info(
              next === "left"
                ? "已切换为左侧极简磨砂侧边栏"
                : "已切换为底部悬浮导航栏",
            );
          }}
          playQueueCount={playQueue.length}
          onOpenPlayQueue={() => setPlayQueueOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />

        {/* FLOATING BOTTOM-CENTER LIQUID GLASS COMPANION RADIO */}
        <BottomAudioPill
          queue={audioQueue}
          currentIdx={audioIdx}
          playing={audioPlaying}
          sleepRemainingSec={sleepRemainingSec}
          hidden={isFullPlayer || Boolean(directLiveRoom)}
          liftAboveDock={
            !isFullPlayer &&
            !directLiveRoom &&
            prefs.nav_dock_position === "bottom" &&
            !(scrolledDown && prefs.nav_dock_autohide !== false)
          }
          onOpenMusicRoom={() => {
            setActivePlayer(null);
            setDirectLiveRoom(null);
            setMusicRoomOpen(true);
          }}
          onResumeVideo={() => {
            const cur = audioQueue[audioIdx];
            if (!cur) return;
            const curSec = audioRef.current?.currentTime || 0;
            audioRef.current?.pause();
            handlePlayVideo(
              {
                bvid: cur.bvid,
                aid: 0,
                cid: 0,
                title: cur.title,
                cover: cur.cover,
                owner_name: "",
                owner_mid: 0,
                owner_face: "",
                views: 0,
                danmaku: 0,
                duration: 0,
                pubdate: 0,
                badge: "",
              },
              curSec,
            );
          }}
          onTogglePlay={() => {
            const el = audioRef.current;
            if (!el) return;
            if (el.paused) el.play().catch(() => {});
            else el.pause();
          }}
          onPrev={() => {
            if (audioQueue.length < 2) return;
            const prevIdx =
              (audioIdx - 1 + audioQueue.length) % audioQueue.length;
            playMusicTrackByIndex(prevIdx);
          }}
          onNext={() => {
            if (audioQueue.length < 2) return;
            playMusicTrackByIndex(pickNextMusicIdx(audioIdx, audioQueue.length));
          }}
          onCycleSleepTimer={() => {
            const nextPos = (sleepIdx + 1) % SLEEP_CYCLE_MINUTES.length;
            setSleepIdx(nextPos);
            const mins = SLEEP_CYCLE_MINUTES[nextPos];
            setSleepRemainingSec(mins !== null ? mins * 60 : null);
            toast.info(
              mins !== null
                ? `睡眠定时：${mins} 分钟后自动暂停`
                : "已取消睡眠定时",
            );
          }}
          onClose={() => {
            audioRef.current?.pause();
            setAudioQueue([]);
            setAudioIdx(0);
            setAudioPlaying(false);
            setSleepIdx(-1);
            setSleepRemainingSec(null);
          }}
        />

        {/* DIRECT LIVE THEATER, CINEMA PLAYER, MUSIC ROOM, MULTI-SCREEN, PLAY QUEUE & COMMAND PALETTE */}
        <Suspense fallback={null}>
          {directLiveRoom && (
            <LiveTheaterOverlay
              key={directLiveRoom.room_id}
              room={directLiveRoom}
              prefs={prefs}
              onUpdatePrefs={updatePrefs}
              onOpenUpSpace={(uid, uname) => {
                setDirectLiveRoom(null);
                handleOpenUpSpace(uid, uname);
              }}
              onRequireLogin={() => setLoginOpen(true)}
              onClose={() => setDirectLiveRoom(null)}
            />
          )}

          {activePlayer && (
            <CinemaPlayer
              key={
                activePlayer.offlineBundle
                  ? `offline-${activePlayer.offlineBundle.item.bvid}`
                  : activePlayer.bangumiSeason
                    ? `bg-${activePlayer.bangumiSeason.season_id}`
                    : activePlayer.card.bvid
              }
              video={activePlayer.card}
              selfMid={profile?.mid}
              bangumiSeason={activePlayer.bangumiSeason}
              offlineBundle={activePlayer.offlineBundle}
              playlist={activePlayer.playlist}
              minimized={playerMinimized}
              onToggleMinimize={() => setPlayerMinimized((m) => !m)}
              onSelectPlaylistIndex={(nextIdx) => {
                setActivePlayer((cur) => {
                  if (!cur?.playlist) return cur;
                  const nextCard = cur.playlist.items[nextIdx];
                  if (!nextCard) return cur;
                  return {
                    card: nextCard,
                    bangumiSeason: null,
                    playlist: { ...cur.playlist, currentIndex: nextIdx },
                  };
                });
              }}
              initialTime={activePlayer.initialTime}
              prefs={prefs}
              onUpdatePrefs={updatePrefs}
              onBack={handleNavigateBack}
              onClose={() => {
                setActivePlayer(null);
                setPlayerBackStack([]);
                setPlayerMinimized(false);
                refreshContinueAndFollowings();
              }}
              onSwitchVideo={(next) => {
                const cur = activePlayerRef.current;
                if (cur && cur.card.bvid !== next.bvid) {
                  pushPlayerSnapshot(cur);
                }
                setActivePlayer({
                  card: next,
                  bangumiSeason: null,
                  playlist: null,
                });
              }}
              onOpenUpSpace={handleOpenUpSpace}
              onSearchTag={(tag) => {
                const cur = activePlayerRef.current;
                if (cur && !playerMinimized) {
                  const savedTime =
                    tabTimeMapRef.current[cur.card.bvid] ?? cur.initialTime;
                  setSearchReturnPlayer({ ...cur, initialTime: savedTime });
                } else {
                  setSearchReturnPlayer(null);
                }
                setActivePlayer(null);
                setUpSpace(null);
                setSearchQuery(tag);
                setInSearch(true);
              }}
              onEnterAudioCompanion={handleEnterAudioCompanion}
              onNextMealVideo={
                activePlayer.fromMealBox ? handleMealBlindBox : undefined
              }
              onEnqueueBatchCache={handleEnqueueBatchCache}
              onProgressTick={(bvid, timeSec) => {
                tabTimeMapRef.current[bvid] = timeSec;
              }}
              onRequireLogin={() => setLoginOpen(true)}
            />
          )}

          <MusicRoomView
            open={musicRoomOpen}
            queue={audioQueue}
            currentIdx={audioIdx}
            playing={audioPlaying}
            audioRef={audioRef}
            audioProfile={prefs.audio_profile || "normal"}
            volumeBoost={prefs.volume_boost || 1.0}
            prefs={prefs}
            onUpdatePrefs={updatePrefs}
            sleepRemainingSec={sleepRemainingSec}
            onChangeProfile={(p) => {
              updatePrefs({ audio_profile: p });
              if (audioRef.current) {
                if (!audioDspRef.current)
                  audioDspRef.current = new CinemaAudioDsp();
                audioDspRef.current.attach(
                  audioRef.current,
                  p,
                  prefs.volume_boost || 1.0,
                );
              }
            }}
            onChangeBoost={(b) => {
              updatePrefs({ volume_boost: b });
              if (audioRef.current) {
                if (!audioDspRef.current)
                  audioDspRef.current = new CinemaAudioDsp();
                audioDspRef.current.attach(
                  audioRef.current,
                  prefs.audio_profile || "normal",
                  b,
                );
              }
            }}
            onSelectTrack={playMusicTrackByIndex}
            onTogglePlay={() => {
              const el = audioRef.current;
              if (!el) return;
              if (el.paused) el.play().catch(() => {});
              else el.pause();
            }}
            onPrev={() => {
              if (audioQueue.length < 2) return;
              playMusicTrackByIndex(
                (audioIdx - 1 + audioQueue.length) % audioQueue.length,
              );
            }}
            onNext={() => {
              if (audioQueue.length < 2) return;
              playMusicTrackByIndex(
                pickNextMusicIdx(audioIdx, audioQueue.length),
              );
            }}
            shuffle={musicShuffle}
            onToggleShuffle={() => setMusicShuffle((s) => !s)}
            repeatMode={musicRepeat}
            onToggleRepeat={() =>
              setMusicRepeat((r) => (r === "all" ? "one" : "all"))
            }
            onCycleSleepTimer={() => {
              const nextPos = (sleepIdx + 1) % SLEEP_CYCLE_MINUTES.length;
              setSleepIdx(nextPos);
              const mins = SLEEP_CYCLE_MINUTES[nextPos];
              setSleepRemainingSec(mins !== null ? mins * 60 : null);
              toast.info(
                mins !== null
                  ? `睡眠定时：${mins} 分钟后自动暂停`
                  : "已取消睡眠定时",
              );
            }}
            onResumeVideo={() => {
              const cur = audioQueue[audioIdx];
              if (!cur) return;
              const t = audioRef.current?.currentTime || 0;
              audioRef.current?.pause();
              setMusicRoomOpen(false);
              handlePlayVideo(
                {
                  bvid: cur.bvid,
                  aid: 0,
                  cid: 0,
                  title: cur.title,
                  cover: cur.cover,
                  owner_name: "",
                  owner_mid: 0,
                  owner_face: "",
                  views: 0,
                  danmaku: 0,
                  duration: 0,
                  pubdate: 0,
                  badge: "",
                },
                t,
              );
            }}
            onClose={() => setMusicRoomOpen(false)}
          />

          <MultiScreenView
            open={multiScreen.open}
            initialRooms={multiScreen.initial}
            suggestedRooms={multiScreen.suggested}
            volume={prefs.player_volume ?? 0.85}
            onExpandRoom={(r) => setDirectLiveRoom(r)}
            onClose={() => setMultiScreen((s) => ({ ...s, open: false }))}
          />

          <PlayQueueDrawer
            open={playQueueOpen}
            items={playQueue}
            onClose={() => setPlayQueueOpen(false)}
            onPlayAll={(startIdx = 0) =>
              handlePlayPlaylist("点菜待播队列", playQueue, startIdx)
            }
            onPlayAsMusicRoom={() => handleOpenMusicRoomWithList(playQueue)}
            onMove={(idx, dir) =>
              setPlayQueue((prev) => {
                const target = idx + dir;
                if (target < 0 || target >= prev.length) return prev;
                const copy = [...prev];
                [copy[idx], copy[target]] = [copy[target], copy[idx]];
                return copy;
              })
            }
            onRemove={(bvid) =>
              setPlayQueue((prev) => prev.filter((x) => x.bvid !== bvid))
            }
            onClear={() => setPlayQueue([])}
          />

          <CommandPalette
            open={cmdOpen}
            theme={prefs.theme}
            zenMode={prefs.zen_mode}
            ambientGlow={prefs.ambient_glow !== false}
            onClose={() => setCmdOpen(false)}
            onSearch={handleSmartSearchSubmit}
            onNavigate={(tab) => {
              if (activePlayer && !playerMinimized) setActivePlayer(null);
              setPlayerBackStack([]);
              setUpSpaceReturnPlayer(null);
              setSearchReturnPlayer(null);
              setDirectLiveRoom(null);
              setUpSpace(null);
              setInSearch(false);
              setActiveTab(tab);
            }}
            onMealBlindBox={handleMealBlindBox}
            onOpenMusicRoom={() => {
              if (audioQueue.length > 0) {
                setActivePlayer(null);
                setDirectLiveRoom(null);
                setMusicRoomOpen(true);
              } else if (playQueue.length > 0) {
                handleOpenMusicRoomWithList(playQueue);
              } else {
                setActivePlayer(null);
                setDirectLiveRoom(null);
                setUpSpace(null);
                setInSearch(false);
                setLibraryInitialSection("history");
                setActiveTab("library");
                toast.info(
                  "请先在片库选择一个收藏夹点「音乐房听歌」，或给视频加入伴听",
                );
              }
            }}
            onOpenMultiScreen={async () => {
              setActivePlayer(null);
              setDirectLiveRoom(null);
              audioRef.current?.pause();
              try {
                const b = await api.getLiveRooms(1, 0, "online");
                const all = [...b.following, ...b.popular];
                setMultiScreen({
                  open: true,
                  initial: all.slice(0, 2),
                  suggested: all,
                });
              } catch {
                setMultiScreen({ open: true, initial: [], suggested: [] });
              }
            }}
            onToggleTheme={() =>
              updatePrefs({ theme: prefs.theme === "light" ? "dark" : "light" })
            }
            onToggleZen={handleToggleZenMode}
            onToggleAmbient={() =>
              updatePrefs({ ambient_glow: !(prefs.ambient_glow !== false) })
            }
            onClearCache={async () => {
              const bytes = await api.clearImgCache();
              toast.success(
                `已清理 ${(bytes / (1024 * 1024)).toFixed(1)} MB 内存图片缓存`,
              );
            }}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </Suspense>

        <DownloadQueueDrawer
          open={batchDrawerOpen}
          tasks={batchTasks}
          paused={batchPaused}
          onClose={() => setBatchDrawerOpen(false)}
          onTogglePause={() => setBatchPaused((p) => !p)}
          onRemoveTask={(id) =>
            setBatchTasks((prev) => prev.filter((t) => t.id !== id))
          }
          onRetryTask={(id) =>
            setBatchTasks((prev) =>
              prev.map((t) =>
                t.id === id
                  ? { ...t, status: "queued", pct: 0, error: undefined, stage: "重新排队中…" }
                  : t,
              ),
            )
          }
          onClearDone={() =>
            setBatchTasks((prev) => prev.filter((t) => t.status !== "done"))
          }
          onOpenOfflineLibrary={() => {
            setBatchDrawerOpen(false);
            setActivePlayer(null);
            setDirectLiveRoom(null);
            setUpSpace(null);
            setInSearch(false);
            setLibraryInitialSection("offline");
            setActiveTab("library");
            setRefreshToken((t) => t + 1);
          }}
        />

        {/* MODALS */}
        <QrLoginModal
          open={loginOpen}
          onClose={() => setLoginOpen(false)}
          onLoggedIn={(p) => {
            setProfile(p);
            api.listAccounts().then(setAccounts).catch(() => {});
            toast.success(`欢迎回来，${p.uname}`);
            refreshContinueAndFollowings();
            refreshMessages();
            setFeedCache({});
            setRefreshToken((t) => t + 1);
            fetchFeed(activeTab, hotSub, rankRid, {
              force: true,
              regionRid: homeRid,
            });
          }}
        />
        <SettingsCenterModal
          open={settingsOpen}
          prefs={prefs}
          accounts={accounts}
          onSwitchAccount={handleSwitchAccount}
          onAccountsChanged={() => {
            api.listAccounts().then(setAccounts).catch(() => {});
            api.getProfile().then(setProfile).catch(() => {});
          }}
          onUpdateFound={(res) => {
            setUpdateInfo(res);
            setSettingsOpen(false);
            setUpdateModalOpen(true);
          }}
          onClose={() => {
            setSettingsOpen(false);
            api
              .getSpecialCareUps()
              .then((list) => setSpecialCareCount(list.length))
              .catch(() => {});
          }}
          onSave={(next) => updatePrefs(next)}
        />
        <UpdateAvailableModal
          open={updateModalOpen}
          info={updateInfo}
          useMirror={Boolean(prefs.update_mirror)}
          onToggleMirror={() =>
            updatePrefs({ update_mirror: !prefs.update_mirror })
          }
          onClose={() => setUpdateModalOpen(false)}
        />

        <Toaster
          position="bottom-left"
          theme={prefs.theme}
          toastOptions={{ style: { borderRadius: "14px" } }}
        />
      </div>
    </MotionConfig>
  );
}
