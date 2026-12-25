import type { BiliAiSummary, DanmakuItem, SubtitleCue } from "./api";
import { formatDuration } from "./format";

export interface CollageFrame {
  dataUrl: string;
  subtitle: string;
  time: number;
}

function parseSrtTime(raw: string): number {
  const m = raw.trim().replace(",", ".").match(/(?:(\d+):)?(\d+):(\d+(?:\.\d+)?)/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const sec = Number(m[3] || 0);
  return h * 3600 + min * 60 + sec;
}

/**
 * Parse local dragged .srt / .vtt / .ass subtitle files into SubtitleCue[].
 */
export function parseExternalSubtitles(filename: string, text: string): SubtitleCue[] {
  const lower = filename.toLowerCase();
  const cues: SubtitleCue[] = [];

  if (lower.endsWith(".ass") || lower.endsWith(".ssa")) {
    for (const line of text.split(/\r?\n/)) {
      if (!line.startsWith("Dialogue:")) continue;
      const body = line.slice(9).trim();
      const parts = body.split(",");
      if (parts.length < 10) continue;
      const from = parseSrtTime(parts[1]);
      const to = parseSrtTime(parts[2]);
      const content = parts
        .slice(9)
        .join(",")
        .replace(/\{[^}]*\}/g, "")
        .replace(/\\N/gi, "\n")
        .trim();
      if (content && to > from) cues.push({ from, to, content });
    }
    return cues.sort((a, b) => a.from - b.from);
  }

  // SRT & WebVTT
  const blocks = text.replace(/^\uFEFF/, "").split(/\r?\n\r?\n/);
  for (const block of blocks) {
    const lines = block
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes("-->"));
    if (arrowIdx < 0) continue;
    const [rawFrom, rawTo] = lines[arrowIdx].split("-->");
    const from = parseSrtTime(rawFrom);
    const to = parseSrtTime((rawTo || "").split(/\s+/)[0]);
    const content = lines
      .slice(arrowIdx + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .trim();
    if (content && to > from) cues.push({ from, to, content });
  }
  return cues.sort((a, b) => a.from - b.from);
}

