import { useCallback, useEffect, useState } from "react";
import { motion } from "motion/react";
import {
  UserPlus,
  Check,
  Users,
  Film,
  Bookmark,
  Coins,
  Play,
  Clock,
  FolderHeart,
  Trash2,
  Search,
  Layers,
  BellRing,
  Bell,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type BangumiDetail,
  type BangumiTimelineItem,
  type FavFolder,
  type LiveRoom,
  type LocalHistoryItem,
  type UpCollection,
  type UpSearchItem,
  type UpSpaceBundle,
  type UserProfile,
  type VideoBookmark,
  type VideoCard,
} from "../lib/api";
import { formatCount, formatDuration } from "../lib/format";
import { VideoWall } from "./VideoWall";
import { DynamicFeedView } from "./DynamicFeedView";
import { HorizontalRail } from "./HorizontalRail";
import { LibraryView } from "./LibraryView";

type SpaceTab =
  | "overview"
  | "videos"
  | "collections"
  | "dynamic"
  | "fav"
  | "bangumi"
  | "following";
type UpVideoOrder = "pubdate" | "click" | "stow";

interface UpSpaceViewProps {
  mid: number;
  selfProfile?: UserProfile | null;
  fallbackName?: string;
  refreshToken?: number;
  hideDynamicAds?: boolean;
  blockedUpMids?: number[];
  blockedKeywords?: string;
  gridCols?: number;
  hoverVideoPreview?: boolean;
  onFollowChanged?: () => void;
  onPlayVideo: (video: VideoCard, initialTime?: number) => void;
  onPlayPlaylist?: (title: string, items: VideoCard[], startIndex?: number) => void;
  onOpenBangumi: (detail: BangumiDetail) => void;
  onOpenLive: (room: LiveRoom) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onToggleWatchLater: (video: VideoCard) => void;
  onQueueAudio?: (video: VideoCard) => void;
  onRequireLogin: () => void;
}

