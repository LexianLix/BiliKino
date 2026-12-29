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

  const load = useCallback(
    async (
      pn = 1,
      append = false,
      targetArea = areaId,
      targetSort = sortType,
    ) => {
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await api.getLiveRooms(pn, targetArea, targetSort);
        setBundle((prev) => {
          if (!append || !prev) {
            return {
              following:
                res.following.length > 0
                  ? res.following
                  : prev?.following || [],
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
        if (!append) setError(String(e));
        setHasMore(false);
      } finally {
        setLoading(false);
        setLoadingMore(false);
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
        <HorizontalRail innerClassName="flex items-center gap-1">
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
            {LIVE_AREAS.map((a) => {
              const active = areaId === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setAreaId(a.id)}
                  className="relative z-10 h-8 px-3.5 rounded-full text-[12.5px] shrink-0 pressable"
                  style={{
                    color: active
                      ? "var(--surface-active-fg)"
                      : "var(--fg-secondary)",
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
              className="lg-capsule h-9.5 px-3.5 rounded-full inline-flex items-center gap-1.5 text-[12px] font-medium pressable"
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
                  color: active
                    ? "var(--surface-active-fg)"
                    : "var(--fg-secondary)",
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
  onOpenUpSpace,
  onRequireLogin,
  onClose,
}: {
  room: LiveRoom;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onRequireLogin?: () => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<HlsType | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const laneFreeAtRef = useRef<number[]>(new Array(8).fill(0));

  const [playInfo, setPlayInfo] = useState<LivePlayInfo | null>(null);
  const [roomDetail, setRoomDetail] = useState<LiveRoomDetail | null>(null);
  const [requestedQn, setRequestedQn] = useState<number>(10000);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [showOverlayDm, setShowOverlayDm] = useState(true);
  const [pureChat, setPureChat] = useState(false);
  const [dmOpacity, setDmOpacity] = useState(0.88);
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
      unlisten = fn;
    });

    return () => {
      alive = false;
      if (unlisten) unlisten();
      api.stopLiveReplayBuffer(room.room_id).catch(() => {});
    };
  }, [room.room_id]);

  const handleToggleRecord = async () => {
    if (!recording) {
      if (!playInfo?.stream_url) {
        toast.info("请等待直播画面加载完成后再开始录播");
        return;
      }
      try {
        await api.startLiveRecord(
          room.room_id,
          room.title || room.uname || `直播间${room.room_id}`,
          playInfo.stream_url,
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
      if (!playInfo?.stream_url) {
        toast.info("直播流尚未就绪");
        return;
      }
      try {
        await api.startLiveReplayBuffer(room.room_id, playInfo.stream_url);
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
        room.title || room.uname || `直播高光${room.room_id}`,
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

  // Fetch live room announcement / bio
  useEffect(() => {
    let alive = true;
    api
      .getLiveRoomDetail(room.room_id)
      .then((d) => alive && setRoomDetail(d))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [room.room_id]);

  // Connect live HLS stream with quality switching (dynamic hls.js import for tiny initial bundle!)
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);

    (async () => {
      try {
        const [info, hlsMod] = await Promise.all([
          api.getLivePlayInfo(room.room_id, requestedQn),
          import("hls.js"),
        ]);
        const Hls = hlsMod.default;
        if (!alive || !videoRef.current) return;
        setPlayInfo(info);
        const el = videoRef.current;

        if (hlsRef.current) {
          hlsRef.current.destroy();
          hlsRef.current = null;
        }

        if (info.stream_url.includes("/hls?") && Hls.isSupported()) {
          const hls = new Hls({ lowLatencyMode: true });
          hls.loadSource(info.stream_url);
          hls.attachMedia(el);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (!alive) return;
            setLoading(false);
            el.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_ev, data) => {
            if (data.fatal && alive) {
              setErr("直播流连接中断，请点击刷新重试");
              setLoading(false);
            }
          });
          hlsRef.current = hls;
        } else {
          el.src = info.stream_url;
          el.play().catch(() => {});
          setLoading(false);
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
  }, [room.room_id, requestedQn, reloadKey]);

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
        const now = performance.now();
        const lanes = laneFreeAtRef.current;
        let chosen = -1;
        for (let i = 0; i < lanes.length; i++) {
          if (now >= lanes[i]) {
            chosen = i;
            break;
          }
        }
        if (chosen !== -1) {
          // Reserve lane based on text length so bullets NEVER overlap or wrap!
          const text = ev.kind === "superchat" ? `★ ${ev.text}` : ev.text;
          const reserveMs = 1500 + Math.min(text.length, 32) * 85;
          lanes[chosen] = now + reserveMs;
          setBullets((prev) => [
            ...prev.slice(-20),
            {
              id,
              text,
              color: ev.color || "#FFFFFF",
              lane: chosen,
            },
          ]);
          window.setTimeout(() => {
            setBullets((prev) => prev.filter((b) => b.id !== id));
          }, 7600);
        }
      }
    }).then((fn) => {
      unlisten = fn;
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
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA"))
        return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "Escape") {
        if (isFullscreen) toggleFullscreen();
        else onClose();
      } else if (e.key.toLowerCase() === "f") {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        setMuted((m) => !m);
      } else if (e.key.toLowerCase() === "d") {
        e.preventDefault();
        setShowOverlayDm((s) => !s);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen, togglePlay, toggleFullscreen, onClose]);

  const handleToggleFollow = async () => {
    if (!room.uid) return;
    try {
      const msg = await api.actionFollow(room.uid, !followed);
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
          : "fixed inset-0 z-40 pt-[70px] overflow-y-auto kino-scroll"
      }
      style={{ background: isFullscreen ? "#000000" : "var(--bg)" }}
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
                  onClick={() => room.uid > 0 && onOpenUpSpace(room.uid, room.uname)}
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
                  <span className="truncate">
                    {room.title || `直播间 #${room.room_id}`}
                  </span>
                </div>
                <div
                  className="text-[12px] flex items-center gap-2.5 tabular"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <span>{room.uname || `房间 ${room.room_id}`}</span>
                  {room.area_name && <span>· {room.area_name}</span>}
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
                    color: replayOn ? "var(--brand-ink)" : "var(--fg)",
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
              {room.uid > 0 && (
                <button
                  onClick={async () => {
                    try {
                      const next = await api.toggleSpecialCareUp(
                        room.uid,
                        room.uname || `主播 ${room.uid}`,
                        room.face || "",
                      );
                      toast.success(
                        next
                          ? `已开启「${room.uname}」开播桌面推送`
                          : `已取消特别关心「${room.uname}」`,
                      );
                    } catch (e) {
                      toast.error(String(e));
                    }
                  }}
                  title="特别关心（开播时弹 Windows 桌面通知）"
                  className="lg-surface w-9 h-9 rounded-full flex items-center justify-center pressable"
                  style={{ color: "var(--accent-ink)" }}
                >
                  <BellRing size={14} />
                </button>
              )}
              {room.uid > 0 && (
                <button
                  onClick={handleToggleFollow}
                  className={`h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable ${
                    followed ? "lg-surface" : "lg-accent-btn"
                  }`}
                  style={{
                    color: followed ? "var(--fg)" : "var(--brand-ink)",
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
              onClick={togglePlay}
              onPlay={() => setPlaying(true)}
              onPause={() => setPlaying(false)}
              onDoubleClick={toggleFullscreen}
              className="w-full h-full object-contain bg-black cursor-pointer"
            />

            {/* Strict Single-Line Non-Overlapping Real-Time Live Danmaku Overlay */}
            {showOverlayDm && (
              <div
                className="pointer-events-none absolute inset-x-0 top-5 bottom-24 overflow-hidden z-10"
                style={{ opacity: dmOpacity }}
              >
                {bullets.map((b) => (
                  <div
                    key={b.id}
                    className="absolute whitespace-nowrap font-semibold text-[18px] leading-none"
                    style={{
                      top: `${b.lane * 34}px`,
                      color: b.color,
                      textShadow:
                        "0 1px 3px rgba(0,0,0,0.92), 0 0 2px rgba(0,0,0,0.9)",
                      animation: "liveDmScroll 7.5s linear forwards",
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

            {/* Floating Smoked Liquid Glass Live Control Bar (Includes Fullscreen Danmaku Input!) */}
            <div className="absolute inset-x-3 bottom-3 z-30 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 transition-opacity duration-200">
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
                    onClick={() => setMuted((m) => !m)}
                    title="静音 (M)"
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
                  >
                    {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                  </button>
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
                    onClick={() => setShowOverlayDm((s) => !s)}
                    title="开关画面弹幕 (D)"
                    className="h-7 px-2.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1 pressable"
                    style={{
                      background: showOverlayDm
                        ? "rgba(255,255,255,0.24)"
                        : "rgba(255,255,255,0.08)",
                    }}
                  >
                    <MessageSquareText size={12.5} />
                    <span>{showOverlayDm ? "弹幕开" : "弹幕关"}</span>
                  </button>
                  {showOverlayDm && (
                    <button
                      onClick={() =>
                        setDmOpacity((o) => (o > 0.85 ? 0.55 : o < 0.65 ? 0.8 : 0.95))
                      }
                      title="切换直播弹幕不透明度"
                      className="h-7 px-2 rounded-full text-[11px] font-mono hover:bg-white/15 pressable hidden sm:inline-flex items-center"
                    >
                      {Math.round(dmOpacity * 100)}%
                    </button>
                  )}
                </div>

                {/* Inline Live Danmaku Sender in Fullscreen Mode! */}
                {isFullscreen && (
                  <form
                    onSubmit={handleSendChat}
                    onClick={(e) => e.stopPropagation()}
                    className="relative z-10 flex-1 max-w-[360px] h-8 px-3 rounded-full bg-white/12 flex items-center gap-2"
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

                {/* Live Quality Selector + Fullscreen */}
                <div className="relative z-10 flex items-center gap-1 shrink-0">
                  {(playInfo?.qualities || []).slice(0, 4).map((q) => {
                    const active = q.qn === playInfo?.current_qn;
                    return (
                      <button
                        key={q.qn}
                        onClick={() => {
                          setRequestedQn(q.qn);
                          toast.info(`正在切换直播画质：${q.label}`);
                        }}
                        className="h-7 px-2.5 rounded-full text-[11.5px] font-medium pressable"
                        style={{
                          background: active
                            ? "rgba(255,255,255,0.28)"
                            : "rgba(255,255,255,0.10)",
                        }}
                      >
                        {q.label}
                      </button>
                    );
                  })}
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
                    onClick={() => setPureChat((p) => !p)}
                    title="屏蔽礼物刷屏，只看观众纯聊天"
                    className={`h-6.5 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 pressable ${
                      pureChat ? "lg-accent-btn" : "lg-surface"
                    }`}
                    style={{
                      color: pureChat ? "var(--brand-ink)" : "var(--fg-secondary)",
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
                  (pureChat
                    ? chatLog.filter((m) => m.kind === "chat" || m.kind === "status")
                    : chatLog
                  ).map((m) =>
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
