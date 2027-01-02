import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Search,
  Sun,
  Moon,
  ChevronLeft,
  SlidersHorizontal,
  LogOut,
  User,
  Minus,
  Square,
  X,
  Coins,
  Focus,
  CornerDownLeft,
  Bell,
  Download,
  FolderOpen,
  MessageCircle,
  Heart,
  CheckCircle2,
  AlertCircle,
  Power,
  Flame,
  ListVideo,
  Command,
  UserPlus,
  ExternalLink,
  BellRing,
  Mail,
  HardDrive,
  Ghost,
  Undo2,
  RotateCw,
} from "lucide-react";
import { WhisperMessagesPanel } from "./WhisperMessagesPanel";
import { BiliKinoMark } from "./BiliKinoMark";
import {
  api,
  type DownloadProgressEvent,
  type HotSearchItem,
  type MessagesBundle,
  type PublicAccountInfo,
  type UserProfile,
} from "../lib/api";
import { formatRelativeTime } from "../lib/format";

export type NavTab =
  | "recommend"
  | "dynamic"
  | "hot"
  | "ranking"
  | "bangumi"
  | "live"
  | "library";

const appWindow = getCurrentWindow();
const RECENT_KEY = "bilikino_recent_searches";

const ALL_TABS: { id: NavTab; label: string }[] = [
  { id: "recommend", label: "推荐" },
  { id: "dynamic", label: "动态" },
  { id: "hot", label: "热门" },
  { id: "ranking", label: "排行" },
  { id: "bangumi", label: "番剧" },
  { id: "live", label: "直播" },
  { id: "library", label: "片库" },
];

const ZEN_TABS: { id: NavTab; label: string }[] = [
  { id: "recommend", label: "专注" },
  { id: "dynamic", label: "动态" },
  { id: "library", label: "片库" },
];

function loadRecent(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.slice(0, 8) : [];
  } catch {
    return [];
  }
}

function saveRecent(kw: string) {
  const clean = kw.trim();
  if (!clean) return;
  const next = [clean, ...loadRecent().filter((s) => s !== clean)].slice(0, 8);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

export interface VideoTabItem {
  id: string;
  bvid: string;
  title: string;
  cover: string;
  active: boolean;
}

interface TopGlassDockProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  inPlayer: boolean;
  contextLabel?: string;
  canGoBack: boolean;
  backTooltip?: string;
  onGoBack: () => void;
  videoTabs?: VideoTabItem[];
  closedTabsCount?: number;
  onSwitchVideoTab?: (id: string) => void;
  onCloseVideoTab?: (id: string) => void;
  onCloseAllVideoTabs?: () => void;
  onReopenClosedTab?: () => void;
  onPopoutVideoTab?: (id: string) => void;
  ghostMode?: boolean;
  onToggleGhostMode?: () => void;
  specialCareCount?: number;
  hasUpdate?: boolean;
  onOpenUpdate?: () => void;
  searchQuery: string;
  onSubmitSearch: (kw: string) => void;
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
  showRefresh?: boolean;
  refreshTooltip?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  theme: "dark" | "light";
  onToggleTheme: () => void;
  profile: UserProfile | null;
  accounts?: PublicAccountInfo[];
  onSwitchAccount?: (mid: number) => void;
  playQueueCount?: number;
  onOpenPlayQueue?: () => void;
  batchQueueCount?: number;
  onOpenBatchQueue?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenLogin: () => void;
  onLogout: () => void;
  onOpenSettings: () => void;
  onOpenSelfSpace?: (mid: number) => void;
  downloads: DownloadProgressEvent[];
  onClearDoneDownloads: () => void;
  messages: MessagesBundle | null;
  onRefreshMessages: () => void;
  onOpenBvid: (bvid: string) => void;
  minimizeToTray: boolean;
}

