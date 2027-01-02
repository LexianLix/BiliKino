import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import { Users, Film, Radio, Loader2, RotateCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type BangumiDetail,
  type BangumiTimelineItem,
  type LiveRoom,
  type UpSearchItem,
  type UserPreferences,
  type VideoCard,
} from "../lib/api";
import { formatCount } from "../lib/format";
import { VideoWall } from "./VideoWall";
import {
  calcLikeRatioPct,
  FeedPurifyControls,
  purifyVideoList,
} from "./FeedPurifyBar";

type SearchTab = "video" | "bangumi" | "live" | "user";
type SearchOrder = "totalrank" | "click" | "pubdate" | "dm";

const ORDERS: { id: SearchOrder; label: string }[] = [
  { id: "totalrank", label: "综合排序" },
  { id: "click", label: "最多播放" },
  { id: "pubdate", label: "最新发布" },
  { id: "dm", label: "最多弹幕" },
];

const DURATIONS: { id: number; label: string }[] = [
  { id: 0, label: "全部时长" },
  { id: 1, label: "10分钟以下" },
  { id: 2, label: "10–30分钟" },
  { id: 3, label: "30–60分钟" },
  { id: 4, label: "60分钟以上" },
];

const SEARCH_TIDS: { id: number; label: string }[] = [
  { id: 0, label: "全部分区" },
  { id: 1, label: "动画" },
  { id: 4, label: "游戏" },
  { id: 36, label: "知识" },
  { id: 188, label: "科技" },
  { id: 3, label: "音乐" },
  { id: 160, label: "生活" },
  { id: 181, label: "影视" },
  { id: 119, label: "鬼畜" },
];

interface SearchResultsViewProps {
  keyword: string;
  refreshToken?: number;
  prefs?: UserPreferences;
  onUpdatePrefs?: (patch: Partial<UserPreferences>) => void;
  followedMids?: Set<number>;
  blockedUpMids?: number[];
  blockedKeywords?: string;
  onPlayVideo: (video: VideoCard) => void;
  onOpenInTab?: (video: VideoCard) => void;
  onOpenBangumi?: (detail: BangumiDetail) => void;
  onOpenLive?: (room: LiveRoom) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onToggleWatchLater: (video: VideoCard) => void;
  onQueueAudio?: (video: VideoCard) => void;
  onBlockUp?: (mid: number, name: string) => void;
}

