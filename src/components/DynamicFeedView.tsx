import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  ThumbsUp,
  MessageCircle,
  Repeat2,
  Play,
  Radio,
  RotateCw,
  LogIn,
  Loader2,
  Clock,
  Search,
  Send,
  CalendarClock,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  ShoppingBag,
  FileText,
} from "lucide-react";
import { toast } from "sonner";
import { ImageLightbox } from "./ImageLightbox";
import {
  api,
  type BangumiDetail,
  type CommentItem,
  type DynamicExtraCard,
  type DynamicPost,
  type DynamicRichNode,
  type LiveRoom,
  type UpSearchItem,
  type VideoCard,
} from "../lib/api";
import { formatCount, formatDuration, formatRelativeTime } from "../lib/format";

type DynamicFilter = "all" | "video" | "draw" | "pgc";

interface DynamicFeedViewProps {
  followingUps?: UpSearchItem[];
  hostMid?: number | null;
  refreshToken?: number;
  hideDynamicAds?: boolean;
  blockedUpMids?: number[];
  blockedKeywords?: string;
  onPlayVideo: (video: VideoCard) => void;
  onOpenBangumi: (detail: BangumiDetail) => void;
  onOpenLive: (room: LiveRoom) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onToggleWatchLater: (video: VideoCard) => void;
  onOpenLogin: () => void;
}

