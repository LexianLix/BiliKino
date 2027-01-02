import { memo, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  HelpCircle,
  Loader2,
  MessageCircle,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Smile,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type CommentItem,
  type CommentVisibilityResult,
} from "../../lib/api";
import { formatCount, formatRelativeTime } from "../../lib/format";
import { EmotePickerPopover } from "./EmotePickerPopover";

interface PlayerCommentsSectionProps {
  oid: number;
  minimized: boolean;
  selfMid?: number;
  commentBlockedWords?: string;
  comments: CommentItem[];
  commentsHasMore: boolean;
  loadingComments: boolean;
  commentMode: 3 | 2;
  commentUpOnly: boolean;
  commentInput: string;
  sendingComment: boolean;
  likedComments: Set<number>;
  expandedReplies: Record<number, CommentItem[]>;
  subRepliesHasMore?: Record<number, boolean>;
  replyingTo: { root: number; parent: number; uname: string } | null;
  replyText: string;
  commentSentinelRef: React.RefObject<HTMLDivElement | null>;
  renderCommentWithEmotes: (
    text: string,
    emotes: Record<string, string>,
    onJumpTime: (sec: number, label: string) => void,
  ) => React.ReactNode;
  onSetCommentMode: (mode: 3 | 2) => void;
  onToggleUpOnly: () => void;
  onSetCommentInput: React.Dispatch<React.SetStateAction<string>>;
  onSendComment: (e: React.FormEvent) => void;
  onLikeComment: (rpid: number) => void;
  onDeleteOwnComment: (rpid: number) => void;
  onSetReplyingTo: (
    target: { root: number; parent: number; uname: string } | null,
  ) => void;
  onSetReplyText: React.Dispatch<React.SetStateAction<string>>;
  onSendReply: (e: React.FormEvent) => void;
  onExpandSubReplies: (rpid: number, loadMore?: boolean) => void;
  onJumpTime: (sec: number, label: string) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onOpenLightbox: (images: string[], index: number) => void;
}

