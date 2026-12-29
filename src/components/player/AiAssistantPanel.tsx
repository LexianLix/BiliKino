import { memo, useMemo, useState } from "react";
import { Loader2, Send, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type AiChatMessage,
  type BiliAiSummary,
  type SubtitleCue,
} from "../../lib/api";
import { formatDuration } from "../../lib/format";

interface AiAssistantPanelProps {
  title: string;
  owner: string;
  desc?: string;
  subtitles: SubtitleCue[];
  biliSummary: BiliAiSummary | null;
  hasCustomAiConfig: boolean;
  onJumpTime: (sec: number, label: string) => void;
}

const QUICK_PROMPTS = [
  "用 3 句话总结核心干货，并附带关键时间戳",
  "按时间顺序梳理视频重点目录 [MM:SS]",
  "视频里提到了哪些 BGM、软件或参考资料？",
  "有哪些值得注意的避坑点或结论？",
];

function parseTsToSecs(ts: string): number | null {
  const parts = ts.split(":").map((n) => Number(n));
  if (parts.some((n) => Number.isNaN(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

function renderAiTextWithTimestamps(
  text: string,
  onJumpTime: (sec: number, label: string) => void,
) {
  const regex = /\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?/g;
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
  title,
  owner,
  desc = "",
  subtitles,
  biliSummary,
  hasCustomAiConfig,
  onJumpTime,
}: AiAssistantPanelProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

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
        .slice(0, 420)
        .map((c) => `[${formatDuration(c.from)}] ${c.content}`)
        .join("\n");
      blocks.push(`【带时间戳字幕台本】\n${subText}`);
    }
    return blocks.join("\n\n");
  }, [desc, biliSummary, subtitles]);

  const sendQuestion = async (q: string) => {
    const clean = q.trim();
    if (!clean || loading) return;
    const nextHistory = [...messages];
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