function renderRichText(text: string, emotes?: Record<string, string>) {
  if (!emotes || Object.keys(emotes).length === 0) return text;
  const parts = text.split(/(\[[^\[\]]+\])/g);
  return parts.map((part, idx) => {
    const url = emotes[part];
    if (url) {
      return (
        <img
          key={`${idx}-${part}`}
          src={url}
          alt={part}
          title={part}
          className="inline-block w-5 h-5 align-[-4px] mx-0.5 object-contain"
        />
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function DynamicFeedView({
  followingUps = [],
  hostMid = null,
  refreshToken = 0,
  hideDynamicAds = true,
  blockedUpMids = [],
  blockedKeywords = "",
  onPlayVideo,
  onOpenBangumi,
  onOpenLive,
  onOpenUpSpace,
  onToggleWatchLater,
  onOpenLogin,
}: DynamicFeedViewProps) {
  const [filter, setFilter] = useState<DynamicFilter>("all");
  const [selectedUpMid, setSelectedUpMid] = useState<number | null>(hostMid);
  const [upSearch, setUpSearch] = useState("");
  const [posts, setPosts] = useState<DynamicPost[]>([]);
  const [offset, setOffset] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [likedIds, setLikedIds] = useState<Record<string, boolean>>({});
  const [expandedTexts, setExpandedTexts] = useState<Record<string, boolean>>({});
  const [tallImgKeys, setTallImgKeys] = useState<Record<string, boolean>>({});
  const [lightbox, setLightbox] = useState<{ images: string[]; index: number } | null>(null);

  // Inline Interactive Dynamic Comments, Publish & Repost
  const [openCommentId, setOpenCommentId] = useState<string | null>(null);
  const [postComments, setPostComments] = useState<Record<string, CommentItem[]>>({});
  const [loadingCommentId, setLoadingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [likedCommentRpids, setLikedCommentRpids] = useState<Set<number>>(new Set());
  const [newPostText, setNewPostText] = useState("");
  const [publishingPost, setPublishingPost] = useState(false);
  const [repostOpenId, setRepostOpenId] = useState<string | null>(null);
  const [repostDraft, setRepostDraft] = useState<Record<string, string>>({});
  const [repostingId, setRepostingId] = useState<string | null>(null);
  const [repostBoost, setRepostBoost] = useState<Record<string, number>>({});

  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const loadReqIdRef = useRef(0);
  const [isWideGrid, setIsWideGrid] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1280 : true,
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1280px)");
    const onChange = () => setIsWideGrid(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    setSelectedUpMid(hostMid);
  }, [hostMid]);

  const effectiveMid = hostMid ?? selectedUpMid;
  const effectiveFilter: DynamicFilter = effectiveMid ? "all" : filter;

  const filteredUps = useMemo(() => {
    const q = upSearch.trim().toLowerCase();
    if (!q) return followingUps;
    return followingUps.filter((u) => u.uname.toLowerCase().includes(q));
  }, [followingUps, upSearch]);

  const visiblePosts = useMemo(() => {
    const midSet = blockedUpMids.length > 0 ? new Set(blockedUpMids) : null;
    const kwList = blockedKeywords
      .split(/[,，\n]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const adPatterns = ["互动抽奖", "预约直播抽奖", "专属优惠券", "领券下单", "拼多多百亿补贴"];
    return posts.filter((p) => {
      if (midSet && p.author_mid > 0 && midSet.has(p.author_mid)) return false;
      const cardsText = (p.extra_cards || [])
        .map((c) => `${c.title} ${c.desc}`)
        .join(" ");
      const originText = p.origin
        ? `${p.origin.text} ${p.origin.extra_title} ${p.origin.video?.title || ""}`
        : "";
      const corpus =
        `${p.text} ${p.extra_title} ${p.extra_desc} ${cardsText} ${p.video?.title || ""} ${originText}`.toLowerCase();
      if (hideDynamicAds && adPatterns.some((ad) => corpus.includes(ad))) {
        return false;
      }
      if (kwList.length > 0 && kwList.some((k) => corpus.includes(k))) {
        return false;
      }
      return true;
    });
  }, [posts, hideDynamicAds, blockedUpMids, blockedKeywords]);

  const load = useCallback(
    async (append = false, nextOff = "") => {
      const reqId = ++loadReqIdRef.current;
      if (append) setLoadingMore(true);
      else {
        setLoading(true);
        setError(null);
      }
      try {
        const [list, off] = await api.getDynamicFeed(
          effectiveFilter,
          append ? nextOff : null,
          effectiveMid,
        );
        if (reqId !== loadReqIdRef.current) return;
        setPosts((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((p) => p.id_str));
          return [...prev, ...list.filter((p) => !seen.has(p.id_str))];
        });
        setOffset(off);
      } catch (e) {
        if (reqId !== loadReqIdRef.current) return;
        if (!append) setError(String(e));
      } finally {
        if (reqId === loadReqIdRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [effectiveFilter, effectiveMid],
  );

  useEffect(() => {
    load(false, "");
  }, [load, refreshToken]);

  const loadMoreRef = useRef<() => void>(() => {});
  loadMoreRef.current = () => {
    if (offset) load(true, offset);
  };

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || !offset || loading || loadingMore) return;
    let triggered = false;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !triggered) {
          triggered = true;
          loadMoreRef.current();
        }
      },
      { rootMargin: "700px 0px" },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [offset, loading, loadingMore, posts.length]);

  // Deterministic Chronological Shortest-Column 2-Column Split:
  // Preserves visual left->right, top->bottom time order with ZERO giant vertical voids
  // and zero column-jumping when loading more posts.
  const [leftColPosts, rightColPosts] = useMemo(() => {
    const left: DynamicPost[] = [];
    const right: DynamicPost[] = [];
    let leftH = 0;
    let rightH = 0;

    const estimateHeight = (p: DynamicPost): number => {
      let h = 115; // header + actions + padding
      if (p.text) {
        const lines = Math.min(6, Math.ceil(p.text.length / 26) + (p.text.split("\n").length - 1));
        h += lines * 22;
      }
      if (p.images.length === 1) h += 310;
      else if (p.images.length === 2) h += 210;
      else if (p.images.length === 3) h += 160;
      else if (p.images.length === 4) h += 380;
      else if (p.images.length >= 5 && p.images.length <= 6) h += 290;
      else if (p.images.length >= 7) h += 420;
      if (p.video) h += 135;
      if (p.live_room) h += 135;
      if (p.extra_cards && p.extra_cards.length > 0) h += p.extra_cards.length * 80;
      else if (p.extra_title) h += 76;
      if (p.origin) h += 210;
      return h;
    };

    for (const post of visiblePosts) {
      const est = estimateHeight(post);
      if (leftH <= rightH) {
        left.push(post);
        leftH += est;
      } else {
        right.push(post);
        rightH += est;
      }
    }
    return [left, right];
  }, [visiblePosts]);

  const handleToggleLike = async (post: DynamicPost) => {
    const cur = likedIds[post.id_str] ?? post.liked;
    try {
      const msg = await api.actionLikeDynamic(post.id_str, !cur);
      setLikedIds((m) => ({ ...m, [post.id_str]: !cur }));
      toast.success(msg);
    } catch (e) {
      const m = String(e);
      toast.error(m);
      if (m.includes("登录")) onOpenLogin();
    }
  };

  const handlePublishDynamic = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newPostText.trim();
    if (!clean || publishingPost) return;
    setPublishingPost(true);
    try {
      const msg = await api.publishDynamic(clean);
      toast.success(msg);
      setNewPostText("");
      load(false, "");
    } catch (err) {
      const m = String(err);
      toast.error(m);
      if (m.includes("登录")) onOpenLogin();
    } finally {
      setPublishingPost(false);
    }
  };

  const handleRepostDynamic = async (post: DynamicPost, e: React.FormEvent) => {
    e.preventDefault();
    if (repostingId) return;
    setRepostingId(post.id_str);
    try {
      const msg = await api.repostDynamic(
        post.id_str,
        repostDraft[post.id_str] || "",
      );
      toast.success(msg);
      setRepostBoost((m) => ({
        ...m,
        [post.id_str]: (m[post.id_str] || 0) + 1,
      }));
      setRepostDraft((m) => ({ ...m, [post.id_str]: "" }));
      setRepostOpenId(null);
    } catch (err) {
      const m = String(err);
      toast.error(m);
      if (m.includes("登录")) onOpenLogin();
    } finally {
      setRepostingId(null);
    }
  };

  const handleToggleComments = async (post: DynamicPost) => {
    if (openCommentId === post.id_str) {
      setOpenCommentId(null);
      return;
    }
    setOpenCommentId(post.id_str);
    if (postComments[post.id_str]) return;
    const oid = (
      post.comment_id_str || (post.video?.aid ? String(post.video.aid) : "")
    ).trim();
    if (!oid || oid === "0") return;
    setLoadingCommentId(post.id_str);
    try {
      const list = await api.getCommentsGeneric(oid, post.comment_type || 17, 1, 3);
      setPostComments((m) => ({ ...m, [post.id_str]: list }));
    } catch {
      setPostComments((m) => ({ ...m, [post.id_str]: [] }));
    } finally {
      setLoadingCommentId(null);
    }
  };

  const handlePostDynamicComment = async (post: DynamicPost, e: React.FormEvent) => {
    e.preventDefault();
    const text = (commentDraft[post.id_str] || "").trim();
    const oid = (
      post.comment_id_str || (post.video?.aid ? String(post.video.aid) : "")
    ).trim();
    if (!text || !oid || oid === "0") return;
    try {
      await api.postCommentGeneric(oid, post.comment_type || 17, text);
      toast.success("动态评论已发布");
      setCommentDraft((m) => ({ ...m, [post.id_str]: "" }));
      const fresh = await api.getCommentsGeneric(oid, post.comment_type || 17, 1, 2);
      setPostComments((m) => ({ ...m, [post.id_str]: fresh }));
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onOpenLogin();
    }
  };

  const handleLikeDynamicComment = async (post: DynamicPost, rpid: number) => {
    const oid = (
      post.comment_id_str || (post.video?.aid ? String(post.video.aid) : "")
    ).trim();
    if (!oid || oid === "0") return;
    const wasLiked = likedCommentRpids.has(rpid);
    try {
      await api.actionLikeCommentGeneric(oid, post.comment_type || 17, rpid, !wasLiked);
      setLikedCommentRpids((prev) => {
        const next = new Set(prev);
        if (wasLiked) next.delete(rpid);
        else next.add(rpid);
        return next;
      });
    } catch (err) {
      const msg = String(err);
      toast.error(msg);
      if (msg.includes("登录")) onOpenLogin();
    }
  };

  const handleOpenPgc = async (seasonId: number) => {
    if (!seasonId) return;
    try {
      const d = await api.getBangumiDetail(seasonId);
      if (d.episodes.length > 0) onOpenBangumi(d);
      else toast.info("该番剧暂无可播放剧集");
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleOpenExternal = (url?: string) => {
    if (!url) return;
    const normalized = url.startsWith("//") ? `https:${url}` : url;
    api.openExternalUrl(normalized).catch(() => {
      toast.error("打开外部链接失败");
    });
  };

  const handleOpenBvid = (bvid: string, fallbackTitle = "") => {
    if (!bvid) return;
    onPlayVideo({
      bvid,
      aid: 0,
      cid: 0,
      title: fallbackTitle || bvid,
      cover: "",
      owner_name: "",
      owner_mid: 0,
      owner_face: "",
      views: 0,
      danmaku: 0,
      duration: 0,
      pubdate: 0,
      badge: "",
    });
  };

  const renderRichNodes = (nodes: DynamicRichNode[]) =>
    nodes.map((node, idx) => {
      if (node.kind === "emoji" && node.icon_url) {
        return (
          <img
            key={`${idx}-${node.text}`}
            src={node.icon_url}
            alt={node.text}
            title={node.text}
            className="inline-block w-5 h-5 align-[-4px] mx-0.5 object-contain"
          />
        );
      }
      if (node.kind === "bv" && node.rid) {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleOpenBvid(node.rid!, node.text);
            }}
            className="inline-flex items-center gap-0.5 mx-0.5 px-1.5 py-0.2 rounded-md text-[12.5px] font-medium hover:underline align-baseline"
            style={{
              background: "var(--brand-soft)",
              color: "var(--brand-ink)",
            }}
          >
            <Play size={10.5} fill="currentColor" strokeWidth={0} />
            <span>{node.text || node.rid}</span>
          </button>
        );
      }
      if (node.kind === "at") {
        const mid = Number(node.rid || 0);
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (mid > 0) onOpenUpSpace(mid, node.text.replace(/^@/, ""));
              else if (node.jump_url) handleOpenExternal(node.jump_url);
            }}
            className="inline mx-0.5 font-medium hover:underline"
            style={{ color: "var(--brand-ink)" }}
          >
            {node.text}
          </button>
        );
      }
      if (node.kind === "view_picture") {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (node.pics && node.pics.length > 0) {
                setLightbox({ images: node.pics, index: 0 });
              } else if (node.jump_url) {
                handleOpenExternal(node.jump_url);
              }
            }}
            className="inline-flex items-center gap-1 mx-0.5 px-1.5 py-0.2 rounded-md text-[12px] font-medium hover:underline align-baseline"
            style={{
              background: "var(--brand-soft)",
              color: "var(--brand-ink)",
            }}
          >
            <ImageIcon size={11} />
            <span>{node.text || "查看图片"}</span>
          </button>
        );
      }
      if (
        node.kind === "web" ||
        node.kind === "goods" ||
        node.kind === "lottery" ||
        node.kind === "topic"
      ) {
        return (
          <button
            key={idx}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (node.jump_url) handleOpenExternal(node.jump_url);
            }}
            className="inline-flex items-center gap-0.5 mx-0.5 font-medium hover:underline align-baseline"
            style={{ color: "var(--brand-ink)" }}
            title={node.jump_url || node.text}
          >
            {node.kind === "web" && <Link2 size={11.5} className="shrink-0" />}
            {node.kind === "goods" && <ShoppingBag size={11} className="shrink-0" />}
            <span>{node.text}</span>
          </button>
        );
      }
      return <span key={idx}>{node.text}</span>;
    });

  const renderExtraCard = (card: DynamicExtraCard, idx: number, postId: string) => {
    const clickable = Boolean(card.bvid || card.jump_url);
    const onCardClick = () => {
      if (card.bvid) handleOpenBvid(card.bvid, card.title);
      else if (card.jump_url) handleOpenExternal(card.jump_url);
    };
    return (
      <div
        key={`${postId}-card-${idx}`}
        onClick={clickable ? onCardClick : undefined}
        className={`group p-2.5 rounded-[14px] flex items-center gap-3 transition-colors ${
          clickable ? "cursor-pointer hover:bg-[var(--surface-hover)]" : ""
        }`}
        style={{
          background: "var(--surface)",
          border: "1px solid var(--divider)",
        }}
      >
        {card.cover ? (
          <div
            className="relative w-[84px] h-[56px] rounded-[10px] overflow-hidden shrink-0"
            style={{ background: "var(--skeleton)" }}
          >
            <img
              src={card.cover}
              alt=""
              loading="lazy"
              className="w-full h-full object-cover group-hover:scale-[1.04] transition-transform duration-200"
            />
          </div>
        ) : (
          <span
            className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
            style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
          >
            {card.kind === "reserve" || card.kind === "vote" ? (
              <CalendarClock size={16} />
            ) : card.kind === "goods" ? (
              <ShoppingBag size={16} />
            ) : card.kind === "article" ? (
              <FileText size={16} />
            ) : (
              <Link2 size={16} />
            )}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            {card.badge && (
              <span
                className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold shrink-0"
                style={{
                  background: "var(--brand-soft)",
                  color: "var(--brand-ink)",
                }}
              >
                {card.badge}
              </span>
            )}
            <span className="text-[13px] font-semibold truncate group-hover:text-[var(--brand)]">
              {card.title}
            </span>
          </div>
          {card.desc && (
            <div
              className="text-[11.5px] line-clamp-1 mt-0.5"
              style={{ color: "var(--fg-muted)" }}
            >
              {card.desc}
            </div>
          )}
        </div>
        {clickable && (
          <ExternalLink
            size={13.5}
            className="shrink-0 opacity-60 group-hover:opacity-100"
            style={{ color: "var(--fg-secondary)" }}
          />
        )}
      </div>
    );
  };

  const renderMediaBlock = (post: DynamicPost, isNested = false) => {
    const hasRich = Boolean(post.rich_nodes && post.rich_nodes.length > 0);
    const plainLen = post.text.length;
    const isLongText = plainLen > 240 || post.text.split("\n").length > 6;
    const isExpanded = Boolean(expandedTexts[post.id_str]);
    const cards = post.extra_cards || [];

    return (
    <div className="space-y-2.5">
      {(hasRich || post.text) && (
        <div className="space-y-1">
          <p
            className={`text-[13.5px] leading-[1.64] whitespace-pre-wrap break-words ${
              isLongText && !isExpanded ? "line-clamp-6" : ""
            }`}
          >
            {hasRich
              ? renderRichNodes(post.rich_nodes!)
              : renderRichText(post.text, post.emotes)}
          </p>
          <div className="flex items-center gap-3">
            {isLongText && (
              <button
                type="button"
                onClick={() =>
                  setExpandedTexts((m) => ({
                    ...m,
                    [post.id_str]: !m[post.id_str],
                  }))
                }
                className="text-[12px] font-medium hover:underline"
                style={{ color: "var(--brand-ink)" }}
              >
                {isExpanded ? "收起全文" : "展开全文"}
              </button>
            )}
            {post.opus_url && (
              <button
                type="button"
                onClick={() => handleOpenExternal(post.opus_url)}
                className="inline-flex items-center gap-1 text-[11.5px] hover:underline"
                style={{ color: "var(--fg-muted)" }}
              >
                <span>查看完整图文</span>
                <ExternalLink size={11} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Rich Attached Cards (External Links / Related UGC / Articles / Goods / Reservations / Votes / Courses) */}
      {cards.length > 0 ? (
        <div className="space-y-2">
          {cards.map((card, idx) => renderExtraCard(card, idx, post.id_str))}
        </div>
      ) : (
        post.extra_title && (
          <div
            className="p-3 rounded-[13px] flex items-center gap-2.5"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--divider)",
            }}
          >
            <span
              className="w-8.5 h-8.5 rounded-xl flex items-center justify-center shrink-0"
              style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
            >
              <CalendarClock size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold truncate">
                {post.extra_title}
              </div>
              {post.extra_desc && (
                <div
                  className="text-[11.5px] truncate mt-0.5"
                  style={{ color: "var(--fg-muted)" }}
                >
                  {post.extra_desc}
                </div>
              )}
            </div>
          </div>
        )
      )}

      {/* Multi-Image Grid (Smart Tall Infographic Preview + Multi-Photo Portal Lightbox) */}
      {post.images.length > 0 && (
        <div
          className={
            post.images.length === 1
              ? "inline-block max-w-full"
              : post.images.length === 2 || post.images.length === 4
                ? "grid grid-cols-2 gap-2"
                : "grid grid-cols-3 gap-1.5"
          }
        >
          {post.images.slice(0, 9).map((img, i) => {
            const imgKey = `${post.id_str}-img-${i}`;
            const isSingle = post.images.length === 1;
            const isTall = Boolean(tallImgKeys[imgKey]);
            return (
              <button
                key={imgKey}
                type="button"
                onClick={() => setLightbox({ images: post.images, index: i })}
                className={`relative rounded-xl overflow-hidden pressable cursor-zoom-in block ${
                  isSingle
                    ? isTall
                      ? "w-[260px] h-[340px]"
                      : "max-w-[420px] max-h-[340px]"
                    : "aspect-square w-full"
                }`}
                style={{ background: "var(--skeleton)" }}
              >
                <img
                  src={img}
                  alt=""
                  loading="lazy"
                  onLoad={(e) => {
                    if (!isSingle) return;
                    const el = e.currentTarget;
                    if (
                      el.naturalWidth > 0 &&
                      el.naturalHeight / el.naturalWidth > 1.9
                    ) {
                      setTallImgKeys((prev) =>
                        prev[imgKey] ? prev : { ...prev, [imgKey]: true },
                      );
                    }
                  }}
                  className={
                    isSingle
                      ? isTall
                        ? "w-full h-full object-cover object-top hover:scale-[1.02] transition-transform duration-200"
                        : "max-w-full max-h-[340px] w-auto h-auto object-contain hover:scale-[1.02] transition-transform duration-200"
                      : "w-full h-full object-cover hover:scale-[1.03] transition-transform duration-200"
                  }
                />
                {isSingle && isTall && (
                  <span
                    className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full text-[11px] font-semibold text-white backdrop-blur-md"
                    style={{ background: "rgba(15, 17, 23, 0.72)" }}
                  >
                    长图 · 点击阅读
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Embedded Video or Bangumi Card */}
      {post.video && (
        <div
          onClick={() => {
            if (post.kind === "pgc" && post.bangumi_season_id > 0) {
              handleOpenPgc(post.bangumi_season_id);
            } else if (post.video && post.video.bvid) {
              onPlayVideo(post.video);
            }
          }}
          onAuxClick={(e) => {
            if (e.button === 1 && post.video && post.video.bvid) {
              e.preventDefault();
              onToggleWatchLater(post.video);
            }
          }}
          className="group flex flex-col sm:flex-row gap-3 p-2.5 rounded-[14px] cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
          style={{
            background: isNested ? "var(--bg)" : "var(--surface)",
            border: "1px solid var(--divider)",
          }}
        >
          <div
            className="relative sm:w-[196px] aspect-[16/9] rounded-[10px] overflow-hidden shrink-0"
            style={{ background: "var(--skeleton)" }}
          >
            {post.video.cover && (
              <img
                src={post.video.cover}
                alt={post.video.title}
                loading="lazy"
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
              />
            )}
            <span className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/25 transition-colors">
              <span className="w-8.5 h-8.5 rounded-full bg-black/55 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                <Play size={14} fill="white" strokeWidth={0} className="translate-x-[1px]" />
              </span>
            </span>
            {post.video.duration > 0 && (
              <span
                className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded-[5px] text-[10.5px] text-white tabular"
                style={{ background: "rgba(16, 18, 22, 0.72)" }}
              >
                {formatDuration(post.video.duration)}
              </span>
            )}
          </div>
          <div className="min-w-0 flex-1 flex flex-col justify-between py-0.5">
            <h3 className="text-[13.5px] font-semibold leading-snug line-clamp-2 group-hover:text-[var(--brand)] transition-colors">
              {post.video.title}
            </h3>
            <div
              className="flex items-center justify-between gap-2 text-[11.5px] mt-2"
              style={{ color: "var(--fg-muted)" }}
            >
              <span className="truncate">
                {post.video.badge || post.video.owner_name}
              </span>
              {post.video.bvid && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    if (post.video) onToggleWatchLater(post.video);
                  }}
                  className="px-2 py-0.5 rounded-full flex items-center gap-1 hover:text-[var(--brand)] pressable shrink-0"
                  style={{ background: "var(--surface-hover)" }}
                >
                  <Clock size={11} /> 稍后再看
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Live Broadcast Card */}
      {post.live_room && (
        <div
          onClick={() => post.live_room && onOpenLive(post.live_room)}
          className="group flex flex-col sm:flex-row gap-3 p-2.5 rounded-[14px] cursor-pointer hover:bg-[var(--surface-hover)]"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--divider)",
          }}
        >
          <div
            className="relative sm:w-[196px] aspect-[16/9] rounded-[10px] overflow-hidden shrink-0"
            style={{ background: "var(--skeleton)" }}
          >
            {post.live_room.cover && (
              <img
                src={post.live_room.cover}
                alt=""
                loading="lazy"
                className="w-full h-full object-cover"
              />
            )}
            <span
              className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-semibold text-white flex items-center gap-1"
              style={{ background: "var(--accent)" }}
            >
              <Radio size={10} /> LIVE
            </span>
          </div>
          <div className="min-w-0 flex-1 py-0.5 space-y-1">
            <div className="text-[13.5px] font-semibold line-clamp-2 group-hover:text-[var(--brand)]">
              {post.live_room.title}
            </div>
            <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
              {post.live_room.area_name}
              {post.live_room.online > 0
                ? ` · ${formatCount(post.live_room.online)} 人气`
                : ""}
            </div>
          </div>
        </div>
      )}

      {/* Embedded Forwarded Origin Post */}
      {post.origin && (
        <div
          className="p-3 rounded-[13px] space-y-2"
          style={{
            background: "var(--surface)",
            border: "1px solid var(--divider)",
          }}
        >
          <button
            type="button"
            onClick={() =>
              post.origin &&
              post.origin.author_mid > 0 &&
              onOpenUpSpace(post.origin.author_mid, post.origin.author_name)
            }
            className="flex items-center gap-2 text-[12px] font-semibold hover:text-[var(--brand)]"
          >
            {post.origin.author_face && (
              <img
                src={post.origin.author_face}
                alt=""
                className="w-5.5 h-5.5 rounded-full object-cover"
              />
            )}
            <span>@{post.origin.author_name}</span>
          </button>
          {renderMediaBlock(post.origin, true)}
        </div>
      )}
    </div>
    );
  };

  if (error === "NOT_LOGGED_IN") {
    return (
      <div className="h-[65vh] flex flex-col items-center justify-center text-center px-6">
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4"
          style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
        >
          <LogIn size={22} />
        </div>
        <h2 className="text-[16px] font-semibold">扫码登录同步完整关注动态</h2>
        <p
          className="text-[13px] mt-1.5 max-w-sm"
          style={{ color: "var(--fg-secondary)" }}
        >
          支持查看关注 UP 主的视频投稿、图文、转发动态、预约与开播通知。
        </p>
        <button
          onClick={onOpenLogin}
          className="lg-accent-btn mt-4 h-9.5 px-5 rounded-full text-[13px] font-semibold pressable"
        >
          扫码登录 B站
        </button>
      </div>
    );
  }

  const isVideoGridMode =
    !hostMid && !selectedUpMid && (filter === "video" || filter === "pgc");

  return (
    <div
      className={
        hostMid
          ? "space-y-4 pb-16"
          : "grid grid-cols-1 lg:grid-cols-[228px_1fr] gap-6 pb-16 items-start"
      }
    >
      {/* LEFT STICKY LIQUID GLASS FOLLOWED UP RAIL (Zero wasted horizontal whitespace!) */}
      {!hostMid && (
        <aside className="lg-rail rounded-[24px] p-3.5 space-y-2.5 lg:sticky lg:top-[74px]">
          <div
            className="relative z-10 h-8.5 px-2.5 rounded-full flex items-center gap-1.5"
            style={{ background: "var(--input-bg)" }}
          >
            <Search size={13} style={{ color: "var(--fg-muted)" }} />
            <input
              value={upSearch}
              onChange={(e) => setUpSearch(e.target.value)}
              placeholder="筛选关注 UP…"
              className="flex-1 bg-transparent outline-none text-[12px] min-w-0"
              style={{ color: "var(--fg)" }}
            />
          </div>

          <div className="relative z-10 space-y-0.5 max-h-[calc(100vh-180px)] overflow-y-auto kino-scroll pr-0.5">
            <button
              onClick={() => setSelectedUpMid(null)}
              className="w-full h-9 px-3 rounded-xl flex items-center justify-between text-[12.5px] pressable"
              style={{
                background:
                  selectedUpMid === null ? "var(--surface-active)" : "transparent",
                color:
                  selectedUpMid === null
                    ? "var(--surface-active-fg)"
                    : "var(--fg)",
                fontWeight: selectedUpMid === null ? 600 : 500,
              }}
            >
              <span>全部关注动态</span>
              <span className="text-[11px] opacity-60 tabular">
                {followingUps.length}
              </span>
            </button>

            {filteredUps.map((u) => {
              const active = selectedUpMid === u.mid;
              return (
                <button
                  key={u.mid}
                  onClick={() =>
                    setSelectedUpMid((cur) => (cur === u.mid ? null : u.mid))
                  }
                  onDoubleClick={() => onOpenUpSpace(u.mid, u.uname)}
                  title={`${u.uname}（单击只看 TA 的动态 · 双击进入主页）`}
                  className="w-full h-9.5 px-2 rounded-xl flex items-center gap-2.5 text-[12.5px] text-left pressable hover:bg-[var(--surface-hover)]"
                  style={{
                    background: active ? "var(--surface-active)" : undefined,
                    color: active ? "var(--surface-active-fg)" : "var(--fg)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {u.face && (
                    <img
                      src={u.face}
                      alt=""
                      className="w-6.5 h-6.5 rounded-full object-cover shrink-0"
                    />
                  )}
                  <span className="truncate flex-1">{u.uname}</span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* RIGHT FULL-WIDTH DYNAMIC CONTENT CANVAS */}
      <section className="min-w-0 space-y-4">
        {/* Compact Liquid Glass Dynamic Composer (Publish Text Dynamic) */}
        {!hostMid && !selectedUpMid && (
          <form
            onSubmit={handlePublishDynamic}
            className="lg-surface rounded-[24px] p-3.5 flex items-center gap-2.5"
          >
            <input
              value={newPostText}
              onChange={(e) => setNewPostText(e.target.value)}
              placeholder="发一条 B站文字动态，分享此刻想法…"
              className="flex-1 h-9 px-3.5 rounded-full text-[13px] outline-none min-w-0"
              style={{
                background: "var(--input-bg)",
                color: "var(--fg)",
              }}
            />
            <button
              type="submit"
              disabled={!newPostText.trim() || publishingPost}
              className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable disabled:opacity-40 shrink-0"
            >
              {publishingPost ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Send size={13} />
              )}
              <span>发布动态</span>
            </button>
          </form>
        )}

        {!hostMid && !selectedUpMid && (
          <div className="lg-capsule p-1 rounded-full inline-flex items-center gap-0.5">
            {(
              [
                ["all", "全部动态"],
                ["video", "视频投稿"],
                ["draw", "图文 · 转发"],
                ["pgc", "番剧更新"],
              ] as [DynamicFilter, string][]
            ).map(([id, label]) => {
              const active = filter === id;
              return (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className="relative z-10 h-8 px-4 rounded-full text-[12.5px] pressable"
                  style={{
                    color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                    fontWeight: active ? 600 : 500,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="dyn-filter-lens"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                      className="lg-lens absolute inset-0 rounded-full"
                    />
                  )}
                  <span className="relative z-10">{label}</span>
                </button>
              );
            })}
          </div>
        )}

        {selectedUpMid && !hostMid && (
          <div className="flex items-center justify-between gap-2">
            <div className="text-[14px] font-semibold">
              {followingUps.find((u) => u.mid === selectedUpMid)?.uname || "UP 主"} 的全部动态
            </div>
            <button
              onClick={() =>
                onOpenUpSpace(
                  selectedUpMid,
                  followingUps.find((u) => u.mid === selectedUpMid)?.uname,
                )
              }
              className="text-[12px] font-medium hover:text-[var(--brand)] pressable"
              style={{ color: "var(--fg-secondary)" }}
            >
              进入完整主页 →
            </button>
          </div>
        )}

        {loading && posts.length === 0 ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-44 rounded-[18px] animate-pulse"
                style={{ background: "var(--skeleton)" }}
              />
            ))}
          </div>
        ) : visiblePosts.length === 0 ? (
          <div
            className="py-24 text-center text-[13.5px]"
            style={{ color: "var(--fg-muted)" }}
          >
            {error ||
              (posts.length > 0
                ? "当前动态已全部被屏蔽或广告过滤规则隐藏"
                : "暂无更多动态内容")}
          </div>
        ) : isVideoGridMode ? (
          /* Full-Width 3/4-Column Borderless Video Card Grid for 视频投稿 / 番剧更新 */
          <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-4 gap-x-5 gap-y-7">
            {visiblePosts
              .filter((p) => p.video)
              .map((post) => {
                const v = post.video!;
                return (
                  <article
                    key={post.id_str}
                    onClick={() => {
                      if (post.kind === "pgc" && post.bangumi_season_id > 0) {
                        handleOpenPgc(post.bangumi_season_id);
                      } else if (v.bvid) {
                        onPlayVideo(v);
                      }
                    }}
                    onAuxClick={(e) => {
                      if (e.button === 1 && v.bvid) {
                        e.preventDefault();
                        onToggleWatchLater(v);
                      }
                    }}
                    className="video-tile group cursor-pointer select-none"
                  >
                    <div className="mb-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (post.author_mid > 0)
                            onOpenUpSpace(post.author_mid, post.author_name);
                        }}
                        className="flex items-center gap-2 min-w-0 hover:text-[var(--brand)]"
                      >
                        {post.author_face && (
                          <img
                            src={post.author_face}
                            alt=""
                            loading="lazy"
                            className="w-6.5 h-6.5 rounded-full object-cover shrink-0"
                          />
                        )}
                        <span className="text-[12.5px] font-semibold truncate">
                          {post.author_name}
                        </span>
                      </button>
                      <span
                        className="text-[11px] shrink-0"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        · {post.pub_time}
                      </span>
                    </div>
                    <div
                      className="lg-media-frame relative aspect-[16/9] rounded-[20px] overflow-hidden"
                      style={{ background: "var(--skeleton)" }}
                    >
                      {v.cover && (
                        <img
                          src={v.cover}
                          alt={v.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                      )}
                      {v.duration > 0 && (
                        <span
                          className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded-[6px] text-[11px] text-white tabular"
                          style={{ background: "rgba(16,18,22,0.72)" }}
                        >
                          {formatDuration(v.duration)}
                        </span>
                      )}
                    </div>
                    <h3 className="mt-2 text-[13.5px] font-semibold leading-snug line-clamp-2 group-hover:text-[var(--brand)] transition-colors">
                      {v.title}
                    </h3>
                  </article>
                );
              })}
          </div>
        ) : (
          /* Chronological Height-Balanced 2-Column Feed (Tight packing, zero giant voids, strictly time-ordered!) */
          (() => {
            const renderPostCard = (post: DynamicPost) => {
              const isLiked = likedIds[post.id_str] ?? post.liked;
              const commentsOpen = openCommentId === post.id_str;
              const repostOpen = repostOpenId === post.id_str;
              const cList = postComments[post.id_str] || [];
              return (
                <article
                  key={post.id_str}
                  className="lg-surface rounded-[24px] p-4.5 space-y-3 min-w-0"
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        post.author_mid > 0 &&
                        onOpenUpSpace(post.author_mid, post.author_name)
                      }
                      className="flex items-center gap-2.5 text-left group min-w-0"
                    >
                      {post.author_face && (
                        <img
                          src={post.author_face}
                          alt=""
                          loading="lazy"
                          className="w-9.5 h-9.5 rounded-full object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-semibold truncate group-hover:text-[var(--brand)]">
                          {post.author_name}
                        </div>
                        <div
                          className="text-[11px] truncate"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {post.pub_time}
                          {post.pub_action ? ` · ${post.pub_action}` : ""}
                        </div>
                      </div>
                    </button>
                  </div>

                  {renderMediaBlock(post)}

                  <div
                    className="pt-2 flex items-center gap-5 text-[12px] tabular"
                    style={{
                      borderTop: "1px solid var(--divider)",
                      color: "var(--fg-secondary)",
                    }}
                  >
                    {(() => {
                      const likeDelta = post.liked
                        ? isLiked
                          ? 0
                          : -1
                        : isLiked
                          ? 1
                          : 0;
                      const likeTotal = Math.max(0, post.like_count + likeDelta);
                      const forwardTotal =
                        post.forward_count + (repostBoost[post.id_str] || 0);
                      return (
                        <>
                          <button
                            onClick={() => handleToggleLike(post)}
                            className="flex items-center gap-1.5 hover:text-[var(--accent)] pressable"
                            style={{ color: isLiked ? "var(--accent)" : undefined }}
                          >
                            <ThumbsUp
                              size={13.5}
                              fill={isLiked ? "currentColor" : "none"}
                            />
                            <span>
                              {likeTotal > 0 ? formatCount(likeTotal) : "点赞"}
                            </span>
                          </button>
                          <button
                            onClick={() => handleToggleComments(post)}
                            className="flex items-center gap-1.5 hover:text-[var(--brand)] pressable"
                            style={{
                              color: commentsOpen ? "var(--brand)" : undefined,
                            }}
                          >
                            <MessageCircle size={13.5} />
                            <span>
                              {post.comment_count > 0
                                ? formatCount(post.comment_count)
                                : "评论"}
                            </span>
                          </button>
                          <button
                            onClick={() =>
                              setRepostOpenId((cur) =>
                                cur === post.id_str ? null : post.id_str,
                              )
                            }
                            className="flex items-center gap-1.5 hover:text-[var(--brand)] pressable"
                            style={{
                              color: repostOpen ? "var(--brand)" : undefined,
                            }}
                          >
                            <Repeat2 size={13.5} />
                            <span>
                              {forwardTotal > 0 ? formatCount(forwardTotal) : "转发"}
                            </span>
                          </button>
                        </>
                      );
                    })()}
                  </div>

                  {/* Interactive Repost / Forward Composer */}
                  {repostOpen && (
                    <form
                      onSubmit={(e) => handleRepostDynamic(post, e)}
                      className="pt-2.5 flex items-center gap-1.5"
                      style={{ borderTop: "1px solid var(--divider)" }}
                    >
                      <input
                        value={repostDraft[post.id_str] || ""}
                        onChange={(e) =>
                          setRepostDraft((m) => ({
                            ...m,
                            [post.id_str]: e.target.value,
                          }))
                        }
                        placeholder="写点转发感想（留空直接转发动态）…"
                        autoFocus
                        className="flex-1 h-8 px-3 rounded-full text-[12px] outline-none min-w-0"
                        style={{
                          background: "var(--input-bg)",
                          color: "var(--fg)",
                        }}
                      />
                      <button
                        type="submit"
                        disabled={repostingId === post.id_str}
                        className="lg-accent-btn h-8 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 pressable shrink-0 disabled:opacity-45"
                      >
                        <Repeat2 size={11.5} /> 转发
                      </button>
                    </form>
                  )}

                  {/* Interactive Dynamic Comments + Inline Composer */}
                  {commentsOpen && (
                    <div
                      className="pt-3 space-y-2.5"
                      style={{ borderTop: "1px solid var(--divider)" }}
                    >
                      <form
                        onSubmit={(e) => handlePostDynamicComment(post, e)}
                        className="flex items-center gap-1.5"
                      >
                        <input
                          value={commentDraft[post.id_str] || ""}
                          onChange={(e) =>
                            setCommentDraft((m) => ({
                              ...m,
                              [post.id_str]: e.target.value,
                            }))
                          }
                          placeholder="发一条动态评论…"
                          className="flex-1 h-8 px-3 rounded-full text-[12px] outline-none min-w-0"
                          style={{
                            background: "var(--input-bg)",
                            color: "var(--fg)",
                          }}
                        />
                        <button
                          type="submit"
                          disabled={!(commentDraft[post.id_str] || "").trim()}
                          className="lg-accent-btn h-8 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 disabled:opacity-40 pressable shrink-0"
                        >
                          <Send size={11.5} /> 发送
                        </button>
                      </form>

                      {loadingCommentId === post.id_str ? (
                        <div
                          className="py-4 flex items-center justify-center gap-2 text-[12px]"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          <Loader2 size={13} className="animate-spin" />
                          <span>加载评论中…</span>
                        </div>
                      ) : cList.length === 0 ? (
                        <div
                          className="py-2 text-center text-[12px]"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          暂无热门评论
                        </div>
                      ) : (
                        cList.slice(0, 8).map((c) => {
                          const cliked = likedCommentRpids.has(c.rpid);
                          return (
                            <div
                              key={c.rpid}
                              className="flex items-start gap-2 text-[12px]"
                            >
                              {c.avatar && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    c.mid > 0 && onOpenUpSpace(c.mid, c.uname)
                                  }
                                  className="shrink-0 mt-0.5"
                                >
                                  <img
                                    src={c.avatar}
                                    alt=""
                                    className="w-6.5 h-6.5 rounded-full object-cover"
                                  />
                                </button>
                              )}
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      c.mid > 0 && onOpenUpSpace(c.mid, c.uname)
                                    }
                                    className="font-semibold hover:text-[var(--brand)] truncate"
                                  >
                                    {c.uname}
                                  </button>
                                  <span
                                    className="text-[10.5px] shrink-0"
                                    style={{ color: "var(--fg-muted)" }}
                                  >
                                    {formatRelativeTime(c.ctime)}
                                  </span>
                                </div>
                                <p className="leading-snug break-words">
                                  {renderRichText(c.message, c.emotes)}
                                </p>
                                <button
                                  onClick={() =>
                                    handleLikeDynamicComment(post, c.rpid)
                                  }
                                  className="flex items-center gap-1 text-[11px] pt-0.5 hover:text-[var(--brand)]"
                                  style={{
                                    color: cliked
                                      ? "var(--brand)"
                                      : "var(--fg-muted)",
                                  }}
                                >
                                  <ThumbsUp
                                    size={11}
                                    fill={cliked ? "currentColor" : "none"}
                                  />
                                  <span>
                                    {formatCount(c.likes + (cliked ? 1 : 0))}
                                  </span>
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </article>
              );
            };
            return isWideGrid ? (
              <div className="grid grid-cols-2 gap-4 items-start">
                <div className="space-y-4 min-w-0">
                  {leftColPosts.map(renderPostCard)}
                </div>
                <div className="space-y-4 min-w-0">
                  {rightColPosts.map(renderPostCard)}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {visiblePosts.map(renderPostCard)}
              </div>
            );
          })()
        )}

        {offset && (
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
                <span>正在自动加载更早的动态…</span>
              </>
            ) : (
              <span className="opacity-50">继续下滑自动加载</span>
            )}
          </div>
        )}
      </section>

      {/* Root-Mounted Portal Image Lightbox (Supports Long Infographic Scroll + Zoom) */}
      {lightbox && (
        <ImageLightbox
          images={lightbox.images}
          index={lightbox.index}
          onChangeIndex={(nextIdx) =>
            setLightbox((lb) => (lb ? { ...lb, index: nextIdx } : null))
          }
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}
