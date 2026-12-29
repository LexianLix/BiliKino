import { memo, useMemo, useState } from "react";
import {
  Copy,
  Loader2,
  MessageCircle,
  Search,
  Send,
  Smile,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { CommentItem } from "../../lib/api";
import { formatCount, formatRelativeTime } from "../../lib/format";
import { EmotePickerPopover } from "./EmotePickerPopover";

interface PlayerCommentsSectionProps {
  minimized: boolean;
  selfMid?: number;
  comments: CommentItem[];
  commentsHasMore: boolean;
  loadingComments: boolean;
  commentMode: 3 | 2;
  commentUpOnly: boolean;
  commentInput: string;
  sendingComment: boolean;
  likedComments: Set<number>;
  expandedReplies: Record<number, CommentItem[]>;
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
  onExpandSubReplies: (rpid: number) => void;
  onJumpTime: (sec: number, label: string) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
  onOpenLightbox: (images: string[], index: number) => void;
}

export const PlayerCommentsSection = memo(function PlayerCommentsSection({
  minimized,
  selfMid,
  comments,
  commentsHasMore,
  loadingComments,
  commentMode,
  commentUpOnly,
  commentInput,
  sendingComment,
  likedComments,
  expandedReplies,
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

  const visibleComments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return comments.filter((c) => {
      if (commentUpOnly && !c.is_up_owner) return false;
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
  }, [comments, commentUpOnly, searchQuery, expandedReplies]);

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
                  color: active ? "var(--brand-ink)" : "var(--fg-muted)",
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
              color: commentUpOnly ? "var(--brand-ink)" : "var(--fg-secondary)",
            }}
          >
            只看 UP 主
          </button>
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
          const subList = expandedReplies[c.rpid] ?? c.sub_replies;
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
                      className="px-1.5 py-0.2 rounded text-[10px] font-bold text-white"
                      style={{ background: "var(--brand)" }}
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
                    <button
                      type="button"
                      onClick={() => onDeleteOwnComment(c.rpid)}
                      className="flex items-center gap-1 hover:text-rose-500"
                    >
                      <Trash2 size={12} /> 删除
                    </button>
                  )}
                </div>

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
                        className="h-8.5 px-3.5 rounded-full text-[12px] font-semibold text-white pressable"
                        style={{ background: "var(--brand)" }}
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

                {/* Nested Sub-Replies */}
                {subList.length > 0 && (
                  <div
                    className="mt-2 p-2.5 rounded-xl space-y-1.5 text-[12.5px]"
                    style={{ background: "var(--surface)" }}
                  >
                    {subList.map((sr) => (
                      <div key={sr.rpid} className="leading-snug">
                        <span className="font-semibold mr-1.5">
                          {sr.uname}:
                        </span>
                        <span style={{ color: "var(--fg-secondary)" }}>
                          {renderCommentWithEmotes(
                            sr.message,
                            sr.emotes,
                            onJumpTime,
                          )}
                        </span>
                      </div>
                    ))}
                    {!expandedReplies[c.rpid] &&
                      c.replies_count > c.sub_replies.length && (
                        <button
                          type="button"
                          onClick={() => onExpandSubReplies(c.rpid)}
                          className="text-[11.5px] font-medium pt-0.5"
                          style={{ color: "var(--brand)" }}
                        >
                          展开全部 {c.replies_count} 条回复 ▾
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