export function UpSpaceView({
  mid,
  selfProfile,
  fallbackName,
  refreshToken = 0,
  hideDynamicAds = true,
  blockedUpMids = [],
  blockedKeywords = "",
  gridCols,
  hoverVideoPreview = true,
  onFollowChanged,
  onPlayVideo,
  onPlayPlaylist,
  onOpenBangumi,
  onOpenLive,
  onOpenUpSpace,
  onToggleWatchLater,
  onQueueAudio,
  onRequireLogin,
}: UpSpaceViewProps) {
  const isSelf = Boolean(selfProfile?.logged_in && selfProfile.mid === mid);
  const [tab, setTab] = useState<SpaceTab>(isSelf ? "overview" : "videos");
  const [order, setOrder] = useState<UpVideoOrder>("pubdate");

  const [bundle, setBundle] = useState<UpSpaceBundle | null>(null);
  const [videos, setVideos] = useState<VideoCard[]>([]);
  const [collections, setCollections] = useState<UpCollection[]>([]);
  const [videoSearchInput, setVideoSearchInput] = useState("");
  const [videoSearchApplied, setVideoSearchApplied] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [following, setFollowing] = useState(false);
  const [specialCare, setSpecialCare] = useState(false);

  // Personal Center Overview data (only loaded when viewing own profile!)
  const [myHistory, setMyHistory] = useState<LocalHistoryItem[]>([]);
  const [myFolders, setMyFolders] = useState<FavFolder[]>([]);
  const [myBangumi, setMyBangumi] = useState<BangumiTimelineItem[]>([]);
  const [myBgPage, setMyBgPage] = useState(1);
  const [myBgHasMore, setMyBgHasMore] = useState(false);
  const [myFollowings, setMyFollowings] = useState<UpSearchItem[]>([]);
  const [myFolPage, setMyFolPage] = useState(1);
  const [myFolHasMore, setMyFolHasMore] = useState(false);
  const [myBookmarks, setMyBookmarks] = useState<VideoBookmark[]>([]);

  useEffect(() => {
    setTab(isSelf ? "overview" : "videos");
  }, [mid, isSelf]);

  const loadVideos = useCallback(
    async (pn: number, append: boolean, ord = order, kw = videoSearchApplied) => {
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const res = await api.getUpSpace(mid, pn, ord, kw);
        setBundle((prev) =>
          append && prev
            ? { ...res, total: Math.max(res.total, prev.total) }
            : res,
        );
        if (!append) setFollowing(res.profile.following);
        setVideos((prev) => {
          if (!append) return res.videos;
          const seen = new Set(prev.map((v) => v.bvid));
          return [...prev, ...res.videos.filter((v) => v.bvid && !seen.has(v.bvid))];
        });
        setPage(pn);
      } catch (e) {
        if (!append) setError(String(e));
        else toast.error(`加载更多投稿失败: ${String(e)}`);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [mid, order, videoSearchApplied],
  );

  useEffect(() => {
    loadVideos(1, false, order, videoSearchApplied);
  }, [mid, order, videoSearchApplied, refreshToken, loadVideos]);

  useEffect(() => {
    api
      .getUpCollections(mid)
      .then((list) => setCollections(list))
      .catch(() => setCollections([]));
    api
      .getSpecialCareUps()
      .then((list) => setSpecialCare(list.some((u) => u.mid === mid)))
      .catch(() => {});
  }, [mid, refreshToken]);

  // Load Personal Center rich data (History + All Fav Folders + My Bangumi + Followings + Bookmarks)
  useEffect(() => {
    if (!isSelf) return;
    api
      .getLibrary()
      .then((b) => setMyHistory(b.history.slice(0, 12)))
      .catch(() => {});
    api
      .getAllFavFolders()
      .then((f) => setMyFolders(f))
      .catch(() => {});
    api
      .getMyBangumi(1)
      .then((bg) => {
        setMyBangumi(bg);
        setMyBgPage(1);
        setMyBgHasMore(bg.length >= 15);
      })
      .catch(() => {});
    api
      .getFollowings(1)
      .then((fl) => {
        setMyFollowings(fl);
        setMyFolPage(1);
        setMyFolHasMore(fl.length >= 40);
      })
      .catch(() => {});
    api
      .getBookmarks()
      .then((bm) => setMyBookmarks(bm))
      .catch(() => {});
  }, [isSelf, refreshToken]);

  const handleToggleFollow = async () => {
    try {
      const msg = await api.actionFollow(mid, !following);
      setFollowing(!following);
      onFollowChanged?.();
      toast.success(msg);
    } catch (e) {
      const m = String(e);
      toast.error(m);
      if (m.includes("登录")) onRequireLogin();
    }
  };

  const handleOpenFolderPlay = async (folder: FavFolder) => {
    try {
      const [items] = await api.getFavFolderMedias(folder.id, 1, "");
      if (items.length === 0) {
        toast.info("这个收藏夹里暂无视频");
        return;
      }
      if (onPlayPlaylist) onPlayPlaylist(folder.title, items, 0);
      else onPlayVideo(items[0]);
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleOpenBangumiItem = async (seasonId: number) => {
    try {
      const d = await api.getBangumiDetail(seasonId);
      if (d.episodes.length > 0) onOpenBangumi(d);
      else toast.info("暂无可播放正片");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const canLoadMore =
    !loading && bundle !== null && videos.length < bundle.total;

  const displayName =
    (isSelf ? selfProfile?.uname : null) ||
    bundle?.profile.name ||
    fallbackName ||
    `UP #${mid}`;
  const displayFace =
    (isSelf ? selfProfile?.face : null) || bundle?.profile.face || "";
  const displaySign =
    (isSelf ? selfProfile?.sign : null) || bundle?.profile.sign || "";
  const displayFollowers = isSelf
    ? selfProfile?.follower_count || bundle?.profile.followers || 0
    : bundle?.profile.followers || 0;

  const tabs: [SpaceTab, string][] = isSelf
    ? [
        ["overview", "主页概览"],
        ["fav", `收藏夹 (${myFolders.length})`],
        ["bangumi", `追番 (${myBangumi.length})`],
        ["dynamic", "我的动态"],
        ["following", `关注 (${selfProfile?.following_count || myFollowings.length})`],
        ["videos", `投稿 (${bundle?.total || videos.length})`],
        ...(collections.length > 0
          ? ([["collections", `合集 (${collections.length})`]] as [SpaceTab, string][])
          : []),
      ]
    : [
        ["videos", `投稿视频 (${bundle?.total || videos.length})`],
        ...(collections.length > 0
          ? ([["collections", `合集与系列 (${collections.length})`]] as [SpaceTab, string][])
          : []),
        ["dynamic", "UP 主动态"],
      ];

  return (
    <div className="space-y-6 pb-16">
      {/* Floating Liquid Glass Large-R Personal / UP Space Banner */}
      <section className="lg-island rounded-[28px] p-5 md:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="relative z-10 flex items-center gap-4 min-w-0">
          {displayFace ? (
            <img
              src={displayFace}
              alt={displayName}
              className="w-16 h-16 rounded-full object-cover shrink-0 shadow-md"
            />
          ) : (
            <div
              className="w-16 h-16 rounded-full shrink-0 animate-pulse"
              style={{ background: "var(--skeleton)" }}
            />
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex items-center flex-wrap gap-2">
              <h1 className="text-[20px] font-bold tracking-[-0.02em] truncate">
                {displayName}
              </h1>
              {isSelf && selfProfile && selfProfile.level > 0 && (
                <span
                  className="px-2 py-0.5 rounded-md text-[10.5px] font-mono font-bold"
                  style={{
                    background: "var(--brand-soft)",
                    color: "var(--brand)",
                  }}
                >
                  LV{selfProfile.level}
                </span>
              )}
              {isSelf && selfProfile?.vip_label && (
                <span
                  className="px-2 py-0.5 rounded-md text-[10.5px] font-semibold"
                  style={{
                    background: "var(--accent-soft)",
                    color: "var(--accent)",
                  }}
                >
                  {selfProfile.vip_label}
                </span>
              )}
            </div>
            {displaySign && (
              <p
                className="text-[12.5px] line-clamp-2 max-w-2xl leading-relaxed"
                style={{ color: "var(--fg-secondary)" }}
              >
                {displaySign}
              </p>
            )}
            <div
              className="flex items-center flex-wrap gap-4 text-[12px] tabular pt-0.5"
              style={{ color: "var(--fg-muted)" }}
            >
              {isSelf && selfProfile && (
                <span className="flex items-center gap-1">
                  <Users size={12} />
                  {formatCount(selfProfile.following_count)} 关注
                </span>
              )}
              <span className="flex items-center gap-1">
                <Users size={12} />
                {formatCount(displayFollowers)} 粉丝
              </span>
              <span className="flex items-center gap-1">
                <Film size={12} />
                {bundle?.total || videos.length} 投稿
              </span>
              {isSelf && selfProfile && (
                <span className="flex items-center gap-1">
                  <Coins size={12} style={{ color: "var(--brand)" }} />
                  {selfProfile.coins} 硬币
                </span>
              )}
            </div>
          </div>
        </div>

        {!isSelf && (
          <div className="relative z-10 flex items-center gap-2 shrink-0">
            <button
              onClick={async () => {
                try {
                  const next = await api.toggleSpecialCareUp(
                    mid,
                    displayName,
                    bundle?.profile.face || "",
                  );
                  setSpecialCare(next);
                  toast.success(
                    next
                      ? `已开启「${displayName}」开播与新稿桌面推送雷达`
                      : `已取消特别关心「${displayName}」`,
                  );
                } catch (e) {
                  toast.error(String(e));
                }
              }}
              title="开播 / 发新稿时弹出 Windows 系统桌面通知"
              className={`h-9.5 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable ${
                specialCare ? "lg-lens" : "lg-surface"
              }`}
              style={{
                color: specialCare
                  ? "var(--lens-fg)"
                  : "var(--fg-secondary)",
              }}
            >
              {specialCare ? <BellRing size={14} /> : <Bell size={14} />}
              <span>{specialCare ? "特别关心已开" : "特别关心"}</span>
            </button>
            <button
              onClick={handleToggleFollow}
              className={`h-9.5 px-5 rounded-full text-[13px] font-semibold flex items-center gap-1.5 pressable ${
                following ? "lg-surface" : "lg-accent-btn"
              }`}
              style={{
                color: following ? "var(--fg)" : "var(--surface-active-fg)",
              }}
            >
              {following ? <Check size={14} /> : <UserPlus size={14} />}
              <span>{following ? "已关注" : "关注 UP 主"}</span>
            </button>
          </div>
        )}
      </section>

      {/* Space Navigation Tabs + In-Space Video Search + Video Sort Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HorizontalRail innerClassName="flex items-center gap-1 py-0.5">
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
            {tabs.map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className="relative z-10 h-8 px-4 rounded-full text-[12.5px] shrink-0 pressable"
                  style={{
                    color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="space-tab-lens"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      className="lg-lens absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        </HorizontalRail>

        {tab === "videos" && (
          <div className="flex flex-wrap items-center gap-2 text-[12px]">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setVideoSearchApplied(videoSearchInput.trim());
              }}
              className="lg-capsule h-8.5 px-3 rounded-full flex items-center gap-1.5"
            >
              <Search size={12.5} className="relative z-10 opacity-60" />
              <input
                value={videoSearchInput}
                onChange={(e) => {
                  setVideoSearchInput(e.target.value);
                  if (!e.target.value.trim() && videoSearchApplied) {
                    setVideoSearchApplied("");
                  }
                }}
                placeholder="搜 TA 的投稿…"
                className="relative z-10 w-32 bg-transparent outline-none text-[12px]"
                style={{ color: "var(--fg)" }}
              />
            </form>
            <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5">
              {(
                [
                  ["pubdate", "最新发布"],
                  ["click", "最多播放"],
                  ["stow", "最多收藏"],
                ] as [UpVideoOrder, string][]
              ).map(([id, label]) => {
                const active = order === id;
                return (
                  <button
                    key={id}
                    onClick={() => setOrder(id)}
                    className={`relative z-10 h-7 px-3 rounded-full pressable ${
                      active ? "lg-lens" : ""
                    }`}
                    style={{
                      color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    <span className="relative z-10">{label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* TAB: UP COLLECTIONS & SERIES (合集与系列) */}
      {tab === "collections" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {collections.map((col) => (
            <div
              key={`${col.kind}-${col.id}`}
              className="lg-surface rounded-[18px] p-3.5 space-y-3"
            >
              <div className="flex items-start gap-3">
                {col.cover && (
                  <img
                    src={col.cover}
                    alt=""
                    className="w-28 aspect-[16/9] rounded-xl object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--brand-ink)" }}>
                    <Layers size={11.5} />
                    <span>{col.kind === "season" ? "合集" : "系列"} · 共 {col.total} 个视频</span>
                  </div>
                  <h3 className="text-[14px] font-bold line-clamp-2 leading-snug">
                    {col.title}
                  </h3>
                  {col.videos.length > 0 && (
                    <button
                      onClick={() =>
                        onPlayPlaylist
                          ? onPlayPlaylist(col.title, col.videos, 0)
                          : onPlayVideo(col.videos[0])
                      }
                      className="lg-accent-btn mt-1 h-7 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 pressable"
                    >
                      <Play size={11} fill="currentColor" strokeWidth={0} /> 连播合集
                    </button>
                  )}
                </div>
              </div>
              {col.videos.length > 0 && (
                <div className="space-y-1 pt-2 border-t border-[var(--divider)]">
                  {col.videos.slice(0, 4).map((v) => (
                    <button
                      key={v.bvid}
                      onClick={() => onPlayVideo(v)}
                      className="w-full text-left text-[12px] py-1 px-2 rounded-lg hover:bg-[var(--surface-hover)] truncate block pressable"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      · {v.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* TAB 0: PERSONAL OVERVIEW (Rich Hub — NEVER Empty!) */}
      {tab === "overview" && isSelf && (
        <div className="space-y-8">
          {/* 1. Recent History Horizontal Rail */}
          {myHistory.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[14.5px] font-semibold flex items-center gap-2">
                  <Clock size={15} style={{ color: "var(--brand)" }} />
                  最近观看
                </h2>
              </div>
              <HorizontalRail innerClassName="flex items-stretch gap-3.5 pb-1">
                {myHistory.map((h) => (
                  <article
                    key={`oh-${h.bvid}`}
                    onClick={() =>
                      onPlayVideo({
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
                      })
                    }
                    className="video-tile group w-[224px] shrink-0 cursor-pointer select-none"
                  >
                    <div
                      className="relative aspect-[16/9] rounded-[11px] overflow-hidden"
                      style={{ background: "var(--skeleton)" }}
                    >
                      {h.cover && (
                        <img
                          src={h.cover}
                          alt={h.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      )}
                      {h.duration > 0 && (
                        <span
                          className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10.5px] text-white tabular"
                          style={{ background: "rgba(16,18,22,0.7)" }}
                        >
                          {formatDuration(h.duration)}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-[12.5px] font-semibold line-clamp-2 leading-snug group-hover:text-[var(--brand)]">
                      {h.title}
                    </h3>
                    <div
                      className="text-[11.5px] truncate mt-0.5"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {h.owner_name}
                    </div>
                  </article>
                ))}
              </HorizontalRail>
            </section>
          )}

          {/* 2. Favorite Folders Quick Grid */}
          {myFolders.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[14.5px] font-semibold flex items-center gap-2">
                  <Bookmark size={15} style={{ color: "var(--brand)" }} />
                  我的收藏夹 ({myFolders.length})
                </h2>
                <button
                  onClick={() => setTab("fav")}
                  className="text-[12px] font-medium hover:text-[var(--brand)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  管理全部 →
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {myFolders.slice(0, 8).map((f) => (
                  <div
                    key={f.id}
                    className="p-3.5 rounded-[16px] flex items-center justify-between gap-2 transition-colors hover:bg-[var(--surface)]"
                    style={{ border: "1px solid var(--divider)" }}
                  >
                    <button
                      onClick={() => setTab("fav")}
                      className="flex items-center gap-2.5 min-w-0 text-left flex-1"
                    >
                      <span
                        className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                        style={{
                          background: "var(--brand-soft)",
                          color: "var(--brand)",
                        }}
                      >
                        <FolderHeart size={16} />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold truncate">
                          {f.title}
                        </div>
                        <div
                          className="text-[11.5px] tabular"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {f.media_count} 个视频
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => handleOpenFolderPlay(f)}
                      title="一键连播该收藏夹"
                      className="lg-surface w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-active)] hover:text-[var(--surface-active-fg)] shrink-0"
                    >
                      <Play size={13} fill="currentColor" strokeWidth={0} className="translate-x-[1px]" />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 3. Video Timestamp Bookmarks */}
          {myBookmarks.length > 0 && (
            <section className="space-y-2.5">
              <h2 className="text-[14.5px] font-semibold flex items-center gap-2">
                <Bookmark size={15} style={{ color: "var(--accent)" }} />
                我的时间戳书签 ({myBookmarks.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {myBookmarks.slice(0, 6).map((bm) => (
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
                        className="inline-block px-1.5 py-0.5 rounded text-[10.5px] font-mono font-semibold"
                        style={{
                          background: "var(--brand-soft)",
                          color: "var(--brand)",
                        }}
                      >
                        @{formatDuration(bm.time)}
                      </span>
                      <div className="text-[12.5px] font-semibold truncate group-hover:text-[var(--brand)]">
                        {bm.note || bm.title}
                      </div>
                      <div
                        className="text-[11px] truncate"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {bm.title}
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        api.deleteBookmark(bm.id);
                        setMyBookmarks((prev) =>
                          prev.filter((x) => x.id !== bm.id),
                        );
                      }}
                      title="删除书签"
                      className="w-7 h-7 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-[var(--surface-hover)] shrink-0"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 4. My Bangumi Horizontal Poster Rail */}
          {myBangumi.length > 0 && (
            <section className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-[14.5px] font-semibold">正在追番</h2>
                <button
                  onClick={() => setTab("bangumi")}
                  className="text-[12px] font-medium hover:text-[var(--brand)]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  查看全部 →
                </button>
              </div>
              <HorizontalRail innerClassName="flex items-stretch gap-4 pb-1">
                {myBangumi.slice(0, 12).map((b) => (
                  <article
                    key={`obg-${b.season_id}`}
                    onClick={() => handleOpenBangumiItem(b.season_id)}
                    className="video-tile group w-[142px] shrink-0 cursor-pointer select-none"
                  >
                    <div
                      className="relative aspect-[3/4] rounded-[11px] overflow-hidden"
                      style={{ background: "var(--skeleton)" }}
                    >
                      {b.cover && (
                        <img
                          src={b.cover}
                          alt={b.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      )}
                      {b.pub_index && (
                        <span
                          className="absolute bottom-1.5 left-1.5 right-1.5 px-1.5 py-0.5 rounded text-[10px] text-white truncate"
                          style={{ background: "rgba(16,18,22,0.72)" }}
                        >
                          {b.pub_index}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-1.5 text-[12.5px] font-semibold line-clamp-1 group-hover:text-[var(--brand)]">
                      {b.title}
                    </h3>
                  </article>
                ))}
              </HorizontalRail>
            </section>
          )}
        </div>
      )}

      {/* TAB: FAVORITE FOLDERS */}
      {tab === "fav" && isSelf && (
        <LibraryView
          initialSection="fav"
          refreshToken={refreshToken}
          onPlayVideo={onPlayVideo}
          onPlayPlaylist={onPlayPlaylist}
          onOpenUpSpace={onOpenUpSpace}
        />
      )}

      {/* TAB: MY BANGUMI */}
      {tab === "bangumi" && isSelf && (
        myBangumi.length === 0 ? (
          <div
            className="py-20 text-center text-[13px]"
            style={{ color: "var(--fg-muted)" }}
          >
            还没有追番记录
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
              {myBangumi.map((b) => (
                <article
                  key={`bg-${b.season_id}`}
                  onClick={() => handleOpenBangumiItem(b.season_id)}
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="relative aspect-[3/4] rounded-[12px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {b.cover && (
                      <img
                        src={b.cover}
                        alt={b.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    )}
                  </div>
                  <h3 className="mt-2 text-[13px] font-semibold line-clamp-2 group-hover:text-[var(--brand)]">
                    {b.title}
                  </h3>
                  {b.pub_index && (
                    <div
                      className="text-[11.5px] truncate mt-0.5"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {b.pub_index}
                    </div>
                  )}
                </article>
              ))}
            </div>
            {myBgHasMore && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const next = myBgPage + 1;
                      const list = await api.getMyBangumi(next);
                      setMyBangumi((prev) => {
                        const seen = new Set(prev.map((x) => x.season_id));
                        return [
                          ...prev,
                          ...list.filter((x) => !seen.has(x.season_id)),
                        ];
                      });
                      setMyBgPage(next);
                      setMyBgHasMore(list.length >= 15);
                    } catch (e) {
                      toast.error(String(e));
                    }
                  }}
                  className="lg-surface h-9 px-5 rounded-full text-[12.5px] font-medium pressable"
                >
                  加载更多追番
                </button>
              </div>
            )}
          </div>
        )
      )}

      {/* TAB: MY FOLLOWINGS */}
      {tab === "following" && isSelf && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {myFollowings.map((u) => (
              <button
                key={u.mid}
                onClick={() => onOpenUpSpace(u.mid, u.uname)}
                className="p-3.5 rounded-[16px] flex items-center gap-3 text-left pressable hover:bg-[var(--surface)] transition-colors"
                style={{ border: "1px solid var(--divider)" }}
              >
                {u.face && (
                  <img
                    src={u.face}
                    alt=""
                    className="w-11 h-11 rounded-full object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] font-semibold truncate">
                    {u.uname}
                  </div>
                  <div
                    className="text-[12px] line-clamp-1 mt-0.5"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {u.sign || "点击进入主页"}
                  </div>
                </div>
              </button>
            ))}
          </div>
          {myFolHasMore && (
            <div className="flex justify-center">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const next = myFolPage + 1;
                    const list = await api.getFollowings(next);
                    setMyFollowings((prev) => {
                      const seen = new Set(prev.map((x) => x.mid));
                      return [...prev, ...list.filter((x) => !seen.has(x.mid))];
                    });
                    setMyFolPage(next);
                    setMyFolHasMore(list.length >= 40);
                  } catch (e) {
                    toast.error(String(e));
                  }
                }}
                className="lg-surface h-9 px-5 rounded-full text-[12.5px] font-medium pressable"
              >
                加载更多关注
              </button>
            </div>
          )}
        </div>
      )}

      {/* TAB: DYNAMIC POSTS (Both Self & Other UPs!) */}
      {tab === "dynamic" && (
        <DynamicFeedView
          hostMid={mid}
          refreshToken={refreshToken}
          hideDynamicAds={hideDynamicAds}
          blockedUpMids={blockedUpMids}
          blockedKeywords={blockedKeywords}
          onPlayVideo={onPlayVideo}
          onOpenBangumi={onOpenBangumi}
          onOpenLive={onOpenLive}
          onOpenUpSpace={onOpenUpSpace}
          onToggleWatchLater={onToggleWatchLater}
          onOpenLogin={onRequireLogin}
        />
      )}

      {/* TAB: UPLOADS */}
      {tab === "videos" && (
        <VideoWall
          videos={videos}
          loading={loading}
          error={error}
          gridCols={gridCols}
          hoverVideoPreview={hoverVideoPreview}
          onPlayVideo={onPlayVideo}
          onToggleWatchLater={onToggleWatchLater}
          onQueueAudio={onQueueAudio}
          onRetry={() => loadVideos(1, false, order)}
          onLoadMore={
            canLoadMore ? () => loadVideos(page + 1, true, order) : undefined
          }
          loadingMore={loadingMore}
        />
      )}
    </div>
  );
}
