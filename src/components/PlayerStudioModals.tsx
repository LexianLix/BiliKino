import { useEffect, useState } from "react";
import {
  Sparkles,
  Sliders,
  FastForward,
  Scissors,
  Film,
  Copy,
  Check,
  X,
  RotateCcw,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, type SeriesSkipRule, type UserPreferences } from "../lib/api";
import { EQ_BANDS, EQ_PRESETS, type EqPresetId } from "../lib/audioDsp";
import { formatDuration } from "../lib/format";
import { encodeAnimatedGif, uint8ArrayToBase64 } from "../lib/gifEncoder";

/* ==========================================================================
   1. REAL-TIME VIDEO PICTURE ENHANCER + 5-BAND PARAMETRIC EQ POPOVER
   ========================================================================== */

interface PictureAndEqPanelProps {
  prefs: UserPreferences;
  onUpdatePrefs: (patch: Partial<UserPreferences>) => void;
  onClose?: () => void;
  mode?: "both" | "eq-only";
}

const PIC_PRESETS = [
  {
    id: "orig",
    label: "原画",
    sharpen: 0,
    brightness: 1.0,
    contrast: 1.0,
    saturate: 1.0,
  },
  {
    id: "anime",
    label: "老番高清锐化",
    sharpen: 0.65,
    brightness: 1.03,
    contrast: 1.08,
    saturate: 1.14,
  },
  {
    id: "vivid",
    label: "通透鲜艳",
    sharpen: 0.3,
    brightness: 1.04,
    contrast: 1.1,
    saturate: 1.24,
  },
  {
    id: "soft",
    label: "护眼柔光",
    sharpen: 0,
    brightness: 0.94,
    contrast: 0.95,
    saturate: 0.92,
  },
  {
    id: "night",
    label: "深夜降眩",
    sharpen: 0.15,
    brightness: 0.8,
    contrast: 1.04,
    saturate: 0.96,
  },
] as const;

