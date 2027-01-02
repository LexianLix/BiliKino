import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  RotateCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  X,
} from "lucide-react";
import type { UserPreferences, VideoCard } from "../lib/api";

export function isChargingVideo(v: VideoCard): boolean {
  if (v.is_charging_arc) return true;
  const b = (v.badge || "").toLowerCase();
  return (
    b.includes("充电") ||
    b.includes("付费") ||
    b.includes("课堂") ||
    b.includes("专属")
  );
}

export function calcLikeRatioPct(v: VideoCard): number | null {
  const views = v.views || 0;
  if (views <= 0 || typeof v.likes !== "number" || v.likes < 0) return null;
  return (v.likes / views) * 100;
}

export function countActivePurifyRules(prefs: UserPreferences): number {
  let n = 0;
  if (prefs.hide_charging_videos) n++;
  if ((prefs.min_like_ratio || 0) > 0) n++;
  if ((prefs.min_rcmd_likes || 0) > 0) n++;
  if ((prefs.min_rcmd_duration || 0) > 0) n++;
  if ((prefs.min_rcmd_views || 0) > 0) n++;
  if (prefs.hide_short_vertical) n++;
  return n;
}

export function purifyVideoList(
  videos: VideoCard[],
  prefs: UserPreferences,
  followedMids?: Set<number>,
): { items: VideoCard[]; hiddenCount: number } {
  const hideCharging = Boolean(prefs.hide_charging_videos);
  const minLikeRatio = prefs.min_like_ratio || 0;
  const minLikes = prefs.min_rcmd_likes || 0;
  const minDuration = prefs.min_rcmd_duration || 0;
  const minViews = prefs.min_rcmd_views || 0;
  const hideShort = Boolean(prefs.hide_short_vertical);
  const exemptFollowed = prefs.exempt_followed_ups !== false;

  const kept: VideoCard[] = [];
  let hiddenCount = 0;

  for (const v of videos) {
    if (
      exemptFollowed &&
      followedMids &&
      v.owner_mid > 0 &&
      followedMids.has(v.owner_mid)
    ) {
      kept.push(v);
      continue;
    }
    if (hideCharging && isChargingVideo(v)) {
      hiddenCount++;
      continue;
    }
    if (hideShort && v.duration > 0 && v.duration < 60) {
      hiddenCount++;
      continue;
    }
    if (minDuration > 0 && v.duration > 0 && v.duration < minDuration) {
      hiddenCount++;
      continue;
    }
    if (minViews > 0 && v.views > 0 && v.views < minViews) {
      hiddenCount++;
      continue;
    }
    if (minLikes > 0 && typeof v.likes === "number" && v.views > 0 && v.likes < minLikes) {
      hiddenCount++;
      continue;
    }
    if (minLikeRatio > 0) {
      const ratio = calcLikeRatioPct(v);
      // Only reject when real like+view metrics exist and fall below threshold
      if (ratio !== null && v.views >= 200 && ratio < minLikeRatio) {
        hiddenCount++;
        continue;
      }
    }
    kept.push(v);
  }
  return { items: kept, hiddenCount };
}

function PurifySwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="w-9.5 h-5.5 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer"
      style={{
        background: checked ? "var(--surface-active)" : "var(--input-bg)",
      }}
    >
      <span
        className={`block w-4.5 h-4.5 rounded-full shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-4" : "translate-x-0"
        }`}
        style={{
          background: checked ? "var(--surface-active-fg)" : "#ffffff",
        }}
      />
    </button>
  );
}

interface FeedPurifyControlsProps {
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  hiddenCount?: number;
  // Optional Recommend batch back/forward history controls
  showBatchNav?: boolean;
  batchIndex?: number;
  batchTotal?: number;
  loadingBatch?: boolean;
  onPrevBatch?: () => void;
  onNextBatch?: () => void;
  onFreshBatch?: () => void;
}

