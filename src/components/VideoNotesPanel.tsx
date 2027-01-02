import { useCallback, useEffect, useState } from "react";
import {
  Camera,
  FileDown,
  Trash2,
  Clock,
  NotebookPen,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, type VideoNoteView } from "../lib/api";
import { formatDuration } from "../lib/format";

interface VideoNotesPanelProps {
  bvid: string;
  cid: number;
  title: string;
  owner: string;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onJumpTo: (sec: number, cid?: number) => void;
  captureTrigger?: number;
  onCaptureConsumed?: () => void;
}

/**
 * Timestamped Picture + Markdown Video Notes Panel
 * One-click (or shortcut `N`) frame capture + exact timestamp + Obsidian/Notion Markdown export!
 */
export function VideoNotesPanel({
  bvid,
  cid,
  title,
  owner,
  videoRef,
  onJumpTo,
  captureTrigger = 0,
  onCaptureConsumed,
}: VideoNotesPanelProps) {
  const [notes, setNotes] = useState<VideoNoteView[]>([]);
  const [draft, setDraft] = useState("");
  const [capturedImg, setCapturedImg] = useState<string | null>(null);
  const [capturedSec, setCapturedSec] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  // Clear pending frame capture & draft when switching video/part
  useEffect(() => {
    setCapturedImg(null);
    setCapturedSec(null);
    setDraft("");
  }, [bvid, cid]);

  const loadNotes = useCallback(() => {
    if (!bvid) return;
    api
      .getVideoNotes(bvid)
      .then((list) =>
        setNotes(list.sort((a, b) => a.time_sec - b.time_sec)),
      )
      .catch(() => {});
  }, [bvid]);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const captureCurrentFrame = useCallback(() => {
    const el = videoRef.current;
    if (!el) return;
    const sec = el.currentTime || 0;
    setCapturedSec(sec);
    if (el.videoWidth > 0 && el.videoHeight > 0) {
      try {
        const w = 400;
        const h = Math.round((el.videoHeight / el.videoWidth) * w);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(el, 0, 0, w, h);
          setCapturedImg(canvas.toDataURL("image/jpeg", 0.84));
        }
      } catch {
        setCapturedImg(null);
      }
    }
  }, [videoRef]);

  useEffect(() => {
    if (captureTrigger > 0) {
      captureCurrentFrame();
      onCaptureConsumed?.();
    }
  }, [captureTrigger, captureCurrentFrame, onCaptureConsumed]);

  const handleSaveNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim() && !capturedImg) {
      captureCurrentFrame();
      toast.info("已截取当前画面，写几句批注即可保存");
      return;
    }
    setSaving(true);
    try {
      const timeSec =
        capturedSec !== null ? capturedSec : videoRef.current?.currentTime || 0;
      const added = await api.addVideoNote({
        bvid,
        cid,
        title,
        owner,
        timeSec,
        content: draft.trim() || `画面批注 @ ${formatDuration(timeSec)}`,
        imageBase64: capturedImg,
      });
      setNotes((prev) =>
        [...prev, added].sort((a, b) => a.time_sec - b.time_sec),
      );
      setDraft("");
      setCapturedImg(null);
      setCapturedSec(null);
      toast.success(`已记录 ${formatDuration(timeSec)} 图文笔记`);
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteVideoNote(id);
      setNotes((prev) => prev.filter((n) => n.id !== id));
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleExportMd = async () => {
    try {
      const path = await api.exportNotesMarkdown(bvid, title, owner);
      toast.success("已导出图文 Markdown（适配 Obsidian / Notion）", {
        action: {
          label: "打开文件",
          onClick: () => api.revealInExplorer(path).catch(() => {}),
        },
      });
    } catch (err) {
      toast.error(String(err));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={captureCurrentFrame}
          className="lg-accent-btn h-8 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1.5 pressable"
        >
          <Camera size={13} />
          <span>截当前帧 (N)</span>
        </button>
        {notes.length > 0 && (
          <button
            type="button"
            onClick={handleExportMd}
            className="lg-surface h-8 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 pressable"
            style={{ color: "var(--fg-secondary)" }}
          >
            <FileDown size={13} style={{ color: "var(--brand)" }} />
            <span>导出 Markdown</span>
          </button>
        )}
      </div>

      {/* Quick Composer */}
      <form
        onSubmit={handleSaveNote}
        className="lg-surface rounded-[18px] p-2.5 space-y-2"
      >
        {capturedImg && (
          <div className="relative rounded-xl overflow-hidden aspect-[16/9]">
            <img
              src={capturedImg}
              alt="笔记截图"
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono bg-black/70 text-white">
              {formatDuration(capturedSec ?? 0)}
            </span>
            <button
              type="button"
              onClick={() => {
                setCapturedImg(null);
                setCapturedSec(null);
              }}
              className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full text-[10px] bg-black/70 text-white"
            >
              移除截图
            </button>
          </div>
        )}
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="记录当前知识点 / 灵感批注（支持 Markdown）…"
          className="w-full bg-transparent outline-none resize-none text-[12px] leading-relaxed"
          style={{ color: "var(--fg)" }}
        />
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="lg-accent-btn h-7.5 px-3.5 rounded-full text-[11.5px] font-semibold flex items-center gap-1 pressable"
          >
            {saving ? (
              <Loader2 size={12} className="animate-spin" />
            ) : (
              <NotebookPen size={12} />
            )}
            <span>保存笔记</span>
          </button>
        </div>
      </form>

      {/* Notes Timeline */}
      {notes.length === 0 ? (
        <div
          className="py-10 text-center text-[12px] space-y-1.5"
          style={{ color: "var(--fg-muted)" }}
        >
          <p>看网课 / 教程 / 复盘神器</p>
          <p className="text-[11px] opacity-80">
            按 N 键或点上方「截当前帧」，一键带图带时间点沉淀笔记
          </p>
        </div>
      ) : (
        <div className="space-y-2.5 max-h-[48vh] overflow-y-auto kino-scroll pr-1">
          {notes.map((n) => (
            <div
              key={n.id}
              className="lg-surface rounded-[18px] p-2.5 space-y-2 group"
            >
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onJumpTo(n.time_sec, n.cid)}
                  className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold flex items-center gap-1 pressable"
                  style={{
                    background: "var(--brand-soft)",
                    color: "var(--brand-ink)",
                  }}
                >
                  <Clock size={10.5} />
                  <span>{formatDuration(n.time_sec)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(n.id)}
                  title="删除笔记"
                  className="w-6 h-6 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--surface-hover)] transition-opacity"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
              {n.image_url && (
                <img
                  src={n.image_url}
                  alt=""
                  onClick={() => onJumpTo(n.time_sec, n.cid)}
                  className="w-full rounded-xl aspect-[16/9] object-cover cursor-pointer"
                />
              )}
              <p className="text-[12px] leading-relaxed whitespace-pre-wrap break-words">
                {n.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
