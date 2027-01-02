import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { Calendar, Heart, Loader2, LogIn, RotateCw } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type BangumiDay,
  type BangumiDetail,
  type BangumiTimelineItem,
} from "../lib/api";
import { HorizontalRail } from "./HorizontalRail";

const WEEK_NAMES = ["", "周一", "周二", "周三", "周四", "周五", "周六", "周日"];

interface BangumiViewProps {
  refreshToken?: number;
  onOpenSeason: (detail: BangumiDetail) => void;
  onOpenLogin: () => void;
}

type BangumiTab = "anime" | "guochuang" | "index" | "mine";

const INDEX_TYPES = [
  { id: 1, label: "番剧" },
  { id: 4, label: "国创" },
  { id: 2, label: "电影" },
  { id: 3, label: "纪录片" },
  { id: 5, label: "电视剧" },
  { id: 7, label: "综艺" },
];

const INDEX_ORDERS = [
  { id: 3, label: "追番最多" },
  { id: 4, label: "最高评分" },
  { id: 2, label: "最多播放" },
  { id: 0, label: "最近更新" },
];

const INDEX_STATUS = [
  { id: -1, label: "全部状态" },
  { id: 1, label: "已完结" },
  { id: 0, label: "连载中" },
];

const INDEX_AREAS = [
  { id: -1, label: "全部地区" },
  { id: 2, label: "日本" },
  { id: 1, label: "中国大陆" },
  { id: 3, label: "美国" },
];

const CURRENT_YEAR = new Date().getFullYear();
const INDEX_YEARS = [
  { id: "-1", label: "全部年份" },
  ...Array.from({ length: 6 }, (_, i) => {
    const y = CURRENT_YEAR - i;
    return { id: `[${y},${y + 1})`, label: String(y) };
  }),
  {
    id: `[${CURRENT_YEAR - 11},${CURRENT_YEAR - 5})`,
    label: `${CURRENT_YEAR - 11}-${CURRENT_YEAR - 6}`,
  },
];

