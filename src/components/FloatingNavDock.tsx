import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Sparkles,
  Radio,
  Flame,
  Trophy,
  Tv,
  RadioTower,
  Library,
  PanelLeft,
  PanelBottom,
  ListVideo,
  SlidersHorizontal,
} from "lucide-react";
import type { NavTab } from "./TopGlassDock";

interface FloatingNavDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  zenMode: boolean;
  canGoBack: boolean;
  hidden: boolean;
  position: "bottom" | "left";
  autohide: boolean;
  scrolledDown: boolean;
  onTogglePosition: () => void;
  playQueueCount?: number;
  onOpenPlayQueue?: () => void;
  onOpenSettings?: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  zenLabel?: string;
  zen?: boolean;
  Icon: typeof Sparkles;
}[] = [
  { id: "recommend", label: "推荐", zenLabel: "专注", zen: true, Icon: Sparkles },
  { id: "dynamic", label: "动态", zen: true, Icon: Radio },
  { id: "hot", label: "热门", Icon: Flame },
  { id: "ranking", label: "排行", Icon: Trophy },
  { id: "bangumi", label: "番剧", Icon: Tv },
  { id: "live", label: "直播", Icon: RadioTower },
  { id: "library", label: "片库", zen: true, Icon: Library },
];

/**
 * VisionOS-Style Floating Liquid Glass Navigation Capsule
 * - Left mode (default): Floating vertically-centered translucent glass pillar with crystal pearl lens
 * - Bottom mode (1-click toggle): Floating bottom pill island with optional scroll auto-hide
 */
export function FloatingNavDock({
  activeTab,
  onSelectTab,
  zenMode,
  canGoBack,
  hidden,
  position,
  autohide,
  scrolledDown,
  onTogglePosition,
  playQueueCount = 0,
  onOpenPlayQueue,
  onOpenSettings,
}: FloatingNavDockProps) {
  const [hoverRevealed, setHoverRevealed] = useState(false);

  const items = zenMode ? NAV_ITEMS.filter((i) => i.zen) : NAV_ITEMS;
  const collapsed =
    position === "bottom" && autohide && scrolledDown && !hoverRevealed;

  useEffect(() => {
    if (!scrolledDown) setHoverRevealed(false);
  }, [scrolledDown]);

  if (hidden) return null;

  /* LEFT FLOATING LIQUID GLASS PILLAR (visionOS ornament — NOT a boxy edge-to-edge wall!) */
  if (position === "left") {
    return (
      <motion.aside
        aria-label="左侧悬浮导航岛"
        initial={{ opacity: 0, x: -14 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
        className="fixed left-3.5 top-1/2 -translate-y-1/2 z-30 select-none"
      >
        <div className="lg-float-dock w-[62px] py-2 px-1.5 rounded-[30px] flex flex-col items-center gap-1">
          <nav className="w-full flex flex-col items-center gap-1">
            {items.map(({ id, label, zenLabel, Icon }) => {
              const active = !canGoBack && activeTab === id;
              const text = zenMode && zenLabel ? zenLabel : label;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  title={text}
                  className={`relative w-full py-2 rounded-[20px] flex flex-col items-center justify-center gap-1 pressable transition-colors ${
                    active ? "" : "hover:bg-[var(--surface-hover)]"
                  }`}
                  style={{
                    color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="sidebar-active-pill"
                      transition={{ type: "spring", stiffness: 520, damping: 36 }}
                      className="lg-lens absolute inset-0 rounded-[20px]"
                    />
                  )}
                  <Icon
                    size={16.5}
                    strokeWidth={active ? 2.15 : 1.75}
                    className="relative z-10"
                  />
                  <span
                    className="relative z-10 text-[10px] leading-none"
                    style={{ fontWeight: active ? 600 : 500 }}
                  >
                    {text}
                  </span>
                </button>
              );
            })}
          </nav>

          <span
            className="w-7 h-px my-1 shrink-0"
            style={{ background: "var(--divider)" }}
          />

          <div className="w-full flex flex-col items-center gap-1">
            {onOpenPlayQueue && playQueueCount > 0 && (
              <button
                type="button"
                onClick={onOpenPlayQueue}
                title={`待播队列 (${playQueueCount})`}
                className="w-10 h-9 rounded-full flex flex-col items-center justify-center gap-0.5 pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg)" }}
              >
                <ListVideo size={14.5} strokeWidth={1.9} />
                <span className="text-[9.5px] font-mono font-semibold tabular leading-none">
                  {playQueueCount}
                </span>
              </button>
            )}
            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                title="偏好设置"
                className="w-10 h-9 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                <SlidersHorizontal size={15} strokeWidth={1.85} />
              </button>
            )}
            <button
              type="button"
              onClick={onTogglePosition}
              title="切换到底部悬浮液态玻璃岛"
              className="w-10 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)] opacity-70 hover:opacity-100"
              style={{ color: "var(--fg-muted)" }}
            >
              <PanelBottom size={13.5} />
            </button>
          </div>
        </div>
      </motion.aside>
    );
  }

  /* OPTIONAL BOTTOM FLOATING LIQUID GLASS ISLAND */
  return (
    <>
      <div className="bottom-progressive-scrim" />

      {collapsed && (
        <div
          onMouseEnter={() => setHoverRevealed(true)}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-[320px] h-10 z-30 flex items-end justify-center pb-2 cursor-pointer"
        >
          <button
            type="button"
            onClick={() => setHoverRevealed(true)}
            title="展开底部导航岛"
            className="lg-capsule h-4 px-5 rounded-full flex items-center justify-center"
          >
            <span
              className="w-7 h-1 rounded-full"
              style={{ background: "var(--fg-muted)" }}
            />
          </button>
        </div>
      )}

      <AnimatePresence>
        {!collapsed && (
          <motion.nav
            aria-label="底部悬浮导航岛"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onMouseLeave={() => {
              if (scrolledDown) setHoverRevealed(false);
            }}
            className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 select-none"
          >
            <div className="lg-float-dock h-[50px] px-1.5 rounded-full flex items-center gap-0.5">
              {items.map(({ id, label, zenLabel, Icon }) => {
                const active = !canGoBack && activeTab === id;
                const text = zenMode && zenLabel ? zenLabel : label;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTab(id)}
                    className="relative z-10 h-[38px] px-3.5 rounded-full flex items-center gap-1.5 text-[12.5px] pressable whitespace-nowrap"
                    style={{
                      color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="floating-nav-lens"
                        transition={{ type: "spring", stiffness: 520, damping: 36 }}
                        className="lg-lens absolute inset-0 rounded-full"
                      />
                    )}
                    <Icon
                      size={15}
                      strokeWidth={active ? 2.15 : 1.8}
                      className="relative z-10 shrink-0"
                    />
                    <span className="relative z-10">{text}</span>
                  </button>
                );
              })}

              <span
                className="w-px h-4 mx-1 shrink-0"
                style={{ background: "var(--divider)" }}
              />

              {onOpenPlayQueue && playQueueCount > 0 && (
                <button
                  type="button"
                  onClick={onOpenPlayQueue}
                  title={`待播队列 (${playQueueCount})`}
                  className="h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-semibold pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg)" }}
                >
                  <ListVideo size={14} />
                  <span className="tabular">{playQueueCount}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onTogglePosition}
                title="切换为左侧悬浮液态玻璃竖岛"
                className="w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-muted)" }}
              >
                <PanelLeft size={14.5} />
              </button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
