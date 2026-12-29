import { useEffect, useMemo, useRef, useState } from "react";
import {
  api,
  type DanmakuItem,
  type DanmakuMaskFrame,
  type DanmakuMaskIndex,
} from "../lib/api";

const SPOILER_AND_WATER_TERMS = [
  "剧透",
  "死了",
  "便当",
  "结局",
  "真凶",
  "反转",
  "原著",
  "漫画党",
  "小说党",
  "刀子",
  "寄了",
  "打卡",
  "还有人看",
  "热乎",
  "前排",
  "考古",
];

interface ProcessedDanmaku extends DanmakuItem {
  count: number;
}

interface DanmakuCanvasProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  bvid?: string;
  cid?: number;
  smartMask?: boolean;
  items: DanmakuItem[];
  injected?: { id: number; item: DanmakuItem } | null;
  enabled: boolean;
  opacity: number;
  fontSize: number;
  speed: number;
  mergeDuplicates?: boolean;
  antiSpoiler?: boolean;
  blockedWords?: string;
  blockTop?: boolean;
  blockBottom?: boolean;
  blockScroll?: boolean;
  blockColor?: boolean;
  areaRatio?: number;
  onCopyBullet?: (text: string) => void;
  onBlockBullet?: (text: string) => void;
}

interface ActiveBullet {
  text: string;
  count: number;
  color: string;
  mode: number;
  lane: number;
  x: number;
  y: number;
  width: number;
  velocity: number;
  remaining: number;
  mine?: boolean;
}

function normalizeForMerge(text: string): string {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[\s!！?？。,.，~～·…]+/g, "");
  // Collapse spam like "哈哈哈哈哈哈" -> "哈哈" or "2333333" -> "233"
  if (/^(哈)+$/.test(clean) && clean.length >= 2) return "哈哈";
  if (/^23+$/.test(clean) && clean.length >= 3) return "233";
  if (/^6+$/.test(clean) && clean.length >= 2) return "666";
  if (/^[wW]+$/.test(clean) && clean.length >= 2) return "www";
  return clean;
}

