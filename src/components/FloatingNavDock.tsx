import { useCallback, useEffect, useRef, useState } from "react";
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
  Utensils,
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
  onMealBlindBox?: () => void;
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
 * Flagship Suspended Liquid Glass 2.0 Floating Navigation Dock
 * - Bottom mode: iPadOS / visionOS floating crystal pill island with auto-hide on scroll & hover peek
 * - Left mode: macOS / Arc floating vertical crystal pillar with liquid hover tooltips
 * - Cursor-reactive specular Fresnel reflection + optical edge refraction + jelly droplet spring lens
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
  onMealBlindBox,
}: FloatingNavDockProps) {
  const [hoverRevealed, setHoverRevealed] = useState(false);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const dockRef = useRef<HTMLDivElement | null>(null);

  const items = zenMode ? NAV_ITEMS.filter((i) => i.zen) : NAV_ITEMS;
  const collapsed =
    position === "bottom" && autohide && scrolledDown && !hoverRevealed;

  useEffect(() => {
    if (!scrolledDown) setHoverRevealed(false);
  }, [scrolledDown]);

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const el = dockRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    el.style.setProperty("--my", `${e.clientY - rect.top}px`);
    el.style.setProperty("--spec-opacity", "1");
  }, []);

  const onPointerLeave = useCallback(() => {
    const el = dockRef.current;
    if (el) el.style.setProperty("--spec-opacity", "0");
    setHoveredId(null);
  }, []);

  if (hidden) return null;

  if (position === "left") {
    return (
      <motion.aside
        aria-label="左侧悬浮导航岛"
        initial={{ opacity: 0, x: -24, scale: 0.94 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={{ opacity: 0, x: -20, scale: 0.94 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        className="fixed left-4 top-1/2 -translate-y-1/2 z-30 select-none"
      >
        <div
          ref={dockRef}
          data-specular
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          className="lg-float-dock rounded-[28px] p-1.5 flex flex-col items-center gap-1"
        >
          <div className="lg-refract-layer" />
          {items.map(({ id, label, zenLabel, Icon }) => {
            const active = !canGoBack && activeTab === id;
            const text = zenMode && zenLabel ? zenLabel : label;
            return (
              <div
                key={id}
                className="relative"
                onMouseEnter={() => setHoveredId(id)}
                onMouseLeave={() => setHoveredId(null)}
              >
                <button
                  onClick={() => onSelectTab(id)}
                  title={text}
                  className="relative z-10 w-11 h-11 rounded-[20px] flex items-center justify-center pressable"
                  style={{
                    color: active
                      ? "var(--surface-active-fg)"
                      : "var(--fg-secondary)",
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="floating-nav-lens"
                      transition={{
                        type: "spring",
                        stiffness: 460,
                        damping: 31,
                        mass: 0.7,
                      }}
                      className="lg-lens absolute inset-0 rounded-[20px]"
                    />
                  )}
                  <Icon
                    size={18}
                    strokeWidth={active ? 2.25 : 1.85}
                    className="relative z-10"
                  />
                </button>
                <AnimatePresence>
                  {hoveredId === id && (
                    <motion.div
                      initial={{ opacity: 0, x: -6, scale: 0.94 }}
                      animate={{ opacity: 1, x: 0, scale: 1 }}
                      exit={{ opacity: 0, x: -4, scale: 0.94 }}
                      transition={{ duration: 0.14 }}
                      className="lg-popover absolute left-[calc(100%+12px)] top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap pointer-events-none z-50"
                      style={{ color: "var(--fg)" }}
                    >
                      {text}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}

          <div
            className="relative z-10 w-6 h-px my-0.5"
            style={{ background: "var(--divider)" }}
          />

          {onMealBlindBox && (
            <button
              onClick={onMealBlindBox}
              title="下饭盲盒 · 挑一道 10–25 分钟好菜"
              className="relative z-10 w-10 h-10 rounded-[18px] flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--brand-ink)" }}
            >
              <Utensils size={16} strokeWidth={2} />
            </button>
          )}

          {onOpenPlayQueue && playQueueCount > 0 && (
            <button
              onClick={onOpenPlayQueue}
              title={`点菜待播队列 (${playQueueCount})`}
              className="relative z-10 w-10 h-10 rounded-[18px] flex flex-col items-center justify-center pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--brand-ink)" }}
            >
              <ListVideo size={15} />
              <span className="text-[9.5px] font-bold leading-none mt-0.5 tabular">
                {playQueueCount}
              </span>
            </button>
          )}

          <button
            onClick={onTogglePosition}
            title="切换为底部悬浮导航岛"
            className="relative z-10 w-10 h-9 rounded-[16px] flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--fg-muted)" }}
          >
            <PanelBottom size={15} />
          </button>
        </div>
      </motion.aside>
    );
  }

  /* BOTTOM SUSPENDED FLOATING LIQUID GLASS ISLAND (Default Flagship Layout) */
  return (
    <>
      {/* Subtle bottom progressive blur mask so cards soften cleanly as they glide under the island */}
      <div className="bottom-progressive-scrim" />

      {/* Bottom hover reveal trigger when dock is auto-collapsed during deep scrolling */}
      {collapsed && (
        <div
          onMouseEnter={() => setHoverRevealed(true)}
          className="fixed bottom-0 left-1/2 -translate-x-1/2 w-[380px] h-11 z-30 flex items-end justify-center pb-2.5 cursor-pointer"
        >
          <motion.button
            initial={{ opacity: 0, y: 12, scale: 0.9 }}
            animate={{ opacity: 0.92, y: 0, scale: 1 }}
            onClick={() => setHoverRevealed(true)}
            title="展开悬浮导航岛"
            className="lg-capsule h-5 px-4 rounded-full flex items-center gap-1.5 text-[10.5px] font-semibold"
            style={{ color: "var(--fg-secondary)" }}
          >
            <span
              className="w-6 h-1 rounded-full"
              style={{ background: "var(--fg-muted)" }}
            />
          </motion.button>
        </div>
      )}

      <AnimatePresence>
        {!collapsed && (
          <motion.nav
            aria-label="底部悬浮导航岛"
            initial={{ opacity: 0, y: 26, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.92 }}
            transition={{ type: "spring", stiffness: 420, damping: 32, mass: 0.7 }}
            onMouseLeave={() => {
              if (scrolledDown) setHoverRevealed(false);
            }}
            className="fixed bottom-4.5 left-1/2 -translate-x-1/2 z-30 select-none"
          >
            <div
              ref={dockRef}
              data-specular
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
              className="lg-float-dock h-[54px] px-1.5 rounded-full flex items-center gap-0.5"
            >
              <div className="lg-refract-layer" />

              {items.map(({ id, label, zenLabel, Icon }) => {
                const active = !canGoBack && activeTab === id;
                const text = zenMode && zenLabel ? zenLabel : label;
                return (
                  <button
                    key={id}
                    onClick={() => onSelectTab(id)}
                    className="relative z-10 h-[42px] px-3.5 rounded-full flex items-center gap-1.5 text-[13px] pressable whitespace-nowrap"
                    style={{
                      color: active
                        ? "var(--surface-active-fg)"
                        : "var(--fg-secondary)",
                      fontWeight: active ? 650 : 500,
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="floating-nav-lens"
                        transition={{
                          type: "spring",
                          stiffness: 460,
                          damping: 30,
                          mass: 0.68,
                        }}
                        className="lg-lens absolute inset-0 rounded-full"
                      />
                    )}
                    <Icon
                      size={15.5}
                      strokeWidth={active ? 2.25 : 1.9}
                      className="relative z-10 shrink-0"
                    />
                    <span className="relative z-10">{text}</span>
                  </button>
                );
              })}

              <span
                className="relative z-10 w-px h-5 mx-1 shrink-0"
                style={{ background: "var(--divider)" }}
              />

              {onOpenPlayQueue && playQueueCount > 0 && (
                <button
                  onClick={onOpenPlayQueue}
                  title={`点菜待播队列 (${playQueueCount})`}
                  className="relative z-10 h-9 px-2.5 rounded-full flex items-center gap-1 text-[12px] font-semibold pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--brand-ink)" }}
                >
                  <ListVideo size={14.5} />
                  <span className="tabular">{playQueueCount}</span>
                </button>
              )}

              <button
                onClick={onTogglePosition}
                title="切换为左侧悬浮竖岛"
                className="relative z-10 w-9 h-9 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-muted)" }}
              >
                <PanelLeft size={15} />
              </button>
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  );
}
