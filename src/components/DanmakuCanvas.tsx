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
  id: number;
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
  sprite: HTMLCanvasElement;
  spriteW: number;
  spriteH: number;
  padX: number;
  padY: number;
}

const FONT_FAMILY =
  '"SF Pro Display", "PingFang SC", "Microsoft YaHei UI", "Segoe UI", sans-serif';
const MAX_ACTIVE_BULLETS = 160;

function normalizeForMerge(text: string): string {
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[\s!！?？。,.，~～·…]+/g, "");
  if (/^(哈)+$/.test(clean) && clean.length >= 2) return "哈哈";
  if (/^23+$/.test(clean) && clean.length >= 3) return "233";
  if (/^6+$/.test(clean) && clean.length >= 2) return "666";
  if (/^[wW]+$/.test(clean) && clean.length >= 2) return "www";
  return clean;
}

/**
 * Pre-rasterize a single bullet (text + crisp dark stroke + optional ×N pill / mine highlight)
 * into an offscreen Canvas sprite ONCE on spawn.
 * The main 165Hz+ animation loop then only calls GPU-accelerated `ctx.drawImage`,
 * eliminating per-frame `strokeText`, `shadowBlur`, `measureText`, and layout reflows!
 */
function rasterizeBulletSprite(
  measureCtx: CanvasRenderingContext2D,
  text: string,
  count: number,
  color: string,
  fontSize: number,
  dpr: number,
  mine?: boolean,
): {
  sprite: HTMLCanvasElement;
  textWidth: number;
  spriteW: number;
  spriteH: number;
  padX: number;
  padY: number;
} {
  const font = `600 ${fontSize}px ${FONT_FAMILY}`;
  measureCtx.font = font;
  const baseTextW = Math.ceil(measureCtx.measureText(text).width);
  const badgeText = count > 1 ? ` ×${count}` : "";
  const badgeW = badgeText
    ? Math.ceil(measureCtx.measureText(badgeText).width) + 6
    : 0;
  const contentW = baseTextW + badgeW;

  const padX = count > 1 ? 14 : mine ? 11 : 6;
  const padY = count > 1 ? 7 : mine ? 6 : 5;
  const spriteW = Math.ceil(contentW + padX * 2);
  const spriteH = Math.ceil(fontSize * 1.24 + padY * 2);

  const sprite = document.createElement("canvas");
  sprite.width = Math.max(1, Math.ceil(spriteW * dpr));
  sprite.height = Math.max(1, Math.ceil(spriteH * dpr));

  const sctx = sprite.getContext("2d");
  if (sctx) {
    sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    sctx.font = font;
    sctx.textBaseline = "top";
    sctx.lineJoin = "round";
    sctx.miterLimit = 2;

    if (count > 1) {
      const pillH = fontSize + 8;
      const pillY = Math.max(1, padY - 3);
      sctx.fillStyle = "rgba(18, 20, 28, 0.62)";
      sctx.beginPath();
      sctx.roundRect(2, pillY, spriteW - 4, pillH, pillH / 2);
      sctx.fill();
      sctx.strokeStyle = "rgba(255, 255, 255, 0.26)";
      sctx.lineWidth = 1;
      sctx.stroke();
    }

    // Crisp outline stroke (rendered once, zero per-frame shadowBlur penalty!)
    sctx.lineWidth = Math.max(2.4, fontSize * 0.13);
    sctx.strokeStyle = "rgba(0, 0, 0, 0.82)";
    sctx.strokeText(text, padX, padY);
    sctx.fillStyle = color || "#FFFFFF";
    sctx.fillText(text, padX, padY);

    if (badgeText) {
      sctx.strokeText(badgeText, padX + baseTextW + 2, padY);
      sctx.fillStyle = "#6AD4FF";
      sctx.fillText(badgeText, padX + baseTextW + 2, padY);
    }

    if (mine) {
      sctx.strokeStyle = "rgba(242, 93, 142, 0.92)";
      sctx.lineWidth = 1.6;
      sctx.beginPath();
      sctx.roundRect(2, Math.max(1, padY - 3), spriteW - 4, fontSize + 6, 8);
      sctx.stroke();
    }
  }

  return {
    sprite,
    textWidth: contentW,
    spriteW,
    spriteH,
    padX,
    padY,
  };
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
  const sizeRef = useRef({ width: 0, height: 0, dpr: 1 });
  const [hoveredBullet, setHoveredBullet] = useState<{
    id: number;
    text: string;
    x: number;
    y: number;
  } | null>(null);
  const hoveredIdRef = useRef<number | null>(null);
  const bulletSeqRef = useRef(1);
  const hoverMenuLockRef = useRef(false);
  const maskIndexRef = useRef<DanmakuMaskIndex | null>(null);
  const maskSegCacheRef = useRef<Map<number, DanmakuMaskFrame[]>>(new Map());
  const maskLoadingSegsRef = useRef<Set<number>>(new Set());
  const lastMaskSvgRef = useRef<string>("");

  // Keep live render config in refs so opacity/speed/area sliders never restart the rAF loop!
  const configRef = useRef({
    enabled,
    opacity,
    fontSize,
    speed,
    areaRatio,
  });
  configRef.current = {
    enabled,
    opacity,
    fontSize,
    speed,
    areaRatio,
  };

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

  // Sync official WebMask silhouette to CSS mask-image at ~8fps (zero React re-renders)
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
    const recentByKey = new Map<string, number>();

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

  const itemsRef = useRef<ProcessedDanmaku[]>(processedItems);
  itemsRef.current = processedItems;

  // Immediately inject user's freshly sent bullet onto an unoccupied lane
  useEffect(() => {
    if (!injected || !canvasRef.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const { width, height, dpr } = sizeRef.current;
    if (!ctx || width < 60) return;
    const d = injected.item;
    const fs = configRef.current.fontSize;
    const lineHeight = Math.round(fs * 1.44);
    const topPadding = 52;
    const clampedArea = Math.max(0.25, Math.min(1, configRef.current.areaRatio || 0.75));
    const usableHeight = Math.max(lineHeight * 2, height * clampedArea - topPadding);
    const maxLanes = Math.max(2, Math.floor(usableHeight / lineHeight));
    const ras = rasterizeBulletSprite(
      ctx,
      d.text,
      1,
      d.color || "#FFFFFF",
      fs,
      dpr,
      true,
    );
    const isTop = d.mode === 5;
    const isBottom = d.mode === 4;
    const bullets = stateRef.current.bullets;
    let lane = 0;
    if (isTop || isBottom) {
      const used = new Set(bullets.filter((b) => b.mode === d.mode).map((b) => b.lane));
      for (let i = 0; i < Math.min(4, maxLanes); i++) {
        if (!used.has(i)) {
          lane = i;
          break;
        }
      }
    } else {
      for (let i = 0; i < maxLanes; i++) {
        const blocked = bullets.some(
          (b) => b.mode !== 4 && b.mode !== 5 && b.lane === i && b.x + b.width + 36 > width,
        );
        if (!blocked) {
          lane = i;
          break;
        }
      }
    }
    const bottomBase = Math.min(
      height - 96,
      Math.max(topPadding + lineHeight, Math.round(height * clampedArea) - 36),
    );
    const y = isBottom
      ? Math.max(topPadding, bottomBase - lane * lineHeight)
      : topPadding + lane * lineHeight;
    bullets.push({
      id: bulletSeqRef.current++,
      text: d.text,
      count: 1,
      color: d.color || "#FFFFFF",
      mode: d.mode,
      lane,
      x: isTop || isBottom ? Math.max(16, (width - ras.textWidth) / 2) : width + 10,
      y,
      width: ras.textWidth,
      velocity:
        isTop || isBottom
          ? 0
          : (116 + Math.min(ras.textWidth, 360) * 0.14) * configRef.current.speed,
      remaining: isTop || isBottom ? 4.2 : 20,
      mine: true,
      sprite: ras.sprite,
      spriteW: ras.spriteW,
      spriteH: ras.spriteH,
      padX: ras.padX,
      padY: ras.padY,
    });
  }, [injected]);

  // Reposition cursor when source danmaku, filter settings, or fontSize change
  useEffect(() => {
    stateRef.current.bullets = [];
    stateRef.current.cursor = 0;
    stateRef.current.lastTime = -99;
  }, [processedItems, fontSize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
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
      sizeRef.current = { width: rect.width, height: rect.height, dpr };
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const loop = (now: number) => {
      const st = stateRef.current;
      const dt = Math.min(0.05, Math.max(0, (now - st.lastFrame) / 1000));
      st.lastFrame = now;

      const { width, height, dpr } = sizeRef.current;
      const cfg = configRef.current;
      const list = itemsRef.current;
      const video = videoRef.current;

      if (!cfg.enabled || !video || width < 60 || height < 60) {
        if (st.bullets.length > 0) {
          st.bullets = [];
        }
        ctx.clearRect(0, 0, width, height);
        rafId = requestAnimationFrame(loop);
        return;
      }

      const t = video.currentTime;
      const playing = !video.paused && !video.ended;
      const rate = video.playbackRate || 1;

      if (Math.abs(t - st.lastTime) > 1.2) {
        st.bullets = [];
        let lo = 0;
        let hi = list.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (list[mid].time < t) lo = mid + 1;
          else hi = mid;
        }
        st.cursor = lo;
      }
      st.lastTime = t;

      const fs = cfg.fontSize;
      const lineHeight = Math.round(fs * 1.44);
      const topPadding = 52;
      const clampedArea = Math.max(0.25, Math.min(1, cfg.areaRatio || 0.75));
      const usableHeight = Math.max(
        lineHeight * 2,
        height * clampedArea - topPadding,
      );
      const maxLanes = Math.max(2, Math.floor(usableHeight / lineHeight));

      // Spawn new bullets when playing (O(1) lane tail lookup via small per-frame table)
      if (playing && st.cursor < list.length && st.bullets.length < MAX_ACTIVE_BULLETS) {
        const scrollLaneTail: (ActiveBullet | undefined)[] = new Array(maxLanes);
        const topOccupied = new Uint8Array(4);
        const botOccupied = new Uint8Array(4);

        for (let i = 0; i < st.bullets.length; i++) {
          const b = st.bullets[i];
          if (b.mode === 5) {
            if (b.lane < 4) topOccupied[b.lane] = 1;
          } else if (b.mode === 4) {
            if (b.lane < 4) botOccupied[b.lane] = 1;
          } else if (b.lane < maxLanes) {
            const cur = scrollLaneTail[b.lane];
            if (!cur || b.x + b.width > cur.x + cur.width) {
              scrollLaneTail[b.lane] = b;
            }
          }
        }

        let emitted = 0;
        while (
          st.cursor < list.length &&
          list[st.cursor].time <= t &&
          emitted < 8 &&
          st.bullets.length < MAX_ACTIVE_BULLETS
        ) {
          const d = list[st.cursor++];
          if (t - d.time > 1.0) continue;
          const isTop = d.mode === 5;
          const isBottom = d.mode === 4;

          if (isTop || isBottom) {
            const maxStaticLanes = Math.min(4, maxLanes);
            const occ = isTop ? topOccupied : botOccupied;
            let chosenLane = -1;
            for (let lane = 0; lane < maxStaticLanes; lane++) {
              if (!occ[lane]) {
                chosenLane = lane;
                break;
              }
            }
            if (chosenLane !== -1) {
              occ[chosenLane] = 1;
              const ras = rasterizeBulletSprite(
                ctx,
                d.text,
                d.count,
                d.color || "#FFFFFF",
                fs,
                dpr,
              );
              const bottomBase = Math.min(
                height - 96,
                Math.max(topPadding + lineHeight, Math.round(height * clampedArea) - 36),
              );
              const y = isTop
                ? topPadding + chosenLane * lineHeight
                : Math.max(topPadding, bottomBase - chosenLane * lineHeight);
              st.bullets.push({
                id: bulletSeqRef.current++,
                text: d.text,
                count: d.count,
                color: d.color || "#FFFFFF",
                mode: d.mode,
                lane: chosenLane,
                x: Math.max(16, (width - ras.textWidth) / 2),
                y,
                width: ras.textWidth,
                velocity: 0,
                remaining: 3.8,
                sprite: ras.sprite,
                spriteW: ras.spriteW,
                spriteH: ras.spriteH,
                padX: ras.padX,
                padY: ras.padY,
              });
              emitted++;
            }
          } else {
            // Fast width estimate before rasterizing so skipped lanes cost zero canvas allocations
            const estW = d.text.length * fs * 0.92 + (d.count > 1 ? 42 : 0);
            const spawnX = width + 14;
            const estVel = (112 + Math.min(estW, 360) * 0.14) * cfg.speed;

            let chosenLane = -1;
            for (let lane = 0; lane < maxLanes; lane++) {
              const tail = scrollLaneTail[lane];
              if (!tail) {
                chosenLane = lane;
                break;
              }
              if (tail.x + tail.width + 38 > spawnX) continue;
              if (estVel > tail.velocity && tail.velocity > 0) {
                const timeToExit = Math.max(0, (tail.x + tail.width) / tail.velocity);
                const newLeftAtExit = spawnX - estVel * timeToExit;
                if (newLeftAtExit < 36) continue;
              }
              chosenLane = lane;
              break;
            }

            if (chosenLane !== -1) {
              const ras = rasterizeBulletSprite(
                ctx,
                d.text,
                d.count,
                d.color || "#FFFFFF",
                fs,
                dpr,
              );
              const newVel = (112 + Math.min(ras.textWidth, 360) * 0.14) * cfg.speed;
              const bullet: ActiveBullet = {
                id: bulletSeqRef.current++,
                text: d.text,
                count: d.count,
                color: d.color || "#FFFFFF",
                mode: 1,
                lane: chosenLane,
                x: spawnX,
                y: topPadding + chosenLane * lineHeight,
                width: ras.textWidth,
                velocity: newVel,
                remaining: 25,
                sprite: ras.sprite,
                spriteW: ras.spriteW,
                spriteH: ras.spriteH,
                padX: ras.padX,
                padY: ras.padY,
              };
              st.bullets.push(bullet);
              scrollLaneTail[chosenLane] = bullet;
              emitted++;
            }
          }
        }
      }

      // Ultra-fast GPU drawImage pass (zero strokeText / shadowBlur / measureText per frame!)
      ctx.clearRect(0, 0, width, height);
      if (st.bullets.length > 0) {
        ctx.globalAlpha = cfg.opacity;
        const frozenId = hoveredIdRef.current;
        const speedFactor = dt * rate;
        let writeIdx = 0;

        for (let i = 0; i < st.bullets.length; i++) {
          const b = st.bullets[i];
          const isFrozen = frozenId !== null && frozenId === b.id;
          if (playing && !isFrozen) {
            if (b.mode === 4 || b.mode === 5) {
              b.remaining -= dt;
            } else {
              b.x -= b.velocity * speedFactor;
            }
          }
          const alive =
            b.mode === 4 || b.mode === 5
              ? b.remaining > 0
              : b.x + b.width > -36;
          if (!alive) continue;

          st.bullets[writeIdx++] = b;

          if (isFrozen) {
            ctx.save();
            ctx.fillStyle = "rgba(0, 174, 236, 0.30)";
            ctx.strokeStyle = "rgba(124, 219, 255, 0.88)";
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.roundRect(b.x - 8, b.y - 4, b.width + 16, fs + 8, 999);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
          }

          // Sub-pixel free blitting for razor-sharp text at 165Hz+
          ctx.drawImage(
            b.sprite,
            Math.round(b.x - b.padX),
            Math.round(b.y - b.padY),
            b.spriteW,
            b.spriteH,
          );
        }
        st.bullets.length = writeIdx;
        ctx.globalAlpha = 1;
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [videoRef]);

  // Track mouse hover over active bullets without blocking clicks on the underlying video
  useEffect(() => {
    const canvas = canvasRef.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent || !enabled || (!onCopyBullet && !onBlockBullet)) {
      hoverMenuLockRef.current = false;
      setHoveredBullet(null);
      hoveredIdRef.current = null;
      return;
    }
    let lastHitCheck = 0;
    const onMove = (e: MouseEvent) => {
      if (hoverMenuLockRef.current) return;
      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl?.closest(
          "button, input, textarea, select, .lg-cinema, .lg-cinema-drawer, .lg-popover",
        )
      ) {
        if (hoveredIdRef.current !== null) {
          hoveredIdRef.current = null;
          setHoveredBullet(null);
        }
        return;
      }
      const now = performance.now();
      if (now - lastHitCheck < 45) return;
      lastHitCheck = now;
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
        hoveredIdRef.current = hit.id;
        setHoveredBullet({
          id: hit.id,
          text: hit.text,
          x: Math.max(84, Math.min(rect.width - 84, hit.x + hit.width / 2)),
          y: Math.max(44, hit.y - 6),
        });
      } else if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null;
        setHoveredBullet(null);
      }
    };
    const onLeave = () => {
      if (hoverMenuLockRef.current) return;
      hoveredIdRef.current = null;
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
            hoveredIdRef.current = null;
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
                hoveredIdRef.current = null;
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
                hoveredIdRef.current = null;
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
