import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import type HlsType from "hls.js";
import { listen } from "@tauri-apps/api/event";
import {
  Radio,
  Users,
  X,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  RotateCw,
  Loader2,
  Play,
  Pause,
  Send,
  MessageSquareText,
  Sparkles,
  Gift,
  ChevronLeft,
  UserPlus,
  Check,
  LayoutGrid,
  Camera,
  Filter,
  ExternalLink,
  BellRing,
  Circle,
  Square as StopSquare,
  History,
  SlidersHorizontal,
  FlipHorizontal2,
  Activity,
  Headphones,
  Timer,
  Radio as RadioIcon,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type LiveBundle,
  type LiveDanmakuEvent,
  type LivePlayInfo,
  type LiveRecordTickEvent,
  type LiveRoom,
  type LiveRoomDetail,
  type UserPreferences,
  type VideoFilter,
} from "../lib/api";
import { formatCount } from "../lib/format";
import { HorizontalRail } from "./HorizontalRail";

const LIVE_AREAS = [
  { id: 0, label: "全部热门" },
  { id: 2, label: "网游" },
  { id: 3, label: "手游" },
  { id: 6, label: "单机" },
  { id: 9, label: "虚拟主播" },
  { id: 1, label: "娱乐" },
  { id: 5, label: "电台" },
  { id: 11, label: "知识" },
  { id: 13, label: "生活" },
];

interface LiveViewProps {
  refreshToken?: number;
  onOpenLive: (room: LiveRoom) => void;
  onOpenMultiScreen?: (seedRooms: LiveRoom[], suggested: LiveRoom[]) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
}

