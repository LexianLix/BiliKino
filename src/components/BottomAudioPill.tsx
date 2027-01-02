import { motion, AnimatePresence } from "motion/react";
import {
  Play,
  Pause,
  X,
  Headphones,
  SkipBack,
  SkipForward,
  Timer,
  Maximize2,
} from "lucide-react";
import { formatDuration } from "../lib/format";

export interface AudioQueueTrack {
  bvid: string;
  title: string;
  cover: string;
  audioUrl: string;
}

interface BottomAudioPillProps {
  queue: AudioQueueTrack[];
  currentIdx: number;
  playing: boolean;
  sleepRemainingSec: number | null;
  hidden?: boolean;
  liftAboveDock?: boolean;
  onOpenMusicRoom?: () => void;
  onResumeVideo: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onCycleSleepTimer: () => void;
  onClose: () => void;
}

export function BottomAudioPill({
  queue,
  currentIdx,
  playing,
  sleepRemainingSec,
  hidden = false,
  liftAboveDock = false,
  onOpenMusicRoom,
  onResumeVideo,
  onTogglePlay,
  onPrev,
  onNext,
  onCycleSleepTimer,
  onClose,
}: BottomAudioPillProps) {
  const current = queue[currentIdx] ?? null;

  return (
    <AnimatePresence>
      {current && !hidden && (
        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.95 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16, scale: 0.96 }}
          transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
          className={`fixed ${liftAboveDock ? "bottom-[84px]" : "bottom-5"} left-1/2 -translate-x-1/2 z-30 select-none transition-[bottom] duration-200`}
        >
          <div className="lg-island h-13.5 pl-2 pr-2.5 rounded-full flex items-center gap-2.5 max-w-[520px]">
            <button
              onClick={onResumeVideo}
              title="回到影院画面"
              className="relative z-10 flex items-center gap-2.5 min-w-0 text-left pressable"
            >
              {current.cover ? (
                <img
                  src={current.cover}
                  alt=""
                  className="w-9.5 h-9.5 rounded-full object-cover shrink-0 shadow-sm"
                />
              ) : (
                <span
                  className="w-9.5 h-9.5 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: "var(--brand-soft)",
                    color: "var(--brand)",
                  }}
                >
                  <Headphones size={15} />
                </span>
              )}
              <div className="min-w-0 pr-1">
                <div className="text-[12.5px] font-semibold truncate max-w-[200px]">
                  {current.title}
                </div>
                <div
                  className="text-[11px] flex items-center gap-1.5 tabular"
                  style={{ color: "var(--brand)" }}
                >
                  <Headphones size={10} />
                  <span>{playing ? "伴听电台" : "已暂停"}</span>
                  {queue.length > 1 && (
                    <span style={{ color: "var(--fg-muted)" }}>
                      · {currentIdx + 1}/{queue.length}
                    </span>
                  )}
                </div>
              </div>
            </button>

            <div className="relative z-10 flex items-center gap-0.5 shrink-0">
              {queue.length > 1 && (
                <button
                  onClick={onPrev}
                  title="上一首"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <SkipBack size={13.5} />
                </button>
              )}

              <button
                onClick={onTogglePlay}
                title={playing ? "暂停" : "继续播放"}
                className="lg-accent-btn w-8.5 h-8.5 rounded-full flex items-center justify-center pressable"
              >
                {playing ? (
                  <Pause size={14} fill="currentColor" strokeWidth={0} />
                ) : (
                  <Play
                    size={14}
                    fill="currentColor"
                    strokeWidth={0}
                    className="translate-x-[1px]"
                  />
                )}
              </button>

              {onOpenMusicRoom && (
                <button
                  onClick={onOpenMusicRoom}
                  title="展开全屏液态玻璃音乐房（带滚动歌词）"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <Maximize2 size={13} />
                </button>
              )}

              {queue.length > 1 && (
                <button
                  onClick={onNext}
                  title="下一首"
                  className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <SkipForward size={13.5} />
                </button>
              )}

              <button
                onClick={onCycleSleepTimer}
                title="睡眠定时关闭（15 / 30 / 60 分钟）"
                className="h-7.5 px-2 rounded-full flex items-center gap-1 text-[11px] font-mono tabular pressable hover:bg-[var(--surface-hover)]"
                style={{
                  color:
                    sleepRemainingSec !== null
                      ? "var(--brand)"
                      : "var(--fg-secondary)",
                  background:
                    sleepRemainingSec !== null
                      ? "var(--brand-soft)"
                      : undefined,
                }}
              >
                <Timer size={13} />
                {sleepRemainingSec !== null && (
                  <span>{formatDuration(sleepRemainingSec)}</span>
                )}
              </button>

              <button
                onClick={onClose}
                title="关闭伴听电台"
                className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                <X size={14} />
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
