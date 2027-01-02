import { memo, useEffect, useState } from "react";
import { ExternalLink, MonitorPlay } from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type DanmakuItem,
  type ExternalPlayersInfo,
  type PlayInfo,
} from "../../lib/api";
import { buildAssDanmaku } from "../../lib/exportUtils";

interface ExternalPlayerMenuProps {
  title: string;
  playInfo: PlayInfo | null;
  danmaku: DanmakuItem[];
  currentTime: number;
  preferredPlayer?: string;
  variant?: "popover" | "inline-items";
  onLaunched?: () => void;
}

export const ExternalPlayerMenu = memo(function ExternalPlayerMenu({
  title,
  playInfo,
  danmaku,
  currentTime,
  preferredPlayer = "",
  variant = "popover",
  onLaunched,
}: ExternalPlayerMenuProps) {
  const [open, setOpen] = useState(false);
  const [detected, setDetected] = useState<ExternalPlayersInfo | null>(null);
  const [launching, setLaunching] = useState<string | null>(null);

  useEffect(() => {
    if ((variant !== "inline-items" && !open) || detected) return;
    api
      .getExternalPlayers()
      .then(setDetected)
      .catch(() => {});
  }, [variant, open, detected]);

  const handleLaunch = async (kind: "mpv" | "potplayer" | "custom") => {
    if (!playInfo) {
      toast.info("视频流尚未加载完成，请稍候重试");
      return;
    }
    // mpv supports separate DASH video + --audio-file cleanly (avoids local MPD quirks & keeps 4K/AV1);
    // PotPlayer does not accept --audio-file, so use muxed MPD or progressive MP4.
    let videoUrl: string | null = null;
    let audioUrl: string | null = null;
    if (kind === "potplayer") {
      videoUrl = playInfo.mpd_url || playInfo.mp4_url;
      audioUrl = null;
    } else if (playInfo.mp4_url && playInfo.audio_url) {
      videoUrl = playInfo.mp4_url;
      audioUrl = playInfo.audio_url;
    } else {
      videoUrl = playInfo.mpd_url || playInfo.mp4_url;
      audioUrl = null;
    }
    if (!videoUrl) {
      toast.error("未获取到可转发的视频流地址");
      return;
    }
    setLaunching(kind);
    try {
      const assContent =
        danmaku.length > 0 ? buildAssDanmaku(title, danmaku) : null;
      const msg = await api.launchExternalPlayer({
        kind,
        title,
        videoUrl,
        audioUrl,
        assContent,
        startSec: currentTime,
      });
      toast.success(msg);
      setOpen(false);
      onLaunched?.();
    } catch (e) {
      toast.error(String(e));
    } finally {
      setLaunching(null);
    }
  };

  if (variant === "inline-items") {
    return (
      <div className="space-y-0.5">
        <div
          className="px-2.5 pt-1 pb-0.5 text-[10.5px] font-semibold"
          style={{ color: "var(--fg-muted)" }}
        >
          外置满血播放（带代理流 + 弹幕）
        </div>
        <button
          type="button"
          disabled={launching !== null}
          onClick={() => void handleLaunch("mpv")}
          className="w-full h-8 px-2.5 rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--surface-hover)] pressable text-[12px]"
        >
          <span className="flex items-center gap-2">
            <MonitorPlay size={13.5} style={{ color: "var(--brand)" }} />
            <span>用 mpv 打开</span>
            {preferredPlayer === "mpv" && (
              <span
                className="text-[9.5px] px-1.5 py-0.5 rounded-full font-semibold"
                style={{
                  background: "var(--brand-soft)",
                  color: "var(--brand-ink)",
                }}
              >
                偏好
              </span>
            )}
          </span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full"
            style={{
              background: detected?.mpv_path
                ? "rgba(52, 211, 153, 0.2)"
                : "var(--input-bg)",
              color: detected?.mpv_path ? "#34d399" : "var(--fg-muted)",
            }}
          >
            {detected?.mpv_path ? "已检测" : "自动"}
          </span>
        </button>
        <button
          type="button"
          disabled={launching !== null}
          onClick={() => void handleLaunch("potplayer")}
          className="w-full h-8 px-2.5 rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--surface-hover)] pressable text-[12px]"
        >
          <span className="flex items-center gap-2">
            <MonitorPlay size={13.5} />
            <span>用 PotPlayer 打开</span>
            {preferredPlayer === "potplayer" && (
              <span
                className="text-[9.5px] px-1.5 py-0.5 rounded-full font-semibold"
                style={{
                  background: "var(--brand-soft)",
                  color: "var(--brand-ink)",
                }}
              >
                偏好
              </span>
            )}
          </span>
          <span
            className="text-[10px] px-1.5 py-0.5 rounded-full"
            style={{
              background: detected?.potplayer_path
                ? "rgba(52, 211, 153, 0.2)"
                : "var(--input-bg)",
              color: detected?.potplayer_path ? "#34d399" : "var(--fg-muted)",
            }}
          >
            {detected?.potplayer_path ? "已检测" : "自动"}
          </span>
        </button>
        {detected?.custom_path && (
          <button
            type="button"
            disabled={launching !== null}
            onClick={() => void handleLaunch("custom")}
            className="w-full h-8 px-2.5 rounded-xl flex items-center justify-between gap-2 hover:bg-[var(--surface-hover)] pressable text-[12px]"
          >
            <span className="flex items-center gap-2">
              <ExternalLink size={13} style={{ color: "var(--brand)" }} />
              <span>自定义播放器</span>
            </span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="用本机 mpv / PotPlayer 满血画质接管播放（自动带弹幕 .ass + 当前进度）"
        className="h-8.5 px-3 rounded-full flex items-center gap-1.5 pressable"
        style={{
          background: "var(--surface)",
          color: "var(--fg-secondary)",
        }}
      >
        <MonitorPlay size={13.5} />
        <span>外置播放</span>
      </button>

      {open && (
        <div className="lg-popover absolute right-0 top-[calc(100%+6px)] w-56 p-2 rounded-[20px] space-y-1 text-[12px] z-40">
          <div
            className="px-2.5 py-1 text-[10.5px] font-semibold"
            style={{ color: "var(--fg-muted)" }}
          >
            满血外置播放（带高速流 + 弹幕）
          </div>
          <button
            type="button"
            disabled={launching !== null}
            onClick={() => void handleLaunch("mpv")}
            className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 pressable"
          >
            <div>
              <div className="font-semibold">用 mpv 打开</div>
              <div className="text-[10.5px]" style={{ color: "var(--fg-muted)" }}>
                支持 4K DASH 音画分离 + Anime4K
              </div>
            </div>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
              style={{
                background: detected?.mpv_path
                  ? "rgba(52, 211, 153, 0.2)"
                  : "var(--input-bg)",
                color: detected?.mpv_path ? "#34d399" : "var(--fg-muted)",
              }}
            >
              {detected?.mpv_path ? "已检测" : "自动"}
            </span>
          </button>

          <button
            type="button"
            disabled={launching !== null}
            onClick={() => void handleLaunch("potplayer")}
            className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 pressable"
          >
            <div>
              <div className="font-semibold">用 PotPlayer 打开</div>
              <div className="text-[10.5px]" style={{ color: "var(--fg-muted)" }}>
                走本地高速代理 + 自动挂弹幕
              </div>
            </div>
            <span
              className="text-[10px] px-1.5 py-0.5 rounded-full shrink-0"
              style={{
                background: detected?.potplayer_path
                  ? "rgba(52, 211, 153, 0.2)"
                  : "var(--input-bg)",
                color: detected?.potplayer_path ? "#34d399" : "var(--fg-muted)",
              }}
            >
              {detected?.potplayer_path ? "已检测" : "自动"}
            </span>
          </button>

          {detected?.custom_path && (
            <button
              type="button"
              disabled={launching !== null}
              onClick={() => void handleLaunch("custom")}
              className="w-full px-2.5 py-2 rounded-xl text-left hover:bg-[var(--surface-hover)] flex items-center justify-between gap-2 pressable"
            >
              <span className="truncate font-medium">自定义播放器</span>
              <ExternalLink size={12} style={{ color: "var(--brand)" }} />
            </button>
          )}
        </div>
      )}
    </div>
  );
});
