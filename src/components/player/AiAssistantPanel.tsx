import { memo, useEffect, useMemo, useState } from "react";
import { Loader2, Send, ShieldAlert, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type AiChatMessage,
  type BiliAiSummary,
  type CommentItem,
  type SubtitleCue,
} from "../../lib/api";
import { formatCount, formatDuration } from "../../lib/format";

interface AiAssistantPanelProps {
  bvid?: string;
  cid?: number;
  title: string;
  owner: string;
  desc?: string;
  subtitles: SubtitleCue[];
  biliSummary: BiliAiSummary | null;
  topComments?: CommentItem[];
  commentMode?: 3 | 2;
  hasCustomAiConfig: boolean;
  onJumpTime: (sec: number, label: string) => void;
}

const COMMENT_VERDICT_PROMPT =
  "请同时结合【视频字幕/摘要】与【评论区高赞热评】，给我一份客观的避雷与课代表总评：\n1. 一句话结论：这视频含金量高吗？值不值得花时间看完？\n2. 避雷与勘误：评论区有没有指出软广/恰饭、标题党、事实错误或反转争议？\n3. 课代表精华：整理评论区补充的关键信息与跳转时间戳 [MM:SS]。";

const QUICK_PROMPTS = [
  "用 3 句话总结核心干货，并附带关键时间戳",
  "按时间顺序梳理视频重点目录 [MM:SS]",
  "视频里提到了哪些 BGM、软件或参考资料？",
  "有哪些值得注意的避坑点或结论？",
];

