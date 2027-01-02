import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  Moon,
  X,
  Video,
  ListMusic,
  Mic2,
  Sparkles,
  Sliders,
} from "lucide-react";
import { api, type AudioProfile, type SubtitleCue, type UserPreferences } from "../lib/api";
import { formatDuration } from "../lib/format";
import type { AudioQueueTrack } from "./BottomAudioPill";
import { PictureAndEqPanel } from "./PlayerStudioModals";

interface MusicRoomViewProps {
  open: boolean;
  queue: AudioQueueTrack[];
  currentIdx: number;
  playing: boolean;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  audioProfile: AudioProfile;
  volumeBoost: number;
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  sleepRemainingSec: number | null;
  onChangeProfile: (p: AudioProfile) => void;
  onChangeBoost: (b: number) => void;
  onSelectTrack: (idx: number) => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  shuffle: boolean;
  onToggleShuffle: () => void;
  repeatMode: "all" | "one";
  onToggleRepeat: () => void;
  onCycleSleepTimer: () => void;
  onResumeVideo: () => void;
  onClose: () => void;
}

export function MusicRoomView({
  open,
  queue,
  currentIdx,
  playing,
  audioRef,
  audioProfile,
  volumeBoost,
  prefs,
  onUpdatePrefs,
  sleepRemainingSec,
  onChangeProfile,
  onChangeBoost,
  onSelectTrack,
  onTogglePlay,
  onPrev,
  onNext,
  shuffle,
  onToggleShuffle,
  repeatMode,
  onToggleRepeat,
  onCycleSleepTimer,
  onResumeVideo,
  onClose,
}: MusicRoomViewProps) {
  const track = queue[currentIdx] ?? null;
  const [curTime, setCurTime] = useState(0);
  const [dur, setDur] = useState(0);
  const [vol, setVol] = useState(() =>
    typeof prefs.player_volume === "number"
      ? Math.max(0, Math.min(1, prefs.player_volume))
      : 0.85,
  );
  const [muted, setMuted] = useState(() => Boolean(prefs.player_muted));
  const volSaveRef = useRef<number | null>(null);
  const persistVol = (nv: number, nm: boolean) => {
    if (volSaveRef.current) window.clearTimeout(volSaveRef.current);
    volSaveRef.current = window.setTimeout(() => {
      onUpdatePrefs({
        player_volume: +Math.max(0, Math.min(1, nv)).toFixed(2),
        player_muted: nm,
      });
    }, 180);
  };
  useEffect(() => {
    if (typeof prefs.player_volume === "number") {
      setVol(Math.max(0, Math.min(1, prefs.player_volume)));
    }
    if (typeof prefs.player_muted === "boolean") {
      setMuted(prefs.player_muted);
    }
  }, [prefs.player_volume, prefs.player_muted]);
  useEffect(
    () => () => {
      if (volSaveRef.current) window.clearTimeout(volSaveRef.current);
    },
    [],
  );
  const [rightTab, setRightTab] = useState<"lyrics" | "queue" | "eq">("queue");
  const userPickedTabRef = useRef(false);
  const [lyrics, setLyrics] = useState<SubtitleCue[]>([]);
  const activeLyricRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) {
      userPickedTabRef.current = false;
      return;
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !open) return;
    setCurTime(0);
    setDur(0);
    const sync = () => {
      setCurTime(el.currentTime || 0);
      setDur(Number.isFinite(el.duration) ? el.duration : 0);
    };
    sync();
    el.addEventListener("timeupdate", sync);
    el.addEventListener("loadedmetadata", sync);
    return () => {
      el.removeEventListener("timeupdate", sync);
      el.removeEventListener("loadedmetadata", sync);
    };
  }, [audioRef, open, track?.bvid]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.muted = muted;
    el.volume = muted ? 0 : vol;
  }, [audioRef, vol, muted]);

  // Auto-load CC/AI subtitles as synchronized lyrics for current track!
  useEffect(() => {
    if (!open || !track?.bvid) return;
    let alive = true;
    setLyrics([]);
    api
      .getVideoDetail(track.bvid)
      .then((d) => (d.cid ? api.getSubtitles(track.bvid, d.cid) : []))
      .then((cues) => {
        if (!alive) return;
        setLyrics(cues);
        if (cues.length > 0 && !userPickedTabRef.current) {
          setRightTab("lyrics");
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [open, track?.bvid]);

  const activeLyricIdx = useMemo(() => {
    if (lyrics.length === 0) return -1;
    for (let i = lyrics.length - 1; i >= 0; i--) {
      if (curTime >= lyrics[i].from - 0.1) return i;
    }
    return 0;
  }, [lyrics, curTime]);

  useEffect(() => {
    activeLyricRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [activeLyricIdx]);

  const seekTo = (t: number) => {
    const el = audioRef.current;
    if (!el) return;
    el.currentTime = Math.max(0, Math.min(dur || t, t));
    setCurTime(el.currentTime);
  };

  return (
    <AnimatePresence>
      {open && track && (
        <motion.div
          data-bilikino-modal="true"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 20 }}
          transition={{ duration: 0.24, ease: [0.23, 1, 0.32, 1] }}
          className="fixed inset-0 z-50 overflow-hidden select-none text-white flex flex-col"
          style={{ background: "#0d1017" }}
        >
          {/* Ambient Flowing Album Cover Backdrop (Apple Music Style) */}
          {track.cover && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                src={track.cover}
                alt=""
                className="w-full h-full object-cover scale-125 blur-[76px] saturate-[1.85] opacity-48 transition-all duration-700"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "radial-gradient(circle at 30% 45%, rgba(16,20,30,0.22) 0%, rgba(10,12,18,0.78) 100%)",
                }}
              />
            </div>
          )}

          {/* Top Bar */}
          <div className="relative z-10 h-16 px-6 md:px-10 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="lg-cinema h-9 px-3.5 rounded-full flex items-center gap-2 text-[12.5px] font-semibold">
                <Sparkles size={14} style={{ color: "#6ad4ff" }} />
                <span>BiliKino 液态玻璃音乐房</span>
              </span>
              {sleepRemainingSec !== null && (
                <span className="lg-cinema h-8 px-3 rounded-full flex items-center gap-1.5 text-[11.5px] font-mono tabular text-[#7cdbff]">
                  <Moon size={12.5} />
                  {Math.ceil(sleepRemainingSec / 60)}m 助眠定时
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onResumeVideo}
                className="lg-cinema h-9 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] font-medium pressable"
              >
                <Video size={14} /> 切回视频画面
              </button>
              <button
                onClick={onClose}
                title="收起音乐房（继续后台播放）"
                className="lg-cinema w-9 h-9 rounded-full flex items-center justify-center pressable"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Main 2-Column Apple Music Layout */}
          <div className="relative z-10 flex-1 min-h-0 max-w-[1260px] w-full mx-auto px-6 md:px-10 pb-8 grid grid-cols-1 lg:grid-cols-[1fr_420px] gap-10 items-center">
            {/* Left: Large Floating Album Art + Transport Controls */}
            <div className="flex flex-col items-center text-center space-y-6">
              <motion.div
                animate={{ scale: playing ? 1 : 0.93 }}
                transition={{ type: "spring", stiffness: 280, damping: 24 }}
                className="w-full max-w-[440px] aspect-[16/10] rounded-[24px] overflow-hidden shadow-[0_32px_70px_rgba(0,0,0,0.58)] ring-1 ring-white/25"
              >
                {track.cover ? (
                  <img
                    src={track.cover}
                    alt={track.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-white/10 flex items-center justify-center">
                    <ListMusic size={48} className="opacity-40" />
                  </div>
                )}
              </motion.div>

              <div className="max-w-[480px] space-y-1">
                <h1 className="text-[20px] font-bold leading-snug line-clamp-2 tracking-[-0.02em]">
                  {track.title}
                </h1>
                <div className="text-[12.5px] text-white/60 tabular">
                  第 {currentIdx + 1} / {queue.length} 首 · {track.bvid}
                </div>
              </div>

              {/* Scrubber */}
              <div className="w-full max-w-[460px] space-y-1.5">
                <input
                  type="range"
                  min={0}
                  max={dur || 1}
                  step={0.5}
                  value={Math.min(curTime, dur || 1)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  className="kino-slider w-full"
                />
                <div className="flex justify-between text-[11px] font-mono tabular text-white/60">
                  <span>{formatDuration(curTime)}</span>
                  <span>{formatDuration(dur)}</span>
                </div>
              </div>

              {/* Main Transport Bar */}
              <div className="flex items-center justify-center gap-4">
                <button
                  onClick={onToggleShuffle}
                  title={shuffle ? "随机播放中" : "开启随机播放"}
                  className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/12 pressable"
                  style={{ color: shuffle ? "#6ad4ff" : "rgba(255,255,255,0.65)" }}
                >
                  <Shuffle size={17} />
                </button>
                <button
                  onClick={onPrev}
                  className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/14 pressable"
                >
                  <SkipBack size={21} fill="white" strokeWidth={0} />
                </button>
                <button
                  onClick={onTogglePlay}
                  className="w-15 h-15 rounded-full bg-white text-black flex items-center justify-center shadow-2xl hover:scale-105 pressable"
                >
                  {playing ? (
                    <Pause size={24} fill="black" strokeWidth={0} />
                  ) : (
                    <Play
                      size={24}
                      fill="black"
                      strokeWidth={0}
                      className="translate-x-[2px]"
                    />
                  )}
                </button>
                <button
                  onClick={onNext}
                  className="w-11 h-11 rounded-full flex items-center justify-center hover:bg-white/14 pressable"
                >
                  <SkipForward size={21} fill="white" strokeWidth={0} />
                </button>
                <button
                  onClick={onToggleRepeat}
                  title={repeatMode === "one" ? "单曲循环" : "列表循环"}
                  className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/12 pressable"
                  style={{
                    color:
                      repeatMode === "one"
                        ? "#6ad4ff"
                        : "rgba(255,255,255,0.65)",
                  }}
                >
                  {repeatMode === "one" ? (
                    <Repeat1 size={18} />
                  ) : (
                    <Repeat size={17} />
                  )}
                </button>
              </div>

              {/* Volume + 300% Boost + DSP + Sleep Controls */}
              <div className="lg-cinema rounded-full px-4 py-2 flex flex-wrap items-center justify-center gap-3 text-[11.5px]">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      const next = !muted;
                      setMuted(next);
                      persistVol(vol, next);
                    }}
                    className="hover:text-white text-white/80"
                  >
                    {muted || vol === 0 ? (
                      <VolumeX size={14} />
                    ) : (
                      <Volume2 size={14} />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={muted ? 0 : vol}
                    onChange={(e) => {
                      const nv = Number(e.target.value);
                      setVol(nv);
                      const nm = nv <= 0;
                      if (nv > 0) setMuted(false);
                      persistVol(nv, nm);
                    }}
                    className="kino-slider w-20"
                  />
                </div>

                <span className="opacity-25">|</span>

                <div className="flex items-center gap-1">
                  {([1, 1.5, 2, 3] as number[]).map((b) => (
                    <button
                      key={b}
                      onClick={() => onChangeBoost(b)}
                      className="px-2 py-0.5 rounded-full pressable tabular"
                      style={{
                        background:
                          Math.abs(volumeBoost - b) < 0.05
                            ? "rgba(255,255,255,0.24)"
                            : "transparent",
                        color:
                          Math.abs(volumeBoost - b) < 0.05
                            ? "#ffffff"
                            : "rgba(255,255,255,0.6)",
                      }}
                    >
                      {Math.round(b * 100)}%
                    </button>
                  ))}
                </div>

                <span className="opacity-25">|</span>

                <div className="flex items-center gap-1">
                  {(
                    [
                      ["normal", "原声"],
                      ["night", "助眠"],
                      ["voice", "人声"],
                    ] as [AudioProfile, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => onChangeProfile(id)}
                      className="px-2 py-0.5 rounded-full pressable"
                      style={{
                        background:
                          audioProfile === id
                            ? "rgba(255,255,255,0.22)"
                            : "transparent",
                        color:
                          audioProfile === id
                            ? "#ffffff"
                            : "rgba(255,255,255,0.65)",
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <button
                  onClick={onCycleSleepTimer}
                  title="切换睡眠定时"
                  className="px-2 py-0.5 rounded-full hover:bg-white/15 flex items-center gap-1 pressable text-white/80"
                >
                  <Moon size={12.5} />
                  <span>{sleepRemainingSec ? `${Math.ceil(sleepRemainingSec / 60)}m` : "定时"}</span>
                </button>
              </div>
            </div>

            {/* Right: Synchronized Lyrics, Queue, or 5-Band EQ Drawer */}
            <div className="lg-cinema-drawer h-[68vh] rounded-[28px] p-4 flex flex-col min-h-0">
              <div className="p-1 rounded-full bg-white/10 grid grid-cols-3 gap-1 text-[12px] shrink-0 mb-3">
                <button
                  onClick={() => {
                    userPickedTabRef.current = true;
                    setRightTab("lyrics");
                  }}
                  className="h-8 rounded-full flex items-center justify-center gap-1.5 font-medium pressable"
                  style={{
                    background:
                      rightTab === "lyrics"
                        ? "rgba(255,255,255,0.22)"
                        : "transparent",
                  }}
                >
                  <Mic2 size={13} /> 歌词 ({lyrics.length})
                </button>
                <button
                  onClick={() => {
                    userPickedTabRef.current = true;
                    setRightTab("queue");
                  }}
                  className="h-8 rounded-full flex items-center justify-center gap-1.5 font-medium pressable"
                  style={{
                    background:
                      rightTab === "queue"
                        ? "rgba(255,255,255,0.22)"
                        : "transparent",
                  }}
                >
                  <ListMusic size={13} /> 队列 ({queue.length})
                </button>
                <button
                  onClick={() => {
                    userPickedTabRef.current = true;
                    setRightTab("eq");
                  }}
                  className="h-8 rounded-full flex items-center justify-center gap-1.5 font-medium pressable"
                  style={{
                    background:
                      rightTab === "eq"
                        ? "rgba(255,255,255,0.22)"
                        : "transparent",
                  }}
                >
                  <Sliders size={13} /> 均衡器 EQ
                </button>
              </div>

              {rightTab === "eq" ? (
                <div className="flex-1 overflow-y-auto kino-scroll px-1 py-2">
                  <PictureAndEqPanel
                    mode="eq-only"
                    prefs={prefs}
                    onUpdatePrefs={onUpdatePrefs}
                  />
                </div>
              ) : rightTab === "lyrics" ? (
                lyrics.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-center text-[13px] text-white/55 px-6 space-y-2">
                    <Mic2 size={24} className="opacity-45" />
                    <span>当前视频暂无 B站 CC / AI 字幕可作滚动歌词</span>
                    <button
                      onClick={() => setRightTab("queue")}
                      className="mt-2 px-3 py-1 rounded-full bg-white/12 text-[12px] text-white/85 pressable"
                    >
                      查看歌单列表
                    </button>
                  </div>
                ) : (
                  <div className="flex-1 overflow-y-auto kino-scroll px-2 space-y-3 py-8">
                    {lyrics.map((cue, idx) => {
                      const active = idx === activeLyricIdx;
                      return (
                        <button
                          key={`${cue.from}-${idx}`}
                          ref={active ? activeLyricRef : undefined}
                          onClick={() => seekTo(cue.from)}
                          className={`block w-full text-left transition-all duration-200 leading-relaxed ${
                            active
                              ? "text-[18px] font-bold text-white scale-[1.01]"
                              : "text-[14px] text-white/45 hover:text-white/80"
                          }`}
                        >
                          {cue.content}
                        </button>
                      );
                    })}
                  </div>
                )
              ) : (
                <div className="flex-1 overflow-y-auto kino-scroll space-y-1.5 pr-1">
                  {queue.map((item, idx) => {
                    const active = idx === currentIdx;
                    return (
                      <button
                        key={`${item.bvid}-${idx}`}
                        onClick={() => onSelectTrack(idx)}
                        className="w-full p-2 rounded-xl flex items-center gap-3 text-left pressable transition-colors"
                        style={{
                          background: active
                            ? "rgba(255,255,255,0.18)"
                            : "rgba(255,255,255,0.04)",
                        }}
                      >
                        {item.cover && (
                          <img
                            src={item.cover}
                            alt=""
                            className="w-14 aspect-[16/9] rounded-lg object-cover shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[12.5px] font-semibold line-clamp-1">
                            {idx + 1}. {item.title}
                          </div>
                          <div className="text-[11px] text-white/50 truncate">
                            {active ? (playing ? "正在播放" : "已暂停") : item.bvid}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