export function FeedPurifyControls({
  prefs,
  onUpdatePrefs,
  hiddenCount = 0,
  showBatchNav = false,
  batchIndex = 0,
  batchTotal = 0,
  loadingBatch = false,
  onPrevBatch,
  onNextBatch,
  onFreshBatch,
}: FeedPurifyControlsProps) {
  const [open, setOpen] = useState(false);
  const [popPos, setPopPos] = useState<{ left: number; top: number }>({
    left: 16,
    top: 120,
  });
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const activeCount = countActivePurifyRules(prefs);

  const updatePopoverPos = () => {
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 336;
    const left = Math.max(
      12,
      Math.min(window.innerWidth - popW - 12, rect.right - popW),
    );
    const top = Math.min(window.innerHeight - 420, rect.bottom + 8);
    setPopPos({ left, top: Math.max(68, top) });
  };

  useEffect(() => {
    if (!open) return;
    updatePopoverPos();
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popRef.current &&
        !popRef.current.contains(target) &&
        btnRef.current &&
        !btnRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const onResize = () => updatePopoverPos();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  const canPrev = batchIndex > 0;
  const canForward = batchIndex < batchTotal - 1;

  return (
    <div className="flex items-center gap-1.5 shrink-0">
      {/* Batch Back / Forward + Always-Available Fresh Refresh (Cures Accidental Refresh!) */}
      {showBatchNav && (
        <div className="lg-capsule h-8.5 p-0.5 rounded-full flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canPrev}
            onClick={onPrevBatch}
            title={
              canPrev
                ? `回溯上一批推荐（第 ${batchIndex}/${batchTotal} 批）`
                : "已经是最初一批推荐"
            }
            className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable disabled:opacity-30 hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--fg-secondary)" }}
          >
            <ChevronLeft size={14} />
          </button>
          {batchTotal > 1 && (
            <span
              className="text-[10.5px] font-mono tabular px-0.5 select-none"
              style={{ color: "var(--fg-muted)" }}
              title={`当前查看第 ${batchIndex + 1} 批（共记录 ${batchTotal} 批历史）`}
            >
              {batchIndex + 1}/{batchTotal}
            </span>
          )}
          <button
            type="button"
            disabled={!canForward}
            onClick={onNextBatch}
            title={canForward ? "前进到下一批已看推荐" : "已是最新一批推荐"}
            className="w-7.5 h-7.5 rounded-full flex items-center justify-center pressable disabled:opacity-30 hover:bg-[var(--surface-hover)]"
            style={{ color: canForward ? "var(--fg)" : "var(--fg-secondary)" }}
          >
            <ChevronRight size={14} />
          </button>
          <span
            className="w-px h-4 mx-0.5"
            style={{ background: "var(--divider)" }}
          />
          <button
            type="button"
            disabled={loadingBatch}
            onClick={onFreshBatch}
            title="拉取全新一批推荐（原批次自动保留可随时回溯 · F5）"
            className="h-7.5 px-2.5 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 pressable hover:bg-[var(--surface-hover)] disabled:opacity-50"
            style={{ color: "var(--fg)" }}
          >
            <RotateCw
              size={12}
              className={loadingBatch ? "animate-spin" : ""}
              style={{ color: "var(--fg-secondary)" }}
            />
            <span>换一换</span>
          </button>
        </div>
      )}

      {/* Purify Engine Filter Popover (Root Portal + Viewport Clamped) */}
      <div className="relative">
        <button
          ref={btnRef}
          type="button"
          onClick={() => {
            updatePopoverPos();
            setOpen((o) => !o);
          }}
          title="防 AI 垃圾号 / 充电专属 / 赞播比 内容提纯过滤"
          className={`h-8.5 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable ${
            activeCount > 0 ? "lg-accent-btn font-semibold" : "lg-capsule"
          }`}
          style={{
            color:
              activeCount > 0 ? "var(--surface-active-fg)" : "var(--fg-secondary)",
          }}
        >
          <SlidersHorizontal size={12.5} />
          <span>提纯</span>
          {activeCount > 0 && (
            <span
              className="px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold"
              style={{
                background: "var(--surface-active-fg)",
                color: "var(--surface-active)",
              }}
            >
              {activeCount}
            </span>
          )}
          {hiddenCount > 0 && (
            <span
              className="text-[10.5px] font-mono tabular opacity-80"
              title={`本页已过滤 ${hiddenCount} 条低质/不符合条件视频`}
            >
              -{hiddenCount}
            </span>
          )}
        </button>

        {open &&
          createPortal(
            <div
              ref={popRef}
              style={{ left: popPos.left, top: popPos.top }}
              className="lg-popover fixed w-[336px] max-h-[calc(100vh-88px)] overflow-y-auto kino-scroll rounded-[24px] p-4 z-[9970] space-y-3.5 text-[12px]"
            >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold text-[13px]">
                <Sparkles size={13.5} style={{ color: "var(--brand)" }} />
                <span>内容提纯引擎</span>
              </div>
              <div className="flex items-center gap-1.5">
                {activeCount > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePrefs({
                        hide_charging_videos: false,
                        min_like_ratio: 0,
                        min_rcmd_likes: 0,
                        min_rcmd_duration: 0,
                        min_rcmd_views: 0,
                        hide_short_vertical: false,
                      })
                    }
                    className="text-[11px] px-2 py-0.5 rounded-full hover:bg-[var(--surface-hover)]"
                    style={{ color: "var(--brand)" }}
                  >
                    重置全部
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* Quick Boolean Toggles */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">屏蔽充电专属 / 付费视频</div>
                  <div className="text-[10.5px]" style={{ color: "var(--fg-muted)" }}>
                    隐藏混入推荐流与搜索的付费试看稿件
                  </div>
                </div>
                <PurifySwitch
                  checked={Boolean(prefs.hide_charging_videos)}
                  onChange={() =>
                    onUpdatePrefs({
                      hide_charging_videos: !prefs.hide_charging_videos,
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">屏蔽 &lt;60 秒短切片</div>
                  <div className="text-[10.5px]" style={{ color: "var(--fg-muted)" }}>
                    过滤流水线短视频与营销号切片
                  </div>
                </div>
                <PurifySwitch
                  checked={Boolean(prefs.hide_short_vertical)}
                  onChange={() =>
                    onUpdatePrefs({
                      hide_short_vertical: !prefs.hide_short_vertical,
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <ShieldCheck size={13.5} style={{ color: "var(--fg-secondary)" }} />
                  <span className="font-medium">豁免已关注 UP 主</span>
                </div>
                <PurifySwitch
                  checked={prefs.exempt_followed_ups !== false}
                  onChange={() =>
                    onUpdatePrefs({
                      exempt_followed_ups: !(prefs.exempt_followed_ups !== false),
                    })
                  }
                />
              </div>
            </div>

            {/* Min Like-to-View Ratio (Kills AI Slop!) */}
            <div
              className="space-y-1.5 pt-2.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">最低赞播比（防 AI 营销号）</span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: "var(--brand)" }}
                >
                  {(prefs.min_like_ratio || 0) > 0
                    ? `≥ ${prefs.min_like_ratio}%`
                    : "不限"}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                {[0, 1, 2, 3, 5].map((r) => {
                  const active = (prefs.min_like_ratio || 0) === r;
                  return (
                    <button
                      key={r}
                      type="button"
                      onClick={() => onUpdatePrefs({ min_like_ratio: r })}
                      className={`h-7 rounded-lg text-[11px] font-mono pressable ${
                        active ? "lg-accent-btn font-semibold" : "lg-surface"
                      }`}
                    >
                      {r === 0 ? "不限" : `${r}%`}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Min Duration */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-medium">最低视频时长</span>
                <span
                  className="font-mono text-[11px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {(prefs.min_rcmd_duration || 0) > 0
                    ? `≥ ${Math.round((prefs.min_rcmd_duration || 0) / 60)} 分钟`
                    : "不限"}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  [0, "不限"],
                  [180, "≥3分"],
                  [300, "≥5分"],
                  [600, "≥10分"],
                ].map(([sec, label]) => {
                  const active = (prefs.min_rcmd_duration || 0) === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ min_rcmd_duration: Number(sec) })
                      }
                      className={`h-7 rounded-lg text-[11px] pressable ${
                        active ? "lg-accent-btn font-semibold" : "lg-surface"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Min Likes */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-medium">最低点赞数</span>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {[
                  [0, "不限"],
                  [100, "≥100"],
                  [500, "≥500"],
                  [2000, "≥2k"],
                ].map(([cnt, label]) => {
                  const active = (prefs.min_rcmd_likes || 0) === cnt;
                  return (
                    <button
                      key={cnt}
                      type="button"
                      onClick={() =>
                        onUpdatePrefs({ min_rcmd_likes: Number(cnt) })
                      }
                      className={`h-7 rounded-lg text-[11px] font-mono pressable ${
                        active ? "lg-accent-btn font-semibold" : "lg-surface"
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>,
          document.body,
        )}
      </div>
    </div>
  );
}
