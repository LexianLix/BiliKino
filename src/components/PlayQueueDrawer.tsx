import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Play,
  Music2,
  Trash2,
  ChevronUp,
  ChevronDown,
  ListVideo,
} from "lucide-react";
import type { VideoCard } from "../lib/api";
import { formatDuration } from "../lib/format";

interface PlayQueueDrawerProps {
  open: boolean;
  items: VideoCard[];
  onClose: () => void;
  onPlayAll: (startIndex?: number) => void;
  onPlayAsMusicRoom: () => void;
  onMove: (idx: number, dir: -1 | 1) => void;
  onRemove: (bvid: string) => void;
  onClear: () => void;
}

export function PlayQueueDrawer({
  open,
  items,
  onClose,
  onPlayAll,
  onPlayAsMusicRoom,
  onMove,
  onRemove,
  onClear,
}: PlayQueueDrawerProps) {
  useEffect(() => {
    if (!open) return;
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

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-bilikino-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex justify-end"
          style={{ background: "rgba(0, 0, 0, 0.22)" }}
        >
          <motion.aside
            initial={{ x: 380, opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 380, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal h-full w-full max-w-[380px] p-5 flex flex-col gap-4 select-none"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ListVideo size={17} style={{ color: "var(--brand)" }} />
                <h2 className="text-[15.5px] font-bold">
                  点菜待播队列 ({items.length})
                </h2>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
              >
                <X size={16} />
              </button>
            </div>

            {items.length > 0 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    onClose();
                    onPlayAll(0);
                  }}
                  className="lg-accent-btn flex-1 h-9 rounded-full text-[12.5px] font-semibold flex items-center justify-center gap-1.5 pressable"
                >
                  <Play size={13} fill="currentColor" strokeWidth={0} /> 全部连播
                </button>
                <button
                  onClick={() => {
                    onClose();
                    onPlayAsMusicRoom();
                  }}
                  className="lg-surface h-9 px-3.5 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 pressable"
                  style={{ color: "var(--fg)" }}
                >
                  <Music2 size={13.5} /> 音乐房听
                </button>
                <button
                  onClick={onClear}
                  title="清空待播队列"
                  className="lg-surface w-9 h-9 rounded-full flex items-center justify-center hover:text-rose-500 pressable"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            )}

            <div className="flex-1 overflow-y-auto kino-scroll space-y-2 pr-0.5">
              {items.length === 0 ? (
                <div
                  className="h-full flex flex-col items-center justify-center text-center px-6 text-[13px] space-y-2"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <ListVideo size={28} className="opacity-40" />
                  <div>刷首页时点卡片上的「+ 待播」</div>
                  <div className="text-[11.5px] opacity-80">
                    像点菜一样先挑几条下饭视频，再一键一口气连播看完
                  </div>
                </div>
              ) : (
                items.map((v, idx) => (
                  <div
                    key={v.bvid}
                    className="lg-surface p-2 rounded-[18px] flex items-center gap-2.5 group"
                  >
                    <button
                      onClick={() => {
                        onClose();
                        onPlayAll(idx);
                      }}
                      className="relative w-24 aspect-[16/9] rounded-lg overflow-hidden shrink-0"
                      style={{ background: "var(--skeleton)" }}
                    >
                      {v.cover && (
                        <img
                          src={v.cover}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}
                      {v.duration > 0 && (
                        <span className="absolute bottom-1 right-1 px-1 py-0.5 rounded text-[9.5px] font-mono bg-black/70 text-white">
                          {formatDuration(v.duration)}
                        </span>
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        onClick={() => {
                          onClose();
                          onPlayAll(idx);
                        }}
                        className="text-[12.5px] font-semibold line-clamp-2 text-left leading-snug hover:text-[var(--brand)]"
                      >
                        {idx + 1}. {v.title}
                      </button>
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {v.owner_name}
                      </div>
                    </div>
                    <div className="flex flex-col gap-0.5 shrink-0 opacity-75 group-hover:opacity-100">
                      <button
                        onClick={() => onMove(idx, -1)}
                        disabled={idx === 0}
                        className="w-6 h-6 rounded-md hover:bg-[var(--surface-hover)] flex items-center justify-center disabled:opacity-25"
                      >
                        <ChevronUp size={13} />
                      </button>
                      <button
                        onClick={() => onMove(idx, 1)}
                        disabled={idx === items.length - 1}
                        className="w-6 h-6 rounded-md hover:bg-[var(--surface-hover)] flex items-center justify-center disabled:opacity-25"
                      >
                        <ChevronDown size={13} />
                      </button>
                      <button
                        onClick={() => onRemove(v.bvid)}
                        className="w-6 h-6 rounded-md hover:text-rose-500 flex items-center justify-center"
                      >
                        <X size={13} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