export function BangumiView({
  refreshToken = 0,
  onOpenSeason,
  onOpenLogin,
}: BangumiViewProps) {
  const [sub, setSub] = useState<BangumiTab>("anime");
  const [days, setDays] = useState<BangumiDay[]>([]);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [mine, setMine] = useState<BangumiTimelineItem[]>([]);
  const [minePage, setMinePage] = useState(1);
  const [mineHasMore, setMineHasMore] = useState(false);
  const [mineLoadingMore, setMineLoadingMore] = useState(false);

  // Multi-filter Bangumi Index state
  const [idxType, setIdxType] = useState(1);
  const [idxOrder, setIdxOrder] = useState(3);
  const [idxFinish, setIdxFinish] = useState(-1);
  const [idxArea, setIdxArea] = useState(-1);
  const [idxYear, setIdxYear] = useState("-1");
  const [idxItems, setIdxItems] = useState<BangumiTimelineItem[]>([]);
  const [idxPage, setIdxPage] = useState(1);
  const [idxHasMore, setIdxHasMore] = useState(false);
  const [idxLoadingMore, setIdxLoadingMore] = useState(false);

  const [loading, setLoading] = useState(true);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const idxReqIdRef = useRef(0);

  const loadIndex = useCallback(
    async (page = 1, append = false) => {
      const reqId = ++idxReqIdRef.current;
      if (append) setIdxLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const [list, more] = await api.getBangumiIndex(
          idxType,
          idxOrder,
          idxArea,
          idxFinish,
          idxYear,
          page,
        );
        if (reqId !== idxReqIdRef.current) return;
        setIdxItems((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((x) => x.season_id));
          return [...prev, ...list.filter((x) => !seen.has(x.season_id))];
        });
        setIdxPage(page);
        setIdxHasMore(more);
      } catch (e) {
        if (reqId !== idxReqIdRef.current) return;
        if (!append) setError(String(e));
        setIdxHasMore(false);
      } finally {
        if (reqId === idxReqIdRef.current) {
          setLoading(false);
          setIdxLoadingMore(false);
        }
      }
    },
    [idxType, idxOrder, idxArea, idxFinish, idxYear],
  );

  const loadMoreMine = useCallback(async () => {
    if (mineLoadingMore || !mineHasMore) return;
    setMineLoadingMore(true);
    try {
      const nextPage = minePage + 1;
      const list = await api.getMyBangumi(nextPage);
      setMine((prev) => {
        const seen = new Set(prev.map((x) => x.season_id));
        return [...prev, ...list.filter((x) => !seen.has(x.season_id))];
      });
      setMinePage(nextPage);
      setMineHasMore(list.length >= 15);
    } catch (e) {
      toast.error(String(e));
      setMineHasMore(false);
    } finally {
      setMineLoadingMore(false);
    }
  }, [minePage, mineHasMore, mineLoadingMore]);

  useEffect(() => {
    if (sub === "index") {
      loadIndex(1, false);
      return;
    }
    let alive = true;
    setLoading(true);
    setError(null);

    (async () => {
      try {
        if (sub === "mine") {
          const list = await api.getMyBangumi(1);
          if (!alive) return;
          setMine(list);
          setMinePage(1);
          setMineHasMore(list.length >= 15);
        } else {
          const timeline = await api.getBangumiTimeline(
            sub === "guochuang" ? 4 : 1,
          );
          if (!alive) return;
          setDays(timeline);
          const todayIdx = timeline.findIndex((d) => d.is_today);
          setSelectedDayIdx(todayIdx >= 0 ? todayIdx : timeline.length - 1);
        }
      } catch (e) {
        if (alive) setError(String(e));
      } finally {
        if (alive) setLoading(false);
      }
    })();

    return () => {
      alive = false;
    };
  }, [sub, refreshToken, loadIndex]);

  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => loadIndex(idxPage + 1, true);

  useEffect(() => {
    const el = sentinelRef.current;
    if (sub !== "index" || !el || !idxHasMore || loading || idxLoadingMore)
      return;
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
  }, [sub, idxHasMore, loading, idxLoadingMore, idxItems.length]);

  const handleOpenItem = async (item: BangumiTimelineItem) => {
    if (openingId !== null) return;
    setOpeningId(item.season_id);
    try {
      const detail = await api.getBangumiDetail(item.season_id);
      if (detail.episodes.length === 0) {
        toast.info("该番剧暂无可播放正片剧集");
        return;
      }
      onOpenSeason(detail);
    } catch (e) {
      toast.error(String(e));
    } finally {
      setOpeningId(null);
    }
  };

  const activeItems =
    sub === "mine"
      ? mine
      : sub === "index"
        ? idxItems
        : days[selectedDayIdx]?.episodes || [];

  return (
    <div className="space-y-5 pb-16">
      {/* Sub-Tabs with Recessed Liquid Glass Capsule + Raised Crystal Lens */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
          {(
            [
              ["anime", "番剧时间表"],
              ["guochuang", "国创时间表"],
              ["index", "番剧索引"],
              ["mine", "我的追番"],
            ] as [BangumiTab, string][]
          ).map(([id, label]) => {
            const active = sub === id;
            return (
              <button
                key={id}
                onClick={() => setSub(id)}
                className="relative z-10 h-8 px-3.5 rounded-full text-[12.5px] pressable"
                style={{
                  color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                  fontWeight: active ? 600 : 500,
                }}
              >
                {active && (
                  <motion.span
                    layoutId="bangumi-sub-lens"
                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    className="lg-lens absolute inset-0 rounded-full"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>

        {(sub === "anime" || sub === "guochuang") && days.length > 0 && (
          <HorizontalRail innerClassName="flex items-center gap-1">
            <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5 shrink-0">
              {days.map((d, idx) => {
                const active = idx === selectedDayIdx;
                return (
                  <button
                    key={`${d.date}-${idx}`}
                    onClick={() => setSelectedDayIdx(idx)}
                    className="relative z-10 h-7.5 px-3 rounded-full text-[12px] flex items-center gap-1.5 shrink-0 pressable tabular"
                    style={{
                      color: active
                        ? "var(--lens-fg)"
                        : "var(--fg-secondary)",
                      fontWeight: active ? 600 : 500,
                    }}
                  >
                    {active && (
                      <motion.span
                        layoutId="bangumi-day-lens"
                        transition={{
                          type: "spring",
                          stiffness: 500,
                          damping: 35,
                        }}
                        className="lg-lens absolute inset-0 rounded-full"
                      />
                    )}
                    <span className="relative z-10">
                      {d.is_today
                        ? "今天"
                        : WEEK_NAMES[d.day_of_week] || d.date}
                    </span>
                    <span className="relative z-10 text-[10.5px] opacity-70">
                      {d.episodes.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </HorizontalRail>
        )}
      </div>

      {/* Multi-Dimensional Liquid Glass Index Filters */}
      {sub === "index" && (
        <div className="lg-surface rounded-[24px] p-4 space-y-2.5 text-[12px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="w-10 text-[11.5px] shrink-0"
              style={{ color: "var(--fg-muted)" }}
            >
              频道
            </span>
            {INDEX_TYPES.map((t) => {
              const active = idxType === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setIdxType(t.id)}
                  className={`h-7 px-3 rounded-full pressable ${active ? "lg-lens" : ""}`}
                  style={{
                    color: active
                      ? "var(--lens-fg)"
                      : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {t.label}
                </button>
              );
            })}
            <span className="mx-1 opacity-25">|</span>
            {INDEX_ORDERS.map((o) => {
              const active = idxOrder === o.id;
              return (
                <button
                  key={o.id}
                  onClick={() => setIdxOrder(o.id)}
                  className={`h-7 px-3 rounded-full pressable ${active ? "lg-lens" : ""}`}
                  style={{
                    color: active
                      ? "var(--lens-fg)"
                      : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {o.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="w-10 text-[11.5px] shrink-0"
              style={{ color: "var(--fg-muted)" }}
            >
              筛选
            </span>
            {INDEX_STATUS.map((s) => {
              const active = idxFinish === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setIdxFinish(s.id)}
                  className={`h-7 px-3 rounded-full pressable ${active ? "lg-lens" : ""}`}
                  style={{
                    color: active
                      ? "var(--lens-fg)"
                      : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {s.label}
                </button>
              );
            })}
            <span className="mx-1 opacity-25">|</span>
            {INDEX_AREAS.map((a) => {
              const active = idxArea === a.id;
              return (
                <button
                  key={a.id}
                  onClick={() => setIdxArea(a.id)}
                  className={`h-7 px-3 rounded-full pressable ${active ? "lg-lens" : ""}`}
                  style={{
                    color: active
                      ? "var(--lens-fg)"
                      : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {a.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="w-10 text-[11.5px] shrink-0"
              style={{ color: "var(--fg-muted)" }}
            >
              年份
            </span>
            {INDEX_YEARS.map((y) => {
              const active = idxYear === y.id;
              return (
                <button
                  key={y.id}
                  onClick={() => setIdxYear(y.id)}
                  className={`h-7 px-3 rounded-full pressable tabular ${active ? "lg-lens" : ""}`}
                  style={{
                    color: active
                      ? "var(--lens-fg)"
                      : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  {y.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {error === "NOT_LOGGED_IN" ? (
        <div className="h-[60vh] flex flex-col items-center justify-center text-center px-6">
          <div
            className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
            style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
          >
            <LogIn size={22} />
          </div>
          <h2 className="text-[16px] font-semibold">登录以同步你的追番列表</h2>
          <p
            className="text-[13px] mt-1.5 max-w-sm"
            style={{ color: "var(--fg-secondary)" }}
          >
            扫码登录即可查看追番进度与已购大会员剧集。
          </p>
          <button
            onClick={onOpenLogin}
            className="lg-accent-btn mt-4 h-9.5 px-5 rounded-full text-[13px] font-semibold pressable"
          >
            扫码登录 B站
          </button>
        </div>
      ) : loading ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-5">
          {Array.from({ length: 12 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <div
                className="aspect-[3/4] rounded-[20px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
              <div
                className="h-3.5 w-3/4 rounded animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            </div>
          ))}
        </div>
      ) : activeItems.length === 0 ? (
        <div
          className="py-24 text-center text-[13.5px] flex flex-col items-center gap-2"
          style={{ color: "var(--fg-muted)" }}
        >
          <Calendar size={24} className="opacity-50" />
          <span>{error || "暂无匹配剧集"}</span>
        </div>
      ) : (
        <>
          {error && error !== "NOT_LOGGED_IN" && (
            <div
              className="lg-surface rounded-[16px] px-4 py-2.5 text-[12px] flex items-center justify-between gap-2"
              style={{ color: "var(--fg-secondary)" }}
            >
              <span>刷新遇到网络波动：{error}</span>
              <button
                type="button"
                onClick={() => (sub === "index" ? loadIndex(1, false) : setSub(sub))}
                className="font-semibold hover:underline shrink-0"
                style={{ color: "var(--brand)" }}
              >
                重试
              </button>
            </div>
          )}
          {/* Apple TV / Netflix Cinematic Spotlight Hero Banner on Bangumi Schedule */}
          {(sub === "anime" || sub === "guochuang") && activeItems[0] && (
            <div
              onClick={() => handleOpenItem(activeItems[0])}
              className="lg-island relative rounded-[28px] overflow-hidden min-h-[196px] p-5 md:p-6 flex items-center gap-6 cursor-pointer group select-none"
            >
              {activeItems[0].cover && (
                <img
                  src={activeItems[0].cover}
                  alt=""
                  className="pointer-events-none absolute inset-0 w-full h-full object-cover scale-110 blur-[36px] saturate-[1.7] opacity-38 transition-transform duration-500 group-hover:scale-125"
                />
              )}
              <div className="relative z-10 w-28 sm:w-32 aspect-[3/4] rounded-[18px] overflow-hidden shadow-2xl shrink-0 ring-1 ring-white/30">
                {activeItems[0].cover && (
                  <img
                    src={activeItems[0].cover}
                    alt={activeItems[0].title}
                    className="w-full h-full object-cover"
                  />
                )}
              </div>
              <div className="relative z-10 min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold">
                  <span
                    className="px-2.5 py-0.5 rounded-full"
                    style={{
                      background: "var(--brand-soft)",
                      color: "var(--brand-ink)",
                    }}
                  >
                    今日精选推荐
                  </span>
                  {activeItems[0].badge && (
                    <span
                      className="px-2 py-0.5 rounded-full"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent-ink)",
                      }}
                    >
                      {activeItems[0].badge}
                    </span>
                  )}
                  {activeItems[0].pub_index && (
                    <span style={{ color: "var(--fg-secondary)" }}>
                      {activeItems[0].pub_index}
                    </span>
                  )}
                </div>
                <h2 className="text-[22px] font-bold tracking-[-0.02em] line-clamp-1">
                  {activeItems[0].title}
                </h2>
                <div
                  className="text-[12.5px]"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  {activeItems[0].follows ||
                    (activeItems[0].published
                      ? "最新剧集已更新，点击立即开启影院播放"
                      : `预计 ${activeItems[0].pub_time} 更新`)}
                </div>
                <div className="pt-1">
                  <span className="lg-accent-btn inline-flex h-9 px-5 rounded-full items-center gap-2 text-[13px] font-semibold">
                    立即观看正片
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* True 3:4 Vertical Portrait Anime Poster Wall (Borderless, Crisp!) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-5 gap-y-7">
            {activeItems.map((item) => {
              const busy = openingId === item.season_id;
              return (
                <article
                  key={`${item.season_id}-${item.ep_id}`}
                  onClick={() => handleOpenItem(item)}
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
                          "linear-gradient(to top, rgba(0,0,0,0.78) 0%, transparent 100%)",
                      }}
                    />

                    {item.badge && (
                      <span
                        className="absolute top-2 right-2 px-1.5 py-0.5 rounded-md text-[10px] font-semibold text-white"
                        style={{ background: "rgba(251, 114, 153, 0.88)" }}
                      >
                        {item.badge}
                      </span>
                    )}

                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1 text-[11px] text-white">
                      <span
                        className="px-1.5 py-0.5 rounded-[5px] text-[10px] font-medium"
                        style={{
                          background:
                            sub === "index"
                              ? "rgba(255, 255, 255, 0.22)"
                              : item.published
                                ? "rgba(0, 174, 236, 0.85)"
                                : "rgba(255, 255, 255, 0.22)",
                        }}
                      >
                        {sub === "index"
                          ? item.pub_time
                            ? `${item.pub_time}分`
                            : item.published
                              ? "完结"
                              : "连载"
                          : item.published
                            ? "已更新"
                            : item.pub_time || "待发布"}
                      </span>
                      {item.pub_index && (
                        <span className="truncate text-white/90 font-medium">
                          {item.pub_index}
                        </span>
                      )}
                    </div>

                    {busy && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        <Loader2 size={22} className="animate-spin text-white" />
                      </div>
                    )}
                  </div>

                  <h3 className="mt-2 text-[13.5px] font-semibold leading-snug line-clamp-1 group-hover:text-[var(--brand)] transition-colors">
                    {item.title}
                  </h3>
                  <div
                    className="mt-0.5 text-[11.5px] flex items-center gap-1 truncate"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {sub === "mine" && (
                      <Heart size={10.5} style={{ color: "var(--accent)" }} />
                    )}
                    <span className="truncate">
                      {item.pub_time && sub === "mine"
                        ? item.pub_time
                        : item.follows || item.pub_index}
                    </span>
                  </div>
                </article>
              );
            })}
          </div>

          {sub === "mine" && mineHasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={mineLoadingMore}
                onClick={loadMoreMine}
                className="lg-surface h-9 px-5 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 pressable disabled:opacity-50"
              >
                {mineLoadingMore && (
                  <RotateCw size={13} className="animate-spin" />
                )}
                <span>{mineLoadingMore ? "加载中…" : "加载更多追番"}</span>
              </button>
            </div>
          )}

          {sub === "index" && idxHasMore && (
            <div
              ref={sentinelRef}
              className="h-14 flex items-center justify-center gap-2 text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              {idxLoadingMore ? (
                <>
                  <RotateCw
                    size={13}
                    className="animate-spin"
                    style={{ color: "var(--brand)" }}
                  />
                  <span>正在自动加载更多剧集…</span>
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
}