function formatBytes(n: number): string {
  if (!n || n <= 0) return "0 B";
  if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  if (n >= 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${n} B`;
}

/**
 * Pure Floating Liquid Glass Capsule Bar — ZERO full-width opaque header bar,
 * ZERO bottom gray border line, ZERO duplicated right-side navigation!
 */
export function TopGlassDock({
  activeTab: _activeTab,
  onSelectTab,
  zenMode,
  onToggleZenMode,
  inPlayer,
  contextLabel,
  canGoBack,
  backTooltip = "返回",
  onGoBack,
  videoTabs = [],
  closedTabsCount = 0,
  onSwitchVideoTab,
  onCloseVideoTab,
  onCloseAllVideoTabs,
  onReopenClosedTab,
  onPopoutVideoTab,
  ghostMode = false,
  onToggleGhostMode,
  specialCareCount = 0,
  hasUpdate = false,
  onOpenUpdate,
  searchQuery,
  onSubmitSearch,
  searchInputRef,
  showRefresh = false,
  refreshTooltip = "刷新当前页面 (F5)",
  onRefresh,
  refreshing = false,
  theme,
  onToggleTheme,
  profile,
  accounts = [],
  onSwitchAccount,
  playQueueCount = 0,
  onOpenPlayQueue,
  batchQueueCount = 0,
  onOpenBatchQueue,
  onOpenCommandPalette,
  onOpenLogin,
  onLogout,
  onOpenSettings,
  onOpenSelfSpace,
  downloads,
  onClearDoneDownloads,
  messages,
  onRefreshMessages,
  onOpenBvid,
  minimizeToTray,
}: TopGlassDockProps) {
  const [term, setTerm] = useState(searchQuery);
  const [searchFocused, setSearchFocused] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [recent, setRecent] = useState<string[]>(() => loadRecent());
  const [hotSearch, setHotSearch] = useState<HotSearchItem[]>([]);
  const [selIdx, setSelIdx] = useState(-1);
  const [openMenu, setOpenMenu] = useState<
    null | "account" | "messages" | "downloads"
  >(null);
  const [msgTab, setMsgTab] = useState<"reply" | "like" | "whisper">("reply");

  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  void _activeTab;
  void ALL_TABS;
  void ZEN_TABS;
  const unreadCount =
    (messages?.unread_reply || 0) +
    (messages?.unread_like || 0) +
    (messages?.unread_at || 0);
  const activeDownloads = downloads.filter((d) => d.status === "downloading");

  useEffect(() => {
    setTerm(searchQuery);
  }, [searchQuery]);

  useEffect(() => {
    if (searchFocused && hotSearch.length === 0) {
      api
        .getHotSearch()
        .then((list) => setHotSearch(list))
        .catch(() => {});
    }
  }, [searchFocused, hotSearch.length]);

  useEffect(() => {
    if (!searchFocused || !term.trim()) {
      setSuggestions([]);
      setSelIdx(-1);
      return;
    }
    let alive = true;
    const id = window.setTimeout(async () => {
      try {
        const list = await api.searchSuggest(term);
        if (alive) {
          setSuggestions(list);
          setSelIdx(-1);
        }
      } catch {
        // ignore
      }
    }, 120);
    return () => {
      alive = false;
      window.clearTimeout(id);
    };
  }, [searchFocused, term]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
      if (
        popoverRef.current &&
        !popoverRef.current.contains(e.target as Node)
      ) {
        setOpenMenu(null);
      }
    };
    window.addEventListener("mousedown", onDoc);
    return () => window.removeEventListener("mousedown", onDoc);
  }, []);

  const dropdownList = term.trim() ? suggestions : recent;

  const commitSearch = (kw: string) => {
    const clean = kw.trim();
    if (!clean) return;
    saveRecent(clean);
    setRecent(loadRecent());
    setTerm(clean);
    setSearchFocused(false);
    searchInputRef?.current?.blur();
    onSubmitSearch(clean);
  };

  return (
    <header className="fixed top-0 inset-x-0 z-30 pointer-events-none select-none">
      <div
        data-tauri-drag-region
        className="h-[66px] px-4 md:px-6 flex items-center justify-between gap-2.5 pointer-events-auto"
      >
        {/* LEFT FLOATING LIQUID GLASS CAPSULE: Brand / Back Orb + Multi-Tab Video Strip */}
        <div
          data-tauri-drag-region
          className="flex items-center justify-start gap-2 min-w-0 flex-1 overflow-hidden"
        >
          {canGoBack ? (
            <div className="flex items-center gap-2 min-w-0 shrink-0">
              <button
                onClick={onGoBack}
                title={backTooltip}
                className="lg-orb w-10 h-10 rounded-full flex items-center justify-center pressable shrink-0"
                style={{ color: "var(--fg)" }}
              >
                <ChevronLeft size={19} strokeWidth={2.1} className="relative z-10" />
              </button>
              {contextLabel && videoTabs.length <= 1 && (
                <div className="lg-capsule h-10 px-4 rounded-full flex items-center max-w-[260px] min-w-0">
                  <span className="relative z-10 text-[13px] font-semibold truncate">
                    {contextLabel}
                  </span>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => onSelectTab("recommend")}
              title="BiliKino · 哔哩映社"
              className="lg-capsule h-10 pl-2 pr-3.5 rounded-full flex items-center gap-2 pressable shrink-0"
            >
              <BiliKinoMark
                size={25}
                className="relative z-10 rounded-[7px] shrink-0"
              />
              <span className="relative z-10 text-[13.5px] font-bold tracking-[-0.02em]">
                BiliKino
              </span>
            </button>
          )}

          {/* Multi-Tab Floating Video Pill Strip */}
          {(videoTabs.length > 0 || closedTabsCount > 0) &&
            onSwitchVideoTab &&
            onCloseVideoTab && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 py-1">
                {videoTabs.map((vt) => (
                  <div
                    key={vt.id}
                    onClick={() => onSwitchVideoTab(vt.id)}
                    onAuxClick={(e) => {
                      if (e.button === 1) {
                        e.preventDefault();
                        onCloseVideoTab(vt.id);
                      }
                    }}
                    title={`${vt.title}（点击切换，中键关闭）`}
                    className={`h-9 pl-2 pr-1.5 rounded-full flex items-center gap-1.5 cursor-pointer shrink-0 max-w-[172px] transition-all ${
                      vt.active
                        ? "lg-lens"
                        : "lg-capsule opacity-85 hover:opacity-100"
                    }`}
                    style={{ color: vt.active ? "var(--lens-fg)" : "var(--fg)" }}
                  >
                    {vt.cover ? (
                      <img
                        src={vt.cover}
                        alt=""
                        className="relative z-10 w-5 h-5 rounded-full object-cover shrink-0"
                      />
                    ) : (
                      <span
                        className="relative z-10 w-2 h-2 rounded-full shrink-0"
                        style={{ background: "var(--fg)" }}
                      />
                    )}
                    <span className="relative z-10 text-[12px] font-medium truncate">
                      {vt.title}
                    </span>
                    {onPopoutVideoTab && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPopoutVideoTab(vt.id);
                        }}
                        title="拆出为独立液态玻璃小窗"
                        className="relative z-10 w-5 h-5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] shrink-0"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        <ExternalLink size={10.5} />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onCloseVideoTab(vt.id);
                      }}
                      title="关闭标签"
                      className="relative z-10 w-5 h-5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] shrink-0"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <X size={11} />
                    </button>
                  </div>
                ))}
                {closedTabsCount > 0 && onReopenClosedTab && (
                  <button
                    type="button"
                    onClick={onReopenClosedTab}
                    title="恢复最近关闭的标签页 (Ctrl+Shift+T)"
                    className="lg-orb w-8 h-8 rounded-full flex items-center justify-center shrink-0 pressable"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    <Undo2 size={13} className="relative z-10" />
                  </button>
                )}
                {videoTabs.length >= 2 && onCloseAllVideoTabs && (
                  <button
                    type="button"
                    onClick={onCloseAllVideoTabs}
                    title="关闭全部视频标签页"
                    className="lg-capsule h-8 px-2.5 rounded-full text-[11px] font-medium shrink-0 pressable"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <span className="relative z-10">清空</span>
                  </button>
                )}
              </div>
            )}
        </div>

        {/* CENTER FLOATING LIQUID GLASS SEARCH PILL */}
        {!inPlayer ? (
          <div ref={searchBoxRef} className="relative shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (selIdx >= 0 && dropdownList[selIdx]) {
                  commitSearch(dropdownList[selIdx]);
                } else {
                  commitSearch(term);
                }
              }}
              className="lg-capsule h-10 px-4 rounded-full flex items-center gap-2 transition-[width] duration-200 ease-out"
              style={{
                width: searchFocused ? "min(360px, 34vw)" : "min(270px, 24vw)",
              }}
            >
              <Search
                size={14.5}
                strokeWidth={2.05}
                className="relative z-10 shrink-0"
                style={{
                  color: searchFocused ? "var(--fg)" : "var(--fg-secondary)",
                }}
              />
              <input
                ref={searchInputRef}
                value={term}
                onFocus={() => {
                  setRecent(loadRecent());
                  setSearchFocused(true);
                }}
                onChange={(e) => setTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" && dropdownList.length > 0) {
                    e.preventDefault();
                    setSelIdx((i) => (i + 1) % dropdownList.length);
                  } else if (e.key === "ArrowUp" && dropdownList.length > 0) {
                    e.preventDefault();
                    setSelIdx((i) =>
                      i <= 0 ? dropdownList.length - 1 : i - 1,
                    );
                  } else if (e.key === "Escape") {
                    setSearchFocused(false);
                    searchInputRef?.current?.blur();
                  }
                }}
                placeholder="搜索视频 / UP 主 / 番剧 / BV 链接"
                className="relative z-10 flex-1 bg-transparent outline-none text-[13px] min-w-0 placeholder:text-[var(--fg-muted)]"
                style={{ color: "var(--fg)" }}
              />
              {term && (
                <button
                  type="button"
                  onClick={() => {
                    setTerm("");
                    searchInputRef?.current?.focus();
                  }}
                  className="relative z-10 w-5 h-5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] shrink-0"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <X size={12} />
                </button>
              )}
            </form>

            {/* Live Search Suggestions + Bilibili Real-Time Hot Search Top 10 Glass Dropdown */}
            {searchFocused &&
              (dropdownList.length > 0 || hotSearch.length > 0 || term.trim()) && (
                <div className="lg-popover absolute left-1/2 -translate-x-1/2 top-[calc(100%+10px)] w-[360px] rounded-[24px] p-3 z-50 space-y-1 max-h-96 overflow-y-auto kino-scroll">
                  {!term.trim() && recent.length > 0 && (
                    <div
                      className="flex items-center justify-between px-2.5 py-1 text-[11px] font-medium"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <span>最近搜索</span>
                      <button
                        type="button"
                        onClick={() => {
                          localStorage.removeItem(RECENT_KEY);
                          setRecent([]);
                        }}
                        className="hover:text-[var(--brand)]"
                      >
                        清空
                      </button>
                    </div>
                  )}
                  {dropdownList.map((item, idx) => {
                    const active = idx === selIdx;
                    return (
                      <button
                        key={item}
                        type="button"
                        onMouseEnter={() => setSelIdx(idx)}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          commitSearch(item);
                        }}
                        className="w-full px-3 py-1.5 rounded-2xl flex items-center justify-between gap-2 text-left text-[12.5px]"
                        style={{
                          background: active ? "var(--surface-hover)" : "transparent",
                          color: "var(--fg)",
                          fontWeight: active ? 600 : 400,
                        }}
                      >
                        <span className="truncate">{item}</span>
                        {active && (
                          <CornerDownLeft size={12} className="shrink-0" />
                        )}
                      </button>
                    );
                  })}

                  {/* Bilibili Trending Hot Search Top 10 */}
                  {!term.trim() && hotSearch.length > 0 && (
                    <div
                      className={
                        recent.length > 0 ? "pt-2 mt-1 space-y-0.5" : "space-y-0.5"
                      }
                      style={
                        recent.length > 0
                          ? { borderTop: "1px solid var(--divider)" }
                          : undefined
                      }
                    >
                      <div
                        className="px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        <Flame size={11.5} style={{ color: "var(--accent)" }} />
                        <span>B 站热搜榜</span>
                      </div>
                      {hotSearch.map((h, i) => (
                        <button
                          key={h.keyword}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            commitSearch(h.keyword);
                          }}
                          className="w-full px-2.5 py-1.5 rounded-2xl flex items-center gap-2 text-left text-[12.5px] hover:bg-[var(--surface-hover)]"
                        >
                          <span
                            className="w-4 text-center font-mono text-[11px] font-bold shrink-0"
                            style={{
                              color:
                                i < 3 ? "var(--accent)" : "var(--fg-muted)",
                            }}
                          >
                            {i + 1}
                          </span>
                          <span className="truncate flex-1">{h.show_name}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
          </div>
        ) : (
          <div data-tauri-drag-region className="h-10 flex-1 min-w-4" />
        )}

        {/* RIGHT FLOATING LIQUID GLASS CAPSULES: Update + Ghost + Utility Capsule + Window Controls Capsule */}
        <div
          data-tauri-drag-region
          className="flex items-center justify-end gap-2 min-w-0 flex-1"
        >
          {hasUpdate && onOpenUpdate && (
            <button
              onClick={onOpenUpdate}
              title="发现 BiliKino 新版本"
              className="lg-accent-btn h-9 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold pressable shrink-0"
            >
              <BellRing size={13} />
              <span>有新版</span>
            </button>
          )}

          {specialCareCount > 0 && (
            <button
              onClick={onOpenSettings}
              title={`特别关心雷达正在守望 ${specialCareCount} 位 UP 主`}
              className="lg-capsule h-9 px-3 rounded-full hidden xl:flex items-center gap-1.5 text-[11.5px] font-medium pressable shrink-0"
              style={{ color: "var(--fg-secondary)" }}
            >
              <span className="relative z-10 w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span className="relative z-10 tabular">雷达 {specialCareCount}</span>
            </button>
          )}

          {onToggleGhostMode && ghostMode && (
            <button
              type="button"
              onClick={onToggleGhostMode}
              title="无痕幽灵观影已开启（不上报播放历史与心跳，不污染推荐算法）— 点击关闭"
              className="lg-accent-btn h-9 px-3 rounded-full flex items-center gap-1.5 text-[12px] font-semibold pressable shrink-0"
            >
              <Ghost size={13.5} />
              <span>无痕中</span>
            </button>
          )}

          {/* Floating Liquid Glass Utility Capsule + Sibling Popovers */}
          <div ref={popoverRef} className="relative shrink-0">
            <div className="lg-capsule h-10 p-1 rounded-full flex items-center gap-0.5">
              {/* Single subtle refresh button — shown on non-Recommend views OR when Recommend scrolled past sub-bar */}
              {showRefresh && onRefresh && !inPlayer && (
                <button
                  type="button"
                  onClick={onRefresh}
                  title={refreshTooltip}
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <RotateCw
                    size={14}
                    strokeWidth={2}
                    className={refreshing ? "animate-spin" : ""}
                  />
                </button>
              )}

              {onToggleGhostMode && !ghostMode && (
                <button
                  type="button"
                  onClick={onToggleGhostMode}
                  title="开启无痕幽灵观影（防污染首页推荐算法，不上报历史与心跳）"
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <Ghost size={14.5} strokeWidth={1.9} />
                </button>
              )}

              {onOpenCommandPalette && (
                <button
                  onClick={onOpenCommandPalette}
                  title="全局命令面板 (Ctrl+K)"
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <Command size={14} strokeWidth={2} />
                </button>
              )}

              {onOpenPlayQueue && playQueueCount > 0 && (
                <button
                  onClick={onOpenPlayQueue}
                  title={`点菜待播队列 (${playQueueCount})`}
                  className="relative z-10 h-8 px-2.5 rounded-full flex items-center gap-1 text-[11.5px] font-semibold pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg)" }}
                >
                  <ListVideo size={14} />
                  <span className="tabular">{playQueueCount}</span>
                </button>
              )}

              {onOpenBatchQueue && batchQueueCount > 0 && (
                <button
                  onClick={onOpenBatchQueue}
                  title="离线缓存批量队列"
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{ color: "var(--fg)" }}
                >
                  <HardDrive size={14.5} strokeWidth={1.9} />
                  <span
                    className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular"
                    style={{
                      background: "var(--surface-active)",
                      color: "var(--surface-active-fg)",
                    }}
                  >
                    {batchQueueCount}
                  </span>
                </button>
              )}

              {downloads.length > 0 && (
                <button
                  onClick={() =>
                    setOpenMenu((m) => (m === "downloads" ? null : "downloads"))
                  }
                  title="下载管理"
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{
                    color:
                      activeDownloads.length > 0 || openMenu === "downloads"
                        ? "var(--fg)"
                        : "var(--fg-secondary)",
                  }}
                >
                  <Download
                    size={14.5}
                    strokeWidth={1.9}
                    className={activeDownloads.length > 0 ? "animate-bounce" : ""}
                  />
                  {activeDownloads.length > 0 && (
                    <span
                      className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full"
                      style={{ background: "var(--accent)" }}
                    />
                  )}
                </button>
              )}

              {profile?.logged_in && (
                <button
                  onClick={() => {
                    const next = openMenu === "messages" ? null : "messages";
                    setOpenMenu(next);
                    if (next === "messages") onRefreshMessages();
                  }}
                  title="消息通知（回复、收赞与私信）"
                  className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                  style={{
                    color:
                      openMenu === "messages"
                        ? "var(--fg)"
                        : "var(--fg-secondary)",
                  }}
                >
                  <Bell size={14.5} strokeWidth={1.9} />
                  {unreadCount > 0 && (
                    <span
                      className="absolute top-0.5 right-0.5 min-w-[14px] h-[14px] px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center tabular"
                      style={{ background: "var(--accent)" }}
                    >
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              )}

              <button
                onClick={onToggleTheme}
                title={theme === "light" ? "切换深色模式" : "切换浅色模式"}
                className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                {theme === "light" ? (
                  <Moon size={14.5} strokeWidth={1.9} />
                ) : (
                  <Sun size={14.5} strokeWidth={1.9} />
                )}
              </button>

              <button
                onClick={() =>
                  setOpenMenu((m) => (m === "account" ? null : "account"))
                }
                title={profile?.logged_in ? profile.uname : "账号与设置"}
                className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center overflow-hidden pressable hover:bg-[var(--surface-hover)]"
              >
                {profile?.logged_in && profile.face ? (
                  <img
                    src={profile.face}
                    alt={profile.uname}
                    className="w-7 h-7 rounded-full object-cover"
                  />
                ) : (
                  <span
                    className="w-7 h-7 rounded-full flex items-center justify-center"
                    style={{
                      background: "var(--brand-soft)",
                      color: "var(--fg)",
                    }}
                  >
                    <User size={14} strokeWidth={2} />
                  </span>
                )}
              </button>
            </div>

            {/* Downloads Liquid Glass Popover */}
            <AnimatePresence>
              {openMenu === "downloads" && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -3 }}
                  transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                  className="lg-popover origin-top-right absolute right-0 top-[calc(100%+10px)] w-80 rounded-[20px] p-3 z-50 space-y-2.5"
                >
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[13px] font-semibold">下载管理</span>
                    <div className="flex items-center gap-2 text-[11.5px]">
                      <button
                        onClick={() => api.openDownloadsFolder()}
                        className="flex items-center gap-1 hover:text-[var(--brand)] pressable"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        <FolderOpen size={12.5} /> 打开目录
                      </button>
                      <button
                        onClick={onClearDoneDownloads}
                        className="hover:text-[var(--brand)] pressable"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        清理已完成
                      </button>
                    </div>
                  </div>
                  <div className="space-y-2 max-h-72 overflow-y-auto kino-scroll pr-0.5">
                    {downloads.map((d) => {
                      const pct =
                        d.total > 0
                          ? Math.min(100, (d.downloaded / d.total) * 100)
                          : d.status === "done"
                            ? 100
                            : 0;
                      return (
                        <div
                          key={d.task_id}
                          className="p-2.5 rounded-xl space-y-1.5"
                          style={{ background: "var(--surface)" }}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[12px] font-medium truncate">
                              {d.title}
                            </span>
                            <span
                              className="text-[10px] uppercase px-1.5 py-0.5 rounded font-mono shrink-0"
                              style={{
                                background: "var(--brand-soft)",
                                color: "var(--brand)",
                              }}
                            >
                              {d.kind}
                            </span>
                          </div>
                          <div
                            className="h-1.5 rounded-full overflow-hidden"
                            style={{ background: "var(--input-bg)" }}
                          >
                            <div
                              className="h-full rounded-full transition-[width] duration-150"
                              style={{
                                width: `${pct}%`,
                                background:
                                  d.status === "error"
                                    ? "var(--accent)"
                                    : "var(--brand)",
                              }}
                            />
                          </div>
                          <div
                            className="flex items-center justify-between text-[11px] tabular"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {d.status === "downloading" ? (
                              <>
                                <span>
                                  {formatBytes(d.downloaded)}
                                  {d.total > 0 ? ` / ${formatBytes(d.total)}` : ""}
                                </span>
                                <span style={{ color: "var(--brand)" }}>
                                  {formatBytes(d.speed_bps)}/s
                                </span>
                              </>
                            ) : d.status === "done" ? (
                              <>
                                <span className="flex items-center gap-1 text-emerald-500">
                                  <CheckCircle2 size={11.5} /> 已完成（
                                  {formatBytes(d.downloaded)}）
                                </span>
                                <button
                                  onClick={() =>
                                    api.revealInExplorer(d.file_path)
                                  }
                                  className="hover:text-[var(--brand)] font-medium"
                                  style={{ color: "var(--fg-secondary)" }}
                                >
                                  打开位置
                                </button>
                              </>
                            ) : (
                              <span
                                className="flex items-center gap-1 truncate"
                                style={{ color: "var(--accent)" }}
                              >
                                <AlertCircle size={11.5} /> {d.error || "下载失败"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Messages Center Liquid Glass Popover */}
            <AnimatePresence>
              {openMenu === "messages" && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -3 }}
                  transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                  className={`lg-popover origin-top-right absolute right-0 top-[calc(100%+10px)] rounded-[22px] p-3 z-50 space-y-2.5 transition-[width] duration-200 ${
                    msgTab === "whisper" ? "w-[476px]" : "w-84"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div
                      className="p-0.5 rounded-full flex items-center gap-0.5 text-[12px]"
                      style={{ background: "var(--input-bg)" }}
                    >
                      <button
                        onClick={() => setMsgTab("reply")}
                        className="h-7 px-3 rounded-full flex items-center gap-1 font-medium pressable"
                        style={{
                          background:
                            msgTab === "reply"
                              ? "var(--surface)"
                              : "transparent",
                          color:
                            msgTab === "reply"
                              ? "var(--brand)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <MessageCircle size={12} /> 回复
                      </button>
                      <button
                        onClick={() => setMsgTab("like")}
                        className="h-7 px-3 rounded-full flex items-center gap-1 font-medium pressable"
                        style={{
                          background:
                            msgTab === "like"
                              ? "var(--surface)"
                              : "transparent",
                          color:
                            msgTab === "like"
                              ? "var(--brand)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <Heart size={12} /> 收赞
                      </button>
                      <button
                        onClick={() => setMsgTab("whisper")}
                        className="h-7 px-3 rounded-full flex items-center gap-1 font-medium pressable"
                        style={{
                          background:
                            msgTab === "whisper"
                              ? "var(--surface)"
                              : "transparent",
                          color:
                            msgTab === "whisper"
                              ? "var(--brand)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <Mail size={12} /> 私信
                      </button>
                    </div>
                  </div>
                  {msgTab === "whisper" ? (
                    <WhisperMessagesPanel />
                  ) : (
                  <div className="space-y-1 max-h-80 overflow-y-auto kino-scroll">
                    {(msgTab === "reply"
                      ? messages?.replies || []
                      : messages?.likes || []
                    ).length === 0 ? (
                      <div
                        className="py-10 text-center text-[12px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        暂时没有新的消息通知
                      </div>
                    ) : (
                      (msgTab === "reply"
                        ? messages?.replies || []
                        : messages?.likes || []
                      ).map((n) => (
                        <button
                          key={`${n.kind}-${n.id}`}
                          onClick={() => {
                            if (n.bvid) {
                              setOpenMenu(null);
                              onOpenBvid(n.bvid);
                            }
                          }}
                          className="w-full p-2 rounded-xl flex items-start gap-2.5 text-left hover:bg-[var(--surface-hover)] pressable"
                        >
                          {n.avatar && (
                            <img
                              src={n.avatar}
                              alt=""
                              className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center justify-between gap-1 text-[12px]">
                              <span className="font-semibold truncate">
                                {n.uname}
                              </span>
                              <span
                                className="text-[10.5px] shrink-0"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {formatRelativeTime(n.time)}
                              </span>
                            </div>
                            <p className="text-[12px] line-clamp-2 leading-snug">
                              {n.text}
                            </p>
                            {n.source_title && (
                              <div
                                className="text-[11px] truncate"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                {n.source_title}
                              </div>
                            )}
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Account Liquid Glass Popover */}
            <AnimatePresence>
              {openMenu === "account" && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: -4 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: -3 }}
                  transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
                  className="lg-popover origin-top-right absolute right-0 top-[calc(100%+10px)] w-60 rounded-[20px] p-2 z-50"
                >
                  {profile?.logged_in ? (
                    <div
                      className="p-2.5 rounded-xl mb-1 flex items-center gap-2.5 cursor-pointer hover:bg-[var(--surface-hover)]"
                      onClick={() => {
                        setOpenMenu(null);
                        if (profile.mid && onOpenSelfSpace) {
                          onOpenSelfSpace(profile.mid);
                        }
                      }}
                    >
                      {profile.face && (
                        <img
                          src={profile.face}
                          alt=""
                          className="w-9 h-9 rounded-full object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-[13px] font-semibold truncate">
                          {profile.uname}
                        </div>
                        <div
                          className="text-[11px] flex items-center gap-2 tabular mt-0.5"
                          style={{ color: "var(--fg-secondary)" }}
                        >
                          <span className="flex items-center gap-0.5">
                            <Coins size={11} style={{ color: "var(--brand)" }} />
                            {profile.coins}
                          </span>
                          {profile.vip_label && (
                            <span
                              className="px-1.5 rounded text-[10px] font-medium"
                              style={{
                                background: "var(--accent-soft)",
                                color: "var(--accent)",
                              }}
                            >
                              {profile.vip_label}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        onOpenLogin();
                      }}
                      className="lg-accent-btn w-full h-9 mb-1 rounded-full text-[12.5px] font-semibold pressable"
                    >
                      扫码登录 B站账号
                    </button>
                  )}

                  {/* Multi-Account Instant Switcher */}
                  {accounts.length > 0 && onSwitchAccount && (
                    <div
                      className="py-1.5 mb-1 space-y-0.5"
                      style={{
                        borderTop: "1px solid var(--divider)",
                        borderBottom: "1px solid var(--divider)",
                      }}
                    >
                      <div
                        className="px-2.5 py-0.5 text-[10.5px] flex items-center justify-between"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        <span>多账号秒切 ({accounts.length})</span>
                        <button
                          onClick={() => {
                            setOpenMenu(null);
                            onOpenLogin();
                          }}
                          className="hover:text-[var(--brand)] flex items-center gap-0.5"
                        >
                          <UserPlus size={10.5} /> 添加
                        </button>
                      </div>
                      {accounts.map((acc) => (
                        <button
                          key={acc.mid}
                          onClick={() => {
                            setOpenMenu(null);
                            if (!acc.active) onSwitchAccount(acc.mid);
                          }}
                          className={`w-full h-8.5 px-2.5 rounded-xl flex items-center gap-2 text-[12px] pressable ${
                            acc.active ? "lg-lens" : "hover:bg-[var(--surface-hover)]"
                          }`}
                        >
                          {acc.face && (
                            <img
                              src={acc.face}
                              alt=""
                              className="w-5.5 h-5.5 rounded-full object-cover shrink-0"
                            />
                          )}
                          <span className="truncate flex-1 text-left font-medium">
                            {acc.uname}
                          </span>
                          {acc.active && (
                            <span
                              className="text-[10px] shrink-0 font-semibold"
                              style={{ color: "var(--lens-fg)" }}
                            >
                              当前
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <button
                    onClick={() => {
                      setOpenMenu(null);
                      onToggleZenMode();
                    }}
                    className="w-full h-9 px-3 rounded-xl flex items-center justify-between text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Focus
                        size={14}
                        style={{
                          color: zenMode ? "var(--brand)" : "var(--fg-secondary)",
                        }}
                      />
                      <span>专注模式</span>
                    </span>
                    <span
                      className="text-[11px]"
                      style={{
                        color: zenMode ? "var(--brand)" : "var(--fg-muted)",
                      }}
                    >
                      {zenMode ? "已开启" : "关闭"}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setOpenMenu(null);
                      onOpenSettings();
                    }}
                    className="w-full h-9 px-3 rounded-xl flex items-center gap-2.5 text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
                  >
                    <SlidersHorizontal
                      size={14}
                      style={{ color: "var(--fg-secondary)" }}
                    />
                    <span>偏好设置 · 净化 · 托盘</span>
                  </button>

                  {profile?.logged_in && (
                    <button
                      onClick={() => {
                        setOpenMenu(null);
                        onLogout();
                      }}
                      className="w-full h-9 px-3 rounded-xl flex items-center gap-2.5 text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      <LogOut size={14} />
                      <span>退出登录</span>
                    </button>
                  )}

                  <button
                    onClick={() => api.quitApp()}
                    className="w-full h-9 px-3 rounded-xl flex items-center gap-2.5 text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <Power size={13.5} />
                    <span>彻底退出程序</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Floating Liquid Glass Window Controls Capsule */}
          <div
            className="lg-capsule h-10 px-1 rounded-full flex items-center gap-0.5 shrink-0"
            style={{ color: "var(--fg-secondary)" }}
          >
            <button
              onClick={() => appWindow.minimize()}
              title="最小化"
              className="relative z-10 w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
            >
              <Minus size={13} />
            </button>
            <button
              onClick={() => appWindow.toggleMaximize()}
              title="最大化 / 还原"
              className="relative z-10 w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
            >
              <Square size={9.5} />
            </button>
            <button
              onClick={() => {
                if (minimizeToTray) api.hideToTray();
                else appWindow.close();
              }}
              title={
                minimizeToTray
                  ? "隐藏到系统托盘（右键托盘图标可彻底退出）"
                  : "关闭窗口"
              }
              className="relative z-10 w-7.5 h-7.5 rounded-full flex items-center justify-center pressable hover:bg-rose-500 hover:text-white"
            >
              <X size={13} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
