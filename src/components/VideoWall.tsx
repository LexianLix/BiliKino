import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Clock,
  RotateCw,
  LogIn,
  Play,
  UserRound,
  Copy,
  Headphones,
  Ban,
  ListPlus,
  ThumbsDown,
  ExternalLink,
  Layers,
  FilterX,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type LocalHistoryItem,
  type UpSearchItem,
  type VideoCard,
  type VideoshotData,
} from "../lib/api";
import { formatCount, formatDuration, formatRelativeTime } from "../lib/format";
import { HorizontalRail } from "./HorizontalRail";

export const ALL_PARTITIONS = [
  { rid: 0, label: "全站" },
  { rid: 1, label: "动画" },
  { rid: 3, label: "音乐" },
  { rid: 129, label: "舞蹈" },
  { rid: 4, label: "游戏" },
  { rid: 36, label: "知识" },
  { rid: 188, label: "科技" },
  { rid: 234, label: "运动" },
  { rid: 223, label: "汽车" },
  { rid: 160, label: "生活" },
  { rid: 211, label: "美食" },
  { rid: 217, label: "动物圈" },
  { rid: 119, label: "鬼畜" },
  { rid: 155, label: "时尚" },
  { rid: 5, label: "娱乐" },
  { rid: 181, label: "影视" },
];

const MAX_SHOT_CACHE = 160;
const MAX_PREVIEW_CACHE = 120;
const PREVIEW_TTL_MS = 45 * 60 * 1000; // 45 min TTL so expired Bilibili signed CDN tokens auto-refresh

const shotCache = new Map<string, VideoshotData | null>();
const hoverPreviewCache = new Map<string, { url: string | null; ts: number }>();

function setShotCache(key: string, val: VideoshotData | null) {
  if (shotCache.has(key)) shotCache.delete(key);
  else if (shotCache.size >= MAX_SHOT_CACHE) {
    const oldest = shotCache.keys().next().value;
    if (oldest !== undefined) shotCache.delete(oldest);
  }
  shotCache.set(key, val);
}

function getPreviewCache(key: string): string | null | undefined {
  const entry = hoverPreviewCache.get(key);
  if (!entry) return undefined;
  if (Date.now() - entry.ts > PREVIEW_TTL_MS) {
    hoverPreviewCache.delete(key);
    return undefined;
  }
  return entry.url;
}

function setPreviewCache(key: string, url: string | null) {
  if (hoverPreviewCache.has(key)) hoverPreviewCache.delete(key);
  else if (hoverPreviewCache.size >= MAX_PREVIEW_CACHE) {
    const oldest = hoverPreviewCache.keys().next().value;
    if (oldest !== undefined) hoverPreviewCache.delete(oldest);
  }
  hoverPreviewCache.set(key, { url, ts: Date.now() });
}

function useHoverVideoPreview(
  enabled: boolean,
  bvid: string,
  cid: number,
) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef(false);

  const stopPreview = () => {
    activeRef.current = false;
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPreviewUrl(null);
  };

  useEffect(() => stopPreview, []);

  const startPreview = () => {
    if (!enabled || !bvid) return;
    activeRef.current = true;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(async () => {
      if (!activeRef.current) return;
      const cached = getPreviewCache(bvid);
      if (cached !== undefined) {
        if (activeRef.current && cached) setPreviewUrl(cached);
        return;
      }
      try {
        const url = await api.getHoverPreviewUrl(bvid, cid);
        setPreviewCache(bvid, url || null);
        if (activeRef.current && url) setPreviewUrl(url);
      } catch {
        setPreviewCache(bvid, null);
      }
    }, 950);
  };

  return { previewUrl, startPreview, stopPreview };
}

