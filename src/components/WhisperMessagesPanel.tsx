import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, MessageSquare, RotateCw, Send, Smile } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type WhisperMessage,
  type WhisperSession,
} from "../lib/api";
import { formatRelativeTime } from "../lib/format";
import { EmotePickerPopover } from "./player/EmotePickerPopover";

export function WhisperMessagesPanel() {
  const [sessions, setSessions] = useState<WhisperSession[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<WhisperSession | null>(null);
  const [messages, setMessages] = useState<WhisperMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const activeIdRef = useRef<number | null>(null);
  activeIdRef.current = active?.talker_id ?? null;

  const loadSessions = useCallback(() => {
    setLoadingSessions(true);
    setError(null);
    api
      .getWhisperSessions()
      .then((list) => {
        setSessions(list);
        if (list.length > 0 && activeIdRef.current === null) {
          const first = list[0];
          setActive(first);
          if (first.unread_count > 0) {
            setSessions((prev) =>
              prev.map((s) =>
                s.talker_id === first.talker_id ? { ...s, unread_count: 0 } : s,
              ),
            );
          }
        }
      })
      .catch((e) => setError(String(e)))
      .finally(() => setLoadingSessions(false));
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const loadMessages = useCallback(async (sess: WhisperSession) => {
    setLoadingMsgs(true);
    try {
      const list = await api.getWhisperMessages(sess.talker_id, sess.session_type);
      if (activeIdRef.current !== sess.talker_id) return;
      setMessages(list);
      window.setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 60);
    } catch (e) {
      if (activeIdRef.current === sess.talker_id) {
        toast.error(`加载聊天记录失败: ${String(e)}`);
      }
    } finally {
      if (activeIdRef.current === sess.talker_id) {
        setLoadingMsgs(false);
      }
    }
  }, []);

  useEffect(() => {
    if (active) loadMessages(active);
  }, [active, loadMessages]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!active || !draft.trim() || sending) return;
    const text = draft.trim();
    setSending(true);
    try {
      await api.sendWhisperMessage(active.talker_id, text);
      setDraft("");
      setEmoteOpen(false);
      await loadMessages(active);
      setSessions((prev) =>
        prev.map((s) =>
          s.talker_id === active.talker_id
            ? { ...s, last_msg: text, last_ts: Math.floor(Date.now() / 1000) }
            : s,
        ),
      );
    } catch (err) {
      toast.error(String(err));
    } finally {
      setSending(false);
    }
  };

  if (loadingSessions) {
    return (
      <div
        className="py-10 flex items-center justify-center gap-2 text-[12.5px]"
        style={{ color: "var(--fg-muted)" }}
      >
        <Loader2 size={15} className="animate-spin" /> 正在同步私信列表…
      </div>
    );
  }

  if (error) {
    return (
      <div className="py-8 text-center space-y-2.5">
        <p className="text-[12.5px]" style={{ color: "var(--fg-secondary)" }}>
          {error}
        </p>
        <button
          type="button"
          onClick={loadSessions}
          className="lg-surface h-8 px-3.5 rounded-full text-[12px] inline-flex items-center gap-1.5 pressable"
        >
          <RotateCw size={12.5} /> 重试
        </button>
      </div>
    );
  }

  if (sessions.length === 0) {
    return (
      <div
        className="py-10 text-center space-y-2"
        style={{ color: "var(--fg-muted)" }}
      >
        <MessageSquare size={26} className="mx-auto opacity-45" />
        <p className="text-[12.5px]">暂时没有私信会话</p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[158px_1fr] gap-2.5 h-[368px]">
      {/* Left Conversation List */}
      <div
        className="overflow-y-auto space-y-1 pr-1"
        style={{ borderRight: "1px solid var(--divider)" }}
      >
        {sessions.map((s) => {
          const isCur = active?.talker_id === s.talker_id;
          return (
            <button
              key={s.talker_id}
              type="button"
              onClick={() => {
                setActive(s);
                if (s.unread_count > 0) {
                  setSessions((prev) =>
                    prev.map((item) =>
                      item.talker_id === s.talker_id
                        ? { ...item, unread_count: 0 }
                        : item,
                    ),
                  );
                }
              }}
              className={`w-full p-2 rounded-[14px] flex items-center gap-2 text-left transition-colors pressable ${
                isCur ? "lg-accent-btn" : "hover:bg-[var(--surface-hover)]"
              }`}
            >
              {s.face ? (
                <img
                  src={s.face}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover shrink-0"
                />
              ) : (
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold shrink-0"
                  style={{
                    background: isCur
                      ? "rgba(128, 128, 128, 0.25)"
                      : "var(--surface)",
                    color: isCur ? "var(--surface-active-fg)" : "var(--fg)",
                  }}
                >
                  {s.uname.slice(0, 1)}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[12px] font-semibold truncate">
                    {s.uname}
                  </span>
                  {s.unread_count > 0 && (
                    <span
                      className="px-1.5 rounded-full text-[9.5px] font-bold text-white shrink-0"
                      style={{ background: "#f43f5e" }}
                    >
                      {s.unread_count}
                    </span>
                  )}
                </div>
                <div
                  className="text-[10.5px] truncate"
                  style={{
                    color: isCur ? "var(--surface-active-fg)" : "var(--fg-muted)",
                    opacity: isCur ? 0.72 : 1,
                  }}
                >
                  {s.last_msg}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Right Chat Thread */}
      <div className="flex flex-col min-h-0">
        {active && (
          <div
            className="pb-2 mb-2 flex items-center justify-between gap-2"
            style={{ borderBottom: "1px solid var(--divider)" }}
          >
            <div className="text-[12.5px] font-bold truncate">
              {active.uname}
            </div>
            <button
              type="button"
              onClick={() => loadMessages(active)}
              className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
              title="刷新聊天"
            >
              <RotateCw size={12} />
            </button>
          </div>
        )}

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {loadingMsgs ? (
            <div
              className="py-8 flex items-center justify-center gap-1.5 text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              <Loader2 size={14} className="animate-spin" /> 加载消息中…
            </div>
          ) : messages.length === 0 ? (
            <div
              className="py-8 text-center text-[12px]"
              style={{ color: "var(--fg-muted)" }}
            >
              暂无聊天记录
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.msg_key}
                className={`flex flex-col ${m.is_self ? "items-end" : "items-start"}`}
              >
                <div
                  className="max-w-[85%] px-3 py-2 rounded-[16px] text-[12px] leading-relaxed break-words"
                  style={{
                    background: m.is_self
                      ? "rgba(0, 174, 236, 0.22)"
                      : "var(--surface)",
                    border: "1px solid var(--divider)",
                  }}
                >
                  {m.image_url ? (
                    <img
                      src={m.image_url}
                      alt=""
                      className="max-w-[180px] rounded-[10px]"
                    />
                  ) : (
                    <span>{m.content}</span>
                  )}
                </div>
                {m.timestamp > 0 && (
                  <span
                    className="text-[9.5px] mt-0.5 px-1"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {formatRelativeTime(m.timestamp)}
                  </span>
                )}
              </div>
            ))
          )}
          <div ref={bottomRef} />
        </div>

        {/* Reply Composer */}
        {active && active.session_type === 1 && (
          <div className="pt-2 relative">
            {emoteOpen && (
              <div className="absolute bottom-12 right-0 z-20">
                <EmotePickerPopover
                  compact
                  onSelect={(em) => setDraft((prev) => `${prev}${em}`)}
                />
              </div>
            )}
            <form onSubmit={handleSend} className="flex items-center gap-1.5">
              <div className="lg-surface flex-1 h-8 px-2.5 rounded-full flex items-center gap-1 min-w-0">
                <input
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="发送私信…"
                  className="flex-1 bg-transparent text-[12px] outline-none min-w-0"
                  style={{ color: "var(--fg)" }}
                />
                <button
                  type="button"
                  onClick={() => setEmoteOpen((o) => !o)}
                  className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
                  style={{
                    color: emoteOpen ? "var(--brand)" : "var(--fg-muted)",
                  }}
                >
                  <Smile size={14} />
                </button>
              </div>
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                className="lg-accent-btn h-8 px-3 rounded-full text-[11.5px] font-semibold inline-flex items-center gap-1 pressable disabled:opacity-40"
              >
                <Send size={12} />
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
