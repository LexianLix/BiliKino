import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { listen } from "@tauri-apps/api/event";
import pkg from "../../package.json";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RefreshCw,
  CheckCircle2,
  Smartphone,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Sun,
  Moon,
  Bookmark,
  Check,
  Loader2,
  Focus,
  Volume2,
  Image as ImageIcon,
  Subtitles,
  Ban,
  AppWindow,
  PanelBottom,
  PanelLeft,
  BellRing,
  Download,
  ExternalLink,
  Trash2,
  MonitorPlay,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type AudioProfile,
  type ExternalPlayersInfo,
  type FavFolder,
  type QrSession,
  type SpecialCareUp,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
  type UserPreferences,
  type UserProfile,
} from "../lib/api";

/* -------------------------------------------------------------------------- */
/* 1. Bilibili QR Login Modal (Liquid Glass)                                  */
/* -------------------------------------------------------------------------- */
export function QrLoginModal({
  open,
  onClose,
  onLoggedIn,
}: {
  open: boolean;
  onClose: () => void;
  onLoggedIn: (profile: UserProfile) => void;
}) {
  const [session, setSession] = useState<QrSession | null>(null);
  const [statusText, setStatusText] = useState("请打开哔哩哔哩手机 App 扫码登录");
  const [loading, setLoading] = useState(false);
  const onLoggedInRef = useRef(onLoggedIn);
  const onCloseRef = useRef(onClose);
  onLoggedInRef.current = onLoggedIn;
  onCloseRef.current = onClose;

  const loadQr = async () => {
    setLoading(true);
    setStatusText("正在生成登录二维码…");
    try {
      const qr = await api.qrGenerate();
      setSession(qr);
      setStatusText("请使用哔哩哔哩 App 扫一扫");
    } catch (e) {
      setStatusText(String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) loadQr();
    else setSession(null);
  }, [open]);

  useEffect(() => {
    if (!open || !session) return;
    let alive = true;
    const timer = window.setInterval(async () => {
      try {
        const res = await api.qrPoll(session.qrcode_key);
        if (!alive) return;
        if (res.code === 0 && res.profile) {
          setStatusText("登录成功");
          onLoggedInRef.current(res.profile);
          onCloseRef.current();
        } else if (res.code === 86090) {
          setStatusText("已扫码，请在手机上点击确认登录");
        } else if (res.code === 86038) {
          setStatusText("二维码已过期，请点击刷新");
        }
      } catch {
        // ignore transient poll hiccup
      }
    }, 2000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [open, session]);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[9990] flex items-center justify-center p-4"
          style={{
            background: "rgba(0, 0, 0, 0.44)",
            backdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal w-full max-w-sm rounded-[24px] p-6 text-center relative"
          >
            <button
              onClick={onClose}
              className="absolute top-4 right-4 w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--fg-secondary)" }}
            >
              <X size={16} />
            </button>

            <div className="flex items-center justify-center gap-2 text-[15px] font-semibold">
              <Smartphone size={17} style={{ color: "var(--brand)" }} />
              <span>哔哩哔哩扫码登录</span>
            </div>
            <p
              className="text-[12px] mt-1.5"
              style={{ color: "var(--fg-secondary)" }}
            >
              Cookie 仅保存在本机，绝不经过第三方服务器
            </p>

            <div className="mt-5 mx-auto w-[216px] h-[216px] rounded-[18px] bg-white p-3 flex items-center justify-center shadow-lg overflow-hidden">
              {loading || !session ? (
                <RefreshCw
                  size={24}
                  className="animate-spin text-neutral-500"
                />
              ) : (
                <div
                  className="w-full h-full [&>svg]:w-full [&>svg]:h-full"
                  dangerouslySetInnerHTML={{ __html: session.svg }}
                />
              )}
            </div>

            <div className="mt-4 flex items-center justify-center gap-1.5 text-[12.5px] font-medium">
              <CheckCircle2
                size={14}
                style={{ color: "var(--brand)" }}
                className="shrink-0"
              />
              <span>{statusText}</span>
            </div>

            <button
              onClick={loadQr}
              className="mt-4 h-8 px-4 rounded-full text-[12px] font-medium pressable hover:bg-[var(--surface-hover)]"
              style={{ color: "var(--fg-secondary)" }}
            >
              刷新二维码
            </button>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Preferences Modal (Liquid Glass — Zen, Danmaku Shield, Audio DSP, AI)   */
/* -------------------------------------------------------------------------- */
export function SettingsModal({
  open,
  prefs,
  onClose,
  onSave,
}: {
  open: boolean;
  prefs: UserPreferences;
  onClose: () => void;
  onSave: (next: UserPreferences) => void;
}) {
  const [draft, setDraft] = useState(prefs);
  const [careUps, setCareUps] = useState<SpecialCareUp[]>([]);
  const [pollingCare, setPollingCare] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(
    null,
  );
  const [updatingNow, setUpdatingNow] = useState(false);
  const [updateProg, setUpdateProg] = useState<UpdateDownloadProgress | null>(
    null,
  );
  const [extPlayers, setExtPlayers] = useState<ExternalPlayersInfo | null>(
    null,
  );

  useEffect(() => {
    if (open) {
      setDraft(prefs);
      api
        .getSpecialCareUps()
        .then(setCareUps)
        .catch(() => {});
      api
        .getExternalPlayers()
        .then(setExtPlayers)
        .catch(() => {});
    }
  }, [open, prefs]);

  useEffect(() => {
    if (!open) return;
    const un = listen<UpdateDownloadProgress>("bilikino-update-progress", (e) => {
      setUpdateProg(e.payload);
      if (e.payload.done || e.payload.error) {
        setUpdatingNow(false);
      }
    });
    return () => {
      void un.then((fn) => fn());
    };
  }, [open]);

  const commit = (patch: Partial<UserPreferences>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onSave(next);
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[9990] flex items-center justify-center p-4"
          style={{
            background: "rgba(0, 0, 0, 0.44)",
            backdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal w-full max-w-[492px] max-h-[85vh] overflow-y-auto kino-scroll rounded-[28px] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[16px] font-semibold tracking-[-0.02em]">
                BiliKino 偏好设置
              </h2>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Floating Navigation Dock Layout (Bottom Suspended Island vs Left Glass Pillar) */}
            <div
              className="space-y-3 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13.5px] font-medium">
                    悬浮液态玻璃导航岛
                  </div>
                  <div
                    className="text-[11.5px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    自由选择底部悬浮岛或左侧悬浮竖岛
                  </div>
                </div>
                <div
                  className="p-1 rounded-full flex items-center gap-1 text-[11.5px]"
                  style={{ background: "var(--input-bg)" }}
                >
                  <button
                    onClick={() => commit({ nav_dock_position: "bottom" })}
                    className="h-7 px-2.5 rounded-full font-medium flex items-center gap-1 pressable"
                    style={{
                      background:
                        (draft.nav_dock_position || "bottom") === "bottom"
                          ? "var(--surface)"
                          : "transparent",
                      color:
                        (draft.nav_dock_position || "bottom") === "bottom"
                          ? "var(--brand)"
                          : "var(--fg-secondary)",
                    }}
                  >
                    <PanelBottom size={12} /> 底部悬浮
                  </button>
                  <button
                    onClick={() => commit({ nav_dock_position: "left" })}
                    className="h-7 px-2.5 rounded-full font-medium flex items-center gap-1 pressable"
                    style={{
                      background:
                        draft.nav_dock_position === "left"
                          ? "var(--surface)"
                          : "transparent",
                      color:
                        draft.nav_dock_position === "left"
                          ? "var(--brand)"
                          : "var(--fg-secondary)",
                    }}
                  >
                    <PanelLeft size={12} /> 左侧竖岛
                  </button>
                </div>
              </div>
              {(draft.nav_dock_position || "bottom") === "bottom" && (
                <div className="flex items-center justify-between text-[12.5px]">
                  <span style={{ color: "var(--fg-secondary)" }}>
                    向下浏览时自动收拢到底边（上滑或鼠标贴底弹性浮出）
                  </span>
                  <TogglePill
                    checked={draft.nav_dock_autohide !== false}
                    onChange={() =>
                      commit({
                        nav_dock_autohide: !(draft.nav_dock_autohide !== false),
                      })
                    }
                  />
                </div>
              )}
            </div>

            {/* Appearance */}
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[13.5px] font-medium">外观主题</div>
                <div
                  className="text-[11.5px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  明亮玻璃画廊 / 电影石墨暗房
                </div>
              </div>
              <div
                className="p-1 rounded-full flex items-center gap-1"
                style={{ background: "var(--input-bg)" }}
              >
                <button
                  onClick={() => commit({ theme: "light" })}
                  className="h-7 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                  style={{
                    background:
                      draft.theme === "light"
                        ? "var(--surface)"
                        : "transparent",
                  }}
                >
                  <Sun size={12} /> 浅色
                </button>
                <button
                  onClick={() => commit({ theme: "dark" })}
                  className="h-7 px-3 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                  style={{
                    background:
                      draft.theme === "dark"
                        ? "var(--surface-active)"
                        : "transparent",
                    color:
                      draft.theme === "dark"
                        ? "var(--surface-active-fg)"
                        : undefined,
                  }}
                >
                  <Moon size={12} /> 深色
                </button>
              </div>
            </div>

            {/* 6 One-Click Visual Theme Presets + Native Translucency + Dynamic Video Wallpaper */}
            <div
              className="space-y-3 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <ImageIcon size={15} style={{ color: "var(--brand)" }} />
                <span>一键换装 · 苹果级液态玻璃皮肤</span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-[11.5px]">
                {(
                  [
                    {
                      id: "acrylic",
                      label: "冰川透明",
                      sub: "桌面实时透底",
                      swatch:
                        "linear-gradient(135deg, rgba(215,232,250,0.85), rgba(245,250,255,0.55))",
                      patch: {
                        theme: "light" as const,
                        backdrop_mode: "acrylic" as const,
                        theme_preset: "acrylic" as const,
                        wallpaper: "none",
                        glass_opacity: 0.16,
                      },
                    },
                    {
                      id: "mica",
                      label: "云母通透",
                      sub: "Win11 原生采色",
                      swatch:
                        "linear-gradient(135deg, rgba(226,232,240,0.9), rgba(203,213,225,0.7))",
                      patch: {
                        theme: "light" as const,
                        backdrop_mode: "mica" as const,
                        theme_preset: "mica" as const,
                        wallpaper: "none",
                      },
                    },
                    {
                      id: "dark_cinema",
                      label: "暗夜影院",
                      sub: "深黑通透流光",
                      swatch:
                        "linear-gradient(135deg, #0b1830, #1f1433)",
                      patch: {
                        theme: "dark" as const,
                        backdrop_mode: "pure" as const,
                        theme_preset: "dark_cinema" as const,
                        wallpaper: "none",
                      },
                    },
                    {
                      id: "sky",
                      label: "晴空微光",
                      sub: "清澈蓝白折射",
                      swatch:
                        "linear-gradient(135deg, #7cc6ff, #dff0ff)",
                      patch: {
                        theme: "light" as const,
                        backdrop_mode: "pure" as const,
                        theme_preset: "sky" as const,
                        wallpaper: "none",
                      },
                    },
                    {
                      id: "sakura",
                      label: "樱落物语",
                      sub: "柔和淡樱微光",
                      swatch:
                        "linear-gradient(135deg, #ff9ebe, #ffe4ee)",
                      patch: {
                        theme: "light" as const,
                        backdrop_mode: "pure" as const,
                        theme_preset: "sakura" as const,
                        wallpaper: "none",
                      },
                    },
                  ]
                ).map((preset) => {
                  const active =
                    draft.wallpaper !== "custom" &&
                    (draft.theme_preset || "acrylic") === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => commit(preset.patch)}
                      className={`p-2 rounded-[14px] text-left pressable space-y-1.5 ${
                        active ? "lg-lens" : "lg-surface"
                      }`}
                    >
                      <div
                        className="h-7 rounded-lg ring-1 ring-black/10"
                        style={{ background: preset.swatch }}
                      />
                      <div className="font-semibold leading-tight">
                        {preset.label}
                      </div>
                      <div
                        className="text-[10px] leading-tight"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {preset.sub}
                      </div>
                    </button>
                  );
                })}

                <label
                  className={`p-2 rounded-[14px] text-left cursor-pointer pressable space-y-1.5 ${
                    draft.wallpaper === "custom" ? "lg-lens" : "lg-surface"
                  }`}
                >
                  <div
                    className="h-7 rounded-lg ring-1 ring-black/10 flex items-center justify-center text-[10px] font-medium"
                    style={{ background: "var(--input-bg)" }}
                  >
                    图片 / MP4
                  </div>
                  <div className="font-semibold leading-tight">自定义壁纸</div>
                  <div
                    className="text-[10px] leading-tight"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    支持照片/动态视频
                  </div>
                  <input
                    type="file"
                    accept="image/*,video/mp4,video/webm"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      if (file.type.startsWith("video/")) {
                        if (file.size > 24 * 1024 * 1024) {
                          return;
                        }
                        const reader = new FileReader();
                        reader.onload = () => {
                          commit({
                            backdrop_mode: "wallpaper",
                            theme_preset: "custom",
                            wallpaper: "custom",
                            custom_wallpaper: String(reader.result || ""),
                          });
                        };
                        reader.readAsDataURL(file);
                        return;
                      }
                      const reader = new FileReader();
                      reader.onload = () => {
                        const img = new Image();
                        img.onload = () => {
                          const maxW = 1920;
                          const scale = Math.min(1, maxW / img.width);
                          const c = document.createElement("canvas");
                          c.width = Math.round(img.width * scale);
                          c.height = Math.round(img.height * scale);
                          c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
                          const dataUrl = c.toDataURL("image/jpeg", 0.84);
                          commit({
                            backdrop_mode: "wallpaper",
                            theme_preset: "custom",
                            wallpaper: "custom",
                            custom_wallpaper: dataUrl,
                          });
                        };
                        img.src = String(reader.result || "");
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
              </div>

              {(draft.backdrop_mode || "acrylic") === "acrylic" &&
                draft.wallpaper !== "custom" && (
                  <div className="space-y-1">
                    <div
                      className="flex items-center justify-between text-[11.5px]"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      <span>玻璃遮罩浓度（越低越通透）</span>
                      <span className="tabular font-mono">
                        {Math.round((draft.glass_opacity ?? 0.2) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.06}
                      max={0.65}
                      step={0.02}
                      value={draft.glass_opacity ?? 0.2}
                      onChange={(e) =>
                        commit({ glass_opacity: Number(e.target.value) })
                      }
                      className="w-full accent-[var(--brand)]"
                    />
                  </div>
                )}

              <div className="grid grid-cols-2 gap-2 pt-1 text-[12px]">
                <button
                  type="button"
                  onClick={() =>
                    commit({ ambient_glow: !(draft.ambient_glow !== false) })
                  }
                  className={`h-9 px-3 rounded-xl flex items-center justify-between pressable ${
                    draft.ambient_glow !== false ? "lg-accent-btn" : "lg-surface"
                  }`}
                >
                  <span>播放流光溢彩</span>
                  <span>{draft.ambient_glow !== false ? "开" : "关"}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    commit({ block_pcdn: !(draft.block_pcdn !== false) })
                  }
                  className={`h-9 px-3 rounded-xl flex items-center justify-between pressable ${
                    draft.block_pcdn !== false ? "lg-accent-btn" : "lg-surface"
                  }`}
                >
                  <span>防 PCDN 优选</span>
                  <span>{draft.block_pcdn !== false ? "开" : "关"}</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 text-[12px]">
                <span>过滤首页 60 秒以内短视频</span>
                <TogglePill
                  checked={(draft.min_rcmd_duration || 0) >= 60}
                  onChange={() =>
                    commit({
                      min_rcmd_duration:
                        (draft.min_rcmd_duration || 0) >= 60 ? 0 : 60,
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-2 pt-0.5 text-[12px]">
                <span>剪贴板纯 B站链接自动提醒</span>
                <TogglePill
                  checked={Boolean(draft.clipboard_sniff)}
                  onChange={() =>
                    commit({ clipboard_sniff: !draft.clipboard_sniff })
                  }
                />
              </div>

              {/* One-Click JSON Config Backup & Restore + Clear Image Cache */}
              <div className="flex items-center gap-2 pt-1 text-[11.5px]">
                <button
                  type="button"
                  onClick={async () => {
                    const json = await api.exportBackupJson();
                    const p = await api.exportTextFile("BiliKino_backup_v1.json", json);
                    api.revealInExplorer(p).catch(() => {});
                  }}
                  className="lg-surface flex-1 h-8 rounded-full font-medium pressable"
                >
                  导出配置备份
                </button>
                <label className="lg-surface flex-1 h-8 rounded-full font-medium flex items-center justify-center cursor-pointer pressable">
                  导入配置备份
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const txt = await file.text();
                      const restored = await api.importBackupJson(txt);
                      setDraft(restored);
                      onSave(restored);
                    }}
                  />
                </label>
                <button
                  type="button"
                  onClick={() => api.clearImgCache()}
                  className="lg-surface h-8 px-3 rounded-full font-medium pressable"
                >
                  清图缓
                </button>
              </div>
            </div>

            {/* Auto-Play Next Video */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div>
                <div className="text-[13.5px] font-medium">
                  播完自动连播（5 秒倒计时可取消）
                </div>
                <div
                  className="text-[11.5px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  自动顺延播放下一 P、合集下一集或相关推荐视频
                </div>
              </div>
              <TogglePill
                checked={draft.auto_play_next !== false}
                onChange={() =>
                  commit({ auto_play_next: !(draft.auto_play_next !== false) })
                }
              />
            </div>

            {/* Video Subtitles Overlay */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-start gap-2.5">
                <Subtitles
                  size={16}
                  className="mt-0.5 shrink-0"
                  style={{ color: "var(--brand)" }}
                />
                <div>
                  <div className="text-[13.5px] font-medium">
                    画面底部实时渲染 CC / AI 字幕
                  </div>
                  <div
                    className="text-[11.5px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    播放带字幕视频时自动叠加清晰字幕条
                  </div>
                </div>
              </div>
              <TogglePill
                checked={draft.subtitle_on_video}
                onChange={() =>
                  commit({ subtitle_on_video: !draft.subtitle_on_video })
                }
              />
            </div>

            {/* Zen Mode */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-start gap-2.5">
                <Focus
                  size={16}
                  className="mt-0.5 shrink-0"
                  style={{ color: "var(--brand)" }}
                />
                <div>
                  <div className="text-[13.5px] font-medium">
                    专注模式（Zen Mode）
                  </div>
                  <div
                    className="text-[11.5px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    隐藏首页算法推荐与热门，仅保留搜索、动态与片库
                  </div>
                </div>
              </div>
              <TogglePill
                checked={draft.zen_mode}
                onChange={() => commit({ zen_mode: !draft.zen_mode })}
              />
            </div>

            {/* Minimize to Windows System Tray */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-start gap-2.5">
                <AppWindow
                  size={16}
                  className="mt-0.5 shrink-0"
                  style={{ color: "var(--brand)" }}
                />
                <div>
                  <div className="text-[13.5px] font-medium">
                    关闭窗口时缩入系统托盘
                  </div>
                  <div
                    className="text-[11.5px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    后台继续播放伴听电台与下载任务，托盘右键可彻底退出
                  </div>
                </div>
              </div>
              <TogglePill
                checked={draft.minimize_to_tray}
                onChange={() =>
                  commit({ minimize_to_tray: !draft.minimize_to_tray })
                }
              />
            </div>

            {/* Content Purification: Blocked UPs + Blocked Title Keywords */}
            <div
              className="space-y-2.5 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <Ban size={15} style={{ color: "var(--brand)" }} />
                <span>首页内容净化（屏蔽 UP 主与关键词）</span>
              </div>
              <input
                value={draft.blocked_keywords}
                onChange={(e) => commit({ blocked_keywords: e.target.value })}
                placeholder="屏蔽包含这些关键词的视频（逗号分隔，如 标题党,营销号）…"
                className="w-full h-9 px-3 rounded-xl text-[12.5px] outline-none"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg)",
                }}
              />
              <div className="flex items-center justify-between text-[12.5px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  过滤低于此播放量的推荐水视频
                </span>
                <div className="flex items-center gap-1 text-[11px]">
                  {[0, 5000, 10000, 50000].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => commit({ min_rcmd_views: v })}
                      className="h-6.5 px-2 rounded-full font-medium pressable"
                      style={{
                        background:
                          (draft.min_rcmd_views || 0) === v
                            ? "var(--brand-soft)"
                            : "var(--input-bg)",
                        color:
                          (draft.min_rcmd_views || 0) === v
                            ? "var(--brand-ink)"
                            : "var(--fg-secondary)",
                      }}
                    >
                      {v === 0 ? "不限" : `${v / 10000 >= 1 ? `${v / 10000}万` : `${v / 1000}千`}`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center justify-between text-[12.5px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  自动隐藏动态流中的互动抽奖 / 带货广告
                </span>
                <TogglePill
                  checked={draft.hide_dynamic_ads !== false}
                  onChange={() =>
                    commit({
                      hide_dynamic_ads: !(draft.hide_dynamic_ads !== false),
                    })
                  }
                />
              </div>
              {draft.blocked_ups.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {draft.blocked_ups.map((u) => (
                    <span
                      key={u.mid}
                      className="inline-flex items-center gap-1 h-7 pl-2.5 pr-1.5 rounded-full text-[11.5px]"
                      style={{
                        background: "var(--surface)",
                        color: "var(--fg-secondary)",
                      }}
                    >
                      <span className="max-w-[120px] truncate">{u.name}</span>
                      <button
                        type="button"
                        onClick={() =>
                          commit({
                            blocked_ups: draft.blocked_ups.filter(
                              (x) => x.mid !== u.mid,
                            ),
                          })
                        }
                        title="解除屏蔽"
                        className="w-4.5 h-4.5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
                      >
                        <X size={11} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* SponsorBlock */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-start gap-2.5">
                <ShieldCheck
                  size={16}
                  className="mt-0.5 shrink-0"
                  style={{ color: "var(--brand)" }}
                />
                <div>
                  <div className="text-[13.5px] font-medium">
                    SponsorBlock 自动跳过恰饭
                  </div>
                  <div
                    className="text-[11.5px]"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    在进度条标记并自动跳过口播广告片段
                  </div>
                </div>
              </div>
              <TogglePill
                checked={draft.sponsor_block}
                onChange={() => commit({ sponsor_block: !draft.sponsor_block })}
              />
            </div>

            {/* Smart Danmaku Shield */}
            <div
              className="space-y-3 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <ShieldAlert size={15} style={{ color: "var(--brand)" }} />
                <span>弹幕智能净化与防剧透盾</span>
              </div>
              <div className="flex items-center justify-between text-[12.5px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  重复刷屏自动合并为气泡（如 哈哈 ×18）
                </span>
                <TogglePill
                  checked={draft.danmaku_merge}
                  onChange={() =>
                    commit({ danmaku_merge: !draft.danmaku_merge })
                  }
                />
              </div>
              <div className="flex items-center justify-between text-[12.5px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  一键防剧透盾（过滤剧透词与打卡水弹幕）
                </span>
                <TogglePill
                  checked={draft.danmaku_anti_spoiler}
                  onChange={() =>
                    commit({
                      danmaku_anti_spoiler: !draft.danmaku_anti_spoiler,
                    })
                  }
                />
              </div>
              <input
                value={draft.danmaku_blocked_words}
                onChange={(e) =>
                  commit({ danmaku_blocked_words: e.target.value })
                }
                placeholder="自定义屏蔽词（用英文或中文逗号分隔）…"
                className="w-full h-9 px-3 rounded-xl text-[12.5px] outline-none"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg)",
                }}
              />
            </div>

            {/* Default Cinema Audio DSP */}
            <div
              className="flex items-center justify-between pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center gap-2 text-[13.5px] font-medium">
                <Volume2 size={15} style={{ color: "var(--brand)" }} />
                <span>影院声效引擎</span>
              </div>
              <div
                className="p-1 rounded-full flex items-center gap-0.5 text-[11.5px]"
                style={{ background: "var(--input-bg)" }}
              >
                {(
                  [
                    ["normal", "标准"],
                    ["night", "夜间均衡"],
                    ["voice", "人声清晰"],
                  ] as [AudioProfile, string][]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => commit({ audio_profile: id })}
                    className="h-7 px-2.5 rounded-full font-medium pressable"
                    style={{
                      background:
                        draft.audio_profile === id
                          ? "var(--surface)"
                          : "transparent",
                      color:
                        draft.audio_profile === id
                          ? "var(--brand)"
                          : "var(--fg-secondary)",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Special Care UP Radar Management */}
            <div
              className="space-y-2.5 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  <BellRing size={15} style={{ color: "var(--accent)" }} />
                  <span>特别关心推送雷达 ({careUps.length})</span>
                </div>
                <button
                  type="button"
                  disabled={pollingCare || careUps.length === 0}
                  onClick={async () => {
                    setPollingCare(true);
                    try {
                      const alerts = await api.pollSpecialCareNow();
                      if (alerts.length === 0) {
                        toast.info("当前特别关心 UP 主暂无新开播或新投稿");
                      } else {
                        toast.success(`检测到 ${alerts.length} 条最新动态并已推送`);
                      }
                    } catch (e) {
                      toast.error(String(e));
                    } finally {
                      setPollingCare(false);
                    }
                  }}
                  className="lg-surface h-7 px-3 rounded-full text-[11.5px] font-medium pressable disabled:opacity-50"
                >
                  {pollingCare ? "检测中…" : "立即检测一次"}
                </button>
              </div>
              {careUps.length === 0 ? (
                <div
                  className="text-[11.5px]"
                  style={{ color: "var(--fg-muted)" }}
                >
                  在任意 UP 主主页、播放器或直播间点亮「特别关心」，开播或发新视频时会弹出 Windows 系统桌面通知。
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {careUps.map((u) => (
                    <span
                      key={u.mid}
                      className="inline-flex items-center gap-1.5 h-7.5 pl-2.5 pr-1.5 rounded-full text-[11.5px]"
                      style={{
                        background: "var(--surface)",
                        color: "var(--fg)",
                      }}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          u.last_live_status === 1
                            ? "bg-emerald-400"
                            : "bg-slate-400/60"
                        }`}
                      />
                      <span className="max-w-[120px] truncate">{u.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.toggleSpecialCareUp(u.mid, u.name, u.face);
                          setCareUps((prev) =>
                            prev.filter((x) => x.mid !== u.mid),
                          );
                        }}
                        title="移出特别关心"
                        className="w-4.5 h-4.5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
                      >
                        <Trash2 size={10.5} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Built-in GitHub Release Update Checker + China Mirror Accelerator */}
            <div
              className="space-y-2.5 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Download size={15} style={{ color: "var(--brand)" }} />
                  <span>版本更新（当前 v{pkg.version}）</span>
                </div>
                <button
                  type="button"
                  disabled={checkingUpdate}
                  onClick={async () => {
                    setCheckingUpdate(true);
                    try {
                      const res = await api.checkAppUpdate();
                      setUpdateResult(res);
                      if (res.has_update) {
                        toast.success(`发现新版本 v${res.latest_version}！`);
                      } else {
                        toast.success(`已是最新版本 (v${res.current_version})`);
                      }
                    } catch (e) {
                      toast.error(String(e));
                    } finally {
                      setCheckingUpdate(false);
                    }
                  }}
                  className="lg-accent-btn h-7.5 px-3 rounded-full text-[11.5px] font-semibold pressable disabled:opacity-60"
                >
                  {checkingUpdate ? "检查中…" : "检查更新"}
                </button>
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  启动时静默检测 GitHub Release 新版本
                </span>
                <TogglePill
                  checked={draft.auto_check_update !== false}
                  onChange={() =>
                    commit({
                      auto_check_update: !(draft.auto_check_update !== false),
                    })
                  }
                />
              </div>
              <div className="flex items-center justify-between text-[12px]">
                <span style={{ color: "var(--fg-secondary)" }}>
                  下载安装包启用国内镜像加速（ghfast）
                </span>
                <TogglePill
                  checked={Boolean(draft.update_mirror)}
                  onChange={() =>
                    commit({ update_mirror: !draft.update_mirror })
                  }
                />
              </div>
              {updateResult && (
                <div className="lg-surface rounded-2xl p-3 text-[12px] space-y-2">
                  <div className="flex items-center justify-between font-semibold">
                    <span>
                      {updateResult.has_update
                        ? `🎉 发现新版 v${updateResult.latest_version}`
                        : `✅ 当前已是最新 v${updateResult.current_version}`}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        api.openExternalUrl(updateResult.html_url).catch(() => {})
                      }
                      className="text-[11.5px] flex items-center gap-1 hover:underline"
                      style={{ color: "var(--brand)" }}
                    >
                      发布页 <ExternalLink size={11} />
                    </button>
                  </div>
                  {updateResult.has_update && (
                    <div className="space-y-2 pt-0.5">
                      <div className="flex flex-wrap gap-2">
                        {(updateResult.setup_url || updateResult.mirror_setup_url) && (
                          <button
                            type="button"
                            disabled={updatingNow}
                            onClick={async () => {
                              setUpdatingNow(true);
                              setUpdateProg({
                                pct: 2,
                                downloaded: 0,
                                total: 0,
                                stage: "准备下载升级安装包…",
                                done: false,
                                error: "",
                              });
                              const primary = draft.update_mirror
                                ? updateResult.mirror_setup_url || updateResult.setup_url
                                : updateResult.setup_url || updateResult.mirror_setup_url;
                              const fallback = draft.update_mirror
                                ? updateResult.setup_url
                                : updateResult.mirror_setup_url;
                              try {
                                await api.downloadAndInstallUpdate(primary, fallback);
                                toast.success("更新包下载完成，正在拉起安装程序并自动升级！");
                              } catch (e) {
                                toast.error(String(e));
                                setUpdatingNow(false);
                              }
                            }}
                            className="lg-accent-btn h-8 px-3.5 rounded-full text-[11.5px] font-bold inline-flex items-center gap-1.5 pressable disabled:opacity-60"
                          >
                            <Download size={12} />
                            {updatingNow ? "正在下载更新…" : "应用内一键下载并升级"}
                          </button>
                        )}
                        {(draft.update_mirror
                          ? updateResult.mirror_portable_url
                          : updateResult.portable_url) && (
                          <button
                            type="button"
                            onClick={() =>
                              api
                                .openExternalUrl(
                                  draft.update_mirror
                                    ? updateResult.mirror_portable_url
                                    : updateResult.portable_url,
                                )
                                .catch(() => {})
                            }
                            className="lg-surface h-8 px-3 rounded-full text-[11.5px] font-medium"
                          >
                            下载绿色便携版 (.zip)
                          </button>
                        )}
                      </div>
                      {updateProg && (updatingNow || updateProg.pct > 0) && (
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px]" style={{ color: "var(--fg-muted)" }}>
                            <span>{updateProg.stage}</span>
                            <span className="tabular font-mono">{updateProg.pct}%</span>
                          </div>
                          <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--input-bg)" }}>
                            <div
                              className="h-full rounded-full transition-all duration-200"
                              style={{
                                width: `${updateProg.pct}%`,
                                background: "var(--brand)",
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* v1.2.0 Desktop Native Power & Player Intelligence */}
            <div
              className="space-y-3 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="text-[13.5px] font-semibold">
                  桌面原生热键 & 观影智能增强
                </div>
                <button
                  type="button"
                  onClick={() => api.triggerBossKeyNow().catch(() => {})}
                  className="lg-surface h-7 px-2.5 rounded-full text-[11px] font-medium pressable"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  测试老板键隐身
                </button>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    系统级全局老板键（任意窗口秒隐身静音）
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    就算正在聊微信或办公，按下快捷键立即隐藏全部窗口并静音
                  </div>
                </div>
                <TogglePill
                  checked={draft.boss_key_enabled !== false}
                  onChange={() =>
                    commit({ boss_key_enabled: !(draft.boss_key_enabled !== false) })
                  }
                />
              </div>

              {draft.boss_key_enabled !== false && (
                <div className="flex items-center justify-between gap-2 pl-2">
                  <span className="text-[12px]" style={{ color: "var(--fg-secondary)" }}>
                    老板键组合
                  </span>
                  <div className="flex items-center gap-1.5">
                    {["Alt+Q", "Alt+H", "Control+Shift+H"].map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          commit({ boss_key_shortcut: sc });
                          toast.success(`老板键已切换为 ${sc}`);
                        }}
                        className={`h-7 px-2.5 rounded-full text-[11px] font-mono pressable ${
                          (draft.boss_key_shortcut || "Alt+Q") === sc
                            ? "lg-accent-btn"
                            : "lg-surface"
                        }`}
                      >
                        {sc}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    全局播控快捷键（最小化也能切歌/暂停）
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    Ctrl+Alt+Space 播放/暂停 · Ctrl+Alt+←/→ 切换上下首
                  </div>
                </div>
                <TogglePill
                  checked={draft.media_hotkeys_enabled !== false}
                  onChange={() =>
                    commit({
                      media_hotkeys_enabled: !(draft.media_hotkeys_enabled !== false),
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    首页视频卡片悬停动态静音预览
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    鼠标悬停 1 秒自动静音播放低码率片段（移动鼠标即切回扫帧）
                  </div>
                </div>
                <TogglePill
                  checked={draft.hover_video_preview !== false}
                  onChange={() =>
                    commit({
                      hover_video_preview: !(draft.hover_video_preview !== false),
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    默认开启实时双语对照字幕
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    外语视频自动将 CC 字幕翻译为中文双语同屏并本地缓存
                  </div>
                </div>
                <TogglePill
                  checked={Boolean(draft.bilingual_subtitle)}
                  onChange={() =>
                    commit({ bilingual_subtitle: !draft.bilingual_subtitle })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    播放卡顿自动无感切换高速 CDN
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    缓冲超时自动切换下一条非 PCDN 官方镜像节点，告别转圈
                  </div>
                </div>
                <TogglePill
                  checked={draft.auto_cdn_failover !== false}
                  onChange={() =>
                    commit({
                      auto_cdn_failover: !(draft.auto_cdn_failover !== false),
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    智能防挡人像弹幕（官方 WebMask）
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    自动解析 B 站原生人像蒙版，让弹幕从人物背后丝滑穿过
                  </div>
                </div>
                <TogglePill
                  checked={draft.danmaku_smart_mask !== false}
                  onChange={() =>
                    commit({
                      danmaku_smart_mask: !(draft.danmaku_smart_mask !== false),
                    })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    开机自启动（当前 Windows 用户）
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    随系统登录自动启动 BiliKino（免管理员权限）
                  </div>
                </div>
                <TogglePill
                  checked={Boolean(draft.launch_at_startup)}
                  onChange={async () => {
                    const next = !draft.launch_at_startup;
                    try {
                      await api.setAutostartEnabled(next);
                      commit({ launch_at_startup: next });
                      toast.success(next ? "已开启 Windows 开机自启" : "已关闭开机自启");
                    } catch (e) {
                      toast.error(String(e));
                    }
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[13px] font-medium">
                    注册 bilibili:// 与 bilikino:// 协议唤起
                  </div>
                  <div className="text-[11.5px]" style={{ color: "var(--fg-muted)" }}>
                    点击外部 B 站协议链接直接唤起 BiliKino 播放
                  </div>
                </div>
                <TogglePill
                  checked={Boolean(draft.protocol_handler_enabled)}
                  onChange={async () => {
                    const next = !draft.protocol_handler_enabled;
                    try {
                      await api.setProtocolHandlerEnabled(next);
                      commit({ protocol_handler_enabled: next });
                      toast.success(
                        next
                          ? "已注册 bilibili:// 与 bilikino:// 协议唤起"
                          : "已注销协议关联",
                      );
                    } catch (e) {
                      toast.error(String(e));
                    }
                  }}
                />
              </div>
            </div>

            {/* External Player Integration (mpv / PotPlayer) */}
            <div
              className="space-y-2.5 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  <MonitorPlay size={15} style={{ color: "var(--brand)" }} />
                  <span>外置播放器联动（mpv / PotPlayer）</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const p = await api.pickExternalPlayerExe().catch(() => null);
                    if (p) {
                      commit({ external_player_path: p });
                      toast.success("已保存自定义外置播放器路径");
                    }
                  }}
                  className="lg-surface h-7 px-2.5 rounded-full text-[11px] font-medium pressable"
                >
                  选择播放器 .exe
                </button>
              </div>
              <div className="text-[11.5px] space-y-0.5" style={{ color: "var(--fg-muted)" }}>
                <div>
                  mpv：{extPlayers?.mpv_path ? `✅ ${extPlayers.mpv_path}` : "未自动检测到"}
                </div>
                <div>
                  PotPlayer：{extPlayers?.potplayer_path ? `✅ ${extPlayers.potplayer_path}` : "未自动检测到"}
                </div>
              </div>
              <input
                value={draft.external_player_path || ""}
                onChange={(e) => commit({ external_player_path: e.target.value })}
                placeholder="可选：手动指定 mpv.exe / PotPlayerMini64.exe 完整路径"
                className="w-full h-8.5 px-3 rounded-xl text-[12px] outline-none"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg)",
                }}
              />
            </div>

            {/* Optional BYOK AI Video Q&A Assistant & Digest */}
            <div
              className="space-y-2.5 pt-3.5"
              style={{ borderTop: "1px solid var(--divider)" }}
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-[13.5px] font-medium">
                  <Sparkles size={15} style={{ color: "var(--brand)" }} />
                  <span>AI 看片助手 & 章节精读（支持本地 Ollama）</span>
                </div>
                <div className="flex items-center gap-1 text-[10.5px]">
                  {[
                    {
                      label: "DeepSeek",
                      base: "https://api.deepseek.com/v1",
                      model: "deepseek-chat",
                    },
                    {
                      label: "OpenAI",
                      base: "https://api.openai.com/v1",
                      model: "gpt-4o-mini",
                    },
                    {
                      label: "本地 Ollama",
                      base: "http://localhost:11434/v1",
                      model: "qwen2.5:7b",
                    },
                  ].map((p) => (
                    <button
                      key={p.label}
                      type="button"
                      onClick={() =>
                        commit({ ai_api_base: p.base, ai_model: p.model })
                      }
                      className="lg-surface h-6.5 px-2 rounded-full font-medium pressable"
                      style={{ color: "var(--fg-secondary)" }}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                value={draft.ai_api_base}
                onChange={(e) => commit({ ai_api_base: e.target.value })}
                placeholder="API Base URL（如 https://api.deepseek.com/v1 或 http://localhost:11434/v1）"
                className="w-full h-9 px-3 rounded-xl text-[12.5px] outline-none"
                style={{
                  background: "var(--input-bg)",
                  color: "var(--fg)",
                }}
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="password"
                  value={draft.ai_api_key}
                  onChange={(e) => commit({ ai_api_key: e.target.value })}
                  placeholder="API Key（本地 Ollama 可留空）"
                  className="h-9 px-3 rounded-xl text-[12.5px] outline-none"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--fg)",
                  }}
                />
                <input
                  value={draft.ai_model}
                  onChange={(e) => commit({ ai_model: e.target.value })}
                  placeholder="模型名（如 deepseek-chat / qwen2.5:7b）"
                  className="h-9 px-3 rounded-xl text-[12.5px] outline-none"
                  style={{
                    background: "var(--input-bg)",
                    color: "var(--fg)",
                  }}
                />
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

function TogglePill({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onChange}
      className="w-10.5 h-6 rounded-full p-0.5 transition-colors pressable shrink-0"
      style={{
        background: checked ? "var(--brand)" : "var(--input-bg)",
      }}
    >
      <div
        className="w-5 h-5 rounded-full bg-white shadow transition-transform duration-200"
        style={{
          transform: checked ? "translateX(18px)" : "translateX(0px)",
        }}
      />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Real Bilibili Favorite Folder Picker Modal (Liquid Glass)               */
/* -------------------------------------------------------------------------- */
export function FavFolderModal({
  open,
  aid,
  onClose,
  onSaved,
  onRequireLogin,
}: {
  open: boolean;
  aid: number;
  onClose: () => void;
  onSaved: (message: string, hasAny: boolean) => void;
  onRequireLogin: () => void;
}) {
  const [folders, setFolders] = useState<FavFolder[]>([]);
  const [initialSet, setInitialSet] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onCloseRef = useRef(onClose);
  const onRequireLoginRef = useRef(onRequireLogin);
  onCloseRef.current = onClose;
  onRequireLoginRef.current = onRequireLogin;

  useEffect(() => {
    if (!open || !aid) return;
    let alive = true;
    setLoading(true);
    setError(null);
    api
      .getFavFolders(aid)
      .then((list) => {
        if (!alive) return;
        setFolders(list);
        const init = new Set(list.filter((f) => f.fav_state).map((f) => f.id));
        setInitialSet(init);
        setSelected(new Set(init));
      })
      .catch((e) => {
        if (!alive) return;
        const msg = String(e);
        setError(msg);
        if (msg.includes("登录")) {
          onCloseRef.current();
          onRequireLoginRef.current();
        }
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [open, aid]);

  const toggle = (id: number) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirm = async () => {
    if (saving) return;
    const addIds = Array.from(selected).filter((id) => !initialSet.has(id));
    const delIds = Array.from(initialSet).filter((id) => !selected.has(id));
    if (addIds.length === 0 && delIds.length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      const msg = await api.updateFavFolders(aid, addIds, delIds);
      onSaved(msg, selected.size > 0);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[9990] flex items-center justify-center p-4"
          style={{
            background: "rgba(0, 0, 0, 0.52)",
            backdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal w-full max-w-sm rounded-[28px] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[15px] font-semibold">
                <Bookmark size={16} style={{ color: "var(--accent)" }} />
                <span>添加到收藏夹</span>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                <X size={16} />
              </button>
            </div>

            {loading ? (
              <div className="py-10 flex items-center justify-center">
                <Loader2
                  size={20}
                  className="animate-spin"
                  style={{ color: "var(--accent)" }}
                />
              </div>
            ) : error ? (
              <div
                className="py-6 text-center text-[12.5px]"
                style={{ color: "var(--fg-secondary)" }}
              >
                {error}
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto kino-scroll space-y-1.5 pr-1">
                {folders.map((f) => {
                  const checked = selected.has(f.id);
                  return (
                    <button
                      key={f.id}
                      onClick={() => toggle(f.id)}
                      className="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left pressable hover:bg-[var(--surface-hover)]"
                      style={{
                        background: checked
                          ? "var(--accent-soft)"
                          : "transparent",
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium truncate">
                          {f.title}
                        </div>
                        <div
                          className="text-[11px] tabular"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          {f.media_count} 个内容
                        </div>
                      </div>
                      <span
                        className="w-5 h-5 rounded-md flex items-center justify-center shrink-0 transition-colors"
                        style={{
                          background: checked
                            ? "var(--accent)"
                            : "var(--input-bg)",
                          color: "#ffffff",
                        }}
                      >
                        {checked && <Check size={13} strokeWidth={2.6} />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={onClose}
                className="h-8.5 px-4 rounded-full text-[12.5px] font-medium pressable hover:bg-[var(--surface-hover)]"
                style={{ color: "var(--fg-secondary)" }}
              >
                取消
              </button>
              <button
                onClick={handleConfirm}
                disabled={loading || saving}
                className="h-8.5 px-5 rounded-full text-[12.5px] font-semibold text-white pressable disabled:opacity-50"
                style={{ background: "var(--accent)" }}
              >
                {saving ? "保存中…" : "确定"}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Built-in GitHub Release Update Available Liquid Glass Modal             */
/* -------------------------------------------------------------------------- */
export function UpdateAvailableModal({
  open,
  info,
  useMirror,
  onToggleMirror,
  onClose,
}: {
  open: boolean;
  info: UpdateCheckResult | null;
  useMirror: boolean;
  onToggleMirror: () => void;
  onClose: () => void;
}) {
  return createPortal(
    <AnimatePresence>
      {open && info && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="fixed inset-0 z-[9990] flex items-center justify-center p-4"
          style={{
            background: "rgba(0, 0, 0, 0.48)",
            backdropFilter: "blur(8px)",
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="lg-modal w-full max-w-[440px] rounded-[28px] p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[16px] font-bold">
                <Sparkles size={17} style={{ color: "var(--brand)" }} />
                <span>发现新版本 v{info.latest_version}</span>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
              >
                <X size={16} />
              </button>
            </div>

            <div className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
              当前版本 v{info.current_version} → 最新版本 v{info.latest_version}
            </div>

            <div className="lg-surface rounded-2xl p-3.5 max-h-52 overflow-y-auto kino-scroll text-[12.5px] leading-relaxed whitespace-pre-wrap">
              {info.notes || "包含全新液态玻璃界面与功能体验升级。"}
            </div>

            <div className="flex items-center justify-between text-[12px]">
              <span style={{ color: "var(--fg-secondary)" }}>
                使用国内镜像加速下载（ghfast）
              </span>
              <TogglePill checked={useMirror} onChange={onToggleMirror} />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                onClick={() => api.openExternalUrl(info.html_url).catch(() => {})}
                className="lg-surface h-9 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1 pressable"
              >
                GitHub 页面 <ExternalLink size={12} />
              </button>
              {(useMirror ? info.mirror_setup_url : info.setup_url) && (
                <button
                  onClick={() =>
                    api
                      .openExternalUrl(
                        useMirror ? info.mirror_setup_url : info.setup_url,
                      )
                      .catch(() => {})
                  }
                  className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable"
                >
                  <Download size={13.5} /> 立即下载安装版
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