export function SearchResultsView({
  keyword,
  refreshToken = 0,
  prefs,
  onUpdatePrefs,
  followedMids,
  blockedUpMids = [],
  blockedKeywords = "",
  onPlayVideo,
  onOpenInTab,
  onOpenBangumi,
  onOpenLive,
  onOpenUpSpace,
  onToggleWatchLater,
  onQueueAudio,
  onBlockUp,
}: SearchResultsViewProps) {
  const [tab, setTab] = useState<SearchTab>("video");
  const [order, setOrder] = useState<SearchOrder>("totalrank");
  const [durationFilter, setDurationFilter] = useState<number>(0);
  const [tidFilter, setTidFilter] = useState<number>(0);
  const [videos, setVideos] = useState<VideoCard[]>([]);
  const [bangumis, setBangumis] = useState<BangumiTimelineItem[]>([]);
  const [lives, setLives] = useState<LiveRoom[]>([]);
  const [users, setUsers] = useState<UpSearchItem[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [openingSeasonId, setOpeningSeasonId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadReqIdRef = useRef(0);

  const purifySearch = Boolean(prefs?.search_purify_enabled);

  const { displayedVideos, purifiedHidden } = useMemo(() => {
    let list = videos;
    let hidden = 0;
    const exemptFollowed = prefs?.exempt_followed_ups !== false;
    if (prefs) {
      const res = purifyVideoList(list, prefs, followedMids);
      list = res.items;
      hidden += res.hiddenCount;
    }
    if (purifySearch) {
      // Remove <120s short clips & deduplicate copycat titles (respecting followed UP exemption),
      // then re-rank per page slice (size 20) so loading page 2+ never scrambles cards already scrolled past!
      const seenTitles = new Set<string>();
      const cleaned: VideoCard[] = [];
      for (const v of list) {
        const isExempt =
          exemptFollowed &&
          followedMids &&
          v.owner_mid > 0 &&
          followedMids.has(v.owner_mid);
        if (!isExempt && v.duration > 0 && v.duration < 120) {
          hidden++;
          continue;
        }
        const normTitle = v.title
          .toLowerCase()
          .replace(/[\s【】[\]()（）!！?？.,，。·\-_]+/g, "")
          .slice(0, 22);
        if (!isExempt && normTitle.length >= 8 && seenTitles.has(normTitle)) {
          hidden++;
          continue;
        }
        if (normTitle.length >= 8) seenTitles.add(normTitle);
        cleaned.push(v);
      }
      const ranked: VideoCard[] = [];
      const PAGE_CHUNK = 20;
      for (let i = 0; i < cleaned.length; i += PAGE_CHUNK) {
        const slice = cleaned.slice(i, i + PAGE_CHUNK);
        slice.sort((a, b) => {
          const ra = calcLikeRatioPct(a) ?? 0;
          const rb = calcLikeRatioPct(b) ?? 0;
          const scoreA = ra * Math.log10((a.views || 10) + 10);
          const scoreB = rb * Math.log10((b.views || 10) + 10);
          return scoreB - scoreA;
        });
        ranked.push(...slice);
      }
      list = ranked;
    }
    return { displayedVideos: list, purifiedHidden: hidden };
  }, [videos, prefs, followedMids, purifySearch]);

  const load = useCallback(
    async (pn: number, append: boolean) => {
      if (!keyword.trim()) return;
      const reqId = ++loadReqIdRef.current;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
        setHasMore(true);
      }
      try {
        if (tab === "video") {
          const list = await api.searchVideos(
            keyword,
            pn,
            order,
            durationFilter,
            tidFilter,
          );
          if (reqId !== loadReqIdRef.current) return;
          setVideos((prev) => {
            if (!append) return list;
            const seen = new Set(prev.map((x) => x.bvid));
            return [...prev, ...list.filter((x) => x.bvid && !seen.has(x.bvid))];
          });
          setHasMore(list.length >= 10);
        } else if (tab === "bangumi") {
          const list = await api.searchBangumi(keyword, pn);
          if (reqId !== loadReqIdRef.current) return;
          setBangumis((prev) => {
            if (!append) return list;
            const seen = new Set(prev.map((x) => x.season_id));
            return [...prev, ...list.filter((x) => !seen.has(x.season_id))];
          });
          setHasMore(list.length >= 10);
        } else if (tab === "live") {
          const list = await api.searchLive(keyword, pn);
          if (reqId !== loadReqIdRef.current) return;
          setLives((prev) => {
            if (!append) return list;
            const seen = new Set(prev.map((x) => x.room_id));
            return [...prev, ...list.filter((x) => !seen.has(x.room_id))];
          });
          setHasMore(list.length >= 10);
        } else {
          const list = await api.searchUsers(keyword, pn);
          if (reqId !== loadReqIdRef.current) return;
          setUsers((prev) => {
            if (!append) return list;
            const seen = new Set(prev.map((x) => x.mid));
            return [...prev, ...list.filter((x) => !seen.has(x.mid))];
          });
          setHasMore(list.length >= 10);
        }
        setPage(pn);
      } catch (e) {
        if (reqId !== loadReqIdRef.current) return;
        setError(String(e));
        setHasMore(false);
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [keyword, tab, order, durationFilter, tidFilter],
  );

  useEffect(() => {
    load(1, false);
  }, [load, refreshToken]);

  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => load(page + 1, true);

  // Automatic infinite scroll for Bangumi / Live / UP tabs
  useEffect(() => {
    if (tab === "video") return;
    const el = sentinelRef.current;
    if (!el || !hasMore || loading || loadingMore) return;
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
  }, [tab, hasMore, loading, loadingMore, bangumis.length, lives.length, users.length]);

  const handleOpenSeason = async (item: BangumiTimelineItem) => {
    if (openingSeasonId !== null || !onOpenBangumi) return;
    setOpeningSeasonId(item.season_id);
    try {
      const detail = await api.getBangumiDetail(item.season_id);
      if (detail.episodes.length === 0) {
        toast.info("该番剧暂无可播放正片剧集");
        return;
      }
      onOpenBangumi(detail);
    } catch (e) {
      toast.error(String(e));
    } finally {
      setOpeningSeasonId(null);
    }
  };

  return (
    <div className="space-y-5 pb-16">
      {/* Compact Unified Segmented Switch with Glass Lens + Native B站 Duration & Partition Filters */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5">
            {(
              [
                ["video", "视频"],
                ["bangumi", "番剧 · 影视"],
                ["live", "直播间"],
                ["user", "UP 主"],
              ] as [SearchTab, string][]
            ).map(([id, label]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className="relative z-10 h-8 px-4 rounded-full text-[12.5px] pressable"
                  style={{
                    color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="search-tab-lens"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      className="lg-lens absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>

          {tab === "video" && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {ORDERS.map((o) => {
                const active = order === o.id;
                return (
                  <button
                    key={o.id}
                    onClick={() => setOrder(o.id)}
                    className="h-8 px-3 rounded-full text-[12px] pressable"
                    style={{
                      background: active ? "var(--surface-active)" : "transparent",
                      color: active ? "var(--surface-active-fg)" : "var(--fg-secondary)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {o.label}
                  </button>
                );
              })}
              {prefs && onUpdatePrefs && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdatePrefs({ search_purify_enabled: !purifySearch })
                    }
                    title="一键去短切片（<2分钟）、去重同标题营销搬运，并按赞播比高质量二次重排"
                    className={`h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 pressable ${
                      purifySearch ? "lg-accent-btn" : "lg-surface"
                    }`}
                    style={{
                      color: purifySearch
                        ? "var(--surface-active-fg)"
                        : "var(--fg-secondary)",
                    }}
                  >
                    <Sparkles size={12} />
                    <span>去切片重排</span>
                  </button>
                  <FeedPurifyControls
                    prefs={prefs}
                    onUpdatePrefs={onUpdatePrefs}
                    hiddenCount={purifiedHidden}
                  />
                </>
              )}
            </div>
          )}
        </div>

        {tab === "video" && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11.5px]">
            <div className="flex items-center gap-1 flex-wrap">
              {DURATIONS.map((d) => {
                const active = durationFilter === d.id;
                return (
                  <button
                    key={d.id}
                    onClick={() => setDurationFilter(d.id)}
                    className="h-7 px-2.5 rounded-full pressable"
                    style={{
                      background: active ? "var(--surface-active)" : "transparent",
                      color: active ? "var(--surface-active-fg)" : "var(--fg-muted)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>
            <div
              className="w-px h-4 hidden md:block"
              style={{ background: "var(--divider)" }}
            />
            <div className="flex items-center gap-1 flex-wrap">
              {SEARCH_TIDS.map((t) => {
                const active = tidFilter === t.id;
                return (
                  <button
                    key={t.id}
                    onClick={() => setTidFilter(t.id)}
                    className="h-7 px-2.5 rounded-full pressable"
                    style={{
                      background: active ? "var(--surface-active)" : "transparent",
                      color: active ? "var(--surface-active-fg)" : "var(--fg-muted)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {tab === "video" ? (
        <VideoWall
          videos={displayedVideos}
          loading={loading}
          error={error}
          gridCols={prefs?.grid_columns}
          hoverVideoPreview={prefs?.hover_video_preview !== false}
          purifiedHiddenCount={purifiedHidden}
          onResetPurify={
            onUpdatePrefs
              ? () =>
                  onUpdatePrefs({
                    search_purify_enabled: false,
                    hide_charging_videos: false,
                    min_like_ratio: 0,
                    min_rcmd_likes: 0,
                    min_rcmd_duration: 0,
                    min_rcmd_views: 0,
                    hide_short_vertical: false,
                  })
              : undefined
          }
          onFreshBatch={
            !loading && hasMore ? () => load(page + 1, true) : () => load(1, false)
          }
          blockedUpMids={blockedUpMids}
          blockedKeywords={blockedKeywords}
          onPlayVideo={onPlayVideo}
          onOpenInTab={onOpenInTab}
          onOpenUpSpace={onOpenUpSpace}
          onToggleWatchLater={onToggleWatchLater}
          onQueueAudio={onQueueAudio}
          onBlockUp={onBlockUp}
          onRetry={() => load(1, false)}
          onLoadMore={
            !loading && hasMore ? () => load(page + 1, true) : undefined
          }
          loadingMore={loadingMore}
        />
      ) : tab === "bangumi" ? (
        loading && bangumis.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[3/4] rounded-[20px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            ))}
          </div>
        ) : error && bangumis.length === 0 ? (
          <div className="py-24 text-center space-y-3">
            <div className="text-[13.5px]" style={{ color: "var(--fg-secondary)" }}>
              {error}
            </div>
            <button
              onClick={() => load(1, false)}
              className="lg-surface h-9 px-4 rounded-full text-[12.5px] pressable"
            >
              重试
            </button>
          </div>
        ) : bangumis.length === 0 ? (
          <div
            className="py-24 text-center text-[13.5px]"
            style={{ color: "var(--fg-muted)" }}
          >
            没有找到相关番剧或影视
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
              {bangumis.map((item) => (
                <article
                  key={`sbg-${item.season_id}`}
                  onClick={() => handleOpenSeason(item)}
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="lg-media-frame relative aspect-[3/4] rounded-[20px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {item.cover && (
                      <img
                        src={item.cover}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
                      style={{
                        background:
                          "linear-gradient(to top, rgba(0,0,0,0.78), transparent)",
                      }}
                    />
                    {item.badge && (
                      <span
                        className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white"
                        style={{ background: "var(--accent)" }}
                      >
                        {item.badge}
                      </span>
                    )}
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-[11px] text-white">
                      <span className="truncate">{item.pub_index}</span>
                      {item.follows && (
                        <span className="font-semibold text-amber-300 shrink-0 ml-1">
                          {item.follows}
                        </span>
                      )}
                    </div>
                    {openingSeasonId === item.season_id && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <Loader2 size={22} className="animate-spin text-white" />
                      </div>
                    )}
                  </div>
                  <h3 className="mt-2 text-[13.5px] font-semibold line-clamp-2 leading-snug group-hover:text-[var(--brand)] transition-colors">
                    {item.title}
                  </h3>
                </article>
              ))}
            </div>
            {hasMore && (
              <div
                ref={sentinelRef}
                className="h-14 flex items-center justify-center gap-2 text-[12px]"
                style={{ color: "var(--fg-muted)" }}
              >
                {loadingMore && (
                  <>
                    <RotateCw
                      size={13}
                      className="animate-spin"
                      style={{ color: "var(--brand)" }}
                    />
                    <span>正在加载更多番剧…</span>
                  </>
                )}
              </div>
            )}
          </>
        )
      ) : tab === "live" ? (
        loading && lives.length === 0 ? (
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[16/9] rounded-[20px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            ))}
          </div>
        ) : error && lives.length === 0 ? (
          <div className="py-24 text-center space-y-3">
            <div className="text-[13.5px]" style={{ color: "var(--fg-secondary)" }}>
              {error}
            </div>
            <button
              onClick={() => load(1, false)}
              className="lg-surface h-9 px-4 rounded-full text-[12.5px] pressable"
            >
              重试
            </button>
          </div>
        ) : lives.length === 0 ? (
          <div
            className="py-24 text-center text-[13.5px]"
            style={{ color: "var(--fg-muted)" }}
          >
            没有找到正在开播的直播间
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5 gap-x-5 gap-y-7">
              {lives.map((r) => (
                <article
                  key={`slv-${r.room_id}`}
                  onClick={() => onOpenLive?.(r)}
                  className="video-tile group cursor-pointer select-none"
                >
                  <div
                    className="lg-media-frame relative aspect-[16/9] rounded-[20px] overflow-hidden"
                    style={{ background: "var(--skeleton)" }}
                  >
                    {r.cover && (
                      <img
                        src={r.cover}
                        alt={r.title}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.03]"
                      />
                    )}
                    <span
                      className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10.5px] font-semibold text-white flex items-center gap-1"
                      style={{ background: "var(--accent)" }}
                    >
                      <Radio size={10} /> LIVE
                    </span>
                    {r.online > 0 && (
                      <span
                        className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-md text-[10.5px] text-white tabular"
                        style={{ background: "rgba(16, 18, 22, 0.68)" }}
                      >
                        {formatCount(r.online)}
                      </span>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-start gap-2.5">
                    {r.face && (
                      <img
                        src={r.face}
                        alt=""
                        className="w-8 h-8 rounded-full object-cover shrink-0 mt-0.5"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <h3 className="text-[13.5px] font-semibold line-clamp-1 group-hover:text-[var(--brand)] transition-colors">
                        {r.title}
                      </h3>
                      <div
                        className="text-[12px] truncate mt-0.5"
                        style={{ color: "var(--fg-secondary)" }}
                      >
                        {r.uname} · {r.area_name}
                      </div>
                    </div>
                  </div>
                </article>
              ))}
            </div>
            {hasMore && (
              <div
                ref={sentinelRef}
                className="h-14 flex items-center justify-center gap-2 text-[12px]"
                style={{ color: "var(--fg-muted)" }}
              >
                {loadingMore && (
                  <>
                    <RotateCw
                      size={13}
                      className="animate-spin"
                      style={{ color: "var(--brand)" }}
                    />
                    <span>正在加载更多直播间…</span>
                  </>
                )}
              </div>
            )}
          </>
        )
      ) : loading && users.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 9 }).map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-[22px] animate-pulse"
              style={{ background: "var(--skeleton)" }}
            />
          ))}
        </div>
      ) : error && users.length === 0 ? (
        <div className="py-24 text-center space-y-3">
          <div className="text-[13.5px]" style={{ color: "var(--fg-secondary)" }}>
            {error}
          </div>
          <button
            onClick={() => load(1, false)}
            className="lg-surface h-9 px-4 rounded-full text-[12.5px] pressable"
          >
            重试
          </button>
        </div>
      ) : users.length === 0 ? (
        <div
          className="py-24 text-center text-[13.5px]"
          style={{ color: "var(--fg-muted)" }}
        >
          没有找到相关 UP 主
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {users.map((u) => (
              <button
                key={u.mid}
                onClick={() => onOpenUpSpace(u.mid, u.uname)}
                className="video-tile p-3.5 rounded-[22px] flex items-center gap-3.5 text-left pressable hover:bg-[var(--surface)] transition-colors"
                style={{ border: "1px solid var(--divider)" }}
              >
                {u.face && (
                  <img
                    src={u.face}
                    alt={u.uname}
                    loading="lazy"
                    decoding="async"
                    className="w-12 h-12 rounded-full object-cover shrink-0"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-[14px] font-semibold truncate">
                    {u.uname}
                  </div>
                  {u.sign && (
                    <p
                      className="text-[12px] line-clamp-1"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      {u.sign}
                    </p>
                  )}
                  <div
                    className="flex items-center gap-3 text-[11.5px] tabular"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    <span className="flex items-center gap-1">
                      <Users size={11} />
                      {formatCount(u.fans)} 粉丝
                    </span>
                    <span className="flex items-center gap-1">
                      <Film size={11} />
                      {u.videos} 投稿
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
          {hasMore && (
            <div
              ref={sentinelRef}
              className="h-14 flex items-center justify-center gap-2 text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              {loadingMore && (
                <>
                  <RotateCw
                    size={13}
                    className="animate-spin"
                    style={{ color: "var(--brand)" }}
                  />
                  <span>正在加载更多 UP 主…</span>
                </>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
