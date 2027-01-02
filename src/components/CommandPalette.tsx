import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Search,
  Sparkles,
  Music2,
  LayoutGrid,
  Sun,
  Moon,
  Focus,
  SlidersHorizontal,
  Trash2,
  Compass,
  Flame,
  Trophy,
  Tv,
  Radio,
  Library,
  Rss,
  CornerDownLeft,
  Utensils,
} from "lucide-react";
import type { NavTab } from "./TopGlassDock";

export interface CommandItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  theme: "light" | "dark";
  zenMode: boolean;
  ambientGlow: boolean;
  onClose: () => void;
  onSearch: (kw: string) => void;
  onNavigate: (tab: NavTab) => void;
  onMealBlindBox: () => void;
  onOpenMusicRoom: () => void;
  onOpenMultiScreen: () => void;
  onToggleTheme: () => void;
  onToggleZen: () => void;
  onToggleAmbient: () => void;
  onClearCache: () => void;
  onOpenSettings: () => void;
}

export function CommandPalette({
  open,
  theme,
  zenMode,
  ambientGlow,
  onClose,
  onSearch,
  onNavigate,
  onMealBlindBox,
  onOpenMusicRoom,
  onOpenMultiScreen,
  onToggleTheme,
  onToggleZen,
  onToggleAmbient,
  onClearCache,
  onOpenSettings,
}: CommandPaletteProps) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (open) {
      setQ("");
      setSel(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onWinKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onWinKey, true);
    return () => window.removeEventListener("keydown", onWinKey, true);
  }, [open, onClose]);

  const commands = useMemo<CommandItem[]>(
    () => [
      {
        id: "meal",
        label: "下饭盲盒 · 帮我随机挑一个 10–25 分钟好视频",
        hint: "一键开看",
        group: "特色场景",
        icon: <Utensils size={15} />,
        run: onMealBlindBox,
      },
      {
        id: "music",
        label: "打开液态玻璃音乐房",
        hint: "听歌 / 助眠 / 歌单",
        group: "特色场景",
        icon: <Music2 size={15} />,
        run: onOpenMusicRoom,
      },
      {
        id: "multi",
        label: "打开直播多屏同看（2–4 屏）",
        hint: "赛事 / 联动",
        group: "特色场景",
        icon: <LayoutGrid size={15} />,
        run: onOpenMultiScreen,
      },
      {
        id: "nav-rec",
        label: "前往首页推荐",
        group: "快速跳转",
        icon: <Compass size={15} />,
        run: () => onNavigate("recommend"),
      },
      {
        id: "nav-dyn",
        label: "前往关注动态",
        group: "快速跳转",
        icon: <Rss size={15} />,
        run: () => onNavigate("dynamic"),
      },
      {
        id: "nav-hot",
        label: "前往热门 / 每周必看 / 入站必刷",
        group: "快速跳转",
        icon: <Flame size={15} />,
        run: () => onNavigate("hot"),
      },
      {
        id: "nav-rank",
        label: "前往全站排行榜",
        group: "快速跳转",
        icon: <Trophy size={15} />,
        run: () => onNavigate("ranking"),
      },
      {
        id: "nav-bg",
        label: "前往番剧时间表 & 索引",
        group: "快速跳转",
        icon: <Tv size={15} />,
        run: () => onNavigate("bangumi"),
      },
      {
        id: "nav-live",
        label: "前往直播中心",
        group: "快速跳转",
        icon: <Radio size={15} />,
        run: () => onNavigate("live"),
      },
      {
        id: "nav-lib",
        label: "前往片库（历史 / 稍后再看 / 收藏夹 / 书签）",
        group: "快速跳转",
        icon: <Library size={15} />,
        run: () => onNavigate("library"),
      },
      {
        id: "theme",
        label: theme === "light" ? "切换到电影暗色模式" : "切换到通透浅色模式",
        group: "外观与系统",
        icon: theme === "light" ? <Moon size={15} /> : <Sun size={15} />,
        run: onToggleTheme,
      },
      {
        id: "ambient",
        label: ambientGlow ? "关闭播放页流光溢彩" : "开启播放页流光溢彩",
        group: "外观与系统",
        icon: <Sparkles size={15} />,
        run: onToggleAmbient,
      },
      {
        id: "zen",
        label: zenMode ? "退出专注模式" : "开启专注模式（Zen Mode）",
        group: "外观与系统",
        icon: <Focus size={15} />,
        run: onToggleZen,
      },
      {
        id: "cache",
        label: "清理本地 Rust 封面图片缓存",
        group: "外观与系统",
        icon: <Trash2 size={15} />,
        run: onClearCache,
      },
      {
        id: "settings",
        label: "打开偏好设置与一键换装主题",
        group: "外观与系统",
        icon: <SlidersHorizontal size={15} />,
        run: onOpenSettings,
      },
    ],
    [
      theme,
      zenMode,
      ambientGlow,
      onMealBlindBox,
      onOpenMusicRoom,
      onOpenMultiScreen,
      onNavigate,
      onToggleTheme,
      onToggleAmbient,
      onToggleZen,
      onClearCache,
      onOpenSettings,
    ],
  );

  const filtered = useMemo(() => {
    const clean = q.trim().toLowerCase();
    if (!clean) return commands;
    const matched = commands.filter(
      (c) =>
        c.label.toLowerCase().includes(clean) ||
        (c.hint || "").toLowerCase().includes(clean) ||
        c.group.toLowerCase().includes(clean),
    );
    const searchEntry: CommandItem = {
      id: "__direct_search__",
      label: `直接搜索 / 解析「${q.trim()}」`,
      hint: "回车直达",
      group: "搜索",
      icon: <Search size={14.5} />,
      run: () => onSearch(q.trim()),
    };
    return [searchEntry, ...matched];
  }, [commands, q, onSearch]);

  useEffect(() => {
    setSel(0);
  }, [q]);

  useEffect(() => {
    itemRefs.current[sel]?.scrollIntoView({ block: "nearest" });
  }, [sel]);

  const execute = (item?: CommandItem) => {
    onClose();
    if (item) {
      item.run();
    } else if (q.trim()) {
      onSearch(q.trim());
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-bilikino-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-[9992] flex items-start justify-center pt-[13vh] px-4"
          style={{
            background: "rgba(0, 0, 0, 0.34)",
            backdropFilter: "blur(6px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal w-full max-w-[560px] rounded-[28px] overflow-hidden"
          >
            <div
              className="h-13 px-4 flex items-center gap-3"
              style={{ borderBottom: "1px solid var(--divider)" }}
            >
              <Search size={17} style={{ color: "var(--brand)" }} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") onClose();
                  else if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setSel((i) =>
                      filtered.length > 0 ? (i + 1) % filtered.length : 0,
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setSel((i) =>
                      filtered.length > 0
                        ? (i - 1 + filtered.length) % filtered.length
                        : 0,
                    );
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    execute(filtered[sel]);
                  }
                }}
                placeholder="输入指令、跳转页面，或直接搜索 B站视频 / 粘贴 BV 号…"
                className="flex-1 bg-transparent outline-none text-[14px]"
                style={{ color: "var(--fg)" }}
              />
              <kbd
                className="px-2 py-0.5 rounded-md text-[10.5px] font-mono"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg-muted)",
                }}
              >
                ESC
              </kbd>
            </div>

            <div className="max-h-[54vh] overflow-y-auto kino-scroll p-2 space-y-1">
              {filtered.map((item, idx) => {
                const active = idx === sel;
                const isDirectSearch = item.id === "__direct_search__";
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    onMouseEnter={() => setSel(idx)}
                    onClick={() => execute(item)}
                    className={`w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-[13px] pressable ${
                      active ? "lg-lens" : ""
                    }`}
                    style={{
                      color: active ? "var(--lens-fg)" : "var(--fg)",
                    }}
                  >
                    <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                      <span className="opacity-80 shrink-0">
                        {item.icon}
                      </span>
                      <span className="truncate font-medium">{item.label}</span>
                    </span>
                    <span
                      className="relative z-10 text-[11px] shrink-0 flex items-center gap-1"
                      style={{
                        color: active
                          ? "var(--lens-fg)"
                          : "var(--fg-muted)",
                        opacity: active ? 0.78 : 1,
                      }}
                    >
                      {isDirectSearch ? (
                        <CornerDownLeft size={13} />
                      ) : (
                        item.hint || item.group
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
