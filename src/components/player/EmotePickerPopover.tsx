import { memo, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { api, type EmotePackage } from "../../lib/api";

let cachedPackages: EmotePackage[] | null = null;

interface EmotePickerPopoverProps {
  onSelect: (text: string) => void;
  compact?: boolean;
}

export const EmotePickerPopover = memo(function EmotePickerPopover({
  onSelect,
  compact = false,
}: EmotePickerPopoverProps) {
  const [packages, setPackages] = useState<EmotePackage[]>(
    cachedPackages ?? [],
  );
  const [activeIdx, setActiveIdx] = useState(0);
  const [loading, setLoading] = useState(!cachedPackages);

  useEffect(() => {
    if (cachedPackages) return;
    let alive = true;
    api
      .getReplyEmotes()
      .then((res) => {
        cachedPackages = res;
        if (alive) setPackages(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const currentPkg = packages[activeIdx] ?? packages[0] ?? null;

  return (
    <div
      className="lg-popover rounded-[20px] p-3 space-y-2.5 shadow-xl"
      style={{ maxWidth: compact ? 380 : 520 }}
    >
      {/* Package Switcher Tabs */}
      {packages.length > 1 && (
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1.5"
          style={{ borderBottom: "1px solid var(--divider)" }}
        >
          {packages.map((pkg, idx) => {
            const active = idx === activeIdx;
            return (
              <button
                key={pkg.id}
                type="button"
                onClick={() => setActiveIdx(idx)}
                className={`h-7 px-2.5 rounded-full text-[11.5px] font-medium inline-flex items-center gap-1.5 shrink-0 pressable ${
                  active ? "lg-accent-btn" : "hover:bg-[var(--surface-hover)]"
                }`}
                style={{
                  color: active
                    ? "var(--surface-active-fg)"
                    : "var(--fg-secondary)",
                }}
              >
                {pkg.url && (
                  <img
                    src={pkg.url}
                    alt=""
                    className="w-4 h-4 object-contain"
                  />
                )}
                <span>{pkg.text}</span>
              </button>
            );
          })}
        </div>
      )}

      {loading ? (
        <div
          className="py-6 flex items-center justify-center gap-2 text-[12px]"
          style={{ color: "var(--fg-muted)" }}
        >
          <Loader2 size={14} className="animate-spin" />
          正在加载 B 站官方表情包…
        </div>
      ) : currentPkg ? (
        <div
          className="grid gap-1.5 max-h-[210px] overflow-y-auto pr-1"
          style={{
            gridTemplateColumns: compact
              ? "repeat(auto-fill, minmax(46px, 1fr))"
              : "repeat(auto-fill, minmax(54px, 1fr))",
          }}
        >
          {currentPkg.emotes.map((em) => (
            <button
              key={`${currentPkg.id}-${em.text}`}
              type="button"
              onClick={() => onSelect(em.text)}
              title={em.text}
              className="h-10 rounded-[12px] flex items-center justify-center p-1.5 hover:bg-[var(--surface-hover)] transition-transform hover:scale-110 pressable"
            >
              {em.url ? (
                <img
                  src={em.url}
                  alt={em.text}
                  loading="lazy"
                  className="w-7 h-7 object-contain"
                />
              ) : (
                <span
                  className="text-[11px] truncate"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  {em.text}
                </span>
              )}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
});