function useHoverVideoshot(bvid: string, cid: number, duration: number) {
  const [shot, setShot] = useState<VideoshotData | null>(null);
  const [ratio, setRatio] = useState<number | null>(null);
  const delayRef = useRef<number | null>(null);
  const loadingRef = useRef(false);

  const stop = () => {
    if (delayRef.current) window.clearTimeout(delayRef.current);
    delayRef.current = null;
    setRatio(null);
  };

  useEffect(() => stop, []);

  const ensureLoaded = async () => {
    let data = shotCache.get(bvid);
    if (data !== undefined) {
      if (data && data.images.length > 0) setShot(data);
      return;
    }
    if (loadingRef.current || !cid) return;
    loadingRef.current = true;
    data = await api.getVideoshot(bvid, cid).catch(() => null);
    setShotCache(bvid, data);
    loadingRef.current = false;
    if (data && data.images.length > 0) setShot(data);
  };

  const start = () => {
    if (!cid) return;
    if (shotCache.has(bvid)) {
      const cached = shotCache.get(bvid);
      if (cached && cached.images.length > 0) setShot(cached);
      return;
    }
    if (delayRef.current) window.clearTimeout(delayRef.current);
    delayRef.current = window.setTimeout(() => {
      ensureLoaded();
    }, 220);
  };

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setRatio(r);
    if (!shot) ensureLoaded();
  };

  const spriteStyle = useMemo(() => {
    if (ratio === null || !shot || shot.images.length === 0) return null;
    const perSheet = Math.max(1, shot.img_x_len * shot.img_y_len);
    const totalFrames = Math.max(
      1,
      shot.index.length > 0 ? shot.index.length : shot.images.length * perSheet,
    );
    const frameIdx = Math.min(
      totalFrames - 1,
      Math.max(0, Math.floor(ratio * totalFrames)),
    );
    const sheetIdx = Math.min(
      shot.images.length - 1,
      Math.floor(frameIdx / perSheet),
    );
    const off = frameIdx % perSheet;
    const col = off % shot.img_x_len;
    const row = Math.floor(off / shot.img_x_len);
    const xPct = shot.img_x_len > 1 ? (col / (shot.img_x_len - 1)) * 100 : 0;
    const yPct = shot.img_y_len > 1 ? (row / (shot.img_y_len - 1)) * 100 : 0;
    const previewTime =
      shot.index.length > frameIdx
        ? shot.index[frameIdx]
        : duration > 0
          ? Math.round(ratio * duration)
          : 0;
    return {
      url: shot.images[sheetIdx],
      bgPos: `${xPct}% ${yPct}%`,
      bgSize: `${shot.img_x_len * 100}% ${shot.img_y_len * 100}%`,
      progressPct: ratio * 100,
      previewTime,
    };
  }, [ratio, shot, duration]);

  return { start, stop, onMove, spriteStyle };
}

/**
 * Pure BewlyBewly Borderless Video Card
 * Zero card boxes, zero artificial borders — crisp 16:9 thumbnail + circular UP avatar + 4-tier metadata.
 */
