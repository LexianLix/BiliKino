import { Search, Radio, Bookmark, Play, Focus } from "lucide-react";
import type { LocalHistoryItem, VideoCard } from "../lib/api";
import { formatDuration } from "../lib/format";

interface ZenHomeViewProps {
  continueItems: LocalHistoryItem[];
  onOpenSearch: () => void;
  onGoDynamic: () => void;
  onGoLibrary: () => void;
  onExitZen: () => void;
  onPlayVideo: (video: VideoCard) => void;
}

export function ZenHomeView({
  continueItems,
  onOpenSearch,
  onGoDynamic,
  onGoLibrary,
  onExitZen,
  onPlayVideo,
}: ZenHomeViewProps) {
  const resumable = continueItems.slice(0, 6);

  return (
    <div className="min-h-[78vh] flex flex-col items-center justify-center max-w-4xl mx-auto pb-16 space-y-10">
      {/* Serene Zen Spotlight Hero */}
      <div className="w-full max-w-xl text-center space-y-5">
        <div
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-[12px] font-medium"
          style={{
            background: "var(--accent-soft)",
            color: "var(--accent)",
          }}
        >
          <Focus size={13} />
          <span>专注放映模式 · 已屏蔽算法推荐流</span>
        </div>

        <h1 className="text-[28px] font-bold tracking-[-0.03em] leading-tight">
          直达你想看的视频与课程
        </h1>

        <button
          onClick={onOpenSearch}
          className="lg-island w-full h-13 px-5 rounded-full flex items-center justify-between text-left pressable"
          style={{ color: "var(--fg-secondary)" }}
        >
          <span className="relative z-10 flex items-center gap-3 text-[14px]">
            <Search size={17} style={{ color: "var(--accent)" }} />
            <span>搜索教程、纪录片、番剧或 UP 主…</span>
          </span>
          <kbd
            className="relative z-10 text-[11px] font-mono px-2.5 py-1 rounded-full"
            style={{
              background: "var(--surface-hover)",
              color: "var(--fg-muted)",
            }}
          >
            Ctrl + K
          </kbd>
        </button>

        <div className="flex items-center justify-center gap-2.5 flex-wrap">
          <button
            onClick={onGoDynamic}
            className="h-9 px-4 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 pressable"
            style={{
              background: "var(--surface)",
              boxShadow: "0 2px 12px rgba(15,23,42,0.06)",
            }}
          >
            <Radio size={14} style={{ color: "var(--accent)" }} />
            <span>关注动态</span>
          </button>
          <button
            onClick={onGoLibrary}
            className="h-9 px-4 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 pressable"
            style={{
              background: "var(--surface)",
              boxShadow: "0 2px 12px rgba(15,23,42,0.06)",
            }}
          >
            <Bookmark size={14} style={{ color: "var(--accent)" }} />
            <span>我的片库</span>
          </button>
          <button
            onClick={onExitZen}
            className="h-9 px-4 rounded-full text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
            style={{ color: "var(--fg-secondary)" }}
          >
            恢复推荐广场
          </button>
        </div>
      </div>

      {/* Continue Watching Shelf */}
      {resumable.length > 0 && (
        <section className="w-full space-y-3">
          <div className="flex items-baseline justify-between px-1">
            <h2 className="text-[14px] font-semibold tracking-[-0.015em]">
              继续上次观看
            </h2>
            <span
              className="text-[11.5px]"
              style={{ color: "var(--fg-muted)" }}
            >
              点击无缝续播
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            {resumable.map((h) => {
              const pct =
                h.duration > 0
                  ? Math.min(100, Math.max(4, (h.progress / h.duration) * 100))
                  : 15;
              return (
                <article
                  key={h.bvid}
                  onClick={() =>
                    onPlayVideo({
                      bvid: h.bvid,
                      aid: 0,
                      cid: h.cid,
                      title: h.title,
                      cover: h.cover,
                      owner_name: h.owner_name,
                      owner_mid: 0,
                      owner_face: "",
                      views: 0,
                      danmaku: 0,
                      duration: h.duration,
                      pubdate: h.updated_at,
                      badge: "",
                    })
                  }
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="cover-frame relative aspect-[16/10] rounded-[14px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {h.cover && (
                      <img
                        src={h.cover}
                        alt={h.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-11"
                      style={{
                        background:
                          "linear-gradient(to top, rgba(0,0,0,0.62), transparent)",
                      }}
                    />
                    <span className="absolute bottom-2 left-2.5 text-[10.5px] font-medium text-white/95 tabular flex items-center gap-1">
                      <Play size={10} fill="white" strokeWidth={0} />
                      {h.progress > 5
                        ? `看到 ${formatDuration(h.progress)}`
                        : "开始观看"}
                    </span>
                    <div className="absolute inset-x-0 bottom-0 h-[3px] bg-white/25">
                      <div
                        className="h-full"
                        style={{
                          width: `${pct}%`,
                          background: "var(--accent)",
                        }}
                      />
                    </div>
                  </div>
                  <h3 className="mt-2 text-[13px] font-semibold line-clamp-1 group-hover:text-[var(--accent)] transition-colors">
                    {h.title}
                  </h3>
                  <div
                    className="text-[11.5px] truncate mt-0.5"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    {h.owner_name}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