export function DanmakuCanvas({
  videoRef,
  bvid = "",
  cid = 0,
  smartMask = true,
  items,
  injected,
  enabled,
  opacity,
  fontSize,
  speed,
  mergeDuplicates = true,
  antiSpoiler = false,
  blockedWords = "",
  blockTop = false,
  blockBottom = false,
  blockScroll = false,
  blockColor = false,
  areaRatio = 0.75,
  onCopyBullet,
  onBlockBullet,
}: DanmakuCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoveredBullet, setHoveredBullet] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const hoveredTextRef = useRef<string | null>(null);
  const hoverMenuLockRef = useRef(false);
  const maskIndexRef = useRef<DanmakuMaskIndex | null>(null);
  const maskSegCacheRef = useRef<Map<number, DanmakuMaskFrame[]>>(new Map());
  const maskLoadingSegsRef = useRef<Set<number>>(new Set());
  const lastMaskSvgRef = useRef<string>("");

  // Initialize official Bilibili `.webmask` segment index lazily when smartMask is enabled
  useEffect(() => {
    maskIndexRef.current = null;
    maskSegCacheRef.current.clear();
    maskLoadingSegsRef.current.clear();
    lastMaskSvgRef.current = "";
    const canvas = canvasRef.current;
    if (canvas) {
      canvas.style.maskImage = "";
      canvas.style.webkitMaskImage = "";
    }
    if (!enabled || !smartMask || !bvid || !cid) return;
    let alive = true;
    api
      .initDanmakuMask(bvid, cid)
      .then((idx) => {
        if (alive && idx.available && idx.segment_count > 0) {
          maskIndexRef.current = idx;
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [enabled, smartMask, bvid, cid]);

  // Sync official WebMask silhouette to CSS mask-image at ~8fps (zero React re-renders!)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!enabled || !smartMask || !cid) {
      canvas.style.maskImage = "";
      canvas.style.webkitMaskImage = "";
      lastMaskSvgRef.current = "";
      return;
    }
    let alive = true;
    const ensureSegment = (segIdx: number) => {
      const idx = maskIndexRef.current;
      if (
        !idx ||
        segIdx < 0 ||
        segIdx >= idx.segment_count ||
        maskSegCacheRef.current.has(segIdx) ||
        maskLoadingSegsRef.current.has(segIdx)
      ) {
        return;
      }
      maskLoadingSegsRef.current.add(segIdx);
      api
        .getDanmakuMaskSegment(cid, segIdx)
        .then((frames) => {
          if (alive) maskSegCacheRef.current.set(segIdx, frames);
        })
        .catch(() => {})
        .finally(() => {
          maskLoadingSegsRef.current.delete(segIdx);
        });
    };

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const idx = maskIndexRef.current;
      if (!video || !idx || !idx.available || idx.segment_times.length === 0) {
        return;
      }
      const nowMs = Math.max(0, Math.floor(video.currentTime * 1000));
      const times = idx.segment_times;
      let segIdx = 0;
      for (let i = times.length - 1; i >= 0; i--) {
        if (nowMs >= times[i]) {
          segIdx = i;
          break;
        }
      }
      ensureSegment(segIdx);
      ensureSegment(segIdx + 1);

      const frames = maskSegCacheRef.current.get(segIdx);
      if (!frames || frames.length === 0) return;
      // Binary search latest mask frame <= nowMs
      let lo = 0;
      let hi = frames.length - 1;
      let chosen = frames[0];
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (frames[mid].time_ms <= nowMs) {
          chosen = frames[mid];
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (chosen && chosen.svg && chosen.svg !== lastMaskSvgRef.current) {
        lastMaskSvgRef.current = chosen.svg;
        const cssVal = `url("${chosen.svg}")`;
        canvas.style.maskImage = cssVal;
        canvas.style.webkitMaskImage = cssVal;
        canvas.style.maskSize = "100% 100%";
        canvas.style.webkitMaskSize = "100% 100%";
        canvas.style.maskRepeat = "no-repeat";
        canvas.style.webkitMaskRepeat = "no-repeat";
      }
    }, 125);

    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [videoRef, enabled, smartMask, cid]);
  const stateRef = useRef({
    bullets: [] as ActiveBullet[],
    cursor: 0,
    lastTime: 0,
    lastFrame: performance.now(),
  });

  // Smart Anti-Spoiler Filtering + 2.8s Duplicate Merging (×N)
  const processedItems = useMemo<ProcessedDanmaku[]>(() => {
    const customTerms = blockedWords
      .split(/[,，\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const activeBlocks = antiSpoiler
      ? [...SPOILER_AND_WATER_TERMS, ...customTerms]
      : customTerms;

    const filtered = items.filter((d) => {
      if (blockTop && d.mode === 5) return false;
      if (blockBottom && d.mode === 4) return false;
      if (blockScroll && d.mode !== 4 && d.mode !== 5) return false;
      if (
        blockColor &&
        d.color &&
        d.color.toUpperCase() !== "#FFFFFF" &&
        d.color.toUpperCase() !== "#FFF"
      ) {
        return false;
      }
      if (activeBlocks.length > 0) {
        const lower = d.text.toLowerCase();
        if (activeBlocks.some((term) => lower.includes(term))) return false;
      }
      return true;
    });

    if (!mergeDuplicates) {
      return filtered.map((d) => ({ ...d, count: 1 }));
    }

    const out: ProcessedDanmaku[] = [];
    const recentByKey = new Map<string, number>(); // key -> index in `out`

    for (const d of filtered) {
      const key = normalizeForMerge(d.text);
      if (key.length > 0 && key.length <= 18) {
        const prevIdx = recentByKey.get(key);
        if (prevIdx !== undefined && d.time - out[prevIdx].time <= 2.8) {
          out[prevIdx].count += 1;
          continue;
        }
        recentByKey.set(key, out.length);
      }
      out.push({ ...d, count: 1 });
    }
    return out;
  }, [
    items,
    mergeDuplicates,
    antiSpoiler,
    blockedWords,
    blockTop,
    blockBottom,
    blockScroll,
    blockColor,
  ]);

  // Immediately inject user's freshly sent bullet without resetting existing bullets
  useEffect(() => {
    if (!injected || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const rect = canvas.getBoundingClientRect();
    if (!ctx || rect.width < 60) return;
    ctx.font = `600 ${fontSize}px "SF Pro Display", "PingFang SC", "Microsoft YaHei UI", sans-serif`;
    const d = injected.item;
    const tw = ctx.measureText(d.text).width;
    const isTop = d.mode === 5;
    const isBottom = d.mode === 4;
    stateRef.current.bullets.push({
      text: d.text,
      count: 1,
      color: d.color || "#FFFFFF",
      mode: d.mode,
      lane: 0,
      x: isTop || isBottom ? Math.max(16, (rect.width - tw) / 2) : rect.width + 10,
      y: isBottom ? rect.height - 110 : 62,
      width: tw,
      velocity: isTop || isBottom ? 0 : (112 + Math.min(tw, 360) * 0.14) * speed,
      remaining: isTop || isBottom ? 4.2 : 20,
      mine: true,
    });
  }, [injected, fontSize, speed]);

  // Reposition cursor when source danmaku or filter settings change
  useEffect(() => {
    stateRef.current.bullets = [];
    stateRef.current.cursor = 0;
    stateRef.current.lastTime = -99; // trigger clean binary seek on next frame
  }, [processedItems]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(rect.width * dpr));
      const h = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const loop = (now: number) => {
      const st = stateRef.current;
      const dt = Math.min(0.05, Math.max(0, (now - st.lastFrame) / 1000));
      st.lastFrame = now;

      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      ctx.clearRect(0, 0, width, height);

      const video = videoRef.current;
      if (!enabled || !video || width < 60 || height < 60) {
        rafId = requestAnimationFrame(loop);
        return;
      }

      const t = video.currentTime;
      const playing = !video.paused && !video.ended;
      const rate = video.playbackRate || 1;

      if (Math.abs(t - st.lastTime) > 1.2) {
        st.bullets = [];
        let lo = 0;
        let hi = processedItems.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (processedItems[mid].time < t) lo = mid + 1;
          else hi = mid;
        }
        st.cursor = lo;
      }
      st.lastTime = t;

      const lineHeight = Math.round(fontSize * 1.44);
      const topPadding = 54;
      const clampedArea = Math.max(0.25, Math.min(1, areaRatio || 0.75));
      const usableHeight = Math.max(
        lineHeight * 2,
        height * clampedArea - topPadding,
      );
      const maxLanes = Math.max(2, Math.floor(usableHeight / lineHeight));

      ctx.font = `600 ${fontSize}px "SF Pro Display", "PingFang SC", "Microsoft YaHei UI", sans-serif`;
      ctx.textBaseline = "top";

      if (playing) {
        let emitted = 0;
        while (
          st.cursor < processedItems.length &&
          processedItems[st.cursor].time <= t &&
          emitted < 10
        ) {
          const d = processedItems[st.cursor++];
          if (t - d.time > 1.0) continue;
          const badgeExtra = d.count > 1 ? ctx.measureText(` ×${d.count}`).width + 18 : 0;
          const tw = ctx.measureText(d.text).width + badgeExtra;
          const isTop = d.mode === 5;
          const isBottom = d.mode === 4;

          if (isTop || isBottom) {
            const maxStaticLanes = Math.min(4, maxLanes);
            let chosenLane = -1;
            for (let lane = 0; lane < maxStaticLanes; lane++) {
              const taken = st.bullets.some(
                (b) => b.mode === d.mode && b.lane === lane,
              );
              if (!taken) {
                chosenLane = lane;
                break;
              }
            }
            if (chosenLane !== -1) {
              const y = isTop
                ? topPadding + chosenLane * lineHeight
                : height - 96 - chosenLane * lineHeight;
              st.bullets.push({
                text: d.text,
                count: d.count,
                color: d.color || "#FFFFFF",
                mode: d.mode,
                lane: chosenLane,
                x: Math.max(16, (width - tw) / 2),
                y,
                width: tw,
                velocity: 0,
                remaining: 3.8,
              });
            }
          } else {
            const newVel = (108 + Math.min(tw, 360) * 0.14) * speed;
            const spawnX = width + 14;
            let chosenLane = -1;
            for (let lane = 0; lane < maxLanes; lane++) {
              const occupied = st.bullets.some((b) => {
                if (b.mode === 4 || b.mode === 5 || b.lane !== lane) return false;
                // 1. Existing bullet hasn't cleared right edge with breathing room
                if (b.x + b.width + 38 > spawnX) return true;
                // 2. Zero mid-screen catch-up check: ensure new faster bullet won't overtake b before b exits left
                if (newVel > b.velocity) {
                  const timeToExit = Math.max(0, (b.x + b.width) / b.velocity);
                  const newLeftAtExit = spawnX - newVel * timeToExit;
                  if (newLeftAtExit < 36) return true;
                }
                return false;
              });
              if (!occupied) {
                chosenLane = lane;
                break;
              }
            }
            if (chosenLane !== -1) {
              st.bullets.push({
                text: d.text,
                count: d.count,
                color: d.color || "#FFFFFF",
                mode: 1,
                lane: chosenLane,
                x: spawnX,
                y: topPadding + chosenLane * lineHeight,
                width: tw,
                velocity: newVel,
                remaining: 25,
              });
            }
          }
          emitted++;
        }
      }

      ctx.save();
      ctx.globalAlpha = opacity;
      ctx.lineJoin = "round";
      ctx.lineWidth = 2.6;
      ctx.strokeStyle = "rgba(0, 0, 0, 0.72)";
      ctx.shadowColor = "rgba(0, 0, 0, 0.75)";
      ctx.shadowBlur = 3;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 1;

      const nextBullets: ActiveBullet[] = [];
      for (const b of st.bullets) {
        const isFrozen = hoveredTextRef.current === b.text;
        if (playing && !isFrozen) {
          if (b.mode === 4 || b.mode === 5) {
            b.remaining -= dt;
          } else {
            b.x -= b.velocity * dt * rate;
          }
        }
        const alive =
          b.mode === 4 || b.mode === 5
            ? b.remaining > 0
            : b.x + b.width > -32;
        if (!alive) continue;

        if (isFrozen) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(0, 174, 236, 0.28)";
          ctx.strokeStyle = "rgba(124, 219, 255, 0.85)";
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.roundRect(b.x - 8, b.y - 4, b.width + 16, fontSize + 8, 999);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        if (b.count > 1) {
          // Draw crisp translucent pill bubble for merged high-energy bullets
          const pillH = fontSize + 8;
          const pillY = b.y - 4;
          const pillX = b.x - 10;
          const pillW = b.width + 16;
          const r = pillH / 2;
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(18, 20, 28, 0.56)";
          ctx.beginPath();
          ctx.roundRect(pillX, pillY, pillW, pillH, r);
          ctx.fill();
          ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();

          ctx.strokeText(b.text, b.x, b.y);
          ctx.fillStyle = b.color;
          ctx.fillText(b.text, b.x, b.y);
          const textW = ctx.measureText(b.text).width;
          ctx.fillStyle = "#6AD4FF";
          ctx.fillText(` ×${b.count}`, b.x + textW + 4, b.y);
        } else {
          ctx.strokeText(b.text, b.x, b.y);
          ctx.fillStyle = b.color;
          ctx.fillText(b.text, b.x, b.y);
        }

        if (b.mine) {
          ctx.save();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = "rgba(242, 93, 142, 0.9)";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(b.x - 7, b.y - 3, b.width + 14, fontSize + 6, 8);
          ctx.stroke();
          ctx.restore();
        }
        nextBullets.push(b);
      }
      st.bullets = nextBullets;
      ctx.restore();

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [videoRef, processedItems, enabled, opacity, fontSize, speed]);

  // Track mouse hover over active bullets without blocking clicks on the underlying video!
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent || !enabled || (!onCopyBullet && !onBlockBullet)) {
      setHoveredBullet(null);
      hoveredTextRef.current = null;
      return;
    }
    const onMove = (e: MouseEvent) => {
      if (hoverMenuLockRef.current) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = stateRef.current.bullets.find(
        (b) =>
          mx >= b.x - 6 &&
          mx <= b.x + b.width + 8 &&
          my >= b.y - 6 &&
          my <= b.y + fontSize + 6,
      );
      if (hit) {
        hoveredTextRef.current = hit.text;
        setHoveredBullet({
          text: hit.text,
          x: Math.max(84, Math.min(rect.width - 84, hit.x + hit.width / 2)),
          y: Math.max(44, hit.y - 6),
        });
      } else if (hoveredTextRef.current) {
        hoveredTextRef.current = null;
        setHoveredBullet(null);
      }
    };
    const onLeave = () => {
      if (hoverMenuLockRef.current) return;
      hoveredTextRef.current = null;
      setHoveredBullet(null);
    };
    parent.addEventListener("mousemove", onMove, { passive: true });
    parent.addEventListener("mouseleave", onLeave);
    return () => {
      parent.removeEventListener("mousemove", onMove);
      parent.removeEventListener("mouseleave", onLeave);
    };
  }, [enabled, fontSize, onCopyBullet, onBlockBullet]);

  return (
    <>
      <canvas
        ref={canvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-10"
      />
      {hoveredBullet && (
        <div
          onMouseEnter={() => {
            hoverMenuLockRef.current = true;
          }}
          onMouseLeave={() => {
            hoverMenuLockRef.current = false;
            hoveredTextRef.current = null;
            setHoveredBullet(null);
          }}
          onClick={(e) => e.stopPropagation()}
          className="lg-cinema absolute z-30 -translate-x-1/2 -translate-y-full px-2 py-1 rounded-full flex items-center gap-1.5 text-[11px] text-white"
          style={{ left: hoveredBullet.x, top: hoveredBullet.y }}
        >
          {onCopyBullet && (
            <button
              type="button"
              onClick={() => {
                onCopyBullet(hoveredBullet.text);
                hoverMenuLockRef.current = false;
                hoveredTextRef.current = null;
                setHoveredBullet(null);
              }}
              className="px-2 py-0.5 rounded-full hover:bg-white/20 pressable whitespace-nowrap"
            >
              复制
            </button>
          )}
          {onBlockBullet && (
            <button
              type="button"
              onClick={() => {
                onBlockBullet(hoveredBullet.text);
                hoverMenuLockRef.current = false;
                hoveredTextRef.current = null;
                setHoveredBullet(null);
              }}
              className="px-2 py-0.5 rounded-full hover:bg-rose-500/45 text-rose-200 pressable whitespace-nowrap"
            >
              屏蔽此词
            </button>
          )}
        </div>
      )}
    </>
  );
}
