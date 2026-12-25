import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface HorizontalRailProps {
  children: React.ReactNode;
  className?: string;
  innerClassName?: string;
  wheelScroll?: boolean;
}

/**
 * Desktop-friendly horizontal scroll rail:
 * - Generous shadow breathing room (py-3 -my-3) so Liquid Glass shadows are NEVER clipped
 * - Smooth CSS edge fade mask when overflowing so text NEVER collides with < / > glass orbs
 * - Mouse wheel smoothly scrolls horizontally when hovering
 * - Click-and-drag horizontal scrubbing (without breaking normal clicks)
 */
export function HorizontalRail({
  children,
  className = "",
  innerClassName = "flex items-center gap-3",
  wheelScroll = true,
}: HorizontalRailProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    scrollLeft: 0,
  });

  const updateEdges = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    setCanLeft(el.scrollLeft > 4);
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateEdges();
    const ro = new ResizeObserver(updateEdges);
    ro.observe(el);
    el.addEventListener("scroll", updateEdges, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", updateEdges);
    };
  }, [updateEdges, children]);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !wheelScroll) return;
    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth <= el.clientWidth + 4) return;
      const delta =
        Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (delta === 0) return;
      const atStart = el.scrollLeft <= 0 && delta < 0;
      const atEnd =
        el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 && delta > 0;
      if (atStart || atEnd) return;
      e.preventDefault();
      el.scrollLeft += delta * 1.15;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [wheelScroll]);

  const scrollByPage = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    const step = Math.max(260, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: dir * step, behavior: "smooth" });
  };

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = scrollerRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      scrollLeft: el.scrollLeft,
    };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || !scrollerRef.current) return;
    const dx = e.clientX - d.startX;
    if (Math.abs(dx) > 6) {
      d.moved = true;
      scrollerRef.current.scrollLeft = d.scrollLeft - dx;
    }
  };

  const endDrag = () => {
    dragRef.current.active = false;
    if (dragRef.current.moved) {
      window.setTimeout(() => {
        dragRef.current.moved = false;
      }, 40);
    }
  };

  // Edge fade mask so items smoothly dissolve behind floating glass < / > orbs
  const maskImage =
    canLeft && canRight
      ? "linear-gradient(to right, transparent 0px, black 44px, black calc(100% - 44px), transparent 100%)"
      : canLeft
        ? "linear-gradient(to right, transparent 0px, black 44px, black 100%)"
        : canRight
          ? "linear-gradient(to right, black 0px, black calc(100% - 44px), transparent 100%)"
          : undefined;

  return (
    <div className={`relative group/rail min-w-0 max-w-full ${className}`}>
      <div
        ref={scrollerRef}
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={endDrag}
        onMouseLeave={endDrag}
        onClickCapture={(e) => {
          if (dragRef.current.moved) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        style={
          maskImage
            ? {
                WebkitMaskImage: maskImage,
                maskImage,
              }
            : undefined
        }
        className={`overflow-x-auto no-scrollbar py-3 -my-3 px-1.5 -mx-1.5 ${
          canRight ? "pr-11" : ""
        } ${canLeft ? "pl-11" : ""} ${innerClassName}`}
      >
        {children}
      </div>

      {canLeft && (
        <button
          type="button"
          onClick={() => scrollByPage(-1)}
          title="向左翻页"
          className="lg-orb absolute left-0.5 top-1/2 -translate-y-1/2 z-20 w-8.5 h-8.5 rounded-full flex items-center justify-center pressable opacity-92 hover:opacity-100 hover:scale-105 transition-all"
          style={{ color: "var(--fg)" }}
        >
          <ChevronLeft size={16} strokeWidth={2.2} className="relative z-10" />
        </button>
      )}

      {canRight && (
        <button
          type="button"
          onClick={() => scrollByPage(1)}
          title="向右翻页"
          className="lg-orb absolute right-0.5 top-1/2 -translate-y-1/2 z-20 w-8.5 h-8.5 rounded-full flex items-center justify-center pressable opacity-92 hover:opacity-100 hover:scale-105 transition-all"
          style={{ color: "var(--fg)" }}
        >
          <ChevronRight size={16} strokeWidth={2.2} className="relative z-10" />
        </button>
      )}
    </div>
  );
}