function fmtSrt(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = Math.floor(s % 60);
  const ms = Math.floor((s - Math.floor(s)) * 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

export function buildSrtContent(cues: SubtitleCue[]): string {
  return cues
    .map((c, i) => `${i + 1}\n${fmtSrt(c.from)} --> ${fmtSrt(c.to)}\n${c.content}\n`)
    .join("\n");
}

function fmtAss(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export function buildAssDanmaku(title: string, items: DanmakuItem[]): string {
  const header = `[Script Info]
Title: ${title}
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
Collisions: Normal

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,Microsoft YaHei,42,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,2,1,2,20,20,20,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const lines = items.slice(0, 6000).map((d, idx) => {
    const start = fmtAss(d.time);
    const end = fmtAss(d.time + (d.mode === 4 || d.mode === 5 ? 4.5 : 10));
    const hex = (d.color || "#FFFFFF").replace("#", "");
    const bgr =
      hex.length === 6
        ? `${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`
        : "FFFFFF";
    const laneY = 60 + (idx % 14) * 52;
    const clean = d.text.replace(/[\r\n{}]/g, " ");
    const fx =
      d.mode === 5
        ? `{\\an8\\pos(960,${laneY})\\c&H${bgr}&}`
        : d.mode === 4
          ? `{\\an2\\pos(960,${1020 - (idx % 6) * 52})\\c&H${bgr}&}`
          : `{\\move(2050,${laneY},-450,${laneY})\\c&H${bgr}&}`;
    return `Dialogue: 0,${start},${end},Default,,0,0,0,,${fx}${clean}`;
  });
  return header + lines.join("\n");
}

export function buildAiSummaryMarkdown(
  title: string,
  bvid: string,
  ai: BiliAiSummary,
): string {
  const parts: string[] = [
    `# ${title}`,
    "",
    `> 视频链接：https://www.bilibili.com/video/${bvid}`,
    "",
  ];
  if (ai.summary) {
    parts.push("## 核心省流总结", "", ai.summary, "");
  }
  if (ai.outline.length > 0) {
    parts.push("## 章节要点");
    for (const sec of ai.outline) {
      parts.push(`\n### [${formatDuration(sec.timestamp)}] ${sec.title}`);
      for (const p of sec.points) {
        parts.push(`- **[${formatDuration(p.timestamp)}]** ${p.content}`);
      }
    }
  }
  return parts.join("\n");
}

/**
 * Stitch captured movie frames with subtitle strips into one vertical cinema quote collage!
 */
export async function stitchSubtitleCollage(
  frames: CollageFrame[],
  videoTitle: string,
): Promise<Blob | null> {
  if (frames.length === 0) return null;
  const imgs = await Promise.all(
    frames.map(
      (f) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = f.dataUrl;
        }),
    ),
  );
  const targetW = 1280;
  const firstH = Math.round((imgs[0].height / Math.max(1, imgs[0].width)) * targetW);
  const stripH = Math.round(firstH * 0.24);
  const footerH = 44;
  const totalH = firstH + Math.max(0, imgs.length - 1) * stripH + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = totalH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0e1015";
  ctx.fillRect(0, 0, targetW, totalH);

  const drawSub = (text: string, bottomY: number) => {
    if (!text.trim()) return;
    ctx.save();
    ctx.font = '600 30px "SF Pro Display", "PingFang SC", "Microsoft YaHei UI", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineWidth = 6;
    ctx.strokeStyle = "rgba(0,0,0,0.86)";
    ctx.fillStyle = "#ffffff";
    const lines = text.split("\n").slice(-2);
    lines.forEach((line, idx) => {
      const y = bottomY - (lines.length - 1 - idx) * 38;
      ctx.strokeText(line, targetW / 2, y, targetW - 80);
      ctx.fillText(line, targetW / 2, y, targetW - 80);
    });
    ctx.restore();
  };

  // Frame 0: Full HD frame + subtitle
  ctx.drawImage(imgs[0], 0, 0, targetW, firstH);
  drawSub(frames[0].subtitle, firstH - 18);

  // Subsequent frames: Classic cinema subtitle bottom slice!
  let curY = firstH;
  for (let i = 1; i < imgs.length; i++) {
    const img = imgs[i];
    const srcStripH = Math.round(img.height * 0.24);
    const srcY = img.height - srcStripH;
    ctx.drawImage(
      img,
      0,
      srcY,
      img.width,
      srcStripH,
      0,
      curY,
      targetW,
      stripH,
    );
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(0, curY, targetW, 2);
    drawSub(frames[i].subtitle, curY + stripH - 16);
    curY += stripH;
  }

  // Subtle cinema watermark bar
  ctx.fillStyle = "#11131a";
  ctx.fillRect(0, curY, targetW, footerH);
  ctx.fillStyle = "rgba(255,255,255,0.68)";
  ctx.font = '500 16px "SF Pro Text", "PingFang SC", "Microsoft YaHei UI", sans-serif';
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(`《${videoTitle.slice(0, 48)}》`, 24, curY + footerH / 2);
  ctx.textAlign = "right";
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.fillText("BiliKino · 哔哩映社", targetW - 24, curY + footerH / 2);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/**
 * Copy any proxied/CORS image URL directly to the OS clipboard as PNG (for memes/comment pics!).
 */
export async function copyImageToClipboard(url: string): Promise<boolean> {
  try {
    const resp = await fetch(url);
    const blob = await resp.blob();
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas");
    c.width = bmp.width;
    c.height = bmp.height;
    c.getContext("2d")?.drawImage(bmp, 0, 0);
    const pngBlob = await new Promise<Blob | null>((res) =>
      c.toBlob(res, "image/png"),
    );
    if (!pngBlob) return false;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
    return true;
  } catch {
    return false;
  }
}
