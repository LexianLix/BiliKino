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
  onLaunched?: () => void;
}

export const ExternalPlayerMenu = memo(function ExternalPlayerMenu({
  title,
  playInfo,
  danmaku,
  currentTime,
  onLaunched,
}: ExternalPlayerMenuProps) {
  const [open, setOpen] = useState(false);
  const [detected, setDetected] = useState<ExternalPlayersInfo | null>(null);
  const [launching, setLaunching] = useState<string | null>(null);

  useEffect(() => {
    if (!open || detected) return;
    api
      .getExternalPlayers()
      .then(setDetected)
      .catch(() => {});
  }, [open, detected]);

  const handleLaunch = async (kind: "mpv" | "potplayer" | "custom") => {
    if (!playInfo) {
      toast.info("视频流尚未加载完成，请稍候重试");
      return;
    }
    const videoUrl = playInfo.mpd_url || playInfo.mp4_url;
    const audioUrl =
      playInfo.mpd_url || playInfo.mp4_url ? null : playInfo.audio_url || null;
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