function BewlyCard({
  video,
  rank,
  dynamicStyle,
  hoverVideoPreview = true,
  onPlay,
  onOpenInTab,
  onOpenUp,
  onWatchLater,
  onAddToQueue,
  onQueueAudio,
  onContextMenu,
}: {
  video: VideoCard;
  rank?: number;
  dynamicStyle?: boolean;
  hoverVideoPreview?: boolean;
  onPlay: () => void;
  onOpenInTab?: () => void;
  onOpenUp?: () => void;
  onWatchLater: () => void;
  onAddToQueue?: () => void;
  onQueueAudio?: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
}) {
  const { start, stop, onMove, spriteStyle } = useHoverVideoshot(
    video.bvid,
    video.cid,
    video.duration,
  );
  const { previewUrl, startPreview, stopPreview } = useHoverVideoPreview(
    hoverVideoPreview,
    video.bvid,
    video.cid,
  );
  const [scrubbing, setScrubbing] = useState(false);
  const scrubIdleRef = useRef<number | null>(null);
  const relTime = video.pubdate > 0 ? formatRelativeTime(video.pubdate) : "";

  return (
    <article
      onClick={(e) => {
        if ((e.ctrlKey || e.metaKey) && onOpenInTab) {
          e.preventDefault();
          onOpenInTab();
          return;
        }
        onPlay();
      }}
      onAuxClick={(e) => {
        if (e.button === 1) {
          e.preventDefault();
          if (onOpenInTab) onOpenInTab();
          else onWatchLater();
        }
      }}
      onContextMenu={onContextMenu}
      onMouseEnter={() => {
        start();
        startPreview();
      }}
      onMouseLeave={() => {
        stop();
        stopPreview();
        setScrubbing(false);
        if (scrubIdleRef.current) window.clearTimeout(scrubIdleRef.current);
      }}
      className="video-tile group cursor-pointer select-none"
    >
      {/* Dynamic Header (Bili.Copilot style: avatar + name + posted time above thumbnail) */}
      {dynamicStyle && (
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={(e) => {
              if (video.owner_mid > 0 && onOpenUp) {
                e.stopPropagation();
                onOpenUp();
              }
            }}
            className="flex items-center gap-2 min-w-0 hover:text-[var(--brand)] transition-colors"
          >
            {video.owner_face && (
              <img
                src={video.owner_face}
                alt=""
                loading="lazy"
                decoding="async"
                className="w-7 h-7 rounded-full object-cover shrink-0"
              />
            )}
            <div className="min-w-0 text-left">
              <div className="text-[12.5px] font-semibold truncate leading-tight">
                {video.owner_name}
              </div>
              <div
                className="text-[11px] truncate"
                style={{ color: "var(--fg-muted)" }}
              >
                {video.badge || relTime} · 投稿了视频
              </div>
            </div>
          </button>
        </div>
      )}

      {/* Clean 16:9 Architectural Media Frame (14px radius + subtle bottom scrim for legibility + Muted Preview + Scrub) */}
      <div
        onMouseMove={(e) => {
          onMove(e);
          if (previewUrl) {
            setScrubbing(true);
            if (scrubIdleRef.current) window.clearTimeout(scrubIdleRef.current);
            scrubIdleRef.current = window.setTimeout(() => setScrubbing(false), 700);
          }
        }}
        className="lg-media-frame relative aspect-[16/9] rounded-[18px] overflow-hidden"
        style={{ background: "var(--skeleton)" }}
      >
        {video.cover && (
          <img
            src={video.cover}
            alt={video.title}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
          />
        )}

        {/* Whisper-thin bottom vignette scrim so duration badge stays legible even on pure-white covers */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-12"
          style={{
            background:
              "linear-gradient(to top, rgba(0, 0, 0, 0.44) 0%, transparent 100%)",
          }}
        />

        {/* Muted Dynamic Hover Video Preview (yields immediately when scrubbing) */}
        {previewUrl && !scrubbing && (
          <div className="pointer-events-none absolute inset-0 bg-black">
            <video
              src={previewUrl}
              autoPlay
              muted
              loop
              playsInline
              className="w-full h-full object-cover"
            />
            <span
              className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-medium text-white backdrop-blur-md"
              style={{ background: "rgba(12, 16, 24, 0.68)" }}
            >
              静音预览
            </span>
          </div>
        )}

        {/* Follow-Mouse Real-Time Keyframe Scrubbing */}
        {spriteStyle && (!previewUrl || scrubbing) && (
          <div
            className="pointer-events-none absolute inset-0 bg-black"
            style={{
              backgroundImage: `url(${spriteStyle.url})`,
              backgroundPosition: spriteStyle.bgPos,
              backgroundSize: spriteStyle.bgSize,
              backgroundRepeat: "no-repeat",
            }}
          >
            <div className="absolute inset-x-0 top-0 h-[3px] bg-white/25">
              <div
                className="h-full"
                style={{
                  width: `${spriteStyle.progressPct}%`,
                  background: "#ffffff",
                }}
              />
            </div>
            {spriteStyle.previewTime > 0 && (
              <span
                className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded-[6px] text-[10.5px] font-mono font-semibold text-white tabular backdrop-blur-md"
                style={{ background: "rgba(12, 14, 19, 0.86)" }}
              >
                {formatDuration(spriteStyle.previewTime)}
              </span>
            )}
          </div>
        )}

        {/* Editorial Monochrome Ranking Badge */}
        {rank !== undefined && (
          <span
            className="pointer-events-none absolute top-2 left-2 px-2 py-0.5 rounded-[7px] text-[11px] font-mono font-bold tabular backdrop-blur-md"
            style={{
              background:
                rank === 0
                  ? "rgba(15, 17, 23, 0.92)"
                  : rank === 1
                    ? "rgba(38, 42, 52, 0.86)"
                    : rank === 2
                      ? "rgba(58, 63, 76, 0.84)"
                      : "rgba(18, 20, 26, 0.68)",
              color: "#ffffff",
              border:
                rank === 0
                  ? "1px solid rgba(255, 255, 255, 0.42)"
                  : "1px solid rgba(255, 255, 255, 0.16)",
            }}
          >
            #{rank + 1}
          </span>
        )}

        {/* Hover Quick Action Orbs */}
        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150">
          {onAddToQueue && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onAddToQueue();
              }}
              title="加入点菜待播队列"
              className="w-8 h-8 rounded-full flex items-center justify-center text-white pressable backdrop-blur-md"
              style={{ background: "rgba(18, 20, 26, 0.68)" }}
            >
              <ListPlus size={14} strokeWidth={2} />
            </button>
          )}
          {onQueueAudio && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onQueueAudio();
              }}
              title="加入伴听电台队列"
              className="w-8 h-8 rounded-full flex items-center justify-center text-white pressable backdrop-blur-md"
              style={{ background: "rgba(18, 20, 26, 0.68)" }}
            >
              <Headphones size={13.5} strokeWidth={2} />
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onWatchLater();
            }}
            title="稍后再看（同步 B站云端）"
            className="w-8 h-8 rounded-full flex items-center justify-center text-white pressable backdrop-blur-md"
            style={{ background: "rgba(18, 20, 26, 0.68)" }}
          >
            <Clock size={13.5} strokeWidth={2} />
          </button>
        </div>

        {/* Minimal Bottom-Right Duration Pill ONLY */}
        {video.duration > 0 && (
          <span
            className="pointer-events-none absolute bottom-2 right-2 px-1.5 py-0.5 rounded-[6px] text-[11px] font-mono font-medium text-white tabular backdrop-blur-md"
            style={{ background: "rgba(12, 14, 19, 0.74)" }}
          >
            {formatDuration(video.duration)}
          </span>
        )}
      </div>

      {/* BewlyBewly Exact Below-Thumbnail Hierarchy: Left Avatar + Right 4-Tier Stack */}
      <div className="mt-2.5 flex items-start gap-2.5">
        {!dynamicStyle && video.owner_face && (
          <button
            type="button"
            onClick={(e) => {
              if (video.owner_mid > 0 && onOpenUp) {
                e.stopPropagation();
                onOpenUp();
              }
            }}
            className="shrink-0 mt-0.5 rounded-full overflow-hidden pressable"
            title={video.owner_name}
          >
            <img
              src={video.owner_face}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-8.5 h-8.5 rounded-full object-cover"
            />
          </button>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="text-[13.5px] font-semibold leading-[1.42] line-clamp-2 tracking-[-0.01em] group-hover:text-[var(--brand)] transition-colors duration-150">
            {video.title}
          </h3>

          {!dynamicStyle && (
            <button
              type="button"
              onClick={(e) => {
                if (video.owner_mid > 0 && onOpenUp) {
                  e.stopPropagation();
                  onOpenUp();
                }
              }}
              className="mt-1 text-[12px] truncate block text-left hover:text-[var(--brand)] transition-colors"
              style={{ color: "var(--fg-secondary)" }}
            >
              {video.owner_name}
            </button>
          )}

          <div
            className="mt-1 flex items-center flex-wrap gap-x-1.5 gap-y-1 text-[11.5px] tabular"
            style={{ color: "var(--fg-muted)" }}
          >
            {video.views > 0 && (
              <span>
                {formatCount(video.views)}播放
                {video.danmaku > 0 ? ` · ${formatCount(video.danmaku)}弹幕` : ""}
              </span>
            )}
            {relTime && !dynamicStyle && (
              <span
                className="px-1.5 py-0.2 rounded-[5px] text-[10.5px]"
                style={{ background: "var(--surface)", color: "var(--fg-muted)" }}
              >
                {relTime}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

interface VideoWallProps {
  videos: VideoCard[];
  loading: boolean;
  error: string | null;
  gridCols?: number; // 0=auto, 4, 5
  showRankNumbers?: boolean;
  dynamicStyle?: boolean;
  continueItems?: LocalHistoryItem[];
  followingUps?: UpSearchItem[];
  showDynamicUpFilter?: boolean;
  blockedUpMids?: number[];
  blockedKeywords?: string;
  minDuration?: number;
  minViews?: number;
  purifiedHiddenCount?: number;
  onResetPurify?: () => void;
  onFreshBatch?: () => void;
  hoverVideoPreview?: boolean;
  onPlayVideo: (video: VideoCard) => void;
  onOpenInTab?: (video: VideoCard) => void;
  onPopoutVideo?: (video: VideoCard) => void;
  onOpenUpSpace?: (mid: number, fallbackName?: string) => void;
  onToggleWatchLater: (video: VideoCard) => void;
  onAddToQueue?: (video: VideoCard) => void;
  onDislikeVideo?: (video: VideoCard) => void;
  onQueueAudio?: (video: VideoCard) => void;
  onBlockUp?: (mid: number, name: string) => void;
  onBlockKeyword?: (keyword: string) => void;
  onOpenHistory?: () => void;
  onRetry: () => void;
  onOpenLogin?: () => void;
  onLoadMore?: () => void;
  loadingMore?: boolean;
}

export function VideoWall({
  videos,
  loading,
  error,
  gridCols = 0,
  showRankNumbers = false,
  dynamicStyle = false,
  continueItems = [],
  followingUps = [],
  showDynamicUpFilter = false,
  blockedUpMids = [],
  blockedKeywords = "",
  minDuration = 0,
  minViews = 0,
  purifiedHiddenCount = 0,
  onResetPurify,
  onFreshBatch,
  hoverVideoPreview = true,
  onPlayVideo,
  onOpenInTab,
  onPopoutVideo,
  onOpenUpSpace,
  onToggleWatchLater,
  onAddToQueue,
  onDislikeVideo,
  onQueueAudio,
  onBlockUp,
  onBlockKeyword,
  onOpenHistory,
  onRetry,
  onOpenLogin,
  onLoadMore,
  loadingMore,
}: VideoWallProps) {
  const [selectedUpMid, setSelectedUpMid] = useState<number | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{
    x: number;
    y: number;
    video: VideoCard;
  } | null>(null);
  const [blockKwDraft, setBlockKwDraft] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;

  useEffect(() => {
    if (!showDynamicUpFilter) setSelectedUpMid(null);
  }, [showDynamicUpFilter]);

  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("mousedown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);

  // Combine complete followed UPs with active dynamic authors
  const dynamicUps = useMemo(() => {
    if (!showDynamicUpFilter) return [];
    const seen = new Map<number, { mid: number; name: string; face: string }>();
    for (const v of videos) {
      if (v.owner_mid > 0 && !seen.has(v.owner_mid)) {
        seen.set(v.owner_mid, {
          mid: v.owner_mid,
          name: v.owner_name,
          face: v.owner_face,
        });
      }
    }
    for (const u of followingUps) {
      if (u.mid > 0 && !seen.has(u.mid)) {
        seen.set(u.mid, { mid: u.mid, name: u.uname, face: u.face });
      }
    }
    return Array.from(seen.values());
  }, [videos, followingUps, showDynamicUpFilter]);

  const visibleVideos = useMemo(() => {
    const midSet =
      blockedUpMids.length > 0 ? new Set(blockedUpMids) : null;
    const kwList = blockedKeywords
      .split(/[,，\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

    return videos.filter((v) => {
      if (showDynamicUpFilter && selectedUpMid !== null && v.owner_mid !== selectedUpMid) {
        return false;
      }
      if (minDuration > 0 && v.duration > 0 && v.duration < minDuration) {
        return false;
      }
      if (minViews > 0 && v.views > 0 && v.views < minViews) {
        return false;
      }
      if (midSet && v.owner_mid > 0 && midSet.has(v.owner_mid)) {
        return false;
      }
      if (kwList.length > 0) {
        const titleLower = v.title.toLowerCase();
        const ownerLower = v.owner_name.toLowerCase();
        if (kwList.some((k) => titleLower.includes(k) || ownerLower.includes(k))) {
          return false;
        }
      }
      return true;
    });
  }, [
    videos,
    showDynamicUpFilter,
    selectedUpMid,
    blockedUpMids,
    blockedKeywords,
    minDuration,
    minViews,
  ]);

  // True Automatic Infinite Scroll: auto-load next batch 700px before hitting bottom
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !onLoadMore || loading || loadingMore) return;
    let triggered = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          onLoadMoreRef.current?.();
        }
      },
      { rootMargin: "700px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [onLoadMore, loading, loadingMore, visibleVideos.length]);

  const resumableItems = useMemo(
    () =>
      continueItems
        .filter(
          (h) => h.progress > 5 && (!h.duration || h.progress < h.duration - 8),
        )
        .slice(0, 8),
    [continueItems],
  );

  const gridClass =
    gridCols === 4
      ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-x-5 gap-y-7"
      : gridCols === 5
        ? "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-7"
        : "grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-x-5 gap-y-7";

  if (error === "NOT_LOGGED_IN") {
    return (
      <div className="h-[68vh] flex flex-col items-center justify-center text-center px-6">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
          style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
        >
          <LogIn size={22} strokeWidth={1.85} />
        </div>
        <h2 className="text-[16px] font-semibold">扫码登录以同步关注动态</h2>
        <p
          className="text-[13px] mt-1.5 max-w-sm leading-relaxed"
          style={{ color: "var(--fg-secondary)" }}
        >
          登录后同步你关注的全部 UP 主动态、多收藏夹、云端历史与稍后再看，并解锁 1080P60 / 4K 画质。
        </p>
        {onOpenLogin && (
          <button
            onClick={onOpenLogin}
            className="lg-accent-btn mt-5 h-9.5 px-5 rounded-full text-[13px] font-semibold pressable"
          >
            扫码登录 B站
          </button>
        )}
      </div>
    );
  }

  if (error && videos.length === 0) {
    return (
      <div className="h-[68vh] flex flex-col items-center justify-center text-center px-6">
        <p
          className="text-[13.5px] font-medium mb-3"
          style={{ color: "var(--fg-secondary)" }}
        >
          {error}
        </p>
        <button
          onClick={onRetry}
          className="h-9 px-4 rounded-full text-[13px] font-medium flex items-center gap-2 pressable"
          style={{ background: "var(--surface)" }}
        >
          <RotateCw size={14} />
          重新加载
        </button>
      </div>
    );
  }

  const openContextMenu = (e: React.MouseEvent, video: VideoCard) => {
    e.preventDefault();
    const menuW = 232;
    const menuH = 400;
    const x = Math.min(e.clientX, window.innerWidth - menuW - 12);
    const y = Math.min(e.clientY, window.innerHeight - menuH - 12);
    setCtxMenu({ x: Math.max(12, x), y: Math.max(12, y), video });
  };

  return (
    <div className="space-y-6 pb-16">
      {/* Desktop-friendly Horizontal Continue Watching Rail (Mouse wheel + < / > arrows + Drag!) */}
      {resumableItems.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h2 className="text-[13.5px] font-semibold">继续观看</h2>
              <span
                className="text-[11px]"
                style={{ color: "var(--fg-muted)" }}
              >
                滚轮 / 点击箭头横向翻页
              </span>
            </div>
            {onOpenHistory && (
              <button
                onClick={onOpenHistory}
                className="text-[12px] font-medium hover:text-[var(--brand)] transition-colors pressable"
                style={{ color: "var(--fg-secondary)" }}
              >
                全部历史 →
              </button>
            )}
          </div>
          <HorizontalRail innerClassName="flex items-stretch gap-3.5 pb-1 px-0.5">
            {resumableItems.map((h) => {
              const pct =
                h.duration > 0
                  ? Math.min(100, Math.max(4, (h.progress / h.duration) * 100))
                  : 15;
              return (
                <article
                  key={h.bvid}
                  onClick={() =>
                    onPlayVideo({
                      bvid: h.bvid,
                      aid: h.aid || 0,
                      cid: h.cid,
                      title: h.title,
                      cover: h.cover,
                      owner_name: h.owner_name,
                      owner_mid: 0,
                      owner_face: "",
                      views: 0,
                      danmaku: 0,
                      duration: h.duration,
                      pubdate: h.updated_at,
                      badge: "",
                    })
                  }
                  className="video-tile group w-[220px] shrink-0 cursor-pointer select-none"
                >
                  <div
                    className="lg-media-frame relative aspect-[16/9] rounded-[16px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {h.cover && (
                      <img
                        src={h.cover}
                        alt={h.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-10"
                      style={{
                        background:
                          "linear-gradient(to top, rgba(0,0,0,0.62), transparent)",
                      }}
                    />
                    <span className="absolute bottom-1.5 left-2 text-[10.5px] font-medium text-white/95 tabular flex items-center gap-1">
                      <Play size={9.5} fill="white" strokeWidth={0} />
                      {formatDuration(h.progress)}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
                      <div
                        className="h-full"
                        style={{
                          width: `${pct}%`,
                          background: "#ffffff",
                        }}
                      />
                    </div>
                  </div>
                  <h3 className="mt-1.5 text-[12.5px] font-medium line-clamp-1 group-hover:text-[var(--brand)] transition-colors">
                    {h.title}
                  </h3>
                </article>
              );
            })}
          </HorizontalRail>
        </section>
      )}

      {/* Full Followed UP Strip on Dynamic */}
      {showDynamicUpFilter && dynamicUps.length > 0 && (
        <HorizontalRail innerClassName="flex items-center gap-2 py-0.5">
          <button
            onClick={() => setSelectedUpMid(null)}
            className="h-9 px-3.5 rounded-full text-[12px] font-medium shrink-0 pressable"
            style={{
              background:
                selectedUpMid === null ? "var(--surface-active)" : "var(--surface)",
              color:
                selectedUpMid === null
                  ? "var(--surface-active-fg)"
                  : "var(--fg-secondary)",
            }}
          >
            全部关注
          </button>
          {dynamicUps.map((u) => {
            const active = selectedUpMid === u.mid;
            return (
              <button
                key={u.mid}
                onClick={() =>
                  setSelectedUpMid((cur) => (cur === u.mid ? null : u.mid))
                }
                onDoubleClick={() => onOpenUpSpace?.(u.mid, u.name)}
                title={`${u.name}（单击筛选动态 · 双击进入主页）`}
                className="h-9 pl-1.5 pr-3 rounded-full flex items-center gap-2 text-[12px] shrink-0 pressable"
                style={{
                  background: active ? "var(--brand-soft)" : "var(--surface)",
                  color: active ? "var(--brand)" : "var(--fg)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                {u.face && (
                  <img
                    src={u.face}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover shrink-0"
                  />
                )}
                <span className="max-w-[96px] truncate">{u.name}</span>
              </button>
            );
          })}
        </HorizontalRail>
      )}

      {/* Loading Skeleton */}
      {loading && visibleVideos.length === 0 ? (
        <div className={gridClass}>
          {Array.from({ length: 15 }).map((_, i) => (
            <div key={i} className="space-y-2.5">
              <div
                className="aspect-[16/9] rounded-[18px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
              <div className="flex gap-2.5">
                <div
                  className="w-8.5 h-8.5 rounded-full animate-pulse shrink-0"
                  style={{ background: "var(--skeleton)" }}
                />
                <div className="flex-1 space-y-2 pt-0.5">
                  <div
                    className="h-3.5 w-5/6 rounded animate-pulse"
                    style={{ background: "var(--skeleton)" }}
                  />
                  <div
                    className="h-3 w-1/2 rounded animate-pulse"
                    style={{ background: "var(--skeleton)" }}
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : visibleVideos.length === 0 ? (
        purifiedHiddenCount > 0 || videos.length > 0 ? (
          <div className="lg-surface rounded-[26px] py-16 px-6 text-center space-y-3 max-w-md mx-auto my-8">
            <div className="text-[14.5px] font-semibold">
              本批 {purifiedHiddenCount + videos.length} 条视频已全部被提纯或屏蔽规则过滤
            </div>
            <p className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
              当前筛选条件较严格，可拉取下一批继续筛选，或一键重置提纯规则。
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              {onFreshBatch && (
                <button
                  type="button"
                  onClick={onFreshBatch}
                  className="lg-accent-btn h-8.5 px-4 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable"
                >
                  <RotateCw size={12.5} /> 换一批继续筛
                </button>
              )}
              {onResetPurify && (
                <button
                  type="button"
                  onClick={onResetPurify}
                  className="lg-surface h-8.5 px-4 rounded-full text-[12px] font-medium pressable"
                >
                  重置提纯规则
                </button>
              )}
            </div>
          </div>
        ) : (
          <div
            className="py-24 text-center text-[13.5px]"
            style={{ color: "var(--fg-muted)" }}
          >
            暂无视频内容
          </div>
        )
      ) : (
        <div className={gridClass}>
          {visibleVideos.map((v, idx) => (
            <BewlyCard
              key={v.bvid}
              video={v}
              rank={showRankNumbers ? idx : undefined}
              dynamicStyle={dynamicStyle}
              hoverVideoPreview={hoverVideoPreview}
              onPlay={() => onPlayVideo(v)}
              onOpenInTab={onOpenInTab ? () => onOpenInTab(v) : undefined}
              onOpenUp={
                onOpenUpSpace
                  ? () => onOpenUpSpace(v.owner_mid, v.owner_name)
                  : undefined
              }
              onWatchLater={() => onToggleWatchLater(v)}
              onAddToQueue={onAddToQueue ? () => onAddToQueue(v) : undefined}
              onQueueAudio={onQueueAudio ? () => onQueueAudio(v) : undefined}
              onContextMenu={(e) => openContextMenu(e, v)}
            />
          ))}
        </div>
      )}

      {/* Automatic Infinite Scroll Sentinel (Zero Manual Clicking!) */}
      {onLoadMore && visibleVideos.length > 0 && (
        <div
          ref={sentinelRef}
          className="h-16 flex items-center justify-center gap-2 text-[12px]"
          style={{ color: "var(--fg-muted)" }}
        >
          {loadingMore ? (
            <>
              <RotateCw
                size={13.5}
                className="animate-spin"
                style={{ color: "var(--brand)" }}
              />
              <span>正在加载更多视频…</span>
            </>
          ) : (
            <span className="opacity-50">继续下滑自动加载</span>
          )}
        </div>
      )}

      {/* Floating Liquid Glass Large-R Right-Click Context Menu (Root Portal z-[9990]) */}
      {ctxMenu &&
        createPortal(
          <div
            onMouseDown={(e) => e.stopPropagation()}
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
            className="lg-popover fixed z-[9990] w-56 rounded-[22px] p-2 space-y-0.5 text-[12.5px]"
          >
          {onOpenInTab && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onOpenInTab(v);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
            >
              <Layers size={14} style={{ color: "var(--brand)" }} />
              <span>在后台标签打开</span>
            </button>
          )}
          {onPopoutVideo && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onPopoutVideo(v);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
            >
              <ExternalLink size={14} style={{ color: "var(--brand)" }} />
              <span>拆出独立玻璃小窗播放</span>
            </button>
          )}
          {ctxMenu.video.owner_mid > 0 && onOpenUpSpace && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onOpenUpSpace(v.owner_mid, v.owner_name);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
            >
              <UserRound size={14} style={{ color: "var(--brand)" }} />
              <span className="truncate">进入 UP 主空间</span>
            </button>
          )}
          {onAddToQueue && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onAddToQueue(v);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
            >
              <ListPlus size={14} style={{ color: "var(--brand)" }} />
              <span>加入点菜待播队列</span>
            </button>
          )}
          {onQueueAudio && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onQueueAudio(v);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
            >
              <Headphones size={14} style={{ color: "var(--fg-secondary)" }} />
              <span>加入伴听电台队列</span>
            </button>
          )}
          <button
            onClick={() => {
              const v = ctxMenu.video;
              setCtxMenu(null);
              onToggleWatchLater(v);
            }}
            className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
          >
            <Clock size={14} style={{ color: "var(--fg-secondary)" }} />
            <span>稍后再看（同步云端）</span>
          </button>
          <button
            onClick={() => {
              const bvid = ctxMenu.video.bvid;
              setCtxMenu(null);
              navigator.clipboard
                ?.writeText(`https://www.bilibili.com/video/${bvid}`)
                .then(() => toast.success(`已复制 ${bvid} 链接`))
                .catch(() => toast.info(bvid));
            }}
            className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
          >
            <Copy size={14} style={{ color: "var(--fg-secondary)" }} />
            <span>复制视频链接</span>
          </button>
          {onDislikeVideo && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onDislikeVideo(v);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--fg-secondary)" }}
            >
              <ThumbsDown size={13.5} />
              <span>不感兴趣（反馈 B站）</span>
            </button>
          )}
          {onBlockKeyword && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                setBlockKwDraft(v.title.slice(0, 10).trim());
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--accent)" }}
            >
              <FilterX size={14} />
              <span>屏蔽标题关键词…</span>
            </button>
          )}
          {ctxMenu.video.owner_mid > 0 && onBlockUp && (
            <button
              onClick={() => {
                const v = ctxMenu.video;
                setCtxMenu(null);
                onBlockUp(v.owner_mid, v.owner_name);
              }}
              className="w-full h-8.5 px-2.5 rounded-2xl flex items-center gap-2 text-left pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--accent)" }}
            >
              <Ban size={14} />
              <span className="truncate">屏蔽此 UP 主</span>
            </button>
          )}
          </div>,
          document.body,
        )}

      {/* Sleek Liquid Glass Keyword Blocker Modal (replaces blocking native window.prompt) */}
      {blockKwDraft !== null &&
        onBlockKeyword &&
        createPortal(
          <div
            data-bilikino-modal="true"
            onClick={() => setBlockKwDraft(null)}
            className="fixed inset-0 z-[9995] flex items-center justify-center p-4 bg-black/45 backdrop-blur-sm select-none"
          >
            <form
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                const clean = blockKwDraft.trim();
                if (clean) onBlockKeyword(clean);
                setBlockKwDraft(null);
              }}
              className="lg-popover w-full max-w-[380px] rounded-[24px] p-5 space-y-3.5"
            >
              <div className="space-y-1">
                <div className="text-[14.5px] font-bold flex items-center gap-2">
                  <FilterX size={15} style={{ color: "var(--accent)" }} />
                  <span>屏蔽标题关键词</span>
                </div>
                <p className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                  包含该关键词的视频将在推荐、搜索与动态中永久隐藏（可随时在设置中移除）。
                </p>
              </div>
              <input
                autoFocus
                value={blockKwDraft}
                onChange={(e) => setBlockKwDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setBlockKwDraft(null);
                }}
                placeholder="输入要屏蔽的关键词…"
                className="w-full h-9.5 px-3.5 rounded-full text-[13px] outline-none"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg)",
                  border: "1px solid var(--divider)",
                }}
              />
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBlockKwDraft(null)}
                  className="lg-surface h-8.5 px-4 rounded-full text-[12px] font-medium pressable"
                >
                  取消
                </button>
                <button
                  type="submit"
                  disabled={!blockKwDraft.trim()}
                  className="lg-accent-btn h-8.5 px-4 rounded-full text-[12px] font-semibold pressable disabled:opacity-40"
                >
                  确认屏蔽
                </button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
}