export function LiveView({
  refreshToken = 0,
  onOpenLive,
  onOpenMultiScreen,
  onOpenUpSpace,
}: LiveViewProps) {
  const [bundle, setBundle] = useState<LiveBundle | null>(null);
  const [areaId, setAreaId] = useState(0);
  const [sortType, setSortType] = useState<"online" | "live_time">("online");
  const [expandFollowing, setExpandFollowing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const reqIdRef = useRef(0);

  const load = useCallback(
    async (
      pn = 1,
      append = false,
      targetArea = areaId,
      targetSort = sortType,
    ) => {
      const reqId = ++reqIdRef.current;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await api.getLiveRooms(pn, targetArea, targetSort);
        if (reqId !== reqIdRef.current) return;
        setBundle((prev) => {
          if (!append || !prev) {
            return {
              following:
                targetArea === 0 ? res.following : prev?.following || [],
              popular: res.popular,
            };
          }
          const seen = new Set(prev.popular.map((r) => r.room_id));
          const extra = res.popular.filter((r) => !seen.has(r.room_id));
          return {
            following: prev.following,
            popular: [...prev.popular, ...extra],
          };
        });
        setPage(pn);
        setHasMore(res.popular.length >= 10);
      } catch (e) {
        if (reqId !== reqIdRef.current) return;
        if (!append) setError(String(e));
        setHasMore(false);
      } finally {
        if (reqId === reqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [areaId, sortType],
  );

  useEffect(() => {
    load(1, false, areaId, sortType);
  }, [refreshToken, areaId, sortType, load]);

  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => load(page + 1, true, areaId, sortType);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
    let triggered = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          loadMoreRef.current();
        }
      },
      { rootMargin: "650px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasMore, loading, loadingMore, bundle?.popular.length]);

  const renderRoom = (r: LiveRoom) => (
    <article
      key={r.room_id}
      onClick={() => onOpenLive(r)}
      className="video-tile group cursor-pointer select-none"
    >
      <div
        className="lg-media-frame relative aspect-[16/9] rounded-[20px] overflow-hidden"
        style={{ background: "var(--skeleton)" }}
      >
        {r.cover ? (
          <img
            src={r.cover}
            alt={r.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        ) : r.face ? (
          <div className="w-full h-full relative overflow-hidden">
            <img
              src={r.face}
              alt=""
              className="w-full h-full object-cover scale-125 blur-xl opacity-75"
            />
            <div className="absolute inset-0 flex items-center justify-center">
              <img
                src={r.face}
                alt={r.uname}
                className="w-16 h-16 rounded-full object-cover shadow-lg ring-2 ring-white/50"
              />
            </div>
          </div>
        ) : null}
        <span
          className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10.5px] font-semibold text-white flex items-center gap-1"
          style={{ background: "var(--accent)" }}
        >
          <Radio size={10} /> LIVE
        </span>
        {r.area_name && (
          <span
            className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-md text-[10.5px] text-white"
            style={{ background: "rgba(16, 18, 22, 0.68)" }}
          >
            {r.area_name}
          </span>
        )}
        {r.online > 0 && (
          <span
            className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md text-[10.5px] text-white tabular flex items-center gap-1"
            style={{ background: "rgba(16, 18, 22, 0.68)" }}
          >
            <Users size={10} /> {formatCount(r.online)}
          </span>
        )}
      </div>
      <div className="mt-2.5 flex items-start gap-2.5">
        {r.face && (
          <img
            src={r.face}
            alt=""
            className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
          />
        )}
        <div className="min-w-0 flex-1">
          <h3 className="text-[13.5px] font-semibold line-clamp-1 group-hover:text-[var(--brand)] transition-colors">
            {r.title}
          </h3>
          <button
            type="button"
            onClick={(e) => {
              if (r.uid > 0) {
                e.stopPropagation();
                onOpenUpSpace(r.uid, r.uname);
              }
            }}
            className="text-[12px] truncate block mt-0.5 hover:text-[var(--brand)]"
            style={{ color: "var(--fg-secondary)" }}
          >
            {r.uname}
          </button>
        </div>
      </div>
    </article>
  );

  return (
    <div className="space-y-6 pb-16">
      {/* Live Partition Filter Bar (Liquid Glass Lens) + Sort Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HorizontalRail innerClassName="flex items-center gap-1 py-0.5">
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
            {LIVE_AREAS.map((a) => {
              const active = areaId === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setAreaId(a.id)}
                  className="relative z-10 h-8 px-3.5 rounded-full text-[12.5px] shrink-0 pressable"
                  style={{
                    color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="live-area-lens"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      className="lg-lens absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{a.label}</span>
                </button>
              );
            })}
          </div>
        </HorizontalRail>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenMultiScreen && (
            <button
              type="button"
              onClick={() => {
                const all = [
                  ...(bundle?.following || []),
                  ...(bundle?.popular || []),
                ];
                onOpenMultiScreen(all.slice(0, 2), all);
              }}
              className="lg-capsule h-9 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium pressable"
              style={{ color: "var(--fg)" }}
            >
              <LayoutGrid size={13.5} className="relative z-10" />
              <span className="relative z-10">多屏同看</span>
            </button>
          )}
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 text-[12px] shrink-0">
          {(
            [
              ["online", "人气最高"],
              ["live_time", "最新开播"],
            ] as ["online" | "live_time", string][]
          ).map(([id, label]) => {
            const active = sortType === id;
            return (
              <button
                key={id}
                onClick={() => setSortType(id)}
                className="relative z-10 h-7.5 px-3 rounded-full pressable"
                style={{
                  color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="live-sort-lens"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    className="lg-lens absolute inset-0 rounded-full"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
        </div>
      </div>

      {/* Followed Live Streamers — Single Clean Horizontal Live Card Rail (expandable, zero duplication!) */}
      {areaId === 0 && bundle && bundle.following.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[14.5px] font-semibold flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full animate-pulse"
                style={{ background: "var(--accent)" }}
              />
              正在直播的关注主播 ({bundle.following.length})
            </h2>
            {bundle.following.length > 4 && (
              <button
                type="button"
                onClick={() => setExpandFollowing((v) => !v)}
                className="lg-capsule h-7.5 px-3 rounded-full text-[11.5px] font-medium pressable"
                style={{ color: "var(--fg-secondary)" }}
              >
                <span className="relative z-10">
                  {expandFollowing
                    ? "收起为横排"
                    : `展开全部 (${bundle.following.length})`}
                </span>
              </button>
            )}
          </div>

          {expandFollowing ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-x-5 gap-y-6">
              {bundle.following.map(renderRoom)}
            </div>
          ) : (
            <HorizontalRail innerClassName="flex items-start gap-4">
              {bundle.following.map((r) => (
                <div key={`fol-rail-${r.room_id}`} className="w-[244px] shrink-0">
                  {renderRoom(r)}
                </div>
              ))}
            </HorizontalRail>
          )}
        </section>
      )}

      {/* Partition / Popular Live Rooms */}
      <section className="space-y-3">
        <h2 className="text-[14.5px] font-semibold">
          {LIVE_AREAS.find((a) => a.id === areaId)?.label || "热门直播"}
        </h2>
        {loading && (!bundle || bundle.popular.length === 0) ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/9] rounded-[20px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            ))}
          </div>
        ) : error && (!bundle || bundle.popular.length === 0) ? (
          <div className="py-20 text-center space-y-3">
            <div style={{ color: "var(--fg-secondary)" }}>{error}</div>
            <button
              onClick={() => load(1, false, areaId, sortType)}
              className="h-9 px-4 rounded-full text-[13px] pressable"
              style={{ background: "var(--surface)" }}
            >
              重试
            </button>
          </div>
        ) : !bundle || bundle.popular.length === 0 ? (
          <div
            className="py-20 text-center text-[13.5px]"
            style={{ color: "var(--fg-muted)" }}
          >
            该分区暂无直播间
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-x-5 gap-y-7">
              {bundle.popular.map(renderRoom)}
            </div>
            {hasMore && (
              <div
                ref={sentinelRef}
                className="h-14 flex items-center justify-center gap-2 text-[12px]"
                style={{ color: "var(--fg-muted)" }}
              >
                {loadingMore ? (
                  <>
                    <RotateCw
                      size={13}
                      className="animate-spin"
                      style={{ color: "var(--brand)" }}
                    />
                    <span>正在自动加载更多直播间…</span>
                  </>
                ) : (
                  <span className="opacity-50">继续下滑自动加载</span>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

interface FloatingBullet {
  id: number;
  text: string;
  color: string;
  lane: number;
}

/**
 * Root-level Live Theater Overlay (Mounted in App.tsx as sibling of TopGlassDock
 * so Fullscreen z-50 cleanly covers the entire window with ZERO top bar bleed!)
 */
export function LiveTheaterOverlay({
  room,
  prefs,
  onUpdatePrefs,
  onOpenUpSpace,
  onRequireLogin,
  onClose,
}: {
  room: LiveRoom;
  prefs?: UserPreferences;
  onUpdatePrefs?: (patch: Partial<UserPreferences>) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onRequireLogin?: () => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const laneFreeAtRef = useRef<number[]>(new Array(18).fill(0));
  const audioCtxRef = useRef<AudioContext | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const volTimerRef = useRef<number | null>(null);

  const [playInfo, setPlayInfo] = useState<LivePlayInfo | null>(null);
  const [selectedLineIdx, setSelectedLineIdx] = useState(0);
  const [roomDetail, setRoomDetail] = useState<LiveRoomDetail | null>(null);
  const [requestedQn, setRequestedQn] = useState<number>(
    () => prefs?.live_default_qn ?? 10000,
  );
  const [specialCare, setSpecialCare] = useState(false);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [volume, setVolume] = useState<number>(() =>
    typeof prefs?.player_volume === "number"
      ? Math.max(0, Math.min(1, prefs.player_volume))
      : 0.85,
  );
  const [muted, setMuted] = useState<boolean>(() => Boolean(prefs?.player_muted));
  const [volumeBoost, setVolumeBoost] = useState<number>(1);
  const [showOverlayDm, setShowOverlayDm] = useState<boolean>(
    () => prefs?.live_danmaku_enabled !== false,
  );
  const [pureChat, setPureChat] = useState<boolean>(() =>
    Boolean(prefs?.live_hide_gifts),
  );
  const [dmOpacity, setDmOpacity] = useState<number>(
    () => prefs?.live_danmaku_opacity ?? 0.9,
  );
  const [dmFontSize, setDmFontSize] = useState<number>(
    () => prefs?.live_danmaku_font_size ?? 18,
  );
  const [dmSpeed, setDmSpeed] = useState<number>(
    () => prefs?.live_danmaku_speed ?? 1.0,
  );
  const [dmArea, setDmArea] = useState<number>(
    () => prefs?.live_danmaku_area ?? 0.75,
  );
  const [dmBlockedWords, setDmBlockedWords] = useState<string>(
    () => prefs?.live_danmaku_blocked_words ?? "",
  );
  const [dmWordDraft, setDmWordDraft] = useState("");
  const [lowLatency, setLowLatency] = useState<boolean>(
    () => prefs?.live_low_latency !== false,
  );
  const [aspectMode, setAspectMode] = useState<"contain" | "cover" | "fill">(
    "contain",
  );
  const [mirrorX, setMirrorX] = useState(false);
  const [rotateDeg, setRotateDeg] = useState(0);
  const [videoFilter, setVideoFilter] = useState<VideoFilter>("normal");
  const [audioOnly, setAudioOnly] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const [sleepMinutes, setSleepMinutes] = useState<number>(0);
  const [sleepLeftSec, setSleepLeftSec] = useState<number>(0);
  const [sleepExpired, setSleepExpired] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [livePopover, setLivePopover] = useState<
    "danmaku" | "quality" | "settings" | null
  >(null);
  const [statsSnap, setStatsSnap] = useState({ res: "", buf: 0, host: "", proto: "" });

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [followed, setFollowed] = useState(room.is_following);
  const [reloadKey, setReloadKey] = useState(0);
  const [watchedText, setWatchedText] = useState(
    room.online > 0 ? `${formatCount(room.online)} 人气` : "直播中",
  );
  const [chatLog, setChatLog] = useState<
    (LiveDanmakuEvent & { _id: number })[]
  >([]);
  const [bullets, setBullets] = useState<FloatingBullet[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sending, setSending] = useState(false);

  // Refs for live danmaku listener to read latest filters without reconnecting WS
  const dmConfigRef = useRef({
    area: dmArea,
    speed: dmSpeed,
    blockedWords: dmBlockedWords,
  });
  dmConfigRef.current = {
    area: dmArea,
    speed: dmSpeed,
    blockedWords: dmBlockedWords,
  };

  const persistLiveVolume = useCallback(
    (nextVol: number, nextMuted: boolean) => {
      if (!onUpdatePrefs) return;
      if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
      volTimerRef.current = window.setTimeout(() => {
        onUpdatePrefs({
          player_volume: +Math.max(0, Math.min(1, nextVol)).toFixed(2),
          player_muted: nextMuted,
        });
      }, 180);
    },
    [onUpdatePrefs],
  );

  // Apply volume + mute + WebAudio Gain boost (100%..300%)
  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (volumeBoost <= 1.01) {
      if (gainNodeRef.current) gainNodeRef.current.gain.value = 1;
      return;
    }
    try {
      if (!audioCtxRef.current) {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(el);
        const gain = ctx.createGain();
        src.connect(gain);
        gain.connect(ctx.destination);
        audioCtxRef.current = ctx;
        gainNodeRef.current = gain;
      }
      if (audioCtxRef.current.state === "suspended") {
        audioCtxRef.current.resume().catch(() => {});
      }
      if (gainNodeRef.current) {
        gainNodeRef.current.gain.value = volumeBoost;
      }
    } catch {
      // ignore if cross-origin media source already bound
    }
  }, [volumeBoost]);

  useEffect(() => {
    return () => {
      if (volTimerRef.current) window.clearTimeout(volTimerRef.current);
      audioCtxRef.current?.close().catch(() => {});
    };
  }, []);

  // Sleep timer countdown (decoupled from onClose identity so re-renders never reset it)
  useEffect(() => {
    if (sleepMinutes <= 0) {
      setSleepLeftSec(0);
      setSleepExpired(false);
      return;
    }
    setSleepExpired(false);
    setSleepLeftSec(sleepMinutes * 60);
    const id = window.setInterval(() => {
      setSleepLeftSec((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          setSleepExpired(true);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [sleepMinutes]);

  useEffect(() => {
    if (!sleepExpired) return;
    setSleepExpired(false);
    toast.info("助眠定时已到，已自动退出直播间");
    onCloseRef.current();
  }, [sleepExpired]);

  // Live stream stats sampler when Stats overlay is enabled
  useEffect(() => {
    if (!showStats) return;
    const id = window.setInterval(() => {
      const el = videoRef.current;
      const curLine = playInfo?.lines?.[selectedLineIdx];
      let buf = 0;
      if (el && el.buffered.length > 0) {
        buf = Math.max(0, el.buffered.end(el.buffered.length - 1) - el.currentTime);
      }
      setStatsSnap({
        res: el && el.videoWidth ? `${el.videoWidth}×${el.videoHeight}` : "加载中",
        buf,
        host: curLine?.host || "default",
        proto: (curLine?.protocol || "hls").toUpperCase(),
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [showStats, playInfo, selectedLineIdx]);

  // v1.2.0 Lossless Live Recorder + 30s Time-Shift Replay Buffer
  const [recording, setRecording] = useState(false);
  const [recDuration, setRecDuration] = useState(0);
  const [recBytes, setRecBytes] = useState(0);
  const [replayOn, setReplayOn] = useState(false);
  const [savingReplay, setSavingReplay] = useState(false);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    api
      .getLiveRecorderStatus(room.room_id)
      .then((st) => {
        if (!alive) return;
        setRecording(st.recording);
        setRecDuration(st.record_duration_sec);
        setRecBytes(st.record_bytes);
        setReplayOn(st.replay_enabled);
      })
      .catch(() => {});

    listen<LiveRecordTickEvent>("live-record-tick", (ev) => {
      if (!alive || ev.payload.room_id !== room.room_id) return;
      setRecording(ev.payload.recording);
      setRecDuration(ev.payload.duration_sec);
      setRecBytes(ev.payload.size_bytes);
    }).then((fn) => {
      if (!alive) fn();
      else unlisten = fn;
    });

    return () => {
      alive = false;
      if (unlisten) unlisten();
      api.stopLiveReplayBuffer(room.room_id).catch(() => {});
    };
  }, [room.room_id]);

  const resolvedUid = room.uid || roomDetail?.uid || 0;
  const resolvedTitle =
    room.title && !room.title.startsWith("直播间 #")
      ? room.title
      : roomDetail?.title || room.title || `直播间 #${room.room_id}`;
  const resolvedArea = room.area_name || roomDetail?.area_name || "";
  const activeStreamUrl =
    playInfo?.lines?.[selectedLineIdx]?.stream_url || playInfo?.stream_url || "";

  const handleToggleRecord = async () => {
    if (!recording) {
      if (!activeStreamUrl) {
        toast.info("请等待直播画面加载完成后再开始录播");
        return;
      }
      try {
        await api.startLiveRecord(
          room.room_id,
          resolvedTitle || room.uname || `直播间${room.room_id}`,
          activeStreamUrl,
        );
        setRecording(true);
        setRecDuration(0);
        setRecBytes(0);
        toast.success("🔴 已开始后台无损录播");
      } catch (e) {
        toast.error(String(e));
      }
    } else {
      try {
        const res = await api.stopLiveRecord(room.room_id);
        setRecording(false);
        const mb = (res.size_bytes / (1024 * 1024)).toFixed(1);
        toast.success(
          `录播已保存 (${mb} MB${res.remuxed_mp4 ? " · 无损 MP4" : ""})`,
          {
            action: {
              label: "定位文件",
              onClick: () => api.revealInExplorer(res.file_path).catch(() => {}),
            },
          },
        );
      } catch (e) {
        setRecording(false);
        toast.error(String(e));
      }
    }
  };

  const handleToggleReplayBuffer = async () => {
    if (!replayOn) {
      if (!activeStreamUrl) {
        toast.info("直播流尚未就绪");
        return;
      }
      try {
        await api.startLiveReplayBuffer(room.room_id, activeStreamUrl);
        setReplayOn(true);
        toast.success("⏱️ 已开启 30 秒时光回溯缓冲，精彩瞬间随时保存！");
      } catch (e) {
        toast.error(String(e));
      }
    } else {
      await api.stopLiveReplayBuffer(room.room_id).catch(() => {});
      setReplayOn(false);
      toast.info("已关闭 30 秒回溯缓冲");
    }
  };

  const handleSaveReplayClip = async () => {
    if (savingReplay) return;
    setSavingReplay(true);
    try {
      const res = await api.saveLiveReplayClip(
        room.room_id,
        resolvedTitle || room.uname || `直播高光${room.room_id}`,
        true,
      );
      const mb = (res.size_bytes / (1024 * 1024)).toFixed(1);
      toast.success(
        `🎉 已保存刚才 ${res.duration_sec}s 精彩回放 (${mb} MB) 并复制到剪贴板！`,
        {
          action: {
            label: "定位文件",
            onClick: () => api.revealInExplorer(res.file_path).catch(() => {}),
          },
        },
      );
    } catch (e) {
      toast.error(String(e));
    } finally {
      setSavingReplay(false);
    }
  };

  // Fetch live room announcement / bio + true cloud follow status + special care bell status
  useEffect(() => {
    let alive = true;
    api
      .getLiveRoomDetail(room.room_id)
      .then((d) => {
        if (!alive) return;
        setRoomDetail(d);
        if (typeof d.is_following === "boolean") {
          setFollowed(d.is_following || room.is_following);
        }
        const uid = room.uid || d.uid || 0;
        if (uid > 0) {
          api
            .getSpecialCareUps()
            .then((list) => {
              if (alive) setSpecialCare(list.some((u) => u.mid === uid));
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [room.room_id, room.uid, room.is_following]);

  // Fetch live room play info when room or quality changes
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    setSelectedLineIdx(0);
    api
      .getLivePlayInfo(room.room_id, requestedQn)
      .then((info) => {
        if (!alive) return;
        setPlayInfo(info);
      })
      .catch((e) => {
        if (alive) {
          setErr(String(e));
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [room.room_id, requestedQn, reloadKey]);

  // Attach chosen CDN line stream to HLS/video element cleanly
  useEffect(() => {
    if (!playInfo || !videoRef.current) return;
    let alive = true;
    setLoading(true);
    setErr(null);

    const activeLine = playInfo.lines?.[selectedLineIdx];
    const targetUrl = activeLine?.stream_url || playInfo.stream_url;
    const el = videoRef.current;

    (async () => {
      try {
        const hlsMod = await import("hls.js");
        const Hls = hlsMod.default;
        if (!alive) return;

        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }

        if (targetUrl.includes("/hls?") && Hls.isSupported()) {
          const hls = new Hls({
            lowLatencyMode: lowLatency,
            liveSyncDurationCount: lowLatency ? 2 : 4,
            maxBufferLength: lowLatency ? 12 : 30,
          });
          hls.loadSource(targetUrl);
          hls.attachMedia(el);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!alive) return;
            setLoading(false);
            el.volume = muted ? 0 : volume;
            el.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_ev, data) => {
            if (data.fatal && alive) {
              setErr("当前线路连接中断，可切换备用线路或点击刷新重试");
              setLoading(false);
            }
          });
          hlsRef.current = hls;
        } else {
          el.src = targetUrl;
          el.volume = muted ? 0 : volume;
          el.onerror = () => {
            if (alive) {
              setErr("当前线路格式暂不支持内置解码，请点击右下角切换其他 HLS 线路");
              setLoading(false);
            }
          };
          el.play()
            .then(() => {
              if (alive) setLoading(false);
            })
            .catch(() => {
              if (alive) {
                setErr("该线路无法直接播放，请切换其他 HLS 线路或刷新重试");
                setLoading(false);
              }
            });
        }
      } catch (e) {
        if (alive) {
          setErr(String(e));
          setLoading(false);
        }
      }
    })();

    return () => {
      alive = false;
      if (hlsRef.current) {
        hlsRef.current.destroy();
        hlsRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playInfo, selectedLineIdx, lowLatency]);

  // Connect Rust WebSocket Live Danmaku with Strict Single-Line Non-Overlapping Lanes
  useEffect(() => {
    let unlisten: (() => void) | null = null;
    let alive = true;

    api.startLiveDanmaku(room.room_id).catch(() => {});
    listen<LiveDanmakuEvent>("live-danmaku", (event) => {
      if (!alive) return;
      const ev = event.payload;
      if (ev.room_id !== room.room_id) return;
      if (ev.kind === "watched") {
        if (ev.watched_text) setWatchedText(ev.watched_text);
        return;
      }
      const id = Date.now() + Math.random();
      setChatLog((prev) => [...prev.slice(-140), { ...ev, _id: id }]);

      if (ev.kind === "chat" || ev.kind === "superchat") {
        const cfg = dmConfigRef.current;
        const blocks = cfg.blockedWords
          .split(/[,，\n]+/)
          .map((s) => s.trim().toLowerCase())
          .filter(Boolean);
        if (blocks.length > 0) {
          const lower = ev.text.toLowerCase();
          if (blocks.some((k) => lower.includes(k))) return;
        }

        const now = performance.now();
        const maxLanes = Math.max(
          2,
          Math.min(16, Math.round(14 * Math.max(0.25, Math.min(1, cfg.area)))),
        );
        const lanes = laneFreeAtRef.current;
        let chosen = -1;
        for (let i = 0; i < maxLanes; i++) {
          if (now >= lanes[i]) {
            chosen = i;
            break;
          }
        }
        if (chosen !== -1) {
          const text = ev.kind === "superchat" ? `★ ${ev.text}` : ev.text;
          const durMs = Math.round(7600 / Math.max(0.5, cfg.speed));
          const reserveMs = Math.round(
            (1450 + Math.min(text.length, 32) * 80) / Math.max(0.5, cfg.speed),
          );
          lanes[chosen] = now + reserveMs;
          setBullets((prev) => [
            ...prev.slice(-28),
            {
              id,
              text,
              color: ev.color || "#FFFFFF",
              lane: chosen,
            },
          ]);
          window.setTimeout(() => {
            if (alive) {
              setBullets((prev) => prev.filter((b) => b.id !== id));
            }
          }, durMs + 250);
        }
      }
    }).then((fn) => {
      if (!alive) fn();
      else unlisten = fn;
    });

    return () => {
      alive = false;
      unlisten?.();
      api.stopLiveDanmaku().catch(() => {});
    };
  }, [room.room_id]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatLog.length]);

  useEffect(() => {
    return () => {
      api.setWindowFullscreen(false).catch(() => {});
    };
  }, []);

  const togglePlay = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const next = !isFullscreen;
    const actual = await api.setWindowFullscreen(next).catch(() => next);
    setIsFullscreen(actual);
  }, [isFullscreen]);

  // Complete Live Keyboard Shortcuts: Space (Play/Pause), F (Fullscreen), M (Mute), D (Danmaku), Esc
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        (target &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.tagName === "SELECT")) ||
        document.querySelector('[data-bilikino-modal="true"]')
      )
        return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "Escape") {
        if (livePopover) setLivePopover(null);
        else if (isFullscreen) toggleFullscreen();
        else onClose();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => {
          const next = !m;
          persistLiveVolume(volume, next);
          return next;
        });
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setMuted(false);
        setVolume((v) => {
          const nv = Math.min(1, +(v + 0.08).toFixed(2));
          persistLiveVolume(nv, false);
          return nv;
        });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setVolume((v) => {
          const nv = Math.max(0, +(v - 0.08).toFixed(2));
          persistLiveVolume(nv, muted);
          return nv;
        });
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        setShowOverlayDm((s) => {
          const next = !s;
          onUpdatePrefs?.({ live_danmaku_enabled: next });
          return next;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen, livePopover, togglePlay, toggleFullscreen, onClose, volume, muted, persistLiveVolume, onUpdatePrefs]);

  const handleToggleFollow = async () => {
    if (!resolvedUid) return;
    try {
      const msg = await api.actionFollow(resolvedUid, !followed);
      setFollowed(!followed);
      toast.success(msg);
    } catch (e) {
      const m = String(e);
      toast.error(m);
      if (m.includes("登录")) onRequireLogin?.();
    }
  };

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = chatInput.trim();
    if (!msg || sending) return;
    setSending(true);
    try {
      await api.sendLiveDanmaku(room.room_id, msg);
      setChatInput("");
    } catch (err) {
      const m = String(err);
      toast.error(m);
      if (m.includes("登录")) onRequireLogin?.();
    } finally {
      setSending(false);
    }
  };

  const currentQnLabel =
    playInfo?.qualities.find((q) => q.qn === playInfo.current_qn)?.label ||
    "原画";

  return (
    <div
      className={
        isFullscreen
          ? "fixed inset-0 z-50 bg-black overflow-hidden"
          : "fixed top-[66px] inset-x-0 bottom-0 z-20 overflow-y-auto kino-scroll"
      }
      style={{ background: isFullscreen ? "#000000" : "transparent" }}
    >
      <div
        className={
          isFullscreen
            ? "w-full h-full"
            : "max-w-[1460px] mx-auto px-5 md:px-7 py-2 pb-12"
        }
      >
        {!isFullscreen && (
          <div className="mb-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={onClose}
                className="lg-orb w-9 h-9 rounded-full flex items-center justify-center pressable shrink-0"
                style={{ color: "var(--fg)" }}
              >
                <ChevronLeft size={18} className="relative z-10" />
              </button>
              {room.face && (
                <button
                  onClick={() =>
                    resolvedUid > 0 && onOpenUpSpace(resolvedUid, room.uname)
                  }
                  className="shrink-0 pressable"
                >
                  <img
                    src={room.face}
                    alt=""
                    className="w-10 h-10 rounded-full object-cover"
                  />
                </button>
              )}
              <div className="min-w-0">
                <div className="text-[15.5px] font-bold truncate flex items-center gap-2">
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-semibold text-white shrink-0"
                    style={{ background: "var(--accent)" }}
                  >
                    LIVE
                  </span>
                  <span className="truncate">{resolvedTitle}</span>
                </div>
                <div
                  className="text-[12px] flex items-center gap-2.5 tabular"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <span>{room.uname || `房间 ${room.room_id}`}</span>
                  {resolvedArea && <span>· {resolvedArea}</span>}
                  <span>· {watchedText}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
              {/* Lossless Live Record Button */}
              <button
                onClick={handleToggleRecord}
                title={recording ? "停止录制并保存无损视频" : "一键后台无损录播"}
                className={`h-9 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable ${
                  recording ? "bg-rose-500 text-white shadow-lg" : "lg-surface"
                }`}
                style={{ color: recording ? "#ffffff" : "var(--fg)" }}
              >
                {recording ? (
                  <>
                    <StopSquare size={12} fill="currentColor" />
                    <span className="font-mono tabular">
                      {String(Math.floor(recDuration / 60)).padStart(2, "0")}:
                      {String(recDuration % 60).padStart(2, "0")} ·{" "}
                      {(recBytes / (1024 * 1024)).toFixed(1)}M
                    </span>
                  </>
                ) : (
                  <>
                    <Circle size={11} className="text-rose-500" fill="currentColor" />
                    <span>录播</span>
                  </>
                )}
              </button>

              {/* 30s Time-Shift Replay Buffer */}
              <div className="flex items-center gap-1">
                <button
                  onClick={handleToggleReplayBuffer}
                  title="开启/关闭 30 秒内存循环回溯缓冲"
                  className={`h-9 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable ${
                    replayOn ? "lg-accent-btn" : "lg-surface"
                  }`}
                  style={{
                    color: replayOn ? "var(--surface-active-fg)" : "var(--fg)",
                  }}
                >
                  <History size={13} />
                  <span>{replayOn ? "回溯中" : "30s回溯"}</span>
                </button>
                {replayOn && (
                  <button
                    disabled={savingReplay}
                    onClick={handleSaveReplayClip}
                    title="立刻导出刚才 30 秒高光并复制到剪贴板"
                    className="lg-accent-btn h-9 px-3 rounded-full text-[12px] font-semibold pressable disabled:opacity-50"
                  >
                    {savingReplay ? "保存中…" : "存刚才30s"}
                  </button>
                )}
              </div>

              <button
                onClick={async () => {
                  try {
                    await api.openPopoutWindow(
                      "live",
                      String(room.room_id),
                      room.title || room.uname || `直播间 ${room.room_id}`,
                    );
                    toast.success("已拆出独立液态玻璃直播小窗");
                  } catch (e) {
                    toast.error(String(e));
                  }
                }}
                title="拆出为独立置顶液态玻璃小窗"
                className="lg-surface h-9 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                style={{ color: "var(--fg)" }}
              >
                <ExternalLink size={13} style={{ color: "var(--brand)" }} />
                <span>独立小窗</span>
              </button>
              {resolvedUid > 0 && (
                <button
                  onClick={async () => {
                    try {
                      const next = await api.toggleSpecialCareUp(
                        resolvedUid,
                        room.uname || `主播 ${resolvedUid}`,
                        room.face || "",
                      );
                      setSpecialCare(next);
                      toast.success(
                        next
                          ? `已开启「${room.uname || resolvedTitle}」开播桌面推送`
                          : `已取消特别关心「${room.uname || resolvedTitle}」`,
                      );
                    } catch (e) {
                      toast.error(String(e));
                    }
                  }}
                  title={
                    specialCare
                      ? "已开启特别关心（点击取消）"
                      : "开启特别关心（开播时弹 Windows 桌面通知）"
                  }
                  className="lg-surface w-9 h-9 rounded-full flex items-center justify-center pressable"
                  style={{
                    background: specialCare
                      ? "rgba(244, 63, 94, 0.16)"
                      : undefined,
                    color: specialCare ? "#f43f5e" : "var(--fg-secondary)",
                  }}
                >
                  <BellRing size={14} fill={specialCare ? "currentColor" : "none"} />
                </button>
              )}
              {resolvedUid > 0 && (
                <button
                  onClick={handleToggleFollow}
                  className={`h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable ${
                    followed ? "lg-surface" : "lg-accent-btn"
                  }`}
                  style={{
                    color: followed ? "var(--fg)" : "var(--surface-active-fg)",
                  }}
                >
                  {followed ? <Check size={13.5} /> : <UserPlus size={13.5} />}
                  <span>{followed ? "已关注" : "关注主播"}</span>
                </button>
              )}
              <button
                onClick={onClose}
                className="lg-orb w-9 h-9 rounded-full flex items-center justify-center pressable shrink-0"
                style={{ color: "var(--fg-secondary)" }}
              >
                <X size={16} className="relative z-10" />
              </button>
            </div>
          </div>
        )}

        <div
          className={
            isFullscreen
              ? "w-full h-full"
              : "grid grid-cols-1 lg:grid-cols-[1fr_348px] gap-5 items-start"
          }
        >
          {/* LEFT 70%: HLS Live Stage + Non-Overlapping Overlay Danmaku + Liquid Glass Controls */}
          <div
            className={
              isFullscreen
                ? "relative w-full h-full bg-black overflow-hidden group"
                : "relative aspect-video w-full rounded-[24px] overflow-hidden bg-black shadow-2xl group"
            }
          >
            <video
              ref={videoRef}
              muted={muted}
              playsInline
              onClick={() => {
                if (livePopover) setLivePopover(null);
                else togglePlay();
              }}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onDoubleClick={toggleFullscreen}
              className={`w-full h-full bg-black cursor-pointer vf-${videoFilter} ${
                aspectMode === "cover"
                  ? "object-cover"
                  : aspectMode === "fill"
                    ? "object-fill"
                    : "object-contain"
              } ${audioOnly ? "opacity-0" : "opacity-100"}`}
              style={{
                transform: `${mirrorX ? "scaleX(-1) " : ""}${rotateDeg ? `rotate(${rotateDeg}deg)` : ""}`,
              }}
            />

            {/* Audio-Only Live Companion Backdrop */}
            {audioOnly && (
              <div
                onClick={togglePlay}
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 cursor-pointer"
                style={{
                  background:
                    "radial-gradient(circle at center, rgba(30,41,59,0.92), rgba(9,11,16,0.98))",
                }}
              >
                {room.face && (
                  <img
                    src={room.face}
                    alt=""
                    className={`w-24 h-24 rounded-full object-cover ring-2 ring-white/30 shadow-2xl ${
                      playing ? "animate-pulse" : "opacity-70"
                    }`}
                  />
                )}
                <div className="text-white text-[14px] font-semibold">
                  直播仅听音频模式 · {room.uname}
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setAudioOnly(false);
                  }}
                  className="px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[12px] pressable"
                >
                  恢复直播画面
                </button>
              </div>
            )}

            {/* Live Stream Stats for Nerds */}
            {showStats && (
              <div className="pointer-events-none absolute top-3 left-3 z-25 lg-cinema-drawer rounded-xl px-3 py-2 text-[11px] font-mono text-white/90 space-y-0.5">
                <div>画质: {currentQnLabel} · {statsSnap.res}</div>
                <div>协议: {statsSnap.proto} · 缓冲: {statsSnap.buf.toFixed(1)}s</div>
                <div>延迟模式: {lowLatency ? "低延迟" : "高流畅"} · 增益: {Math.round(volumeBoost * 100)}%</div>
                <div className="truncate max-w-[260px]">节点: {statsSnap.host}</div>
              </div>
            )}

            {/* Sleep Timer Badge */}
            {sleepLeftSec > 0 && (
              <div className="pointer-events-none absolute top-3 right-3 z-25">
                <span className="lg-cinema px-2.5 py-1 rounded-full text-[11px] font-mono text-[#7cdbff]">
                  定时退出 {Math.floor(sleepLeftSec / 60)}:{String(sleepLeftSec % 60).padStart(2, "0")}
                </span>
              </div>
            )}

            {/* Strict Single-Line Non-Overlapping Real-Time Live Danmaku Overlay */}
            {showOverlayDm && !audioOnly && (
              <div
                className="pointer-events-none absolute inset-x-0 top-5 bottom-20 overflow-hidden z-10"
                style={{ opacity: dmOpacity }}
              >
                {bullets.map((b) => (
                  <div
                    key={b.id}
                    className="absolute whitespace-nowrap font-semibold leading-none"
                    style={{
                      top: `${b.lane * Math.round(dmFontSize * 1.65)}px`,
                      fontSize: `${dmFontSize}px`,
                      color: b.color,
                      textShadow:
                        "0 1px 3px rgba(0,0,0,0.92), 0 0 2px rgba(0,0,0,0.9)",
                      animation: `liveDmScroll ${(7.5 / Math.max(0.5, dmSpeed)).toFixed(2)}s linear forwards`,
                    }}
                  >
                    {b.text}
                  </div>
                ))}
              </div>
            )}

            {loading && !err && (
              <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
                <div className="lg-cinema px-4 py-2 rounded-full flex items-center gap-2 text-[12.5px] text-white">
                  <Loader2 size={14} className="animate-spin" />
                  <span>正在接入直播流 ({currentQnLabel})…</span>
                </div>
              </div>
            )}

            {err && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 text-white p-6">
                <div className="text-[13.5px]">{err}</div>
                <button
                  onClick={() => setReloadKey((k) => k + 1)}
                  className="h-9 px-4 rounded-full bg-white text-black text-[12.5px] font-semibold pressable"
                >
                  重新连接
                </button>
              </div>
            )}

            {/* Floating Smoked Liquid Glass Live Control Bar + Full Settings Drawers */}
            <div
              onClick={(e) => e.stopPropagation()}
              className={`absolute inset-x-3 bottom-3 z-30 transition-opacity duration-200 ${
                livePopover
                  ? "opacity-100"
                  : "opacity-100 lg:opacity-0 lg:group-hover:opacity-100"
              }`}
            >
              {/* Live Danmaku Settings Drawer */}
              {livePopover === "danmaku" && (
                <div
                  className={`lg-cinema-drawer absolute left-2 bottom-[calc(100%+10px)] w-[304px] overflow-y-auto kino-scroll rounded-[18px] p-3.5 space-y-2.5 text-[12px] z-50 ${
                    isFullscreen ? "max-h-[min(460px,68vh)]" : "max-h-[min(330px,54vh)]"
                  }`}
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>直播弹幕设置</span>
                    <button
                      onClick={() => {
                        const next = !showOverlayDm;
                        setShowOverlayDm(next);
                        onUpdatePrefs?.({ live_danmaku_enabled: next });
                      }}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold pressable"
                      style={{
                        background: showOverlayDm
                          ? "#ffffff"
                          : "rgba(255,255,255,0.16)",
                        color: showOverlayDm ? "#0b0d12" : "#ffffff",
                      }}
                    >
                      {showOverlayDm ? "已开启" : "已关闭"}
                    </button>
                  </div>

                  <button
                    onClick={() => {
                      const next = !pureChat;
                      setPureChat(next);
                      onUpdatePrefs?.({ live_hide_gifts: next });
                    }}
                    className="w-full h-7.5 px-2.5 rounded-xl flex items-center justify-between text-[11.5px] pressable"
                    style={{
                      background: pureChat
                        ? "rgba(0, 174, 236, 0.28)"
                        : "rgba(255,255,255,0.08)",
                      color: pureChat ? "#7cdbff" : "rgba(255,255,255,0.82)",
                    }}
                  >
                    <span>纯净模式（过滤礼物刷屏）</span>
                    <span>{pureChat ? "开" : "关"}</span>
                  </button>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-white/75 tabular">
                      <span>不透明度</span>
                      <span>{Math.round(dmOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={dmOpacity}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setDmOpacity(v);
                        onUpdatePrefs?.({ live_danmaku_opacity: v });
                      }}
                      className="kino-slider w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-white/75 tabular">
                      <span>弹幕字号</span>
                      <span>{dmFontSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={14}
                      max={28}
                      step={1}
                      value={dmFontSize}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setDmFontSize(v);
                        onUpdatePrefs?.({ live_danmaku_font_size: v });
                      }}
                      className="kino-slider w-full"
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="flex justify-between text-white/75 tabular">
                      <span>滚动速度</span>
                      <span>{dmSpeed.toFixed(1)}×</span>
                    </div>
                    <input
                      type="range"
                      min={0.6}
                      max={1.6}
                      step={0.1}
                      value={dmSpeed}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setDmSpeed(v);
                        onUpdatePrefs?.({ live_danmaku_speed: v });
                      }}
                      className="kino-slider w-full"
                    />
                  </label>

                  <div className="space-y-1">
                    <div className="text-white/75">显示区域</div>
                    <div className="grid grid-cols-4 gap-1 text-[11px]">
                      {(
                        [
                          [0.25, "1/4屏"],
                          [0.5, "半屏"],
                          [0.75, "3/4屏"],
                          [1.0, "满屏"],
                        ] as [number, string][]
                      ).map(([ratio, label]) => {
                        const active = Math.abs(dmArea - ratio) < 0.05;
                        return (
                          <button
                            key={ratio}
                            onClick={() => {
                              setDmArea(ratio);
                              onUpdatePrefs?.({ live_danmaku_area: ratio });
                            }}
                            className="h-6.5 rounded-lg pressable"
                            style={{
                              background: active
                                ? "rgba(0, 174, 236, 0.34)"
                                : "rgba(255,255,255,0.10)",
                              color: active ? "#7cdbff" : "rgba(255,255,255,0.82)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1.5 border-t border-white/12">
                    <div className="text-white/75">直播关键词屏蔽</div>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const w = dmWordDraft.trim();
                        if (!w) return;
                        const list = dmBlockedWords
                          .split(/[,，\n]+/)
                          .map((s) => s.trim())
                          .filter(Boolean);
                        if (!list.includes(w)) {
                          const next = [...list, w].join(", ");
                          setDmBlockedWords(next);
                          onUpdatePrefs?.({ live_danmaku_blocked_words: next });
                        }
                        setDmWordDraft("");
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <input
                        value={dmWordDraft}
                        onChange={(e) => setDmWordDraft(e.target.value)}
                        placeholder="输入屏蔽词后回车…"
                        className="flex-1 h-7 px-2.5 rounded-lg bg-white/12 text-white placeholder:text-white/45 outline-none text-[11.5px] min-w-0"
                      />
                      <button
                        type="submit"
                        className="h-7 px-2.5 rounded-lg bg-white/18 hover:bg-white/28 text-[11px] font-medium shrink-0 pressable"
                      >
                        添加
                      </button>
                    </form>
                    {Boolean(dmBlockedWords.trim()) && (
                      <div className="flex flex-wrap gap-1 max-h-14 overflow-y-auto kino-scroll">
                        {dmBlockedWords
                          .split(/[,，\n]+/)
                          .map((s) => s.trim())
                          .filter(Boolean)
                          .map((word) => (
                            <span
                              key={word}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/14 text-[10.5px] text-white/90"
                            >
                              <span>{word}</span>
                              <button
                                type="button"
                                onClick={() => {
                                  const next = dmBlockedWords
                                    .split(/[,，\n]+/)
                                    .map((s) => s.trim())
                                    .filter((x) => x && x !== word)
                                    .join(", ");
                                  setDmBlockedWords(next);
                                  onUpdatePrefs?.({
                                    live_danmaku_blocked_words: next,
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
                </div>
              )}

              {/* Live Quality + Multi-CDN Line Switcher Drawer */}
              {livePopover === "quality" && playInfo && (
                <div
                  className={`lg-cinema-drawer absolute right-14 bottom-[calc(100%+10px)] w-64 overflow-y-auto kino-scroll rounded-[18px] p-3 space-y-2.5 text-[12px] z-50 ${
                    isFullscreen ? "max-h-[min(420px,64vh)]" : "max-h-[min(320px,54vh)]"
                  }`}
                >
                  <div className="space-y-1">
                    <div className="text-[11px] text-white/60 px-1">直播清晰度</div>
                    <div className="grid grid-cols-2 gap-1">
                      {playInfo.qualities.map((q) => {
                        const active = q.qn === playInfo.current_qn;
                        return (
                          <button
                            key={q.qn}
                            onClick={() => {
                              setRequestedQn(q.qn);
                              onUpdatePrefs?.({ live_default_qn: q.qn });
                              setLivePopover(null);
                              toast.info(`正在切换直播画质：${q.label}（已记忆）`);
                            }}
                            className="h-7.5 px-2.5 rounded-lg flex items-center justify-between pressable hover:bg-white/12"
                            style={{
                              background: active
                                ? "rgba(0, 174, 236, 0.30)"
                                : "rgba(255,255,255,0.08)",
                              color: active ? "#7cdbff" : "rgba(255,255,255,0.88)",
                            }}
                          >
                            <span>{q.label}</span>
                            {active && <Check size={12} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {playInfo.lines && playInfo.lines.length > 0 && (
                    <div className="space-y-1 pt-2 border-t border-white/12">
                      <div className="text-[11px] text-white/60 px-1 flex items-center justify-between">
                        <span>CDN 线路切换</span>
                        <span>{playInfo.lines.length} 条可用</span>
                      </div>
                      <div className="space-y-1">
                        {playInfo.lines.map((ln, idx) => {
                          const active = idx === selectedLineIdx;
                          return (
                            <button
                              key={`${ln.host}-${idx}`}
                              onClick={() => {
                                setSelectedLineIdx(idx);
                                setLivePopover(null);
                                toast.success(`已切换至 ${ln.name}`);
                              }}
                              className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-left hover:bg-white/12 pressable"
                              style={{
                                background: active
                                  ? "rgba(0, 174, 236, 0.28)"
                                  : "rgba(255,255,255,0.06)",
                                color: active ? "#7cdbff" : "rgba(255,255,255,0.86)",
                              }}
                            >
                              <span className="truncate flex items-center gap-1.5">
                                <RadioIcon size={11} />
                                <span>{ln.name}</span>
                              </span>
                              {active && <Check size={12} />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="pt-2 border-t border-white/12">
                    <button
                      onClick={() => {
                        const next = !lowLatency;
                        setLowLatency(next);
                        onUpdatePrefs?.({ live_low_latency: next });
                        toast.info(
                          next
                            ? "已切换低延迟直播模式"
                            : "已切换高流畅大缓冲模式（更抗卡顿）",
                        );
                      }}
                      className="w-full h-8 px-2.5 rounded-lg flex items-center justify-between text-[11.5px] pressable"
                      style={{
                        background: lowLatency
                          ? "rgba(0, 174, 236, 0.24)"
                          : "rgba(255,255,255,0.08)",
                        color: lowLatency ? "#7cdbff" : "rgba(255,255,255,0.82)",
                      }}
                    >
                      <span>低延迟直播策略</span>
                      <span>{lowLatency ? "低延迟" : "高流畅"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Live Studio / Display / Audio Boost / Sleep Timer Drawer */}
              {livePopover === "settings" && (
                <div
                  className={`lg-cinema-drawer absolute right-2 bottom-[calc(100%+10px)] w-[304px] overflow-y-auto kino-scroll rounded-[18px] p-3.5 space-y-3 text-[12px] z-50 ${
                    isFullscreen ? "max-h-[min(460px,68vh)]" : "max-h-[min(330px,54vh)]"
                  }`}
                >
                  <div className="flex items-center justify-between font-medium">
                    <span>直播间画面与音频设置</span>
                    <button
                      onClick={() => setAudioOnly((a) => !a)}
                      className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold flex items-center gap-1 pressable"
                      style={{
                        background: audioOnly
                          ? "#ffffff"
                          : "rgba(255,255,255,0.14)",
                        color: audioOnly ? "#0b0d12" : "#ffffff",
                      }}
                    >
                      <Headphones size={11} />
                      <span>{audioOnly ? "仅听音频中" : "仅听音频"}</span>
                    </button>
                  </div>

                  {/* Volume Boost */}
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-white/65">
                      <span>响度增益（突破 100% 音量）</span>
                      <span className="font-mono text-[#7cdbff]">
                        {Math.round(volumeBoost * 100)}%
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      {[1, 1.5, 2, 3].map((b) => (
                        <button
                          key={b}
                          onClick={() => setVolumeBoost(b)}
                          className="h-7 rounded-lg font-mono text-[11px] pressable"
                          style={{
                            background:
                              Math.abs(volumeBoost - b) < 0.05
                                ? "rgba(0, 174, 236, 0.34)"
                                : "rgba(255,255,255,0.10)",
                            color:
                              Math.abs(volumeBoost - b) < 0.05 ? "#7cdbff" : undefined,
                          }}
                        >
                          {Math.round(b * 100)}%
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Aspect Ratio & Transform */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-white/65">画面比例与变换</div>
                    <div className="grid grid-cols-3 gap-1 text-[11px]">
                      {(
                        [
                          ["contain", "自适应"],
                          ["cover", "铺满裁切"],
                          ["fill", "拉伸填满"],
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          onClick={() => setAspectMode(mode)}
                          className="h-7 rounded-lg pressable"
                          style={{
                            background:
                              aspectMode === mode
                                ? "rgba(0, 174, 236, 0.34)"
                                : "rgba(255,255,255,0.10)",
                            color: aspectMode === mode ? "#7cdbff" : undefined,
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-[11px]">
                      <button
                        onClick={() => setMirrorX((m) => !m)}
                        className="h-7 rounded-lg flex items-center justify-center gap-1 pressable"
                        style={{
                          background: mirrorX
                            ? "rgba(0, 174, 236, 0.34)"
                            : "rgba(255,255,255,0.10)",
                          color: mirrorX ? "#7cdbff" : undefined,
                        }}
                      >
                        <FlipHorizontal2 size={12} /> 镜像
                      </button>
                      <button
                        onClick={() => setRotateDeg((d) => (d + 90) % 360)}
                        className="h-7 rounded-lg flex items-center justify-center gap-1 pressable"
                        style={{
                          background:
                            rotateDeg !== 0
                              ? "rgba(0, 174, 236, 0.34)"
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
                            ? "rgba(0, 174, 236, 0.34)"
                            : "rgba(255,255,255,0.10)",
                          color: showStats ? "#7cdbff" : undefined,
                        }}
                      >
                        <Activity size={12} /> 流信息
                      </button>
                    </div>
                  </div>

                  {/* Video Filter */}
                  <div className="space-y-1">
                    <div className="text-[11px] text-white/65">护眼与画面滤镜</div>
                    <div className="grid grid-cols-4 gap-1 text-[11px]">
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
                          onClick={() => setVideoFilter(id)}
                          className="h-7 rounded-lg pressable"
                          style={{
                            background:
                              videoFilter === id
                                ? "rgba(0, 174, 236, 0.34)"
                                : "rgba(255,255,255,0.10)",
                            color: videoFilter === id ? "#7cdbff" : undefined,
                          }}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sleep Timer */}
                  <div className="space-y-1 pt-1.5 border-t border-white/12">
                    <div className="text-[11px] text-white/65 flex items-center gap-1">
                      <Timer size={11.5} /> 助眠定时关闭
                    </div>
                    <div className="grid grid-cols-4 gap-1 text-[11px]">
                      {[0, 15, 30, 60].map((m) => (
                        <button
                          key={m}
                          onClick={() => {
                            setSleepMinutes(m);
                            toast.info(
                              m === 0 ? "已取消定时关闭" : `已设定 ${m} 分钟后自动退出直播间`,
                            );
                          }}
                          className="h-7 rounded-lg pressable"
                          style={{
                            background:
                              sleepMinutes === m
                                ? "rgba(0, 174, 236, 0.34)"
                                : "rgba(255,255,255,0.10)",
                            color: sleepMinutes === m ? "#7cdbff" : undefined,
                          }}
                        >
                          {m === 0 ? "关闭" : `${m}分`}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div className="lg-cinema h-11.5 px-3 rounded-full flex items-center justify-between gap-2 text-white">
                <div className="relative z-10 flex items-center gap-1 shrink-0">
                  <button
                    onClick={togglePlay}
                    title="播放 / 暂停 (Space)"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    {playing ? <Pause size={15} /> : <Play size={15} />}
                  </button>
                  <button
                    onClick={() => {
                      const next = !muted;
                      setMuted(next);
                      persistLiveVolume(volume, next);
                    }}
                    title="静音 (M)"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    {muted || volume === 0 ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const nv = Number(e.target.value);
                      setVolume(nv);
                      const nextMuted = nv <= 0;
                      if (nv > 0) setMuted(false);
                      persistLiveVolume(nv, nextMuted);
                    }}
                    title={`音量 ${Math.round((muted ? 0 : volume) * 100)}%（自动记忆）`}
                    className="kino-slider w-16 hidden sm:block mr-1"
                  />
                  <button
                    onClick={() => setReloadKey((k) => k + 1)}
                    title="刷新直播流"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    <RotateCw size={14} />
                  </button>
                  <button
                    onClick={async () => {
                      const el = videoRef.current;
                      if (!el || el.videoWidth === 0) return;
                      const c = document.createElement("canvas");
                      c.width = el.videoWidth;
                      c.height = el.videoHeight;
                      c.getContext("2d")?.drawImage(el, 0, 0);
                      c.toBlob(async (blob) => {
                        if (!blob) return;
                        try {
                          await navigator.clipboard.write([
                            new ClipboardItem({ "image/png": blob }),
                          ]);
                          toast.success("已复制直播净帧截图到剪贴板");
                        } catch {
                          toast.info("剪贴板不可用");
                        }
                      }, "image/png");
                    }}
                    title="直播净帧截图到剪贴板"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    <Camera size={14} />
                  </button>
                  <button
                    onClick={() =>
                      setLivePopover((p) => (p === "danmaku" ? null : "danmaku"))
                    }
                    title="直播弹幕设置（开关 / 透明度 / 字号 / 速度 / 区域 / 屏蔽词）"
                    className="h-7 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1 pressable"
                    style={{
                      background:
                        livePopover === "danmaku" || showOverlayDm
                          ? "rgba(255,255,255,0.22)"
                          : "rgba(255,255,255,0.08)",
                      color: showOverlayDm ? "#ffffff" : "rgba(255,255,255,0.68)",
                    }}
                  >
                    <MessageSquareText size={12.5} />
                    <span>{showOverlayDm ? "弹幕设置" : "弹幕关"}</span>
                  </button>
                </div>

                {/* Inline Live Danmaku Sender in Fullscreen Mode */}
                {isFullscreen && (
                  <form
                    onSubmit={handleSendChat}
                    onClick={(e) => e.stopPropagation()}
                    className="relative z-10 flex-1 max-w-[340px] h-8 px-3 rounded-full bg-white/12 flex items-center gap-2"
                  >
                    <input
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="全屏发一条直播弹幕…"
                      maxLength={40}
                      className="flex-1 bg-transparent outline-none text-[12px] text-white placeholder:text-white/55 min-w-0"
                    />
                    <button
                      type="submit"
                      disabled={!chatInput.trim() || sending}
                      className="text-[11px] font-semibold px-2.5 h-5.5 rounded-full bg-white/25 hover:bg-white/35 disabled:opacity-40"
                    >
                      发送
                    </button>
                  </form>
                )}

                {/* Live Quality + Line Switcher + Studio Settings + Fullscreen */}
                <div className="relative z-10 flex items-center gap-1 shrink-0">
                  <button
                    onClick={() =>
                      setLivePopover((p) => (p === "quality" ? null : "quality"))
                    }
                    title="清晰度与多 CDN 线路切换"
                    className="h-7 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1 pressable hover:bg-white/20"
                    style={{
                      background:
                        livePopover === "quality"
                          ? "rgba(0, 174, 236, 0.35)"
                          : "rgba(255,255,255,0.14)",
                    }}
                  >
                    <SlidersHorizontal size={12} />
                    <span>
                      {currentQnLabel}
                      {playInfo?.lines && playInfo.lines.length > 1
                        ? ` · 线${selectedLineIdx + 1}`
                        : ""}
                    </span>
                  </button>
                  <button
                    onClick={() =>
                      setLivePopover((p) => (p === "settings" ? null : "settings"))
                    }
                    title="直播画面、音画增强、仅听音频、定时关闭"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                    style={{
                      color:
                        livePopover === "settings" ||
                        audioOnly ||
                        mirrorX ||
                        rotateDeg !== 0 ||
                        volumeBoost > 1
                          ? "#7cdbff"
                          : "#ffffff",
                    }}
                  >
                    <Wand2 size={14.5} />
                  </button>
                  <button
                    onClick={toggleFullscreen}
                    title="全屏播放 (F)"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    {isFullscreen ? (
                      <Minimize2 size={14.5} />
                    ) : (
                      <Maximize2 size={14.5} />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT 30%: Real-Time Live Chat Room */}
          {!isFullscreen && (
            <aside className="lg-rail rounded-[24px] h-[540px] lg:h-[calc(100vh-160px)] min-h-[420px] flex flex-col overflow-hidden">
              <div
                className="relative z-10 px-4 py-3 flex items-center justify-between gap-2 text-[13px] font-semibold shrink-0"
                style={{ borderBottom: "1px solid var(--divider)" }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2 h-2 rounded-full animate-pulse shrink-0"
                    style={{ background: "var(--brand)" }}
                  />
                  <span className="truncate">实时弹幕</span>
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !pureChat;
                      setPureChat(next);
                      onUpdatePrefs?.({ live_hide_gifts: next });
                    }}
                    title="屏蔽礼物刷屏，只看观众纯聊天"
                    className={`h-6.5 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 pressable ${
                      pureChat ? "lg-accent-btn" : "lg-surface"
                    }`}
                    style={{
                      color: pureChat
                        ? "var(--surface-active-fg)"
                        : "var(--fg-secondary)",
                    }}
                  >
                    <Filter size={10.5} />
                    <span>{pureChat ? "纯净中" : "纯净"}</span>
                  </button>
                  <span
                    className="text-[11px] font-normal tabular"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {watchedText}
                  </span>
                </div>
              </div>

              {roomDetail?.description && (
                <div
                  className="relative z-10 px-3.5 py-2 text-[11.5px] line-clamp-2 shrink-0"
                  style={{
                    borderBottom: "1px solid var(--divider)",
                    color: "var(--fg-secondary)",
                    background: "var(--bg-subtle)",
                  }}
                >
                  {roomDetail.description}
                </div>
              )}

              <div className="relative z-10 flex-1 overflow-y-auto kino-scroll px-3.5 py-2.5 space-y-2 text-[12.5px]">
                {chatLog.length === 0 ? (
                  <div
                    className="py-12 text-center text-[12px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    正在连接直播间弹幕服务器…
                  </div>
                ) : (
                  (() => {
                    const blocks = dmBlockedWords
                      .split(/[,，\n]+/)
                      .map((s) => s.trim().toLowerCase())
                      .filter(Boolean);
                    return chatLog.filter((m) => {
                      if (pureChat && m.kind !== "chat" && m.kind !== "status") {
                        return false;
                      }
                      if (blocks.length > 0 && m.kind === "chat") {
                        const lower = m.text.toLowerCase();
                        if (blocks.some((k) => lower.includes(k))) return false;
                      }
                      return true;
                    });
                  })().map((m) =>
                    m.kind === "superchat" ? (
                      <div
                        key={m._id}
                        className="p-2.5 rounded-xl space-y-1"
                        style={{
                          background: "rgba(250, 204, 21, 0.16)",
                          border: "1px solid rgba(250, 204, 21, 0.42)",
                        }}
                      >
                        <div className="flex items-center justify-between text-[11.5px] font-semibold">
                          <span className="flex items-center gap-1 text-amber-500">
                            <Sparkles size={12} /> {m.uname}
                          </span>
                          <span className="font-mono text-amber-500">
                            ¥{m.price}
                          </span>
                        </div>
                        <div className="leading-snug">{m.text}</div>
                      </div>
                    ) : m.kind === "gift" ? (
                      <div
                        key={m._id}
                        className="px-2.5 py-1.5 rounded-xl text-[12px] flex items-center gap-1.5"
                        style={{
                          background: "var(--accent-soft)",
                          color: "var(--accent)",
                        }}
                      >
                        <Gift size={12} className="shrink-0" />
                        <span className="font-semibold shrink-0">{m.uname}</span>
                        <span className="truncate">{m.text}</span>
                      </div>
                    ) : m.kind === "status" ? (
                      <div
                        key={m._id}
                        className="text-center text-[11px] py-1"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {m.text}
                      </div>
                    ) : (
                      <div key={m._id} className="leading-snug break-words">
                        <span
                          className="font-semibold mr-1.5"
                          style={{ color: "var(--brand)" }}
                        >
                          {m.uname}:
                        </span>
                        <span>{m.text}</span>
                      </div>
                    ),
                  )
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={handleSendChat}
                className="relative z-10 p-2.5 flex items-center gap-1.5 shrink-0"
                style={{ borderTop: "1px solid var(--divider)" }}
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="发一条直播弹幕参与互动…"
                  maxLength={40}
                  className="flex-1 h-9 px-3 rounded-full text-[12.5px] outline-none min-w-0"
                  style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                />
                <button
                  type="submit"
                  disabled={!chatInput.trim() || sending}
                  className="lg-accent-btn h-9 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1 disabled:opacity-40 pressable shrink-0"
                >
                  <Send size={12.5} />
                </button>
              </form>
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}
