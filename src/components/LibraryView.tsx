import { useCallback, useEffect, useRef, useState } from "react";
import {
  History,
  Clock,
  Bookmark,
  Users,
  Search,
  Trash2,
  RotateCw,
  FolderHeart,
  Play,
  Plus,
  UserMinus,
  Eraser,
  Music2,
  HardDrive,
  FolderOpen,
  Wand2,
  WifiOff,
  Sparkles,
  ShieldCheck,
  ArchiveRestore,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { WatchStatsView } from "./WatchStatsView";
import { FavSnapshotVaultPanel } from "./FavSnapshotVaultPanel";
import {
  api,
  type FavFolder,
  type FollowingTag,
  type LocalHistoryItem,
  type OfflineCacheView,
  type OfflinePlayBundle,
  type UpSearchItem,
  type VideoBookmark,
  type VideoCard,
} from "../lib/api";
import { formatDuration } from "../lib/format";

export type LibrarySection =
  | "history"
  | "watch_later"
  | "offline"
  | "snapshots"
  | "stats"
  | "bookmarks"
  | "following"
  | `fav:${number}`;

type WatchLaterFilter = "all" | "unwatched" | "in_progress" | "finished";
type WatchLaterDurationFilter = "all" | "short" | "medium" | "long";

interface LibraryViewProps {
  initialSection?: "history" | "watch_later" | "offline" | "stats" | "fav" | "bookmarks";
  refreshToken?: number;
  onPlayVideo: (video: VideoCard, initialTime?: number) => void;
  onPlayOffline?: (bundle: OfflinePlayBundle) => void;
  onPlayPlaylist?: (title: string, items: VideoCard[], startIndex?: number) => void;
  onPlayAsMusicRoom?: (items: VideoCard[]) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${bytes} B`;
}

export function LibraryView({
  initialSection = "history",
  refreshToken = 0,
  onPlayVideo,
  onPlayOffline,
  onPlayPlaylist,
  onPlayAsMusicRoom,
  onOpenUpSpace,
}: LibraryViewProps) {
  const [folders, setFolders] = useState<FavFolder[]>([]);
  const [section, setSection] = useState<LibrarySection>(
    initialSection === "fav" ? "history" : initialSection,
  );
  const [keyword, setKeyword] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const [historyItems, setHistoryItems] = useState<LocalHistoryItem[]>([]);
  const [historyCursor, setHistoryCursor] = useState({
    maxOid: 0,
    viewAt: 0,
    hasMore: false,
  });
  const [watchLater, setWatchLater] = useState<LocalHistoryItem[]>([]);
  const [wlStatusFilter, setWlStatusFilter] = useState<WatchLaterFilter>("all");
  const [wlDurFilter, setWlDurFilter] = useState<WatchLaterDurationFilter>("all");
  const [rescuingFavBvid, setRescuingFavBvid] = useState<string | null>(null);
  const [offlineItems, setOfflineItems] = useState<OfflineCacheView[]>([]);
  const [hasFfmpeg, setHasFfmpeg] = useState(false);
  const [muxingBvid, setMuxingBvid] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<VideoBookmark[]>([]);
  const [followings, setFollowings] = useState<UpSearchItem[]>([]);
  const [followingPage, setFollowingPage] = useState(1);
  const [followingHasMore, setFollowingHasMore] = useState(false);
  const [followingTags, setFollowingTags] = useState<FollowingTag[]>([]);
  const [selectedTagId, setSelectedTagId] = useState<number | null>(null);
  const [creatingFav, setCreatingFav] = useState(false);
  const [newFavTitle, setNewFavTitle] = useState("");
  const [favMedias, setFavMedias] = useState<VideoCard[]>([]);
  const [favPage, setFavPage] = useState(1);
  const [favHasMore, setFavHasMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadReqIdRef = useRef(0);

  // Load all created & collected favorite folders + following tags on mount
  useEffect(() => {
    api
      .getAllFavFolders()
      .then((list) => {
        setFolders(list);
        if (initialSection === "fav" && list.length > 0) {
          setSection(`fav:${list[0].id}`);
        }
      })
      .catch(() => {});
    api
      .getFollowingTags()
      .then((tags) => setFollowingTags(tags))
      .catch(() => {});
    api
      .listOfflineCaches()
      .then((list) => setOfflineItems(list))
      .catch(() => {});
    api
      .checkFfmpegAvailable()
      .then((ok) => setHasFfmpeg(ok))
      .catch(() => {});
  }, [initialSection, refreshToken]);

  useEffect(() => {
    if (
      initialSection === "history" ||
      initialSection === "watch_later" ||
      initialSection === "offline" ||
      initialSection === "stats" ||
      initialSection === "bookmarks"
    ) {
      setSection(initialSection);
    }
  }, [initialSection]);

  useEffect(() => {
    if (initialSection === "fav" && folders.length > 0 && !section.startsWith("fav:")) {
      setSection(`fav:${folders[0].id}`);
    }
  }, [initialSection, folders, section]);

  const loadSection = useCallback(
    async (append = false) => {
      const reqId = ++loadReqIdRef.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      try {
        if (section === "history") {
          const res = await api.getCloudHistory(
            append ? historyCursor.maxOid : 0,
            append ? historyCursor.viewAt : 0,
            keyword,
          );
          if (reqId !== loadReqIdRef.current) return;
          setHistoryItems((prev) => {
            if (!append) return res.items;
            const seen = new Set(prev.map((x) => x.bvid));
            return [...prev, ...res.items.filter((x) => x.bvid && !seen.has(x.bvid))];
          });
          setHistoryCursor({
            maxOid: res.max_oid,
            viewAt: res.view_at,
            hasMore: res.has_more,
          });
        } else if (section === "watch_later") {
          const b = await api.getLibrary();
          if (reqId !== loadReqIdRef.current) return;
          const kw = keyword.trim().toLowerCase();
          setWatchLater(
            kw
              ? b.watch_later.filter(
                  (w) =>
                    w.title.toLowerCase().includes(kw) ||
                    w.owner_name.toLowerCase().includes(kw),
                )
              : b.watch_later,
          );
        } else if (section === "offline") {
          const list = await api.listOfflineCaches();
          if (reqId !== loadReqIdRef.current) return;
          const kw = keyword.trim().toLowerCase();
          setOfflineItems(
            kw
              ? list.filter(
                  (c) =>
                    c.item.title.toLowerCase().includes(kw) ||
                    c.item.owner.toLowerCase().includes(kw),
                )
              : list,
          );
        } else if (section === "bookmarks") {
          const list = await api.getBookmarks();
          if (reqId !== loadReqIdRef.current) return;
          const kw = keyword.trim().toLowerCase();
          setBookmarks(
            kw
              ? list.filter(
                  (b) =>
                    b.title.toLowerCase().includes(kw) ||
                    b.note.toLowerCase().includes(kw),
                )
              : list,
          );
        } else if (section === "following") {
          const nextPage = append ? followingPage + 1 : 1;
          const list =
            selectedTagId !== null
              ? await api.getFollowingsByTag(selectedTagId, nextPage)
              : await api.getFollowings(nextPage);
          if (reqId !== loadReqIdRef.current) return;
          const kw = keyword.trim().toLowerCase();
          const filtered = kw
            ? list.filter((u) => u.uname.toLowerCase().includes(kw))
            : list;
          setFollowings((prev) => {
            if (!append) return filtered;
            const seen = new Set(prev.map((u) => u.mid));
            return [...prev, ...filtered.filter((u) => !seen.has(u.mid))];
          });
          setFollowingPage(nextPage);
          setFollowingHasMore(list.length >= 40);
        } else if (section === "stats" || section === "snapshots") {
          // Handled directly by WatchStatsView / FavSnapshotVaultPanel
        } else if (section.startsWith("fav:")) {
          const fid = Number(section.slice(4));
          const nextPage = append ? favPage + 1 : 1;
          const [list, more] = await api.getFavFolderMedias(
            fid,
            nextPage,
            keyword,
          );
          if (reqId !== loadReqIdRef.current) return;
          setFavMedias((prev) => {
            if (!append) return list;
            const seen = new Set(prev.map((x) => x.bvid));
            return [...prev, ...list.filter((x) => x.bvid && !seen.has(x.bvid))];
          });
          setFavPage(nextPage);
          setFavHasMore(more);
        }
      } catch (e) {
        if (reqId === loadReqIdRef.current) {
          toast.error(String(e));
        }
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [
      section,
      keyword,
      selectedTagId,
      historyCursor.maxOid,
      historyCursor.viewAt,
      favPage,
      followingPage,
    ],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      loadSection(false);
    }, 90);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [section, keyword, selectedTagId, refreshToken]);

  const handleCreateFavFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newFavTitle.trim();
    if (!title) return;
    try {
      const created = await api.createFavFolder(title);
      setFolders((prev) => [created, ...prev]);
      setNewFavTitle("");
      setCreatingFav(false);
      setSection(`fav:${created.id}`);
      toast.success(`已创建收藏夹「${created.title}」`);
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleRemoveFromFav = async (fid: number, aid: number, bvid: string) => {
    try {
      await api.updateFavFolders(aid, [], [fid]);
      setFavMedias((prev) => prev.filter((x) => x.bvid !== bvid));
      setFolders((prev) =>
        prev.map((f) =>
          f.id === fid ? { ...f, media_count: Math.max(0, f.media_count - 1) } : f,
        ),
      );
      toast.success("已从当前收藏夹移出");
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleClearWatched = async () => {
    try {
      const msg = await api.clearWatchedWatchLater();
      toast.success(msg);
      loadSection(false);
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleUnfollow = async (mid: number, uname: string) => {
    try {
      await api.actionFollow(mid, false);
      setFollowings((prev) => prev.filter((u) => u.mid !== mid));
      toast.success(`已取消关注 ${uname}`);
    } catch (err) {
      toast.error(String(err));
    }
  };

  const handleDeleteHistory = async (h: LocalHistoryItem) => {
    try {
      await api.deleteHistoryItem(h.aid || 0, h.bvid);
      setHistoryItems((prev) => prev.filter((x) => x.bvid !== h.bvid));
      toast.success("已删除该观看历史");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleRemoveWatchLater = async (h: LocalHistoryItem) => {
    try {
      await api.syncWatchLater(h.bvid, false, null);
      setWatchLater((prev) => prev.filter((x) => x.bvid !== h.bvid));
      toast.success("已从稍后再看移出");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const activeFolderTitle =
    section === "history"
      ? "观看历史"
      : section === "watch_later"
        ? "稍后再看（云端同步）"
        : section === "offline"
          ? "离线缓存片库"
          : section === "snapshots"
            ? "收藏夹防失效保险箱"
          : section === "stats"
            ? "观影时光舱"
            : section === "bookmarks"
            ? "视频时间戳书签"
            : section === "following"
              ? "我的关注 UP 主"
              : folders.find((f) => `fav:${f.id}` === section)?.title || "收藏夹";

  const handleOpenOffline = async (bvid: string, cid?: number) => {
    try {
      const bundle = await api.getOfflinePlayBundle(bvid, cid);
      if (onPlayOffline) {
        onPlayOffline(bundle);
      } else {
        toast.info("当前模式不支持离线播放");
      }
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleDeleteOffline = async (bvid: string, cid?: number) => {
    try {
      await api.deleteOfflineCache(bvid, cid);
      setOfflineItems((prev) =>
        prev.filter(
          (x) =>
            !(
              x.item.bvid === bvid &&
              (cid === undefined || x.item.cid === cid)
            ),
        ),
      );
      toast.success("已清理该离线缓存");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleMuxOffline = async (bvid: string, cid?: number) => {
    const key = `${bvid}:${cid ?? 0}`;
    setMuxingBvid(key);
    try {
      const updated = await api.muxOfflineCache(bvid, cid);
      setOfflineItems((prev) =>
        prev.map((x) =>
          x.item.bvid === bvid && (cid === undefined || x.item.cid === cid)
            ? updated
            : x,
        ),
      );
      toast.success("音画无损合流 MP4 完成！");
    } catch (e) {
      toast.error(String(e));
    } finally {
      setMuxingBvid(null);
    }
  };

  const totalOfflineBytes = offlineItems.reduce(
    (sum, x) => sum + (x.item.size_bytes || 0),
    0,
  );

  const hasAutoMore =
    (section === "history" && historyCursor.hasMore) ||
    (section === "following" && followingHasMore) ||
    (section.startsWith("fav:") && favHasMore);

  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => loadSection(true);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !hasAutoMore || loading || loadingMore) return;
    let triggered = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          loadMoreRef.current();
        }
      },
      { rootMargin: "650px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [
    hasAutoMore,
    loading,
    loadingMore,
    historyItems.length,
    favMedias.length,
    followings.length,
  ]);

  const toVideoCard = (h: LocalHistoryItem): VideoCard => ({
    bvid: h.bvid,
    aid: h.aid || 0,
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
  });

  const classifyWatchLater = (h: LocalHistoryItem): WatchLaterFilter => {
    const p = h.progress ?? 0;
    const d = h.duration || 0;
    // Bilibili `/x/v2/history/toview/web` returns `progress = -1` for completely watched items!
    if (p < 0) return "finished";
    if (p <= 5) return "unwatched";
    if (d > 0 && (p >= d - 12 || p / d >= 0.9)) return "finished";
    return "in_progress";
  };

  const filteredWatchLater = watchLater.filter((h) => {
    if (wlStatusFilter !== "all" && classifyWatchLater(h) !== wlStatusFilter) {
      return false;
    }
    if (wlDurFilter === "short" && h.duration > 0 && h.duration >= 900) {
      return false;
    }
    if (wlDurFilter === "medium" && (h.duration < 900 || h.duration > 2700)) {
      return false;
    }
    if (wlDurFilter === "long" && h.duration <= 2700) {
      return false;
    }
    return true;
  });

  const activeFavFolder = section.startsWith("fav:")
    ? folders.find((f) => `fav:${f.id}` === section) ?? null
    : null;
  const validFavMedias = favMedias.filter((v) => !v.invalid);

  const playableList: VideoCard[] =
    section === "watch_later"
      ? filteredWatchLater.map(toVideoCard)
      : section.startsWith("fav:")
        ? validFavMedias
        : [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[232px_1fr] gap-6 pb-16 items-start">
      {/* Left Floating Liquid Glass Large-R Master Rail */}
      <aside className="lg-rail rounded-[24px] p-3.5 space-y-3.5 lg:sticky lg:top-[74px]">
        <div className="space-y-1">
          <div
            className="px-3 py-1 text-[11px] font-semibold"
            style={{ color: "var(--fg-muted)" }}
          >
            个人足迹
          </div>
          {(
            [
              ["history", "观看历史", History],
              ["watch_later", "稍后再看", Clock],
              ["offline", `离线缓存${offlineItems.length > 0 ? ` (${offlineItems.length})` : ""}`, HardDrive],
              ["snapshots", "防失效快照", ShieldCheck],
              ["stats", "观影时光舱", Sparkles],
              ["bookmarks", "视频书签", Bookmark],
              ["following", "我的关注", Users],
            ] as [LibrarySection, string, typeof History][]
          ).map(([id, label, Icon]) => {
            const active = section === id;
            return (
              <button
                key={id}
                onClick={() => {
                  setKeyword("");
                  setSection(id);
                }}
                className={`relative z-10 w-full h-9.5 px-3 rounded-2xl flex items-center gap-2.5 text-[13px] pressable ${
                  active ? "lg-lens font-semibold" : "hover:bg-[var(--surface-hover)]"
                }`}
                style={{
                  color: active ? "var(--lens-fg)" : "var(--fg)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                <Icon size={15} />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div
          className="h-px"
          style={{ background: "var(--divider)" }}
        />

        <div className="space-y-1">
          <div
            className="px-3 py-1 text-[11px] font-semibold flex items-center justify-between"
            style={{ color: "var(--fg-muted)" }}
          >
            <span>我的全部收藏夹 ({folders.length})</span>
            <button
              onClick={() => setCreatingFav((c) => !c)}
              title="新建收藏夹"
              className="w-5.5 h-5.5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] hover:text-[var(--brand)] pressable"
            >
              <Plus size={13} />
            </button>
          </div>
          {creatingFav && (
            <form onSubmit={handleCreateFavFolder} className="px-1.5 pb-1.5 flex gap-1">
              <input
                value={newFavTitle}
                onChange={(e) => setNewFavTitle(e.target.value)}
                placeholder="新收藏夹名称…"
                autoFocus
                className="flex-1 h-8 px-2.5 rounded-lg text-[12px] outline-none min-w-0"
                style={{ background: "var(--input-bg)", color: "var(--fg)" }}
              />
              <button
                type="submit"
                className="lg-accent-btn h-8 px-2.5 rounded-lg text-[11.5px] font-semibold shrink-0"
              >
                建
              </button>
            </form>
          )}
          {folders.length === 0 ? (
            <div
              className="px-3 py-2 text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              扫码登录同步所有收藏夹
            </div>
          ) : (
            <div className="space-y-0.5 max-h-[46vh] overflow-y-auto kino-scroll pr-1">
              {folders.map((f) => {
                const id: LibrarySection = `fav:${f.id}`;
                const active = section === id;
                return (
                  <button
                    key={f.id}
                    onClick={() => {
                      setKeyword("");
                      setSection(id);
                    }}
                    className={`relative z-10 w-full h-9 px-3 rounded-xl flex items-center justify-between gap-2 text-[12.5px] pressable ${
                      active ? "lg-lens font-semibold" : "hover:bg-[var(--surface-hover)]"
                    }`}
                    style={{
                      color: active ? "var(--lens-fg)" : "var(--fg)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {f.fav_state ? (
                        <Bookmark size={13.5} className="shrink-0" />
                      ) : (
                        <FolderHeart size={13.5} className="shrink-0" />
                      )}
                      <span className="truncate">{f.title}</span>
                    </span>
                    <span
                      className="text-[11px] font-mono tabular shrink-0"
                      style={{
                        color: active ? "var(--lens-fg)" : "var(--fg-muted)",
                        opacity: active ? 0.72 : 1,
                      }}
                    >
                      {f.media_count}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Right Content Wall with Play-All Playlist & In-Section Filter */}
      <section className="space-y-5 min-w-0">
        {section !== "stats" && section !== "snapshots" && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="text-[18px] font-bold tracking-[-0.02em] truncate">
              {activeFolderTitle}
            </h1>
            {playableList.length > 0 && onPlayPlaylist && (
              <button
                onClick={() => onPlayPlaylist(activeFolderTitle, playableList, 0)}
                className="lg-accent-btn h-8 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable shrink-0"
              >
                <Play size={12} fill="currentColor" strokeWidth={0} />
                <span>全部连播 ({playableList.length})</span>
              </button>
            )}
            {playableList.length > 0 && onPlayAsMusicRoom && (
              <button
                onClick={() => onPlayAsMusicRoom(playableList)}
                className="lg-surface h-8 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable shrink-0"
                style={{ color: "var(--fg)" }}
              >
                <Music2 size={12.5} style={{ color: "var(--brand)" }} />
                <span>音乐房听歌</span>
              </button>
            )}
            {section === "offline" && (
              <div className="flex items-center gap-2">
                <span
                  className="lg-surface h-8 px-3 rounded-full text-[11.5px] font-mono tabular flex items-center gap-1.5"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <WifiOff size={12} style={{ color: "var(--brand)" }} />
                  共 {formatSize(totalOfflineBytes)} ·{" "}
                  {hasFfmpeg ? "FFmpeg 无损合流就绪" : "双轨同步播放模式"}
                </span>
                <button
                  onClick={() => api.openOfflineCacheFolder().catch(() => {})}
                  className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  <FolderOpen size={12.5} /> 打开缓存目录
                </button>
              </div>
            )}
            {section === "watch_later" && watchLater.length > 0 && (
              <button
                onClick={handleClearWatched}
                className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 pressable shrink-0"
                style={{ color: "var(--fg-secondary)" }}
              >
                <Eraser size={12.5} /> 清空已看
              </button>
            )}
          </div>
          <div className="lg-capsule h-9.5 px-3.5 rounded-full flex items-center gap-2 w-64">
            <Search
              size={13.5}
              className="relative z-10 shrink-0"
              style={{ color: "var(--fg-muted)" }}
            />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder={
                section === "history"
                  ? "搜索云端观看历史…"
                  : "在当前列表内搜索…"
              }
              className="relative z-10 flex-1 bg-transparent outline-none text-[12.5px] min-w-0"
              style={{ color: "var(--fg)" }}
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword("")}
                className="relative z-10 text-[12px] opacity-65 hover:opacity-100"
              >
                ×
              </button>
            )}
          </div>
        </div>
        )}

        {section === "stats" ? (
          <WatchStatsView
            refreshToken={refreshToken}
            onOpenUpSpace={onOpenUpSpace}
          />
        ) : section === "snapshots" ? (
          <FavSnapshotVaultPanel
            refreshToken={refreshToken}
            onPlayVideo={(v) => onPlayVideo(v)}
            onOpenUpSpace={onOpenUpSpace}
          />
        ) : loading ? (
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/9] rounded-[20px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            ))}
          </div>
        ) : section === "offline" ? (
          offlineItems.length === 0 ? (
            <div className="lg-surface rounded-[26px] py-20 px-6 text-center space-y-2.5">
              <div
                className="w-12 h-12 mx-auto rounded-2xl flex items-center justify-center"
                style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
              >
                <HardDrive size={22} />
              </div>
              <div className="text-[14.5px] font-semibold">
                暂无离线缓存视频
              </div>
              <p
                className="text-[12.5px] max-w-md mx-auto leading-relaxed"
                style={{ color: "var(--fg-muted)" }}
              >
                在影院播放器点击「离线缓存」，会自动打包高清画质、全量弹幕与字幕到本地；若本机已装 FFmpeg 会自动无损合流标准 MP4，坐高铁或断网也能丝滑看片。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6">
              {offlineItems.map((c) => {
                const offKey = `${c.item.bvid}:${c.item.cid || 0}`;
                return (
                <article
                  key={offKey}
                  onClick={() => handleOpenOffline(c.item.bvid, c.item.cid || undefined)}
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="lg-media-frame relative aspect-[16/9] rounded-[20px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {c.cover_url && (
                      <img
                        src={c.cover_url}
                        alt={c.item.title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                    <span
                      className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10.5px] font-semibold text-white backdrop-blur-md"
                      style={{
                        background: c.item.muxed_mp4
                          ? "rgba(16, 185, 129, 0.82)"
                          : "rgba(0, 174, 236, 0.82)",
                      }}
                    >
                      {c.item.muxed_mp4 ? "MP4 无损合流" : "双轨离线"}
                    </span>
                    <div className="absolute top-2.5 right-2.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      {!c.item.muxed_mp4 && hasFfmpeg && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMuxOffline(c.item.bvid, c.item.cid || undefined);
                          }}
                          disabled={muxingBvid === offKey}
                          title="使用 FFmpeg 无损合并为单文件 MP4"
                          className="w-7.5 h-7.5 rounded-full flex items-center justify-center text-white pressable backdrop-blur-md"
                          style={{ background: "rgba(0, 174, 236, 0.85)" }}
                        >
                          <Wand2
                            size={13}
                            className={
                              muxingBvid === offKey ? "animate-spin" : ""
                            }
                          />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteOffline(c.item.bvid, c.item.cid || undefined);
                        }}
                        title="删除离线缓存"
                        className="w-7.5 h-7.5 rounded-full flex items-center justify-center text-white pressable backdrop-blur-md"
                        style={{ background: "rgba(18, 20, 26, 0.78)" }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <span
                      className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10.5px] text-white tabular backdrop-blur-md"
                      style={{ background: "rgba(16, 18, 22, 0.68)" }}
                    >
                      {formatSize(c.item.size_bytes)}
                      {c.item.duration > 0
                        ? ` · ${formatDuration(c.item.duration)}`
                        : ""}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-[13px] font-semibold line-clamp-2 leading-snug group-hover:text-[var(--brand)] transition-colors">
                    {c.item.title}
                  </h3>
                  <div
                    className="mt-1 text-[11.5px] flex items-center gap-1.5"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <span className="truncate">{c.item.owner}</span>
                    {c.item.danmaku_file && <span>· 含弹幕</span>}
                    {c.item.subtitle_file && <span>· 含字幕</span>}
                  </div>
                </article>
                );
              })}
            </div>
          )
        ) : section === "bookmarks" ? (
          bookmarks.length === 0 ? (
            <div
              className="py-20 text-center text-[13px]"
              style={{ color: "var(--fg-muted)" }}
            >
              播放视频时按 B 键或点「记书签」，即可在此快速跳转知识点
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
              {bookmarks.map((bm) => (
                <div
                  key={bm.id}
                  onClick={() =>
                    onPlayVideo(
                      {
                        bvid: bm.bvid,
                        aid: 0,
                        cid: bm.cid,
                        title: bm.title,
                        cover: bm.cover,
                        owner_name: "",
                        owner_mid: 0,
                        owner_face: "",
                        views: 0,
                        danmaku: 0,
                        duration: 0,
                        pubdate: bm.created_at,
                        badge: "",
                      },
                      bm.time,
                    )
                  }
                  className="p-2.5 rounded-[14px] flex items-center gap-3 cursor-pointer hover:bg-[var(--surface)] transition-colors group"
                  style={{ border: "1px solid var(--divider)" }}
                >
                  {bm.cover && (
                    <img
                      src={bm.cover}
                      alt=""
                      className="w-24 aspect-[16/9] rounded-lg object-cover shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <span
                      className="inline-block px-1.5 py-0.5 rounded text-[10.5px] font-mono font-semibold tabular"
                      style={{
                        background: "var(--brand-soft)",
                        color: "var(--brand)",
                      }}
                    >
                      @{formatDuration(bm.time)}
                    </span>
                    <div className="text-[13px] font-semibold truncate group-hover:text-[var(--brand)]">
                      {bm.note || bm.title}
                    </div>
                    <div
                      className="text-[11.5px] truncate"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {bm.title}
                    </div>
                  </div>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      try {
                        await api.deleteBookmark(bm.id);
                        setBookmarks((prev) => prev.filter((x) => x.id !== bm.id));
                        toast.success("已删除书签");
                      } catch (err) {
                        toast.error(String(err));
                      }
                    }}
                    title="删除书签"
                    className="w-7.5 h-7.5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--surface-hover)] shrink-0"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <Trash2 size={13.5} />
                  </button>
                </div>
              ))}
            </div>
          )
        ) : section === "following" ? (
          <div className="space-y-4">
            {followingTags.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap text-[12px]">
                <button
                  onClick={() => setSelectedTagId(null)}
                  className="h-7.5 px-3 rounded-full pressable"
                  style={{
                    background:
                      selectedTagId === null
                        ? "var(--surface-active)"
                        : "var(--surface)",
                    color:
                      selectedTagId === null
                        ? "var(--surface-active-fg)"
                        : "var(--fg-secondary)",
                    fontWeight: selectedTagId === null ? 600 : 500,
                  }}
                >
                  全部关注
                </button>
                {followingTags.map((t) => {
                  const active = selectedTagId === t.tagid;
                  return (
                    <button
                      key={t.tagid}
                      onClick={() => setSelectedTagId(t.tagid)}
                      className="h-7.5 px-3 rounded-full pressable tabular"
                      style={{
                        background: active
                          ? "var(--surface-active)"
                          : "var(--surface)",
                        color: active
                          ? "var(--surface-active-fg)"
                          : "var(--fg-secondary)",
                        fontWeight: active ? 600 : 500,
                      }}
                    >
                      {t.name} ({t.count})
                    </button>
                  );
                })}
              </div>
            )}
            {followings.length === 0 ? (
              <div
                className="py-20 text-center text-[13px]"
                style={{ color: "var(--fg-muted)" }}
              >
                该分组暂无关注 UP 主
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  {followings.map((u) => (
                    <div
                      key={u.mid}
                      className="p-3 rounded-[14px] flex items-center gap-3 hover:bg-[var(--surface)] transition-colors group"
                      style={{ border: "1px solid var(--divider)" }}
                    >
                      <button
                        onClick={() => onOpenUpSpace(u.mid, u.uname)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left"
                      >
                        {u.face && (
                          <img
                            src={u.face}
                            alt=""
                            className="w-11 h-11 rounded-full object-cover shrink-0"
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="text-[13.5px] font-semibold truncate group-hover:text-[var(--brand)]">
                            {u.uname}
                          </div>
                          <div
                            className="text-[12px] line-clamp-1 mt-0.5"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {u.sign || "进入主页查看投稿"}
                          </div>
                        </div>
                      </button>
                      <button
                        onClick={() => handleUnfollow(u.mid, u.uname)}
                        title="取消关注"
                        className="w-8 h-8 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--surface-hover)] shrink-0 pressable"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        <UserMinus size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                {followingHasMore && (
                  <div
                    ref={sentinelRef}
                    className="h-14 flex items-center justify-center gap-2 text-[12px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {loadingMore ? (
                      <>
                        <RotateCw
                          size={13}
                          className="animate-spin"
                          style={{ color: "var(--brand)" }}
                        />
                        <span>正在自动加载更多关注 UP 主…</span>
                      </>
                    ) : (
                      <span className="opacity-50">继续下滑自动加载</span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ) : section === "history" || section === "watch_later" ? (
          (() => {
            const wlCounts =
              section === "watch_later"
                ? {
                    all: watchLater.length,
                    unwatched: watchLater.filter(
                      (x) => classifyWatchLater(x) === "unwatched",
                    ).length,
                    in_progress: watchLater.filter(
                      (x) => classifyWatchLater(x) === "in_progress",
                    ).length,
                    finished: watchLater.filter(
                      (x) => classifyWatchLater(x) === "finished",
                    ).length,
                  }
                : null;
            const list =
              section === "history" ? historyItems : filteredWatchLater;
            return (
              <div className="space-y-4">
                {section === "watch_later" && wlCounts && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {(
                        [
                          ["all", `全部 (${wlCounts.all})`],
                          ["unwatched", `未看 (${wlCounts.unwatched})`],
                          ["in_progress", `未看完 (${wlCounts.in_progress})`],
                          ["finished", `已看完 (${wlCounts.finished})`],
                        ] as [WatchLaterFilter, string][]
                      ).map(([id, label]) => {
                        const active = wlStatusFilter === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setWlStatusFilter(id)}
                            className={`h-7.5 px-3 rounded-full pressable tabular ${
                              active ? "lg-lens font-semibold" : "lg-surface"
                            }`}
                            style={{
                              color: active
                                ? "var(--lens-fg)"
                                : "var(--fg-secondary)",
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-1 flex-wrap text-[11.5px]">
                      {(
                        [
                          ["all", "不限时长"],
                          ["short", "<15分 下饭"],
                          ["medium", "15–45分"],
                          ["long", ">45分 深度"],
                        ] as [WatchLaterDurationFilter, string][]
                      ).map(([id, label]) => {
                        const active = wlDurFilter === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setWlDurFilter(id)}
                            className="h-7 px-2.5 rounded-full pressable"
                            style={{
                              background: active
                                ? "var(--surface-active)"
                                : "transparent",
                              color: active
                                ? "var(--surface-active-fg)"
                                : "var(--fg-muted)",
                              fontWeight: active ? 600 : 500,
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                {list.length === 0 ? (
                  <div
                    className="py-20 text-center text-[13px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {section === "watch_later" && watchLater.length > 0
                      ? "当前状态/时长筛选下暂无视频"
                      : "这里还是空的"}
                  </div>
                ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6">
                  {list.map((h, idx) => {
                    const pct =
                      h.progress < 0
                        ? 100
                        : h.duration > 0
                          ? Math.min(100, Math.max(0, (h.progress / h.duration) * 100))
                          : 0;
                    const wlState =
                      section === "watch_later" ? classifyWatchLater(h) : null;
                    const resumeSec =
                      h.progress > 5 && (h.duration <= 0 || h.progress < h.duration - 10)
                        ? h.progress
                        : undefined;
                    return (
                      <article
                        key={`${section}-${h.bvid}`}
                        onClick={() => {
                          if (section === "watch_later" && onPlayPlaylist) {
                            onPlayPlaylist(
                              activeFolderTitle,
                              list.map(toVideoCard),
                              idx,
                            );
                          } else {
                            onPlayVideo(toVideoCard(h), resumeSec);
                          }
                        }}
                        className="video-tile group cursor-pointer select-none"
                      >
                        <div
                          className="relative aspect-[16/9] rounded-[12px] overflow-hidden"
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
                          {wlState === "finished" && (
                            <span
                              className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white backdrop-blur-md"
                              style={{ background: "rgba(16, 185, 129, 0.82)" }}
                            >
                              已看完
                            </span>
                          )}
                          {wlState === "in_progress" && (
                            <span
                              className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white backdrop-blur-md"
                              style={{ background: "rgba(0, 174, 236, 0.82)" }}
                            >
                              看到 {Math.round(pct)}%
                            </span>
                          )}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              if (section === "history") handleDeleteHistory(h);
                              else handleRemoveWatchLater(h);
                            }}
                            title={
                              section === "history" ? "删除此条记录" : "移出稍后再看"
                            }
                            className="absolute top-2 right-2 w-7.5 h-7.5 rounded-lg flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity pressable"
                            style={{ background: "rgba(18, 20, 26, 0.76)" }}
                          >
                            <Trash2 size={13} />
                          </button>
                          {h.duration > 0 && (
                            <span
                              className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-[5px] text-[10.5px] text-white tabular"
                              style={{ background: "rgba(16, 18, 22, 0.68)" }}
                            >
                              {h.progress > 5
                                ? `${formatDuration(h.progress)} / ${formatDuration(h.duration)}`
                                : formatDuration(h.duration)}
                            </span>
                          )}
                          {pct > 2 && (
                            <div className="absolute inset-x-0 bottom-0 h-[3px] bg-black/35">
                              <div
                                className="h-full"
                                style={{
                                  width: `${pct}%`,
                                  background: "#ffffff",
                                }}
                              />
                            </div>
                          )}
                        </div>
                        <h3 className="mt-2 text-[13px] font-semibold line-clamp-2 leading-snug group-hover:text-[var(--brand)] transition-colors">
                          {h.title}
                        </h3>
                        <div
                          className="mt-1 text-[12px] truncate"
                          style={{ color: "var(--fg-secondary)" }}
                        >
                          {h.owner_name}
                        </div>
                      </article>
                    );
                  })}
                </div>

                {section === "history" && historyCursor.hasMore && (
                  <div
                    ref={sentinelRef}
                    className="h-14 flex items-center justify-center gap-2 text-[12px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {loadingMore ? (
                      <>
                        <RotateCw
                          size={13}
                          className="animate-spin"
                          style={{ color: "var(--brand)" }}
                        />
                        <span>正在自动加载更早的历史…</span>
                      </>
                    ) : (
                      <span className="opacity-50">继续下滑自动加载</span>
                    )}
                  </div>
                )}
              </>
                )}
              </div>
            );
          })()
        ) : favMedias.length === 0 ? (
          <div
            className="py-20 text-center text-[13px]"
            style={{ color: "var(--fg-muted)" }}
          >
            这个收藏夹还没有内容
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-5 gap-y-6">
              {favMedias.map((v) => (
                <article
                  key={v.bvid}
                  onClick={() => {
                    if (v.invalid) {
                      toast.info("该视频已失效，可点击左下角「捞尸」或「搜补档」找回原片");
                      return;
                    }
                    if (onPlayPlaylist) {
                      const validIdx = validFavMedias.findIndex(
                        (x) => x.bvid === v.bvid,
                      );
                      onPlayPlaylist(
                        activeFolderTitle,
                        validFavMedias,
                        Math.max(0, validIdx),
                      );
                    } else {
                      onPlayVideo(v);
                    }
                  }}
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="lg-media-frame relative aspect-[16/9] rounded-[20px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {v.cover && (
                      <img
                        src={v.cover}
                        alt={v.title}
                        loading="lazy"
                        decoding="async"
                        className={`w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03] ${
                          v.invalid ? "grayscale-[40%] opacity-80" : ""
                        }`}
                      />
                    )}
                    {v.invalid && (
                      <span
                        className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white backdrop-blur-md"
                        style={{
                          background: v.snapshot_restored
                            ? "rgba(16, 185, 129, 0.88)"
                            : "rgba(244, 63, 94, 0.86)",
                        }}
                      >
                        {v.snapshot_restored ? "快照已还原" : "已失效"}
                      </span>
                    )}
                    {v.invalid && (
                      <div className="absolute bottom-2 left-2 flex items-center gap-1">
                        <button
                          type="button"
                          disabled={rescuingFavBvid === v.bvid}
                          onClick={async (e) => {
                            e.stopPropagation();
                            setRescuingFavBvid(v.bvid);
                            try {
                              const meta = await api.recoverInvalidVideoMeta(
                                v.bvid,
                                v.aid,
                              );
                              if (meta && meta.title && meta.title !== "已失效视频") {
                                setFavMedias((prev) =>
                                  prev.map((x) =>
                                    x.bvid === v.bvid
                                      ? {
                                          ...x,
                                          title: meta.title,
                                          cover: meta.cover || x.cover,
                                          owner_name: meta.owner_name || x.owner_name,
                                          owner_mid: meta.owner_mid || x.owner_mid,
                                          snapshot_restored: true,
                                          badge: "快照已还原",
                                        }
                                      : x,
                                  ),
                                );
                                toast.success(`已捞回原信息：${meta.title}`);
                              } else {
                                toast.info("未在公开缓存中找到，可点「搜补档」检索全网");
                              }
                            } catch (err) {
                              toast.error(String(err));
                            } finally {
                              setRescuingFavBvid(null);
                            }
                          }}
                          className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-white flex items-center gap-1 pressable backdrop-blur-md"
                          style={{ background: "rgba(0, 174, 236, 0.86)" }}
                        >
                          <ArchiveRestore size={10} /> 捞尸
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            const q =
                              v.title && v.title !== "已失效视频"
                                ? `${v.title} ${v.owner_name}`.trim()
                                : v.bvid;
                            api
                              .openExternalUrl(
                                `https://www.bing.com/search?q=${encodeURIComponent(`${q} bilibili 补档`)}`,
                              )
                              .catch(() => {});
                          }}
                          className="px-2 py-0.5 rounded-md text-[10px] font-semibold text-white flex items-center gap-1 pressable backdrop-blur-md"
                          style={{ background: "rgba(18, 20, 26, 0.78)" }}
                        >
                          <ExternalLink size={10} /> 搜补档
                        </button>
                      </div>
                    )}
                    {section.startsWith("fav:") &&
                      !activeFavFolder?.fav_state &&
                      v.aid > 0 && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveFromFav(
                              Number(section.slice(4)),
                              v.aid,
                              v.bvid,
                            );
                          }}
                          title="从当前收藏夹移出"
                        className="absolute top-2 right-2 w-7.5 h-7.5 rounded-lg flex items-center justify-center text-white opacity-0 group-hover:opacity-100 transition-opacity pressable"
                        style={{ background: "rgba(18, 20, 26, 0.76)" }}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                    {v.duration > 0 && (
                      <span
                        className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-[5px] text-[10.5px] text-white tabular"
                        style={{ background: "rgba(16, 18, 22, 0.68)" }}
                      >
                        {formatDuration(v.duration)}
                      </span>
                    )}
                  </div>
                  <h3 className="mt-2 text-[13px] font-semibold line-clamp-2 leading-snug group-hover:text-[var(--brand)] transition-colors">
                    {v.title}
                  </h3>
                  <button
                    type="button"
                    onClick={(e) => {
                      if (v.owner_mid > 0) {
                        e.stopPropagation();
                        onOpenUpSpace(v.owner_mid, v.owner_name);
                      }
                    }}
                    className="mt-1 text-[12px] truncate block hover:text-[var(--brand)]"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    {v.owner_name}
                  </button>
                </article>
              ))}
            </div>
            {favHasMore && (
              <div
                ref={sentinelRef}
                className="h-14 flex items-center justify-center gap-2 text-[12px]"
                style={{ color: "var(--fg-muted)" }}
              >
                {loadingMore ? (
                  <>
                    <RotateCw
                      size={13}
                      className="animate-spin"
                      style={{ color: "var(--brand)" }}
                    />
                    <span>正在自动加载更多收藏…</span>
                  </>
                ) : (
                  <span className="opacity-50">继续下滑自动加载</span>
                )}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
