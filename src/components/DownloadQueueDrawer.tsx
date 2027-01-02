import { memo, useEffect } from "react";
import {
  CheckCircle2,
  FolderOpen,
  HardDrive,
  Loader2,
  Pause,
  Play,
  RotateCw,
  Trash2,
  X,
  AlertCircle,
} from "lucide-react";
import { api } from "../lib/api";

export interface BatchCacheTask {
  id: string;
  bvid: string;
  cid: number;
  title: string;
  owner: string;
  coverUrl: string;
  duration: number;
  qn: number;
  status: "queued" | "caching" | "muxing" | "done" | "error";
  pct: number;
  stage: string;
  error?: string;
}

interface DownloadQueueDrawerProps {
  open: boolean;
  tasks: BatchCacheTask[];
  paused: boolean;
  onClose: () => void;
  onTogglePause: () => void;
  onRemoveTask: (id: string) => void;
  onRetryTask: (id: string) => void;
  onClearDone: () => void;
  onOpenOfflineLibrary: () => void;
}

export const DownloadQueueDrawer = memo(function DownloadQueueDrawer({
  open,
  tasks,
  paused,
  onClose,
  onTogglePause,
  onRemoveTask,
  onRetryTask,
  onClearDone,
  onOpenOfflineLibrary,
}: DownloadQueueDrawerProps) {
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

  if (!open) return null;

  const activeCount = tasks.filter(
    (t) => t.status === "caching" || t.status === "muxing" || t.status === "queued",
  ).length;
  const doneCount = tasks.filter((t) => t.status === "done").length;

  return (
    <div
      data-bilikino-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[115] flex justify-end p-4"
      style={{ background: "rgba(8, 12, 20, 0.25)" }}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="lg-modal rounded-[24px] w-full max-w-[390px] h-full flex flex-col p-4 gap-3.5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <HardDrive size={17} style={{ color: "var(--brand)" }} />
            <h3 className="text-[15px] font-bold">离线缓存 & 下载队列</h3>
            {activeCount > 0 && (
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold"
                style={{
                  background: "var(--brand-soft)",
                  color: "var(--brand)",
                }}
              >
                {activeCount} 进行中
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
          >
            <X size={16} />
          </button>
        </div>

        {/* Queue Toolbar */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={onTogglePause}
            className={`h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 pressable ${
              paused ? "lg-accent-btn" : "lg-surface"
            }`}
          >
            {paused ? <Play size={12.5} /> : <Pause size={12.5} />}
            <span>{paused ? "恢复队列" : "暂停排队"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenOfflineLibrary}
            className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 pressable"
          >
            <HardDrive size={12.5} /> 离线片库
          </button>
          <button
            type="button"
            onClick={() => api.openOfflineCacheFolder().catch(() => {})}
            className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 pressable"
          >
            <FolderOpen size={12.5} /> 目录
          </button>
          {doneCount > 0 && (
            <button
              type="button"
              onClick={onClearDone}
              className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium inline-flex items-center gap-1 pressable ml-auto"
              style={{ color: "var(--fg-muted)" }}
            >
              清空已完成
            </button>
          )}
        </div>

        {/* Task List */}
        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {tasks.length === 0 ? (
            <div
              className="h-full flex flex-col items-center justify-center text-center px-6 gap-2"
              style={{ color: "var(--fg-muted)" }}
            >
              <HardDrive size={30} className="opacity-45" />
              <div className="text-[13.5px] font-medium">暂无排队任务</div>
              <p className="text-[11.5px] leading-relaxed">
                在视频播放页右侧分 P / 合集 / 追番列表点击「批量缓存」，即可一次排队缓存整套课程或整季番剧。
              </p>
            </div>
          ) : (
            tasks.map((t) => (
              <div
                key={t.id}
                className="lg-surface p-3 rounded-[18px] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="text-[12.5px] font-semibold truncate">
                      {t.title}
                    </div>
                    <div
                      className="text-[11px] flex items-center gap-1.5 mt-0.5"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {t.status === "caching" || t.status === "muxing" ? (
                        <Loader2
                          size={11}
                          className="animate-spin shrink-0"
                          style={{ color: "var(--brand)" }}
                        />
                      ) : t.status === "done" ? (
                        <CheckCircle2
                          size={11}
                          className="shrink-0"
                          style={{ color: "#10b981" }}
                        />
                      ) : t.status === "error" ? (
                        <AlertCircle
                          size={11}
                          className="shrink-0"
                          style={{ color: "#f43f5e" }}
                        />
                      ) : null}
                      <span className="truncate">
                        {t.status === "error"
                          ? t.error || "缓存失败"
                          : t.stage ||
                            (t.status === "queued"
                              ? "等待排队中…"
                              : t.status === "done"
                                ? "已存入离线片库"
                                : "缓存中…")}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {t.status === "error" && (
                      <button
                        type="button"
                        onClick={() => onRetryTask(t.id)}
                        title="重试"
                        className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
                      >
                        <RotateCw size={12.5} />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={t.status === "caching" || t.status === "muxing"}
                      onClick={() => onRemoveTask(t.id)}
                      title={
                        t.status === "caching" || t.status === "muxing"
                          ? "正在缓存中，完成后可移除"
                          : "移除"
                      }
                      className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable disabled:opacity-30 disabled:pointer-events-none"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <Trash2 size={12.5} />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                {(t.status === "caching" ||
                  t.status === "muxing" ||
                  t.status === "queued") && (
                  <div className="flex items-center gap-2">
                    <div
                      className="flex-1 h-1.5 rounded-full overflow-hidden"
                      style={{ background: "var(--input-bg)" }}
                    >
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.max(t.status === "queued" ? 2 : 6, t.pct)}%`,
                          background: "var(--brand)",
                        }}
                      />
                    </div>
                    <span
                      className="text-[10.5px] font-mono tabular w-8 text-right"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      {t.pct}%
                    </span>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
});