function parseTsToSecs(ts: string): number | null {
  const parts = ts.split(":").map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return null;
  if (parts.length === 2) {
    const [m, s] = parts;
    if (m >= 240 || s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (h >= 12 || m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

function renderAiTextWithTimestamps(
  text: string,
  onJumpTime: (sec: number, label: string) => void,
) {
  const regex = /(?<!\d)\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?(?!\d)/g;
  const parts: React.ReactNode[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > last) {
      parts.push(text.slice(last, match.index));
    }
    const rawTs = match[1];
    const secs = parseTsToSecs(rawTs);
    if (secs !== null) {
      parts.push(
        <button
          key={`ts-${idx++}`}
          type="button"
          onClick={() => onJumpTime(secs, rawTs)}
          className="inline-flex items-center px-1.5 py-0.2 mx-0.5 rounded font-mono text-[11px] font-semibold pressable hover:opacity-85"
          style={{
            background: "var(--brand-soft)",
            color: "var(--brand-ink)",
          }}
        >
          {rawTs}
        </button>,
      );
    } else {
      parts.push(match[0]);
    }
    last = match.index + match[0].length;
  }
  if (last < text.length) {
    parts.push(text.slice(last));
  }
  return parts;
}

export const AiAssistantPanel = memo(function AiAssistantPanel({
  bvid = "",
  cid = 0,
  title,
  owner,
  desc = "",
  subtitles,
  biliSummary,
  topComments = [],
  commentMode = 3,
  hasCustomAiConfig,
  onJumpTime,
}: AiAssistantPanelProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  // Clear AI chat history when switching videos / parts so prior context never leaks
  useEffect(() => {
    setMessages([]);
    setInput("");
    setLoading(false);
  }, [bvid, cid, title]);

  const contextText = useMemo(() => {
    const blocks: string[] = [];
    if (desc && desc.trim() && desc.trim() !== "-") {
      blocks.push(`【视频简介】\n${desc.trim().slice(0, 800)}`);
    }
    if (biliSummary?.summary) {
      blocks.push(`【官方 AI 摘要】\n${biliSummary.summary}`);
    }
    if (subtitles.length > 0) {
      const subText = subtitles
        .slice(0, 360)
        .map((c) => `[${formatDuration(c.from)}] ${c.content}`)
        .join("\n");
      blocks.push(`【带时间戳字幕台本】\n${subText}`);
    }
    if (topComments.length > 0) {
      const cText = topComments
        .slice(0, 15)
        .map((c, idx) => {
          const tag = c.is_up_owner ? "[UP主]" : "";
          return `${idx + 1}. ${tag}${c.uname} (${formatCount(c.likes)}赞): ${c.message.replace(/\s+/g, " ").slice(0, 180)}`;
        })
        .join("\n");
      const label =
        commentMode === 2
          ? "【评论区最新评论（参考视角）】"
          : "【评论区高赞热评（用于真相核验/避雷/课代表提炼）】";
      blocks.push(`${label}\n${cText}`);
    }
    return blocks.join("\n\n");
  }, [desc, biliSummary, subtitles, topComments, commentMode]);

  const sendQuestion = async (q: string) => {
    const clean = q.trim();
    if (!clean || loading) return;
    // Exclude previous error bubbles from LLM conversation history
    const nextHistory = messages.filter(
      (m) => !(m.role === "assistant" && m.content.startsWith("⚠ ")),
    );
    setMessages((prev) => [...prev, { role: "user", content: clean }]);
    setInput("");
    setLoading(true);
    try {
      const reply = await api.askAiVideoAssistant({
        title,
        owner,
        contextText,
        history: nextHistory,
        question: clean,
      });
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch (e) {
      const msg = String(e);
      toast.error(msg);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `⚠ ${msg}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="p-3 rounded-[18px] space-y-2.5"
      style={{
        background: "var(--surface)",
        border: "1px solid var(--divider)",
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12.5px] font-semibold flex items-center gap-1.5">
          <Sparkles size={13.5} style={{ color: "var(--brand)" }} />
          AI 看片问答助手
        </span>
        {messages.length > 0 && (
          <button
            type="button"
            onClick={() => setMessages([])}
            title="清空对话"
            className="text-[11px] flex items-center gap-1 opacity-65 hover:opacity-100"
          >
            <Trash2 size={11} /> 清空
          </button>
        )}
      </div>

      {!hasCustomAiConfig && (
        <p className="text-[11px] leading-relaxed" style={{ color: "var(--fg-muted)" }}>
          可在「设置 → AI 看片助手」一键填入 DeepSeek / OpenAI 或本地 Ollama（免 Key）以针对本视频任意提问。
        </p>
      )}

      {/* Highlighted Killer Button: AI Verdict Combining Video + Top Comments */}
      <button
        type="button"
        disabled={loading}
        onClick={() => void sendQuestion(COMMENT_VERDICT_PROMPT)}
        className="lg-accent-btn w-full py-2 px-3 rounded-2xl text-[12px] font-semibold flex items-center justify-center gap-1.5 pressable disabled:opacity-50"
      >
        <ShieldAlert size={13.5} />
        <span>
          结合{commentMode === 2 ? "最新评论" : "热评"}避雷 / 课代表总评
          {topComments.length > 0
            ? `（已载入 ${Math.min(15, topComments.length)} 条${commentMode === 2 ? "最新" : "热"}评）`
            : ""}
        </span>
      </button>

      {/* Quick Prompt Chips */}
      <div className="flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => void sendQuestion(p)}
            className="px-2.5 py-1 rounded-full text-[11px] text-left pressable hover:opacity-90 disabled:opacity-50"
            style={{
              background: "var(--input-bg)",
              color: "var(--fg-secondary)",
            }}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Chat Log */}
      {messages.length > 0 && (
        <div className="space-y-2 max-h-[260px] overflow-y-auto kino-scroll pr-1 pt-1">
          {messages.map((m, i) => (
            <div
              key={i}
              className={`p-2.5 rounded-xl text-[12px] leading-relaxed whitespace-pre-wrap break-words ${
                m.role === "user" ? "ml-6 font-medium" : "mr-2"
              }`}
              style={{
                background:
                  m.role === "user" ? "var(--brand-soft)" : "var(--input-bg)",
                color: "var(--fg)",
              }}
            >
              {m.role === "assistant"
                ? renderAiTextWithTimestamps(m.content, onJumpTime)
                : m.content}
            </div>
          ))}
          {loading && (
            <div
              className="flex items-center gap-1.5 text-[11.5px] px-2 py-1"
              style={{ color: "var(--fg-muted)" }}
            >
              <Loader2 size={12} className="animate-spin" />
              AI 正在结合字幕与上下文思考…
            </div>
          )}
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="flex items-center gap-1.5"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="问这个视频的任何问题（如：第几分钟讲了…）"
          className="flex-1 h-8.5 px-3 rounded-full text-[12px] outline-none min-w-0"
          style={{
            background: "var(--input-bg)",
            color: "var(--fg)",
          }}
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="lg-accent-btn h-8.5 w-8.5 rounded-full flex items-center justify-center shrink-0 pressable disabled:opacity-40"
          title="发送问题"
        >
          <Send size={13} />
        </button>
      </form>
    </div>
  );
});
