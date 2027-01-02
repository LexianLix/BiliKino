import { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { listen } from "@tauri-apps/api/event";
import {
  Play,
  Pause,
  Pin,
  PinOff,
  Volume2,
  VolumeX,
  X,
  MessageSquare,
  Loader2,
  Maximize2,
  Minimize2,
} from "lucide-react";
import {
  api,
  DEFAULT_PREFS,
  probeCodecSupport,
  type DanmakuItem,
  type UserPreferences,
} from "../lib/api";
import { formatDuration } from "../lib/format";
import { DanmakuCanvas } from "./DanmakuCanvas";

interface PopoutStageProps {
  kind: "video" | "live";
  target: string;
  title: string;
  initialTime?: number;
  cid?: number;
}

const win = getCurrentWindow();

/**
 * Independent Frameless Liquid Glass Pop-out Window
 * Opened via `open_popout_window` — always-on-top, draggable, translucent opacity control,
 * supports both regular Bilibili videos (DASH/MP4 + Danmaku) and Live rooms (HLS)!
 */
export function PopoutStage({
  kind,
  target,
  title,
  initialTime = 0,
  cid = 0,
}: PopoutStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [pinned, setPinned] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [prefs, setPrefs] = useState<UserPreferences>(DEFAULT_PREFS);
  const [defaultQn, setDefaultQn] = useState(80);
  const [liveDefaultQn, setLiveDefaultQn] = useState(10000);
  const [prefsLoaded, setPrefsLoaded] = useState(false);
  const [opacity, setOpacity] = useState(1.0);
  const [curTime, setCurTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [dmEnabled, setDmEnabled] = useState(true);
  const [danmaku, setDanmaku] = useState<DanmakuItem[]>([]);
  const [resolvedTitle, setResolvedTitle] = useState(title || "BiliKino 独立小窗");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const bossWasMutedRef = useRef(false);

  useEffect(() => {
    api
      .getPrefs()
      .then((p) => {
        const merged = { ...DEFAULT_PREFS, ...p };
        setPrefs(merged);
        document.documentElement.setAttribute("data-theme", merged.theme);
        document.documentElement.setAttribute(
          "data-backdrop",
          merged.backdrop_mode || "acrylic",
        );
        if (typeof merged.player_volume === "number") {
          setVolume(Math.max(0, Math.min(1, merged.player_volume)));
        }
        if (typeof merged.player_muted === "boolean") {
          setMuted(merged.player_muted);
        }
        if (typeof merged.default_qn === "number" && merged.default_qn > 0) {
          setDefaultQn(merged.default_qn);
        }
        if (
          typeof merged.live_default_qn === "number" &&
          merged.live_default_qn > 0
        ) {
          setLiveDefaultQn(merged.live_default_qn);
        }
        if (typeof merged.danmaku_enabled === "boolean") {
          setDmEnabled(merged.danmaku_enabled);
        }
      })
      .catch(() => {})
      .finally(() => setPrefsLoaded(true));
  }, []);

  // Boss Key mute/restore sync for popped-out windows
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<boolean>("bilikino-boss-mute", (ev) => {
      const el = videoRef.current;
      if (!el) return;
      if (ev.payload) {
        bossWasMutedRef.current = el.muted;
        el.pause();
        el.muted = true;
      } else if (!bossWasMutedRef.current) {
        el.muted = false;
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
  }, []);

  // Escape exits fullscreen cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        e.preventDefault();
        setIsFullscreen(false);
        win.setFullscreen(false).catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen]);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
    el.muted = muted;
  }, [volume, muted]);

  useEffect(() => {
    if (!prefsLoaded) return;
    let alive = true;
    let dashPlayer: { destroy: () => void } | null = null;
    let hlsPlayer: { destroy: () => void } | null = null;

    const boot = async () => {
      setLoading(true);
      setError(null);
      try {
        if (kind === "video") {
          const detail = await api.getVideoDetail(target);
          if (!alive) return;
          const targetCid = cid > 0 ? cid : detail.cid;
          const matchedPage = detail.pages?.find((p) => p.cid === targetCid);
          setResolvedTitle(
            matchedPage && detail.pages.length > 1
              ? `${detail.title} · P${matchedPage.page} ${matchedPage.title}`
              : detail.title || title,
          );
          const codecs = probeCodecSupport();
          const playInfo = await api.getPlayInfo(
            detail.bvid,
            targetCid,
            defaultQn,
            codecs.allowAv1,
            codecs.allowHevc,
          );
          if (!alive) return;
          api
            .getDanmaku(targetCid, matchedPage?.duration || detail.duration)
            .then((list) => alive && setDanmaku(list))
            .catch(() => {});

          const el = videoRef.current;
          if (!el) return;
          el.volume = muted ? 0 : volume;
          const applySeek = () => {
            if (initialTime > 1) {
              if (el.readyState >= 1) {
                el.currentTime = initialTime;
              } else {
                const onMeta = () => {
                  el.currentTime = initialTime;
                  el.removeEventListener("loadedmetadata", onMeta);
                };
                el.addEventListener("loadedmetadata", onMeta);
              }
            }
          };
          if (playInfo.mpd_url) {
            const dashjs = await import("dashjs");
            if (!alive) return;
            const dp = dashjs.MediaPlayer().create();
            dp.initialize(
              el,
              playInfo.mpd_url,
              true,
              initialTime > 1 ? initialTime : undefined,
            );
            dp.on(dashjs.MediaPlayer.events.ERROR, () => {
              if (!alive) return;
              if (playInfo.mp4_url) {
                try {
                  dp.destroy();
                } catch {
                  // ignore
                }
                dashPlayer = null;
                el.src = playInfo.mp4_url;
                applySeek();
                el.play().catch(() => {});
              } else {
                setError("DASH 播放流中断，请重试");
              }
            });
            dashPlayer = dp;
          } else if (playInfo.mp4_url) {
            el.src = playInfo.mp4_url;
            applySeek();
            el.play().catch(() => {});
          } else {
            throw new Error("无法解析该视频播放地址");
          }
        } else {
          const roomId = Number(target);
          if (!roomId) throw new Error("无效直播间号");
          const info = await api.getLivePlayInfo(roomId, liveDefaultQn);
          if (!alive) return;
          const el = videoRef.current;
          if (!el) return;
          el.volume = muted ? 0 : volume;
          const HlsMod = await import("hls.js");
          if (!alive) return;
          const Hls = HlsMod.default;
          if (Hls.isSupported() && info.stream_url.includes("/hls")) {
            const hls = new Hls({ lowLatencyMode: true });
            hls.loadSource(info.stream_url);
            hls.attachMedia(el);
            hls.on(Hls.Events.MANIFEST_PARSED, () => {
              if (alive) el.play().catch(() => {});
            });
            hls.on(Hls.Events.ERROR, (_, data) => {
              if (alive && data.fatal) {
                setError("直播流连接中断，请关闭后重试");
              }
            });
            hlsPlayer = hls;
          } else {
            el.src = info.stream_url;
            el.onerror = () => {
              if (alive) setError("当前直播线路暂不支持小窗解码");
            };
            el.play().catch(() => {});
          }
        }
      } catch (e) {
        if (alive) setError(String(e));
      } finally {
        if (alive) setLoading(false);
      }
    };

    boot();
    return () => {
      alive = false;
      try {
        dashPlayer?.destroy();
      } catch {
        // ignore
      }
      try {
        hlsPlayer?.destroy();
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefsLoaded, kind, target, title, initialTime, cid, defaultQn, liveDefaultQn]);

  const togglePin = async () => {
    const next = !pinned;
    setPinned(next);
    await win.setAlwaysOnTop(next).catch(() => {});
  };

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => {});
    else el.pause();
  };

  const toggleFs = async () => {
    const next = !isFullscreen;
    setIsFullscreen(next);
    await win.setFullscreen(next).catch(() => {});
  };

  return (
    <div
      className={`relative w-screen h-screen overflow-hidden bg-black select-none group ${
        isFullscreen ? "" : "rounded-[22px]"
      }`}
      style={{
        opacity,
        boxShadow: isFullscreen
          ? undefined
          : "inset 0 0 0 1px rgba(255,255,255,0.22)",
      }}
    >
      <video
        ref={videoRef}
        playsInline
        muted={muted}
        onClick={togglePlay}
        onDoubleClick={toggleFs}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setCurTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        className="w-full h-full object-contain bg-black"
      />

      {kind === "video" && dmEnabled && danmaku.length > 0 && (
        <DanmakuCanvas
          videoRef={videoRef}
          items={danmaku}
          enabled={dmEnabled}
          opacity={prefs.danmaku_opacity ?? 0.82}
          fontSize={Math.max(15, Math.min(24, prefs.danmaku_font_size ?? 19))}
          speed={prefs.danmaku_speed ?? 1.0}
          areaRatio={prefs.danmaku_area ?? 0.65}
          mergeDuplicates
          antiSpoiler={Boolean(prefs.danmaku_anti_spoiler)}
          blockedWords={prefs.danmaku_blocked_words || ""}
          blockTop={Boolean(prefs.danmaku_block_top)}
          blockBottom={Boolean(prefs.danmaku_block_bottom)}
          blockScroll={Boolean(prefs.danmaku_block_scroll)}
          blockColor={Boolean(prefs.danmaku_block_color)}
        />
      )}

      {loading && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-white gap-2 text-[13px]">
          <Loader2 size={18} className="animate-spin text-[#00aeec]" />
          <span>正在载入独立液态玻璃小窗…</span>
        </div>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/75 text-white/90 px-6 text-center text-[13px] gap-3">
          <span>{error}</span>
          <button
            onClick={() => win.close()}
            className="px-4 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-[12px]"
          >
            关闭窗口
          </button>
        </div>
      )}

      {/* Top Draggable Liquid Glass Title Bar (Appears on Hover) */}
      <div
        data-tauri-drag-region
        className="absolute top-2.5 inset-x-3 h-10 px-3 rounded-full lg-cinema flex items-center justify-between gap-2 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-200 z-20"
      >
        <div
          data-tauri-drag-region
          className="flex items-center gap-2 min-w-0 flex-1"
        >
          <span className="w-2 h-2 rounded-full bg-[#00aeec] shrink-0" />
          <span
            data-tauri-drag-region
            className="text-[12px] font-semibold truncate text-white/95"
          >
            {resolvedTitle}
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <input
            type="range"
            min={0.35}
            max={1}
            step={0.05}
            value={opacity}
            onChange={(e) => setOpacity(Number(e.target.value))}
            title={`窗口透明度 ${Math.round(opacity * 100)}%`}
            className="kino-slider w-14 mr-1"
          />
          <button
            onClick={togglePin}
            title={pinned ? "取消置顶" : "始终置顶"}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15"
            style={{ color: pinned ? "#5fd5ff" : "rgba(255,255,255,0.75)" }}
          >
            {pinned ? <Pin size={13.5} /> : <PinOff size={13.5} />}
          </button>
          <button
            onClick={() => win.close()}
            title="关闭独立小窗"
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-rose-500/80 text-white"
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {/* Bottom Floating Liquid Glass Control Pill */}
      <div className="absolute bottom-3 inset-x-3 opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-200 z-20 flex justify-center">
        <div className="lg-cinema h-10 px-3 rounded-full flex items-center gap-2.5 w-full max-w-[540px]">
          <button
            onClick={togglePlay}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 text-white shrink-0"
          >
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </button>

          {kind === "video" ? (
            duration > 0 ? (
              <>
                <span className="text-[11px] font-mono tabular text-white/80 shrink-0">
                  {formatDuration(curTime)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={duration}
                  step={0.5}
                  value={curTime}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = t;
                    setCurTime(t);
                  }}
                  className="kino-slider flex-1"
                />
                <span className="text-[11px] font-mono tabular text-white/60 shrink-0">
                  {formatDuration(duration)}
                </span>
              </>
            ) : (
              <span className="text-[11.5px] text-white/65 flex-1 font-medium">
                正在缓冲视频流…
              </span>
            )
          ) : (
            <span className="text-[11.5px] text-emerald-300 flex-1 font-medium">
              ● 独立直播小窗实时推流中
            </span>
          )}

          {kind === "video" && (
            <button
              onClick={() => setDmEnabled((d) => !d)}
              title={dmEnabled ? "关闭弹幕" : "开启弹幕"}
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 shrink-0"
              style={{ color: dmEnabled ? "#5fd5ff" : "rgba(255,255,255,0.55)" }}
            >
              <MessageSquare size={13.5} />
            </button>
          )}

          <button
            onClick={() => setMuted((m) => !m)}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 text-white shrink-0"
          >
            {muted || volume === 0 ? <VolumeX size={14} /> : <Volume2 size={14} />}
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
              if (nv > 0) setMuted(false);
            }}
            title={`音量 ${Math.round((muted ? 0 : volume) * 100)}%`}
            className="kino-slider w-12 shrink-0"
          />

          <button
            onClick={toggleFs}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/15 text-white shrink-0"
          >
            {isFullscreen ? <Minimize2 size={13.5} /> : <Maximize2 size={13.5} />}
          </button>
        </div>
      </div>
    </div>
  );
}