export const PlayerCommentsSection = memo(function PlayerCommentsSection({
  oid,
  minimized,
  selfMid,
  commentBlockedWords = "",
  comments,
  commentsHasMore,
  loadingComments,
  commentMode,
  commentUpOnly,
  commentInput,
  sendingComment,
  likedComments,
  expandedReplies,
  subRepliesHasMore = {},
  replyingTo,
  replyText,
  commentSentinelRef,
  renderCommentWithEmotes,
  onSetCommentMode,
  onToggleUpOnly,
  onSetCommentInput,
  onSendComment,
  onLikeComment,
  onDeleteOwnComment,
  onSetReplyingTo,
  onSetReplyText,
  onSendReply,
  onExpandSubReplies,
  onJumpTime,
  onOpenUpSpace,
  onOpenLightbox,
}: PlayerCommentsSectionProps) {
  const [emoteMenuOpen, setEmoteMenuOpen] = useState(false);
  const [replyEmoteOpen, setReplyEmoteOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [checkingRpid, setCheckingRpid] = useState<number | null>(null);
  const [visMap, setVisMap] = useState<Record<number, CommentVisibilityResult>>(
    {},
  );

  // Reset per-video search & Avalon verification results when switching video
  useEffect(() => {
    setVisMap({});
    setSearchQuery("");
    setCheckingRpid(null);
  }, [oid]);

  const blockedCommentTerms = useMemo(
    () =>
      commentBlockedWords
        .split(/[,，\n]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    [commentBlockedWords],
  );

  const { visibleComments, blockedCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let hidden = 0;
    const out = comments.filter((c) => {
      if (commentUpOnly && !c.is_up_owner) return false;
      if (
        blockedCommentTerms.length > 0 &&
        (!selfMid || c.mid !== selfMid) &&
        !c.is_up_owner
      ) {
        const lower = c.message.toLowerCase();
        if (blockedCommentTerms.some((t) => lower.includes(t))) {
          hidden++;
          return false;
        }
      }
      if (!q) return true;
      if (
        c.message.toLowerCase().includes(q) ||
        c.uname.toLowerCase().includes(q)
      ) {
        return true;
      }
      const subs = expandedReplies[c.rpid] ?? c.sub_replies ?? [];
      return subs.some(
        (s) =>
          s.message.toLowerCase().includes(q) ||
          s.uname.toLowerCase().includes(q),
      );
    });
    return { visibleComments: out, blockedCount: hidden };
  }, [
    comments,
    commentUpOnly,
    searchQuery,
    expandedReplies,
    blockedCommentTerms,
    selfMid,
  ]);

  const handleCheckVisibility = async (rpid: number, root?: number) => {
    if (!oid || checkingRpid === rpid) return;
    setCheckingRpid(rpid);
    try {
      const res = await api.checkCommentVisibility(oid, rpid, root);
      setVisMap((prev) => ({ ...prev, [rpid]: res }));
      if (res.status === "visible") {
        toast.success("阿瓦隆检测：该评论全网可见");
      } else if (res.status === "shadow_hidden") {
        toast.warning("阿瓦隆检测：游客视角不可见，疑似被隐性吞评（仅自己可见）");
      } else {
        toast.info(res.detail);
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setCheckingRpid(null);
    }
  };

  if (minimized) return null;

  return (
    <section
      className="pt-4 space-y-4"
      style={{ borderTop: "1px solid var(--divider)" }}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-3">
          <h2 className="text-[15.5px] font-bold">评论</h2>
          <button
            type="button"
            onClick={() => onSetCommentMode(3)}
            className="text-[12.5px] pressable"
            style={{
              color: commentMode === 3 ? "var(--brand-ink)" : "var(--fg-muted)",
              fontWeight: commentMode === 3 ? 600 : 400,
            }}
          >
            最热
          </button>
          <span style={{ color: "var(--divider)" }}>|</span>
          <button
            type="button"
            onClick={() => onSetCommentMode(2)}
            className="text-[12.5px] pressable"
            style={{
              color: commentMode === 2 ? "var(--brand-ink)" : "var(--fg-muted)",
              fontWeight: commentMode === 2 ? 600 : 400,
            }}
          >
            最新
          </button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="lg-surface h-7.5 px-2.5 rounded-full flex items-center gap-1.5 text-[11.5px]">
            <Search size={12} style={{ color: "var(--fg-muted)" }} />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="搜评论 / 课代表 / BGM…"
              className="w-32 focus:w-44 transition-[width] duration-200 bg-transparent outline-none text-[11.5px]"
              style={{ color: "var(--fg)" }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="opacity-65 hover:opacity-100"
              >
                <X size={11} />
              </button>
            )}
          </div>
          {["课代表", "BGM", "省流"].map((preset) => {
            const active = searchQuery === preset;
            return (
              <button
                key={preset}
                type="button"
                onClick={() => setSearchQuery(active ? "" : preset)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-medium pressable ${
                  active ? "lg-accent-btn" : "lg-surface"
                }`}
                style={{
                  color: active ? "var(--surface-active-fg)" : "var(--fg-muted)",
                }}
              >
                {preset}
              </button>
            );
          })}
          <button
            type="button"
            onClick={onToggleUpOnly}
            className={`h-7 px-3 rounded-full text-[11.5px] font-medium pressable ${
              commentUpOnly ? "lg-accent-btn" : "lg-surface"
            }`}
            style={{
              color: commentUpOnly
                ? "var(--surface-active-fg)"
                : "var(--fg-secondary)",
            }}
          >
            只看 UP 主
          </button>
          {blockedCount > 0 && (
            <span
              className="px-2 py-0.5 rounded-full text-[10.5px] font-mono"
              style={{
                background: "var(--input-bg)",
                color: "var(--fg-muted)",
              }}
              title="已根据「设置 → 内容提纯与屏蔽 → 评论区关键词」自动隐藏低质评论"
            >
              已屏蔽 {blockedCount}
            </span>
          )}
        </div>
      </div>

      {searchQuery.trim() && (
        <div
          className="text-[11.5px] flex items-center justify-between px-1"
          style={{ color: "var(--fg-muted)" }}
        >
          <span>
            关键词「{searchQuery.trim()}」匹配到 {visibleComments.length} 条评论（含楼中楼）
          </span>
          <button
            type="button"
            onClick={() => setSearchQuery("")}
            className="hover:underline"
            style={{ color: "var(--brand)" }}
          >
            清除筛选
          </button>
        </div>
      )}

      {/* Main Comment Box + Official Bilibili Visual Emote Picker */}
      <form
        onSubmit={(e) => {
          setEmoteMenuOpen(false);
          onSendComment(e);
        }}
        className="space-y-2"
      >
        <div className="flex gap-2 items-center">
          <div className="lg-surface flex-1 h-10 px-3.5 rounded-full flex items-center gap-2 min-w-0">
            <input
              value={commentInput}
              onChange={(e) => onSetCommentInput(e.target.value)}
              placeholder="发一条友善的评论…"
              className="flex-1 bg-transparent text-[13px] outline-none min-w-0"
              style={{ color: "var(--fg)" }}
            />
            <button
              type="button"
              onClick={() => setEmoteMenuOpen((o) => !o)}
              title="打开 B 站官方表情包"
              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] shrink-0 pressable"
              style={{
                color: emoteMenuOpen ? "var(--brand)" : "var(--fg-secondary)",
              }}
            >
              <Smile size={16} />
            </button>
          </div>
          <button
            type="submit"
            disabled={!commentInput.trim() || sendingComment}
            className="lg-accent-btn h-10 px-5 rounded-full text-[13px] font-semibold flex items-center gap-1.5 pressable disabled:opacity-40 shrink-0"
          >
            <Send size={13.5} /> 发布
          </button>
        </div>
        {emoteMenuOpen && (
          <EmotePickerPopover
            onSelect={(em) => onSetCommentInput((prev) => `${prev}${em}`)}
          />
        )}
      </form>

      {/* Comments List */}
      <div className="space-y-4">
        {visibleComments.map((c) => {
          const rawSubList = expandedReplies[c.rpid] ?? c.sub_replies;
          const subList =
            blockedCommentTerms.length > 0
              ? rawSubList.filter((sr) => {
                  if ((selfMid && sr.mid === selfMid) || sr.is_up_owner) {
                    return true;
                  }
                  const lower = sr.message.toLowerCase();
                  return !blockedCommentTerms.some((t) => lower.includes(t));
                })
              : rawSubList;
          const isLiked = likedComments.has(c.rpid);
          return (
            <div
              key={c.rpid}
              className="flex items-start gap-3 pb-4"
              style={{ borderBottom: "1px solid var(--divider)" }}
            >
              {c.avatar && (
                <button
                  type="button"
                  onClick={() => {
                    if (c.mid > 0) onOpenUpSpace(c.mid, c.uname);
                  }}
                  className="shrink-0 mt-0.5 pressable"
                >
                  <img
                    src={c.avatar}
                    alt=""
                    loading="lazy"
                    className="w-9 h-9 rounded-full object-cover"
                  />
                </button>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-center flex-wrap gap-2 text-[12.5px]">
                  <button
                    type="button"
                    onClick={() => {
                      if (c.mid > 0) onOpenUpSpace(c.mid, c.uname);
                    }}
                    className="font-semibold hover:text-[var(--brand)]"
                  >
                    {c.uname}
                  </button>
                  {c.is_up_owner && (
                    <span
                      className="px-1.5 py-0.5 rounded text-[10px] font-bold"
                      style={{
                        background: "var(--surface-active)",
                        color: "var(--surface-active-fg)",
                      }}
                    >
                      UP 主
                    </span>
                  )}
                  {c.up_liked && (
                    <span
                      className="px-1.5 py-0.2 rounded text-[10px] font-medium"
                      style={{
                        background: "var(--accent-soft)",
                        color: "var(--accent)",
                      }}
                    >
                      UP 觉得很赞
                    </span>
                  )}
                  <span
                    className="text-[11px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {formatRelativeTime(c.ctime)}
                  </span>
                </div>
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
                  {renderCommentWithEmotes(c.message, c.emotes, onJumpTime)}
                </p>
                {c.pictures && c.pictures.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {c.pictures.map((pic, pi) => (
                      <button
                        key={`${c.rpid}-pic-${pi}`}
                        type="button"
                        onClick={() => onOpenLightbox(c.pictures, pi)}
                        className="w-22 h-22 rounded-xl overflow-hidden pressable cursor-zoom-in"
                        style={{ background: "var(--skeleton)" }}
                      >
                        <img
                          src={pic}
                          alt=""
                          loading="lazy"
                          className="w-full h-full object-cover hover:scale-105 transition-transform duration-200"
                        />
                      </button>
                    ))}
                  </div>
                )}
                <div
                  className="flex items-center gap-4 text-[12px] tabular"
                  style={{ color: "var(--fg-muted)" }}
                >
                  <button
                    type="button"
                    onClick={() => onLikeComment(c.rpid)}
                    className="flex items-center gap-1 hover:text-[var(--brand)] pressable"
                    style={{ color: isLiked ? "var(--brand)" : undefined }}
                  >
                    <ThumbsUp
                      size={12.5}
                      fill={isLiked ? "currentColor" : "none"}
                    />
                    <span>{formatCount(c.likes + (isLiked ? 1 : 0))}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReplyEmoteOpen(false);
                      onSetReplyingTo({
                        root: c.rpid,
                        parent: c.rpid,
                        uname: c.uname,
                      });
                    }}
                    className="flex items-center gap-1 hover:text-[var(--brand)]"
                  >
                    <MessageCircle size={12.5} /> 回复
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigator.clipboard
                        ?.writeText(c.message)
                        .then(() => toast.success("已复制评论"))
                    }
                    className="flex items-center gap-1 hover:text-[var(--brand)]"
                  >
                    <Copy size={12} /> 复制
                  </button>
                  {selfMid && c.mid === selfMid && (
                    <>
                      <button
                        type="button"
                        disabled={checkingRpid === c.rpid}
                        onClick={() => handleCheckVisibility(c.rpid)}
                        title="用无 Cookie 游客视角检测此评论是否被 B 站阿瓦隆系统隐性吞评"
                        className="flex items-center gap-1 hover:text-[var(--brand)] pressable disabled:opacity-50"
                      >
                        {checkingRpid === c.rpid ? (
                          <Loader2 size={12} className="animate-spin" />
                        ) : (
                          <ShieldCheck size={12.5} />
                        )}
                        <span>防吞评自检</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteOwnComment(c.rpid)}
                        className="flex items-center gap-1 hover:text-rose-500"
                      >
                        <Trash2 size={12} /> 删除
                      </button>
                    </>
                  )}
                </div>

                {/* Avalon Visibility Check Result Pill */}
                {visMap[c.rpid] && (
                  <div
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium"
                    style={
                      visMap[c.rpid].status === "visible"
                        ? {
                            background: "rgba(16, 185, 129, 0.14)",
                            color: "#10b981",
                          }
                        : visMap[c.rpid].status === "shadow_hidden"
                          ? {
                              background: "rgba(244, 63, 94, 0.15)",
                              color: "#f43f5e",
                            }
                          : {
                              background: "rgba(245, 158, 11, 0.15)",
                              color: "#f59e0b",
                            }
                    }
                  >
                    {visMap[c.rpid].status === "visible" ? (
                      <CheckCircle2 size={12} />
                    ) : visMap[c.rpid].status === "shadow_hidden" ? (
                      <ShieldAlert size={12} />
                    ) : (
                      <HelpCircle size={12} />
                    )}
                    <span>{visMap[c.rpid].detail}</span>
                  </div>
                )}

                {/* Inline Reply Box + Emote Picker */}
                {replyingTo?.root === c.rpid && (
                  <div className="space-y-2 pt-1">
                    <form
                      onSubmit={(e) => {
                        setReplyEmoteOpen(false);
                        onSendReply(e);
                      }}
                      className="flex items-center gap-2"
                    >
                      <div
                        className="flex-1 h-8.5 px-3 rounded-full flex items-center gap-1.5"
                        style={{ background: "var(--input-bg)" }}
                      >
                        <input
                          value={replyText}
                          onChange={(e) => onSetReplyText(e.target.value)}
                          placeholder={`回复 @${replyingTo.uname}…`}
                          autoFocus
                          className="flex-1 bg-transparent text-[12.5px] outline-none min-w-0"
                          style={{ color: "var(--fg)" }}
                        />
                        <button
                          type="button"
                          onClick={() => setReplyEmoteOpen((o) => !o)}
                          className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
                          style={{
                            color: replyEmoteOpen
                              ? "var(--brand)"
                              : "var(--fg-muted)",
                          }}
                        >
                          <Smile size={14} />
                        </button>
                      </div>
                      <button
                        type="submit"
                        className="lg-accent-btn h-8.5 px-3.5 rounded-full text-[12px] font-semibold pressable"
                      >
                        发送
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyEmoteOpen(false);
                          onSetReplyingTo(null);
                        }}
                        className="text-[12px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        取消
                      </button>
                    </form>
                    {replyEmoteOpen && (
                      <EmotePickerPopover
                        compact
                        onSelect={(em) =>
                          onSetReplyText((prev) => `${prev}${em}`)
                        }
                      />
                    )}
                  </div>
                )}

                {/* Threaded Tree Sub-Replies */}
                {subList.length > 0 && (
                  <div
                    className="mt-2.5 pl-3 py-1.5 space-y-2 text-[12.5px]"
                    style={{
                      borderLeft: "2px solid var(--divider)",
                    }}
                  >
                    {subList.map((sr) => {
                      const replyTargetMatch = sr.message.match(
                        /^回复\s*@([^\s:：]+)\s*[:：]\s*([\s\S]*)$/,
                      );
                      const replyTargetName = replyTargetMatch?.[1] || null;
                      const cleanBody = replyTargetMatch?.[2] ?? sr.message;
                      const srVis = visMap[sr.rpid];
                      return (
                        <div
                          key={sr.rpid}
                          className="p-2 rounded-xl space-y-1 transition-colors hover:bg-[var(--surface-hover)]"
                          style={{ background: "var(--surface)" }}
                        >
                          <div className="flex items-center flex-wrap gap-1.5 text-[11.5px]">
                            <button
                              type="button"
                              onClick={() => {
                                if (sr.mid > 0) onOpenUpSpace(sr.mid, sr.uname);
                              }}
                              className="font-semibold hover:text-[var(--brand)]"
                            >
                              {sr.uname}
                            </button>
                            {sr.is_up_owner && (
                              <span
                                className="px-1 py-0.5 rounded text-[9.5px] font-bold"
                                style={{
                                  background: "var(--surface-active)",
                                  color: "var(--surface-active-fg)",
                                }}
                              >
                                UP
                              </span>
                            )}
                            {replyTargetName && (
                              <span
                                className="px-1.5 py-0.5 rounded-full text-[10.5px] font-medium"
                                style={{
                                  background: "var(--brand-soft)",
                                  color: "var(--brand-ink)",
                                }}
                              >
                                ↳ @{replyTargetName}
                              </span>
                            )}
                            <span
                              className="text-[10.5px]"
                              style={{ color: "var(--fg-muted)" }}
                            >
                              {formatRelativeTime(sr.ctime)}
                            </span>
                            <div className="ml-auto flex items-center gap-2 text-[11px]" style={{ color: "var(--fg-muted)" }}>
                              <button
                                type="button"
                                onClick={() => {
                                  setReplyEmoteOpen(false);
                                  onSetReplyingTo({
                                    root: c.rpid,
                                    parent: sr.rpid,
                                    uname: sr.uname,
                                  });
                                }}
                                className="hover:text-[var(--brand)]"
                              >
                                回复
                              </button>
                              {selfMid && sr.mid === selfMid && (
                                <>
                                  <button
                                    type="button"
                                    disabled={checkingRpid === sr.rpid}
                                    onClick={() => handleCheckVisibility(sr.rpid, c.rpid)}
                                    title="检测此条楼中楼是否全网可见"
                                    className="hover:text-[var(--brand)]"
                                  >
                                    {checkingRpid === sr.rpid ? "检测中…" : "自检"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => onDeleteOwnComment(sr.rpid)}
                                    className="hover:text-rose-500"
                                  >
                                    删除
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          <div
                            className="leading-relaxed break-words"
                            style={{ color: "var(--fg-secondary)" }}
                          >
                            {renderCommentWithEmotes(
                              cleanBody,
                              sr.emotes,
                              onJumpTime,
                            )}
                          </div>
                          {srVis && (
                            <div
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-medium"
                              style={
                                srVis.status === "visible"
                                  ? {
                                      background: "rgba(16, 185, 129, 0.14)",
                                      color: "#10b981",
                                    }
                                  : srVis.status === "shadow_hidden"
                                    ? {
                                        background: "rgba(244, 63, 94, 0.15)",
                                        color: "#f43f5e",
                                      }
                                    : {
                                        background: "rgba(245, 158, 11, 0.15)",
                                        color: "#f59e0b",
                                      }
                              }
                            >
                              {srVis.status === "visible" ? (
                                <CheckCircle2 size={10.5} />
                              ) : srVis.status === "shadow_hidden" ? (
                                <AlertTriangle size={10.5} />
                              ) : (
                                <HelpCircle size={10.5} />
                              )}
                              <span>{srVis.detail}</span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                    {!expandedReplies[c.rpid] &&
                      c.replies_count > c.sub_replies.length && (
                        <button
                          type="button"
                          onClick={() => onExpandSubReplies(c.rpid, false)}
                          className="text-[11.5px] font-medium pt-0.5 pl-1"
                          style={{ color: "var(--brand)" }}
                        >
                          展开全部 {c.replies_count} 条楼中楼 ▾
                        </button>
                      )}
                    {expandedReplies[c.rpid] &&
                      subRepliesHasMore[c.rpid] &&
                      expandedReplies[c.rpid].length < c.replies_count && (
                        <button
                          type="button"
                          onClick={() => onExpandSubReplies(c.rpid, true)}
                          className="text-[11.5px] font-medium pt-0.5 pl-1"
                          style={{ color: "var(--brand)" }}
                        >
                          加载更多楼中楼（已显示 {expandedReplies[c.rpid].length} /{" "}
                          {c.replies_count}）▾
                        </button>
                      )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {comments.length > 0 && commentsHasMore && (
        <div
          ref={commentSentinelRef}
          className="h-12 flex items-center justify-center gap-2 text-[12px]"
          style={{ color: "var(--fg-muted)" }}
        >
          {loadingComments ? (
            <>
              <Loader2
                size={13}
                className="animate-spin"
                style={{ color: "var(--brand)" }}
              />
              <span>正在自动加载更多评论…</span>
            </>
          ) : (
            <span className="opacity-50">继续下滑加载评论</span>
          )}
        </div>
      )}
    </section>
  );
});
