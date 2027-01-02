import { memo, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Check, HardDrive, Layers, X } from "lucide-react";
import { api } from "../../lib/api";
import { formatDuration } from "../../lib/format";

export interface BatchCacheCandidate {
  bvid: string;
  cid: number;
  title: string;
  owner: string;
  coverUrl: string;
  duration: number;
  badge?: string;
}

interface BatchCacheModalProps {
  open: boolean;
  seriesTitle: string;
  items: BatchCacheCandidate[];
  defaultQn?: number;
  onClose: () => void;
  onEnqueue: (selected: BatchCacheCandidate[], qn: number) => void;
}

const QN_OPTIONS = [
  { qn: 112, label: "1080P+ 高码率" },
  { qn: 80, label: "1080P 高清" },
  { qn: 64, label: "720P 清晰" },
  { qn: 32, label: "480P 省流" },
];

export const BatchCacheModal = memo(function BatchCacheModal({
  open,
  seriesTitle,
  items,
  defaultQn = 80,
  onClose,
  onEnqueue,
}: BatchCacheModalProps) {
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [cachedKeys, setCachedKeys] = useState<Set<string>>(new Set());
  const [qn, setQn] = useState(defaultQn || 80);

  const keyOf = (it: BatchCacheCandidate) => `${it.bvid}:${it.cid}`;
  const isCached = (it: BatchCacheCandidate) =>
    cachedKeys.has(`${it.bvid}:${it.cid}`) || cachedKeys.has(`${it.bvid}:0`);

  useEffect(() => {
    if (!open) return;
    setSelectedKeys(new Set(items.map(keyOf)));
    api
      .listOfflineCaches()
      .then((list) =>
        setCachedKeys(
          new Set(list.map((c) => `${c.item.bvid}:${c.item.cid || 0}`)),
        ),
      )
      .catch(() => {});
  }, [open, items]);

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

  const selectedItems = useMemo(
    () => items.filter((it) => selectedKeys.has(keyOf(it))),
    [items, selectedKeys],
  );

  if (!open) return null;

  const toggleKey = (k: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  return createPortal(
    <div
      data-bilikino-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[9990] flex items-center justify-center p-4"
      style={{
        background: "rgba(8, 12, 20, 0.45)",
        backdropFilter: "blur(8px)",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="lg-modal rounded-[26px] w-full max-w-[600px] max-h-[82vh] flex flex-col overflow-hidden p-5 gap-4"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-9 h-9 rounded-[14px] flex items-center justify-center shrink-0"
              style={{
                background: "var(--brand-soft)",
                color: "var(--brand)",
              }}
            >
              <Layers size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="text-[15.5px] font-bold truncate">
                批量离线缓存 · {seriesTitle}
              </h3>
              <p className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                共 {items.length} 集，打包音视频 + 弹幕 + 字幕进本地离线片库
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
          >
            <X size={16} />
          </button>
        </div>

        {/* Selection Helpers & Quality Picker */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedKeys(new Set(items.map(keyOf)))}
              className="lg-surface h-7 px-3 rounded-full text-[11.5px] font-medium pressable"
            >
              全选 ({items.length})
            </button>
            <button
              type="button"
              onClick={() =>
                setSelectedKeys(
                  new Set(items.filter((it) => !isCached(it)).map(keyOf)),
                )
              }
              className="lg-surface h-7 px-3 rounded-full text-[11.5px] font-medium pressable"
            >
              仅选未缓存
            </button>
            <button
              type="button"
              onClick={() => setSelectedKeys(new Set())}
              className="lg-surface h-7 px-3 rounded-full text-[11.5px] font-medium pressable"
            >
              清空
            </button>
          </div>
          <div className="flex items-center gap-1">
            {QN_OPTIONS.map((opt) => (
              <button
                key={opt.qn}
                type="button"
                onClick={() => setQn(opt.qn)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-medium pressable ${
                  qn === opt.qn ? "lg-accent-btn" : "lg-surface"
                }`}
                style={{
                  color:
                    qn === opt.qn
                      ? "var(--surface-active-fg)"
                      : "var(--fg-secondary)",
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Episode Checklist */}
        <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
          {items.map((it, idx) => {
            const k = keyOf(it);
            const checked = selectedKeys.has(k);
            const already = isCached(it);
            return (
              <button
                key={k}
                type="button"
                onClick={() => toggleKey(k)}
                className="lg-surface w-full p-2.5 rounded-[16px] flex items-center gap-3 text-left transition-all pressable hover:bg-[var(--surface-hover)]"
                style={{
                  background: checked ? "var(--brand-soft)" : undefined,
                  boxShadow: checked
                    ? "inset 0 0 0 1.5px var(--surface-active)"
                    : undefined,
                }}
              >
                <span
                  className="w-5 h-5 rounded-[7px] flex items-center justify-center shrink-0 transition-colors"
                  style={{
                    background: checked
                      ? "var(--surface-active)"
                      : "var(--input-bg)",
                    color: checked ? "var(--surface-active-fg)" : "transparent",
                  }}
                >
                  {checked && <Check size={12} strokeWidth={3} />}
                </span>
                <span
                  className="text-[11px] font-mono w-6 text-center shrink-0"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[12.5px] font-medium truncate">
                    {it.title}
                  </div>
                  <div
                    className="text-[11px] flex items-center gap-2"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {it.duration > 0 && <span>{formatDuration(it.duration)}</span>}
                    {already && (
                      <span style={{ color: "#10b981" }}>已在离线片库</span>
                    )}
                    {it.badge && <span>{it.badge}</span>}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Footer Confirm */}
        <div
          className="pt-3 flex items-center justify-between gap-3"
          style={{ borderTop: "1px solid var(--divider)" }}
        >
          <span className="text-[12px]" style={{ color: "var(--fg-secondary)" }}>
            已选 <strong className="tabular">{selectedItems.length}</strong> 项加入后台缓存队列
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="lg-surface h-9 px-4 rounded-full text-[12.5px] font-medium pressable"
            >
              取消
            </button>
            <button
              type="button"
              disabled={selectedItems.length === 0}
              onClick={() => {
                onEnqueue(selectedItems, qn);
                onClose();
              }}
              className="lg-accent-btn h-9 px-5 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 pressable disabled:opacity-40"
            >
              <HardDrive size={14} /> 开始批量缓存
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
});