export function PictureAndEqPanel({
  prefs,
  onUpdatePrefs,
  onClose,
  mode = "both",
}: PictureAndEqPanelProps) {
  const [subTab, setSubTab] = useState<"eq" | "pic">(
    mode === "eq-only" ? "eq" : "pic",
  );
  const gains =
    prefs.eq_gains && prefs.eq_gains.length === 5
      ? prefs.eq_gains
      : ([0, 0, 0, 0, 0] as [number, number, number, number, number]);

  const setBand = (idx: number, val: number) => {
    const next = [...gains] as [number, number, number, number, number];
    next[idx] = val;
    onUpdatePrefs({ eq_preset: "custom", eq_gains: next });
  };

  const applyEqPreset = (id: Exclude<EqPresetId, "custom">) => {
    onUpdatePrefs({ eq_preset: id, eq_gains: [...EQ_PRESETS[id].gains] });
  };

  return (
    <div className="space-y-3 text-[12px] text-white/95">
      <div className="flex items-center justify-between gap-2">
        {mode === "both" ? (
          <div className="inline-flex p-0.5 rounded-full bg-white/10">
            <button
              onClick={() => setSubTab("pic")}
              className={`h-7 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 transition-colors ${
                subTab === "pic" ? "bg-white/22 text-white" : "text-white/65"
              }`}
            >
              <Sparkles size={12} /> 画质增强
            </button>
            <button
              onClick={() => setSubTab("eq")}
              className={`h-7 px-3 rounded-full text-[11.5px] font-semibold flex items-center gap-1 transition-colors ${
                subTab === "eq" ? "bg-white/22 text-white" : "text-white/65"
              }`}
            >
              <Sliders size={12} /> 5 段均衡器 EQ
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
            <Sliders size={13.5} className="text-[#5fd5ff]" />
            <span>5 段可视化音频均衡器 EQ</span>
          </div>
        )}
        {onClose && (
          <button
            onClick={onClose}
            className="w-6.5 h-6.5 rounded-full flex items-center justify-center hover:bg-white/15 text-white/75"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {subTab === "pic" && mode === "both" ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {PIC_PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() =>
                  onUpdatePrefs({
                    video_sharpen: p.sharpen,
                    video_brightness: p.brightness,
                    video_contrast: p.contrast,
                    video_saturate: p.saturate,
                    video_filter: "normal",
                  })
                }
                className="h-7 px-2.5 rounded-full text-[11px] font-medium bg-white/10 hover:bg-white/20 transition-colors"
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>超分锐化强度（老番清晰化）</span>
                <span className="font-mono tabular text-[#5fd5ff]">
                  {Math.round((prefs.video_sharpen ?? 0) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.video_sharpen ?? 0}
                onChange={(e) =>
                  onUpdatePrefs({ video_sharpen: Number(e.target.value) })
                }
                className="kino-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>画面亮度</span>
                <span className="font-mono tabular">
                  {Math.round((prefs.video_brightness ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.3}
                step={0.02}
                value={prefs.video_brightness ?? 1}
                onChange={(e) =>
                  onUpdatePrefs({ video_brightness: Number(e.target.value) })
                }
                className="kino-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>画面对比度</span>
                <span className="font-mono tabular">
                  {Math.round((prefs.video_contrast ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.75}
                max={1.35}
                step={0.02}
                value={prefs.video_contrast ?? 1}
                onChange={(e) =>
                  onUpdatePrefs({ video_contrast: Number(e.target.value) })
                }
                className="kino-slider w-full"
              />
            </label>

            <label className="block space-y-1">
              <div className="flex justify-between text-[11px] text-white/80">
                <span>色彩饱和度</span>
                <span className="font-mono tabular">
                  {Math.round((prefs.video_saturate ?? 1) * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.6}
                max={1.5}
                step={0.02}
                value={prefs.video_saturate ?? 1}
                onChange={(e) =>
                  onUpdatePrefs({ video_saturate: Number(e.target.value) })
                }
                className="kino-slider w-full"
              />
            </label>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EQ_PRESETS) as Exclude<EqPresetId, "custom">[]).map(
              (id) => {
                const active = prefs.eq_preset === id;
                return (
                  <button
                    key={id}
                    onClick={() => applyEqPreset(id)}
                    className="h-7 px-2.5 rounded-full text-[11px] font-medium transition-colors"
                    style={{
                      background: active
                        ? "rgba(0, 174, 236, 0.34)"
                        : "rgba(255, 255, 255, 0.10)",
                      color: active ? "#7cdbff" : "rgba(255, 255, 255, 0.85)",
                    }}
                  >
                    {EQ_PRESETS[id].label}
                  </button>
                );
              },
            )}
          </div>

          {/* 5-Band Parametric Vertical EQ Faders */}
          <div className="grid grid-cols-5 gap-2 pt-1">
            {EQ_BANDS.map((band, idx) => {
              const g = gains[idx] ?? 0;
              return (
                <div
                  key={band.freq}
                  className="flex flex-col items-center gap-1.5 py-2 px-1 rounded-2xl bg-white/6"
                >
                  <span className="text-[10px] font-mono tabular text-[#7cdbff]">
                    {g > 0 ? `+${g.toFixed(1)}` : g.toFixed(1)}
                  </span>
                  <div className="h-24 flex items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={g}
                      onChange={(e) => setBand(idx, Number(e.target.value))}
                      className="kino-slider w-20 -rotate-90"
                    />
                  </div>
                  <span className="text-[10px] font-semibold">{band.label}</span>
                  <span className="text-[9.5px] text-white/55">{band.desc}</span>
                </div>
              );
            })}
          </div>

          <div className="flex justify-end">
            <button
              onClick={() => applyEqPreset("flat")}
              className="text-[11px] text-white/65 hover:text-white flex items-center gap-1"
            >
              <RotateCcw size={11} /> 重置平坦曲线
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   2. PER-SERIES OP / ED AUTO-SKIP RULE POPOVER
   ========================================================================== */

interface SkipRulePopoverProps {
  seriesKey: string;
  seriesTitle: string;
  currentTime: number;
  duration: number;
  rule: SeriesSkipRule | null;
  onSaved: (rule: SeriesSkipRule | null) => void;
  onClose: () => void;
}

export function SkipRulePopover({
  seriesKey,
  seriesTitle,
  currentTime,
  duration,
  rule,
  onSaved,
  onClose,
}: SkipRulePopoverProps) {
  const [intro, setIntro] = useState(rule?.skip_intro_sec ?? 0);
  const [outro, setOutro] = useState(rule?.skip_outro_sec ?? 0);

  const commit = async (nextIntro: number, nextOutro: number) => {
    setIntro(nextIntro);
    setOutro(nextOutro);
    const payload: SeriesSkipRule = {
      key: seriesKey,
      title: seriesTitle,
      skip_intro_sec: Math.max(0, Math.round(nextIntro)),
      skip_outro_sec: Math.max(0, Math.round(nextOutro)),
    };
    try {
      await api.saveSkipRule(payload);
      onSaved(
        payload.skip_intro_sec === 0 && payload.skip_outro_sec === 0
          ? null
          : payload,
      );
      toast.success(
        payload.skip_intro_sec === 0 && payload.skip_outro_sec === 0
          ? "已关闭当前系列片头片尾跳过"
          : `已记住：片头跳过 ${payload.skip_intro_sec}s · 片尾提前 ${payload.skip_outro_sec}s 切集`,
      );
    } catch (e) {
      toast.error(String(e));
    }
  };

  return (
    <div className="space-y-3 text-[12px] text-white/95">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold min-w-0">
          <FastForward size={13.5} className="text-[#5fd5ff] shrink-0" />
          <span className="truncate">片头片尾自动跳过（OP/ED）</span>
        </div>
        <button
          onClick={onClose}
          className="w-6.5 h-6.5 rounded-full flex items-center justify-center hover:bg-white/15"
        >
          <X size={13} />
        </button>
      </div>
      <div className="text-[11px] text-white/60 truncate">
        作用范围：{seriesTitle}
      </div>

      {/* Intro Skip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span>自动跳过片头（OP）</span>
          <span className="font-mono tabular text-[#5fd5ff]">
            {intro > 0 ? formatDuration(intro) : "关闭"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0, 60, 85, 90, 120].map((sec) => (
            <button
              key={sec}
              onClick={() => commit(sec, outro)}
              className="h-7 px-2.5 rounded-full text-[11px] font-medium"
              style={{
                background:
                  intro === sec
                    ? "rgba(0, 174, 236, 0.34)"
                    : "rgba(255, 255, 255, 0.10)",
                color: intro === sec ? "#7cdbff" : "rgba(255,255,255,0.85)",
              }}
            >
              {sec === 0 ? "关闭" : `${sec}s`}
            </button>
          ))}
          <button
            onClick={() => commit(Math.round(currentTime), outro)}
            className="h-7 px-2.5 rounded-full text-[11px] font-semibold bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/35"
          >
            设为当前 ({formatDuration(currentTime)})
          </button>
        </div>
      </div>

      {/* Outro Skip */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11.5px]">
          <span>片尾提前切下集（ED）</span>
          <span className="font-mono tabular text-[#5fd5ff]">
            {outro > 0 ? `剩余 ${formatDuration(outro)}` : "关闭"}
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[0, 60, 85, 90, 110].map((sec) => (
            <button
              key={sec}
              onClick={() => commit(intro, sec)}
              className="h-7 px-2.5 rounded-full text-[11px] font-medium"
              style={{
                background:
                  outro === sec
                    ? "rgba(0, 174, 236, 0.34)"
                    : "rgba(255, 255, 255, 0.10)",
                color: outro === sec ? "#7cdbff" : "rgba(255,255,255,0.85)",
              }}
            >
              {sec === 0 ? "关闭" : `剩 ${sec}s`}
            </button>
          ))}
          {duration > 0 && currentTime > 0 && duration - currentTime > 5 && (
            <button
              onClick={() =>
                commit(intro, Math.max(5, Math.round(duration - currentTime)))
              }
              className="h-7 px-2.5 rounded-full text-[11px] font-semibold bg-emerald-500/25 text-emerald-300 hover:bg-emerald-500/35"
            >
              从此处切集 (剩 {formatDuration(duration - currentTime)})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ==========================================================================
   3. A-B CLIP & ANIMATED GIF MAKER STUDIO BAR (Ctrl+V direct into WeChat/QQ!)
   ========================================================================== */

interface ClipGifStudioBarProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  title: string;
  currentTime: number;
  duration: number;
  onClose: () => void;
}

export function ClipGifStudioBar({
  videoRef,
  title,
  currentTime,
  duration,
  onClose,
}: ClipGifStudioBarProps) {
  const [startSec, setStartSec] = useState(() => Math.max(0, currentTime));
  const [endSec, setEndSec] = useState(() =>
    Math.min(duration || currentTime + 5, currentTime + 4.5),
  );
  const [copyClip, setCopyClip] = useState(true);
  const [busy, setBusy] = useState<null | "gif" | "webm">(null);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    setStartSec(Math.max(0, currentTime));
    setEndSec(Math.min(duration || currentTime + 5, currentTime + 4.5));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  const clipSpan = Math.max(0.5, endSec - startSec);

  const waitSeeked = (el: HTMLVideoElement, target: number) =>
    new Promise<void>((resolve) => {
      if (Math.abs(el.currentTime - target) < 0.04 && el.readyState >= 2) {
        requestAnimationFrame(() => resolve());
        return;
      }
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        el.removeEventListener("seeked", onSeeked);
        resolve();
      };
      const onSeeked = () => {
        requestAnimationFrame(finish);
      };
      el.addEventListener("seeked", onSeeked, { once: true });
      el.currentTime = target;
      window.setTimeout(finish, 600);
    });

  const handleExportGif = async () => {
    const el = videoRef.current;
    if (!el || el.videoWidth === 0) {
      toast.error("视频画面尚未就绪");
      return;
    }
    const clampedSpan = Math.min(10, Math.max(0.8, endSec - startSec));
    const fps = 10;
    const totalFrames = Math.min(96, Math.max(6, Math.round(clampedSpan * fps)));
    const wasPlaying = !el.paused;
    const prevTime = el.currentTime;

    setBusy("gif");
    setProgress(5);
    el.pause();
    try {
      const targetW = 480;
      const targetH = Math.max(
        180,
        Math.round((el.videoHeight / Math.max(1, el.videoWidth)) * targetW),
      );
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("Canvas 初始化失败");

      const frames: ImageData[] = [];
      for (let i = 0; i < totalFrames; i++) {
        const t = startSec + (i / fps);
        await waitSeeked(el, Math.min(duration || t, t));
        ctx.drawImage(el, 0, 0, targetW, targetH);
        frames.push(ctx.getImageData(0, 0, targetW, targetH));
        setProgress(Math.round(10 + ((i + 1) / totalFrames) * 70));
      }

      setProgress(86);
      const gifBytes = encodeAnimatedGif(frames, targetW, targetH, Math.round(100 / fps));
      const b64 = uint8ArrayToBase64(gifBytes);
      const safeTitle = (title || "BiliKino").slice(0, 28);
      const fname = `${safeTitle}_${Math.round(startSec)}s.gif`;
      const savedPath = await api.saveMediaClipBytes(fname, b64, copyClip);
      setProgress(100);
      toast.success(
        copyClip
          ? "GIF 动图已保存并复制到剪贴板，可直接 Ctrl+V 发微信/QQ！"
          : "GIF 动图已导出至 Downloads/BiliKino",
        {
          action: {
            label: "定位文件",
            onClick: () => api.revealInExplorer(savedPath).catch(() => {}),
          },
        },
      );
    } catch (e) {
      toast.error(`导出 GIF 失败: ${String(e)}`);
    } finally {
      el.currentTime = prevTime;
      if (wasPlaying) el.play().catch(() => {});
      setBusy(null);
      setProgress(0);
    }
  };

  const handleExportWebm = async () => {
    const el = videoRef.current as
      | (HTMLVideoElement & { captureStream?: () => MediaStream })
      | null;
    if (!el || typeof el.captureStream !== "function") {
      toast.error("当前环境不支持视频片段录制，请使用导出 GIF");
      return;
    }
    const clampedSpan = Math.min(15, Math.max(1, endSec - startSec));
    setBusy("webm");
    setProgress(8);
    const prevTime = el.currentTime;
    const wasPlaying = !el.paused;
    let stream: MediaStream | null = null;
    try {
      await waitSeeked(el, startSec);
      stream = el.captureStream();
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
        ? "video/webm;codecs=vp9,opus"
        : "video/webm";
      const rec = new MediaRecorder(stream, { mimeType: mime });
      const chunks: Blob[] = [];
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      const donePromise = new Promise<Blob>((resolve) => {
        rec.onstop = () => resolve(new Blob(chunks, { type: mime }));
      });

      rec.start(200);
      await el.play();
      const startedWall = performance.now();
      const maxWallSec = clampedSpan * 2.5 + 4;
      await new Promise<void>((resolve) => {
        const tick = window.setInterval(() => {
          const mediaElapsed = Math.max(0, el.currentTime - startSec);
          const wallElapsed = (performance.now() - startedWall) / 1000;
          setProgress(
            Math.min(92, Math.round(10 + (mediaElapsed / clampedSpan) * 82)),
          );
          if (
            mediaElapsed >= clampedSpan ||
            wallElapsed >= maxWallSec ||
            el.ended
          ) {
            window.clearInterval(tick);
            resolve();
          }
        }, 120);
      });
      el.pause();
      if (rec.state !== "inactive") rec.stop();
      const blob = await donePromise;
      const arr = new Uint8Array(await blob.arrayBuffer());
      const b64 = uint8ArrayToBase64(arr);
      const safeTitle = (title || "BiliKino").slice(0, 28);
      const fname = `${safeTitle}_${Math.round(startSec)}s.webm`;
      const savedPath = await api.saveMediaClipBytes(fname, b64, copyClip);
      setProgress(100);
      toast.success(
        copyClip
          ? "视频片段已保存并复制到剪贴板！"
          : "视频片段已导出至 Downloads/BiliKino",
        {
          action: {
            label: "定位文件",
            onClick: () => api.revealInExplorer(savedPath).catch(() => {}),
          },
        },
      );
    } catch (e) {
      toast.error(`剪辑片段失败: ${String(e)}`);
    } finally {
      stream?.getTracks().forEach((tr) => tr.stop());
      el.currentTime = prevTime;
      if (wasPlaying) el.play().catch(() => {});
      setBusy(null);
      setProgress(0);
    }
  };

  return (
    <div className="lg-surface rounded-[22px] p-3.5 space-y-2.5 text-[12px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold">
          <Scissors size={14} style={{ color: "var(--brand)" }} />
          <span>名场面截 GIF / 剪片段</span>
          <span
            className="px-2 py-0.5 rounded-full text-[11px] font-mono tabular"
            style={{ background: "var(--brand-soft)", color: "var(--brand-ink)" }}
          >
            {formatDuration(startSec)} → {formatDuration(endSec)} ({clipSpan.toFixed(1)}s)
          </span>
        </div>
        <button
          onClick={onClose}
          className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
        >
          <X size={13.5} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={Boolean(busy)}
          onClick={() => {
            const s = Math.max(0, currentTime);
            setStartSec(s);
            if (endSec <= s + 0.5) setEndSec(Math.min(duration || s + 5, s + 4.5));
          }}
          className="lg-capsule h-8 px-3 rounded-full text-[11.5px] font-medium pressable"
        >
          设为 A 起点 ({formatDuration(currentTime)})
        </button>
        <button
          disabled={Boolean(busy)}
          onClick={() => {
            const e = Math.max(startSec + 0.8, currentTime);
            setEndSec(Math.min(duration || e, e));
          }}
          className="lg-capsule h-8 px-3 rounded-full text-[11.5px] font-medium pressable"
        >
          设为 B 终点 ({formatDuration(currentTime)})
        </button>

        <button
          type="button"
          onClick={() => setCopyClip((v) => !v)}
          className="flex items-center gap-1.5 text-[11.5px] ml-1 pressable"
          style={{ color: "var(--fg-secondary)" }}
        >
          <span
            className="w-4 h-4 rounded-[5px] flex items-center justify-center transition-colors"
            style={{
              background: copyClip ? "var(--surface-active)" : "var(--input-bg)",
              color: copyClip ? "var(--surface-active-fg)" : "transparent",
              border: copyClip ? "none" : "1px solid var(--divider)",
            }}
          >
            <Check size={10.5} strokeWidth={3} />
          </span>
          <Copy size={12} />
          <span>导出后复制文件（Ctrl+V 发群）</span>
        </button>

        <div className="flex items-center gap-1.5 ml-auto">
          <button
            disabled={Boolean(busy)}
            onClick={handleExportGif}
            className="lg-accent-btn h-8 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable disabled:opacity-60"
          >
            {busy === "gif" ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>生成动图 {progress}%</span>
              </>
            ) : (
              <>
                <Check size={13} />
                <span>导出动图 GIF (≤10s)</span>
              </>
            )}
          </button>
          <button
            disabled={Boolean(busy)}
            onClick={handleExportWebm}
            className="lg-capsule h-8 px-3 rounded-full text-[11.5px] font-medium flex items-center gap-1.5 pressable disabled:opacity-60"
          >
            {busy === "webm" ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>录制 {progress}%</span>
              </>
            ) : (
              <>
                <Film size={12.5} />
                <span>导出视频片段</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
