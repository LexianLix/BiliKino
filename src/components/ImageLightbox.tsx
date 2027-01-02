import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  ChevronLeft,
  ChevronRight,
  Copy,
  Maximize2,
  Minimize2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { toast } from "sonner";
import { copyImageToClipboard } from "../lib/exportUtils";

interface ImageLightboxProps {
  images: string[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}

/**
 * Root-mounted (document.body Portal, z-[9999]) Image Lightbox.
 * - Never trapped inside scrolled/transformed ancestors or behind TopGlassDock.
 * - Auto-detects ultra-tall Bilibili infographics (height / width > 1.75) and opens
 *   them in full-width scrollable reading mode instead of shrinking to a thin strip.
 */
export function ImageLightbox({
  images,
  index,
  onChangeIndex,
  onClose,
}: ImageLightboxProps) {
  const safeIndex = Math.max(0, Math.min(images.length - 1, index));
  const currentSrc = images[safeIndex] || "";

  const [isLongMode, setIsLongMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number } | null>(
    null,
  );

  // Reset zoom & auto-mode when switching image
  useEffect(() => {
    setZoom(1);
    setNaturalSize(null);
    setIsLongMode(false);
  }, [currentSrc]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      } else if (e.key === "ArrowLeft" && images.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onChangeIndex((safeIndex - 1 + images.length) % images.length);
      } else if (e.key === "ArrowRight" && images.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        onChangeIndex((safeIndex + 1) % images.length);
      } else if (e.key === "+" || e.key === "=") {
        e.stopPropagation();
        setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)));
      } else if (e.key === "-") {
        e.stopPropagation();
        setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)));
      } else if (e.key === "0") {
        e.stopPropagation();
        setZoom(1);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [images.length, safeIndex, onChangeIndex, onClose]);

  if (!currentSrc) return null;

  const isTallImage =
    naturalSize !== null &&
    naturalSize.w > 0 &&
    naturalSize.h / naturalSize.w > 1.75;

  const content = (
    <div
      data-bilikino-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[9999] flex flex-col select-none"
      style={{
        background: "rgba(9, 11, 16, 0.88)",
        backdropFilter: "blur(18px)",
        WebkitBackdropFilter: "blur(18px)",
      }}
    >
      {/* Top Floating Control Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative z-20 flex items-center justify-between px-5 pt-4 pb-2 pointer-events-none"
      >
        <div className="pointer-events-auto lg-cinema h-9 px-3 rounded-full flex items-center gap-2 text-[12px] text-white/90">
          {images.length > 1 && (
            <span className="font-mono font-semibold">
              {safeIndex + 1} / {images.length}
            </span>
          )}
          {naturalSize && (
            <span className="font-mono text-[11px] text-white/65">
              {naturalSize.w}×{naturalSize.h}
              {isTallImage ? " · 长图" : ""}
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          <div className="lg-cinema h-9 px-1.5 rounded-full flex items-center gap-0.5 text-white text-[12px]">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}
              title="缩小 (-)"
              className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
            >
              <ZoomOut size={14.5} />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              title="重置缩放 (0)"
              className="px-2 h-7 rounded-full font-mono text-[11.5px] hover:bg-white/15 pressable"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}
              title="放大 (+)"
              className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-white/15 pressable"
            >
              <ZoomIn size={14.5} />
            </button>
            <div className="w-px h-4 bg-white/15 mx-0.5" />
            <button
              type="button"
              onClick={() => {
                setIsLongMode((m) => !m);
                setZoom(1);
              }}
              title={isLongMode ? "切换适应整屏" : "切换长图滚动阅读"}
              className="h-7 px-2.5 rounded-full text-[11.5px] flex items-center gap-1 hover:bg-white/15 pressable"
              style={{ color: isLongMode ? "#7cdbff" : "#ffffff" }}
            >
              {isLongMode ? <Minimize2 size={12.5} /> : <Maximize2 size={12.5} />}
              <span>{isLongMode ? "适应整屏" : "原宽滚动"}</span>
            </button>
            <div className="w-px h-4 bg-white/15 mx-0.5" />
            <button
              type="button"
              onClick={async () => {
                const ok = await copyImageToClipboard(currentSrc);
                if (ok) toast.success("已复制原图到剪贴板");
                else toast.error("复制图片失败");
              }}
              title="复制原图到剪贴板"
              className="h-7 px-2.5 rounded-full text-[11.5px] flex items-center gap-1 hover:bg-white/15 pressable"
            >
              <Copy size={12.5} />
              <span>复制</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            title="关闭 (Esc)"
            className="lg-cinema w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/20 pressable"
          >
            <X size={17} />
          </button>
        </div>
      </div>

      {/* Scrollable / Centered Image Stage (m-auto avoids left-clipping when zoomed wide!) */}
      <div
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="relative flex-1 w-full overflow-auto kino-scroll px-6 pb-8 pt-2 flex"
      >
        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((safeIndex - 1 + images.length) % images.length);
              }}
              className="lg-cinema fixed left-5 top-1/2 -translate-y-1/2 z-30 w-10.5 h-10.5 rounded-full flex items-center justify-center text-white hover:bg-white/20 pressable"
            >
              <ChevronLeft size={21} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChangeIndex((safeIndex + 1) % images.length);
              }}
              className="lg-cinema fixed right-5 top-1/2 -translate-y-1/2 z-30 w-10.5 h-10.5 rounded-full flex items-center justify-center text-white hover:bg-white/20 pressable"
            >
              <ChevronRight size={21} />
            </button>
          </>
        )}

        <img
          key={currentSrc}
          src={currentSrc}
          alt=""
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (isTallImage) {
              setIsLongMode((m) => !m);
              setZoom(1);
            } else {
              setZoom((z) => (z > 1.1 ? 1 : 1.75));
            }
          }}
          onLoad={(e) => {
            const img = e.currentTarget;
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            setNaturalSize({ w, h });
            if (w > 0 && h / w > 1.75) {
              setIsLongMode(true);
            }
          }}
          className={`rounded-xl shadow-2xl shrink-0 transition-[width] duration-150 ${
            isLongMode ? "mx-auto my-0" : "m-auto"
          }`}
          style={
            isLongMode
              ? {
                  width: `${Math.round(Math.min(820, window.innerWidth * 0.86) * zoom)}px`,
                  maxWidth: zoom > 1 ? "none" : "92vw",
                  height: "auto",
                  cursor: "default",
                }
              : Math.abs(zoom - 1) > 0.02
                ? {
                    width: `${Math.round(
                      Math.min(
                        naturalSize?.w || window.innerWidth * 0.75,
                        window.innerWidth * 0.82,
                      ) * zoom,
                    )}px`,
                    maxWidth: "none",
                    height: "auto",
                    cursor: zoom > 1 ? "zoom-out" : "zoom-in",
                  }
                : {
                    maxWidth: "88vw",
                    maxHeight: "84vh",
                    width: "auto",
                    height: "auto",
                    objectFit: "contain",
                    cursor: "zoom-in",
                  }
          }
        />
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
