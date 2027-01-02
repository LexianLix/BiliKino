import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  BellRing,
  CheckCircle2,
  Cpu,
  Database,
  Download,
  ExternalLink,
  FolderOpen,
  Ghost,
  Image as ImageIcon,
  Layers,
  Loader2,
  MessageSquare,
  Moon,
  Palette,
  PanelBottom,
  PanelLeft,
  PlayCircle,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import pkg from "../../package.json";
import {
  api,
  type ExternalPlayersInfo,
  type PublicAccountInfo,
  type SpecialCareUp,
  type SponsorStats,
  type UpdateCheckResult,
  type UserPreferences,
} from "../lib/api";

type SettingsTab =
  | "appearance"
  | "playback"
  | "danmaku"
  | "purify"
  | "privacy_ai"
  | "system_data"
  | "diagnostics";

interface SettingsCenterModalProps {
  open: boolean;
  prefs: UserPreferences;
  accounts: PublicAccountInfo[];
  onSwitchAccount: (mid: number) => void;
  onAccountsChanged: () => void;
  onUpdateFound?: (res: UpdateCheckResult) => void;
  onClose: () => void;
  onSave: (next: UserPreferences) => void;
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
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="w-10.5 h-6 rounded-full p-0.5 transition-colors shrink-0 cursor-pointer"
      style={{
        background: checked ? "var(--surface-active)" : "var(--input-bg)",
        border: checked ? "1px solid transparent" : "1px solid var(--divider)",
      }}
    >
      <span
        className={`block w-4.5 h-4.5 rounded-full shadow-sm transition-transform duration-150 ${
          checked ? "translate-x-4.5" : "translate-x-0"
        }`}
        style={{
          background: checked ? "var(--surface-active-fg)" : "#ffffff",
        }}
      />
    </button>
  );
}

function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (val: T) => void;
}) {
  return (
    <div
      className="p-0.5 rounded-full inline-flex items-center gap-0.5 flex-wrap"
      style={{
        background: "var(--input-bg)",
        border: "1px solid var(--divider)",
      }}
    >
      {options.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`h-7 px-2.5 rounded-full text-[11.5px] whitespace-nowrap pressable transition-colors ${
              active ? "lg-lens font-semibold" : "hover:bg-[var(--surface-hover)]"
            }`}
            style={{
              color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
            }}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function Row({
  title,
  desc,
  right,
}: {
  title: string;
  desc?: string;
  right: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px] font-medium">{title}</div>
        {desc && (
          <div
            className="text-[11.5px] leading-snug mt-0.5"
            style={{ color: "var(--fg-muted)" }}
          >
            {desc}
          </div>
        )}
      </div>
      <div className="shrink-0">{right}</div>
    </div>
  );
}

function formatSavedTime(sec: number): string {
  if (!sec || sec <= 0) return "0 秒";
  if (sec < 60) return `${sec} 秒`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m < 60) return s > 0 ? `${m} 分 ${s} 秒` : `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h} 小时 ${rm} 分`;
}

export function SettingsCenterModal({
  open,
  prefs,
  accounts,
  onSwitchAccount,
  onAccountsChanged,
  onUpdateFound,
  onClose,
  onSave,
}: SettingsCenterModalProps) {
  const [tab, setTab] = useState<SettingsTab>("appearance");
  const [draft, setDraft] = useState<UserPreferences>(prefs);
  const [sponsorStats, setSponsorStats] = useState<SponsorStats>({
    total_saved_seconds: 0,
    total_skipped_count: 0,
  });
  const [snapshotCount, setSnapshotCount] = useState(0);
  const [extPlayers, setExtPlayers] = useState<ExternalPlayersInfo | null>(null);
  const [specialCares, setSpecialCares] = useState<SpecialCareUp[]>([]);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [syncingSnapshots, setSyncingSnapshots] = useState(false);
  const draftRef = useRef<UserPreferences>(draft);
  draftRef.current = draft;
  const saveTimerRef = useRef<number | null>(null);
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setDraft(prefs);
  }, [prefs, open]);

  useEffect(() => {
    if (!open) return;
    api.getSponsorStats().then(setSponsorStats).catch(() => {});
    api
      .getFavSnapshots(null, false)
      .then((list) => setSnapshotCount(list.length))
      .catch(() => {});
    api.getExternalPlayers().then(setExtPlayers).catch(() => {});
    api.getSpecialCareUps().then(setSpecialCares).catch(() => {});
  }, [open]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, onClose]);

  if (!open) return null;

  const commit = (patch: Partial<UserPreferences>, debounce = false) => {
    const next = { ...draftRef.current, ...patch };
    draftRef.current = next;
    setDraft(next);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (debounce) {
      saveTimerRef.current = window.setTimeout(() => {
        saveTimerRef.current = null;
        onSave(draftRef.current);
      }, 280);
    } else {
      onSave(next);
    }
  };

  const handleWallpaperPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === "string" ? reader.result : "";
      if (!raw) return;
      const img = new Image();
      img.onload = () => {
        const maxW = 1920;
        const scale = Math.min(1, maxW / Math.max(1, img.width));
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        canvas.getContext("2d")?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/jpeg", 0.85);
        commit({
          wallpaper: "custom",
          custom_wallpaper: compressed,
          backdrop_mode: "wallpaper",
          theme_preset: "custom",
        });
        toast.success("已换上优化后的高清背景壁纸");
      };
      img.src = raw;
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const handleExportBackup = async () => {
    try {
      const json = await api.exportBackupJson();
      const saved = await api.exportTextFile(
        `BiliKino_Backup_v${pkg.version}_${Date.now()}.json`,
        json,
      );
      toast.success("已导出全部偏好与数据备份", {
        description: saved,
        action: {
          label: "打开位置",
          onClick: () => api.revealInExplorer(saved).catch(() => {}),
        },
      });
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleImportBackup = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === "string") {
        try {
          const restored = await api.importBackupJson(reader.result);
          setDraft(restored);
          onSave(restored);
          toast.success("配置与数据备份已成功恢复！");
        } catch (err) {
          toast.error(String(err));
        }
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleExportDiagnostic = async () => {
    try {
      const path = await api.exportDiagnosticReport();
      toast.success("已生成脱敏诊断报告（零 Cookie / 零隐私）", {
        description: path,
        action: {
          label: "定位文件",
          onClick: () => api.revealInExplorer(path).catch(() => {}),
        },
      });
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const res = await api.checkAppUpdate();
      if (res.has_update) {
        onUpdateFound?.(res);
        toast.success(`发现新版本 v${res.latest_version}！`);
      } else {
        toast.success(`当前已是最新版本 v${res.current_version}`);
      }
    } catch (e) {
      toast.error(`检查更新失败：${String(e)}`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const NAV_ITEMS: { id: SettingsTab; label: string; icon: typeof Palette }[] = [
    { id: "appearance", label: "外观与玻璃", icon: Palette },
    { id: "playback", label: "播放与画质", icon: PlayCircle },
    { id: "danmaku", label: "弹幕与字幕", icon: MessageSquare },
    { id: "purify", label: "提纯与屏蔽", icon: ShieldAlert },
    { id: "privacy_ai", label: "隐私与 AI", icon: Ghost },
    { id: "system_data", label: "系统与备份", icon: Database },
    { id: "diagnostics", label: "诊断与更新", icon: Stethoscope },
  ];

  return createPortal(
    <div
      data-bilikino-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-[9980] flex items-center justify-center p-4 bg-black/52 backdrop-blur-md select-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="lg-popover w-full max-w-[900px] h-[min(82vh,680px)] rounded-[28px] overflow-hidden grid grid-cols-[204px_1fr]"
      >
        {/* Left Navigation Rail */}
        <aside
          className="p-4 flex flex-col justify-between gap-4"
          style={{
            borderRight: "1px solid var(--divider)",
            background: "var(--surface)",
          }}
        >
          <div className="space-y-3">
            <div className="px-2.5 pt-1">
              <div className="text-[15.5px] font-bold tracking-[-0.02em]">
                偏好设置
              </div>
              <div
                className="text-[11px] font-mono mt-0.5"
                style={{ color: "var(--fg-muted)" }}
              >
                BiliKino v{pkg.version}
              </div>
            </div>

            <nav className="space-y-1">
              {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setTab(id)}
                    className={`w-full h-9.5 px-3 rounded-2xl flex items-center gap-2.5 text-[13px] pressable ${
                      active ? "lg-lens font-semibold" : "hover:bg-[var(--surface-hover)]"
                    }`}
                    style={{
                      color: active ? "var(--lens-fg)" : "var(--fg-secondary)",
                    }}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          <div
            className="p-2.5 rounded-2xl text-[11px] space-y-1"
            style={{ background: "var(--input-bg)", color: "var(--fg-muted)" }}
          >
            <div className="flex items-center justify-between font-medium">
              <span>防失效快照</span>
              <span className="font-mono" style={{ color: "var(--fg)" }}>
                {snapshotCount} 条
              </span>
            </div>
            <div className="flex items-center justify-between font-medium">
              <span>空降省时</span>
              <span className="font-mono" style={{ color: "var(--brand)" }}>
                {formatSavedTime(sponsorStats.total_saved_seconds)}
              </span>
            </div>
          </div>
        </aside>

        {/* Right Content Area */}
        <section className="flex flex-col min-h-0">
          <header
            className="h-14 px-6 flex items-center justify-between shrink-0"
            style={{ borderBottom: "1px solid var(--divider)" }}
          >
            <h2 className="text-[15px] font-bold">
              {NAV_ITEMS.find((x) => x.id === tab)?.label}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] pressable"
              style={{ color: "var(--fg-muted)" }}
            >
              <X size={16} />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto kino-scroll px-6 py-4 space-y-4">
            {/* 1. APPEARANCE */}
            {tab === "appearance" && (
              <div className="space-y-4 divide-y divide-[var(--divider)]">
                <Row
                  title="明暗外观"
                  desc="明亮玻璃画廊 / 电影石墨暗房"
                  right={
                    <div
                      className="p-0.5 rounded-full flex items-center gap-0.5"
                      style={{
                        background: "var(--input-bg)",
                        border: "1px solid var(--divider)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          const fallbackPreset: UserPreferences["theme_preset"] =
                            draft.backdrop_mode === "mica"
                              ? "mica"
                              : draft.backdrop_mode === "wallpaper"
                                ? "custom"
                                : "acrylic";
                          const fixPreset =
                            draft.theme_preset === "dark_cinema"
                              ? fallbackPreset
                              : draft.theme_preset;
                          commit({ theme: "light", theme_preset: fixPreset });
                        }}
                        className={`h-7 px-3 rounded-full text-[12px] flex items-center gap-1 pressable ${
                          draft.theme === "light"
                            ? "lg-lens font-semibold"
                            : "font-medium hover:bg-[var(--surface-hover)]"
                        }`}
                        style={{
                          color:
                            draft.theme === "light"
                              ? "var(--lens-fg)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <Sun size={12} /> 浅色
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const fallbackPreset: UserPreferences["theme_preset"] =
                            draft.backdrop_mode === "mica"
                              ? "mica"
                              : draft.backdrop_mode === "wallpaper"
                                ? "custom"
                                : "acrylic";
                          const fixPreset =
                            draft.theme_preset === "sky" ||
                            draft.theme_preset === "sakura"
                              ? fallbackPreset
                              : draft.theme_preset;
                          commit({ theme: "dark", theme_preset: fixPreset });
                        }}
                        className={`h-7 px-3 rounded-full text-[12px] flex items-center gap-1 pressable ${
                          draft.theme === "dark"
                            ? "lg-lens font-semibold"
                            : "font-medium hover:bg-[var(--surface-hover)]"
                        }`}
                        style={{
                          color:
                            draft.theme === "dark"
                              ? "var(--lens-fg)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <Moon size={12} /> 深色
                      </button>
                    </div>
                  }
                />

                <div className="pt-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <ImageIcon size={14} style={{ color: "var(--brand)" }} />
                    <span>液态玻璃材质与一键换装</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-[11.5px]">
                    {(
                      [
                        {
                          id: "acrylic",
                          label: "冰川透明",
                          sub: "实时透底亚克力",
                          swatch:
                            "linear-gradient(135deg, rgba(215,232,250,0.88), rgba(245,250,255,0.55))",
                          patch: {
                            theme: "light" as const,
                            backdrop_mode: "acrylic" as const,
                            theme_preset: "acrylic" as const,
                            wallpaper: "none",
                            glass_opacity: 0.62,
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
                          swatch: "linear-gradient(135deg, #0b1830, #1f1433)",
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
                          swatch: "linear-gradient(135deg, #7cc6ff, #dff0ff)",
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
                          swatch: "linear-gradient(135deg, #ff9ebe, #ffe4ee)",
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
                          className="lg-surface p-2 rounded-[14px] text-left pressable space-y-1.5 transition-all"
                          style={
                            active
                              ? {
                                  boxShadow: "0 0 0 2px var(--surface-active)",
                                }
                              : undefined
                          }
                        >
                          <div
                            className="h-6.5 rounded-lg ring-1 ring-black/10"
                            style={{ background: preset.swatch }}
                          />
                          <div className="font-semibold">{preset.label}</div>
                          <div
                            className="text-[10px]"
                            style={{ color: "var(--fg-muted)" }}
                          >
                            {preset.sub}
                          </div>
                        </button>
                      );
                    })}
                    <label
                      className="lg-surface p-2 rounded-[14px] text-left cursor-pointer pressable space-y-1.5 transition-all"
                      style={
                        draft.wallpaper === "custom"
                          ? { boxShadow: "0 0 0 2px var(--surface-active)" }
                          : undefined
                      }
                    >
                      <div
                        className="h-6.5 rounded-lg flex items-center justify-center text-[10px] font-semibold"
                        style={{
                          background: "var(--input-bg)",
                          color: "var(--brand)",
                        }}
                      >
                        + 自选壁纸
                      </div>
                      <div className="font-semibold">自定义底图</div>
                      <div
                        className="text-[10px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        支持本地图片
                      </div>
                      <input
                        ref={wallpaperInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleWallpaperPick}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <Row
                  title="系统底层透底材质"
                  desc="Windows 11 原生亚克力 / 云母 / 纯净色 / 自定义壁纸"
                  right={
                    <SegmentedControl
                      value={draft.backdrop_mode || "acrylic"}
                      onChange={(v) => {
                        if (v === "wallpaper") {
                          if (!draft.custom_wallpaper) {
                            wallpaperInputRef.current?.click();
                            return;
                          }
                          commit({
                            backdrop_mode: "wallpaper",
                            wallpaper: "custom",
                            theme_preset: "custom",
                          });
                        } else {
                          commit({
                            backdrop_mode: v,
                            wallpaper: "none",
                            theme_preset: v === "mica" ? "mica" : "acrylic",
                          });
                        }
                      }}
                      options={[
                        { value: "acrylic", label: "亚克力" },
                        { value: "mica", label: "云母" },
                        { value: "pure", label: "纯净雾面" },
                        { value: "wallpaper", label: "壁纸" },
                      ]}
                    />
                  }
                />

                {(() => {
                  const isAcrylicActive =
                    (draft.backdrop_mode || "acrylic") === "acrylic" &&
                    draft.wallpaper !== "custom" &&
                    !["sky", "sakura", "dark_cinema"].includes(
                      draft.theme_preset || "",
                    );
                  return (
                    <Row
                      title="玻璃可读底雾浓度"
                      desc={
                        isAcrylicActive
                          ? `当前 ${Math.round((draft.glass_opacity ?? 0.68) * 100)}%（越低越通透，越高文字越锐利清晰）`
                          : "仅在「亚克力」透底材质下生效"
                      }
                      right={
                        <input
                          type="range"
                          min={0.48}
                          max={0.92}
                          step={0.02}
                          disabled={!isAcrylicActive}
                          value={Math.max(0.48, draft.glass_opacity ?? 0.68)}
                          onChange={(e) =>
                            commit(
                              { glass_opacity: Number(e.target.value) },
                              true,
                            )
                          }
                          className={`w-36 accent-[var(--surface-active)] ${
                            isAcrylicActive ? "" : "opacity-35 cursor-not-allowed"
                          }`}
                        />
                      }
                    />
                  );
                })()}

                <Row
                  title="视频墙每行列数"
                  desc="控制首页与榜单网格密度（自动按窗口宽度响应）"
                  right={
                    <SegmentedControl
                      value={draft.grid_columns ?? 0}
                      onChange={(v) => commit({ grid_columns: v })}
                      options={[
                        { value: 0, label: "自动" },
                        { value: 4, label: "4 列" },
                        { value: 5, label: "5 列" },
                      ]}
                    />
                  }
                />

                <Row
                  title="悬浮导航岛位置"
                  desc="左侧悬浮液态玻璃竖岛 / 底边悬浮岛"
                  right={
                    <div
                      className="p-0.5 rounded-full flex items-center gap-0.5"
                      style={{
                        background: "var(--input-bg)",
                        border: "1px solid var(--divider)",
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => commit({ nav_dock_position: "left" })}
                        className={`h-7 px-3 rounded-full text-[11.5px] flex items-center gap-1 pressable ${
                          draft.nav_dock_position !== "bottom"
                            ? "lg-lens font-semibold"
                            : ""
                        }`}
                        style={{
                          color:
                            draft.nav_dock_position !== "bottom"
                              ? "var(--lens-fg)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <PanelLeft size={12} /> 左侧
                      </button>
                      <button
                        type="button"
                        onClick={() => commit({ nav_dock_position: "bottom" })}
                        className={`h-7 px-3 rounded-full text-[11.5px] flex items-center gap-1 pressable ${
                          draft.nav_dock_position === "bottom"
                            ? "lg-lens font-semibold"
                            : ""
                        }`}
                        style={{
                          color:
                            draft.nav_dock_position === "bottom"
                              ? "var(--lens-fg)"
                              : "var(--fg-secondary)",
                        }}
                      >
                        <PanelBottom size={12} /> 底边
                      </button>
                    </div>
                  }
                />

                {draft.nav_dock_position === "bottom" && (
                  <Row
                    title="向下滚动自动收拢底部导航岛"
                    desc="上滑或鼠标贴底时自动弹性浮出，最大化浏览视野"
                    right={
                      <TogglePill
                        checked={draft.nav_dock_autohide !== false}
                        onChange={() =>
                          commit({
                            nav_dock_autohide: !(
                              draft.nav_dock_autohide !== false
                            ),
                          })
                        }
                      />
                    }
                  />
                )}

                <Row
                  title="专注首页模式（Zen Mode）"
                  desc="隐藏信息流推荐墙，打开软件只留搜索框与继续观看"
                  right={
                    <TogglePill
                      checked={Boolean(draft.zen_mode)}
                      onChange={() => commit({ zen_mode: !draft.zen_mode })}
                    />
                  }
                />

                <Row
                  title="播放器氛围环境流光"
                  desc="随视频画面实时折射柔光背景"
                  right={
                    <TogglePill
                      checked={draft.ambient_glow !== false}
                      onChange={() =>
                        commit({ ambient_glow: !(draft.ambient_glow !== false) })
                      }
                    />
                  }
                />

                <Row
                  title="封面悬停动态视频预览"
                  desc="鼠标停在视频封面 1 秒后静音预览画面"
                  right={
                    <TogglePill
                      checked={draft.hover_video_preview !== false}
                      onChange={() =>
                        commit({
                          hover_video_preview: !(
                            draft.hover_video_preview !== false
                          ),
                        })
                      }
                    />
                  }
                />
              </div>
            )}

            {/* 2. PLAYBACK & CODEC */}
            {tab === "playback" && (
              <div className="space-y-2 divide-y divide-[var(--divider)]">
                <Row
                  title="默认清晰度"
                  desc="大会员账号可自动拉起 1080P60 / 4K"
                  right={
                    <SegmentedControl
                      value={draft.default_qn || 80}
                      onChange={(v) => commit({ default_qn: v })}
                      options={[
                        { value: 120, label: "4K" },
                        { value: 116, label: "1080P60" },
                        { value: 112, label: "1080P+" },
                        { value: 80, label: "1080P" },
                        { value: 64, label: "720P" },
                      ]}
                    />
                  }
                />

                <Row
                  title="优先视频编码"
                  desc="中低配电脑若发热掉帧建议锁定 AVC (H.264)"
                  right={
                    <SegmentedControl
                      value={draft.preferred_codec || "auto"}
                      onChange={(v) => commit({ preferred_codec: v })}
                      options={[
                        { value: "auto", label: "自动" },
                        { value: "h264", label: "AVC" },
                        { value: "hevc", label: "HEVC" },
                        { value: "av1", label: "AV1" },
                      ]}
                    />
                  }
                />

                <Row
                  title="屏蔽 PCDN / MCDN 节点"
                  desc="拒绝 B 站偷跑家用宽带上行与高频读写 SSD，优先走高速直连 CDN"
                  right={
                    <TogglePill
                      checked={draft.block_pcdn !== false}
                      onChange={() =>
                        commit({ block_pcdn: !(draft.block_pcdn !== false) })
                      }
                    />
                  }
                />

                <Row
                  title="播放卡顿自动切换备用 CDN"
                  desc="节点超时或断流时无感容灾切线，避免无限转圈"
                  right={
                    <TogglePill
                      checked={draft.auto_cdn_failover !== false}
                      onChange={() =>
                        commit({
                          auto_cdn_failover: !(
                            draft.auto_cdn_failover !== false
                          ),
                        })
                      }
                    />
                  }
                />

                <Row
                  title="默认声音预设"
                  desc="深夜护耳（动态压限）/ 人声增强（播客网课清晰化）"
                  right={
                    <SegmentedControl
                      value={draft.audio_profile || "normal"}
                      onChange={(v) => commit({ audio_profile: v })}
                      options={[
                        { value: "normal", label: "原声" },
                        { value: "night", label: "深夜护耳" },
                        { value: "voice", label: "人声清晰" },
                      ]}
                    />
                  }
                />

                <Row
                  title="合集 / 多 P 连播策略"
                  desc="控制播完当前分集后的默认行为，拒绝乱跳无关推荐"
                  right={
                    <SegmentedControl
                      value={draft.season_play_mode || "order"}
                      onChange={(v) => commit({ season_play_mode: v })}
                      options={[
                        { value: "order", label: "顺序" },
                        { value: "reverse", label: "倒序" },
                        { value: "loop_one", label: "单集循环" },
                        { value: "stop_after", label: "播完即停" },
                      ]}
                    />
                  }
                />

                <Row
                  title="SponsorBlock 自动空降跳过恰饭"
                  desc={`进度条彩色标出恰饭/片头/片尾/催三连，已累计为你跳过 ${sponsorStats.total_skipped_count} 次（省下 ${formatSavedTime(sponsorStats.total_saved_seconds)}）`}
                  right={
                    <TogglePill
                      checked={draft.sponsor_block}
                      onChange={() =>
                        commit({ sponsor_block: !draft.sponsor_block })
                      }
                    />
                  }
                />

                <Row
                  title="自动连播下一集"
                  desc="视频播完后 5 秒倒计时自动进入下一集"
                  right={
                    <TogglePill
                      checked={draft.auto_play_next !== false}
                      onChange={() =>
                        commit({
                          auto_play_next: !(draft.auto_play_next !== false),
                        })
                      }
                    />
                  }
                />

                <div className="pt-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] font-medium">外置播放器接管</div>
                      <div
                        className="text-[11.5px] truncate max-w-[420px]"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        MPV：{extPlayers?.mpv_path ? "已检测到" : "未检测到"} ·
                        PotPlayer：
                        {extPlayers?.potplayer_path ? "已检测到" : "未检测到"}
                        {draft.external_player_path
                          ? ` · 自定义: ${draft.external_player_path}`
                          : ""}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {draft.external_player_path && (
                        <button
                          type="button"
                          onClick={() =>
                            commit({
                              preferred_external_player: "mpv",
                              external_player_path: "",
                            })
                          }
                          className="lg-surface h-8 px-2.5 rounded-full text-[11.5px] pressable hover:text-rose-500"
                        >
                          清除
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const p = await api.pickExternalPlayerExe().catch(() => null);
                          if (p) {
                            commit({
                              preferred_external_player: "custom",
                              external_player_path: p,
                            });
                            api.getExternalPlayers().then(setExtPlayers).catch(() => {});
                            toast.success("已设置自定义外置播放器路径");
                          }
                        }}
                        className="lg-surface h-8 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 pressable"
                      >
                        <FolderOpen size={12.5} /> 选择 EXE
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 3. DANMAKU & SUBTITLES */}
            {tab === "danmaku" && (
              <div className="space-y-2 divide-y divide-[var(--divider)]">
                <Row
                  title="默认开启视频弹幕"
                  desc="165Hz 离屏精灵缓存画布渲染，高密弹幕零掉帧"
                  right={
                    <TogglePill
                      checked={draft.danmaku_enabled}
                      onChange={() =>
                        commit({ danmaku_enabled: !draft.danmaku_enabled })
                      }
                    />
                  }
                />

                <Row
                  title="复读机弹幕智能聚合（×N）"
                  desc="短窗内相同刷屏弹幕自动合成单条带计数胶囊，留氛围不糊脸"
                  right={
                    <TogglePill
                      checked={draft.danmaku_merge !== false}
                      onChange={() =>
                        commit({
                          danmaku_merge: !(draft.danmaku_merge !== false),
                        })
                      }
                    />
                  }
                />

                <Row
                  title="智能防挡人像（官方 WebMask）"
                  desc="自动调用 B 站人物蒙版，弹幕从主体背后优雅穿行"
                  right={
                    <TogglePill
                      checked={draft.danmaku_smart_mask !== false}
                      onChange={() =>
                        commit({
                          danmaku_smart_mask: !(
                            draft.danmaku_smart_mask !== false
                          ),
                        })
                      }
                    />
                  }
                />

                <Row
                  title="一键防剧透与引战过滤"
                  desc="自动屏蔽剧透、便当、打卡、考古等低质刷屏词"
                  right={
                    <TogglePill
                      checked={Boolean(draft.danmaku_anti_spoiler)}
                      onChange={() =>
                        commit({
                          danmaku_anti_spoiler: !draft.danmaku_anti_spoiler,
                        })
                      }
                    />
                  }
                />

                <Row
                  title="默认开启 CC / AI 字幕"
                  desc="记住上次的字幕开关状态，自动同步多轨字幕"
                  right={
                    <TogglePill
                      checked={Boolean(draft.subtitle_on_video)}
                      onChange={() =>
                        commit({ subtitle_on_video: !draft.subtitle_on_video })
                      }
                    />
                  }
                />

                <Row
                  title="AI 双语对照字幕（生肉救星）"
                  desc="将外语字幕实时翻译成双语同屏并缓存本地"
                  right={
                    <div className="flex items-center gap-2">
                      <SegmentedControl
                        value={draft.subtitle_target_lang || "zh-CN"}
                        onChange={(v) => commit({ subtitle_target_lang: v })}
                        options={[
                          { value: "zh-CN", label: "简中" },
                          { value: "zh-TW", label: "繁中" },
                          { value: "en", label: "EN" },
                          { value: "ja", label: "日文" },
                        ]}
                      />
                      <TogglePill
                        checked={Boolean(draft.bilingual_subtitle)}
                        onChange={() =>
                          commit({
                            bilingual_subtitle: !draft.bilingual_subtitle,
                          })
                        }
                      />
                    </div>
                  }
                />

                <Row
                  title="直播间隐藏礼物飘屏"
                  desc="纯净观看直播内容与弹幕"
                  right={
                    <TogglePill
                      checked={Boolean(draft.live_hide_gifts)}
                      onChange={() =>
                        commit({ live_hide_gifts: !draft.live_hide_gifts })
                      }
                    />
                  }
                />

                <div className="pt-3 space-y-1.5">
                  <div className="text-[13px] font-medium">
                    自定义弹幕屏蔽词（逗号或换行分隔）
                  </div>
                  <textarea
                    rows={2}
                    value={draft.danmaku_blocked_words || ""}
                    onChange={(e) =>
                      commit({ danmaku_blocked_words: e.target.value }, true)
                    }
                    placeholder="如：前排, 剧透, 打卡…"
                    className="w-full p-2.5 rounded-2xl text-[12px] outline-none resize-none"
                    style={{
                      background: "var(--input-bg)",
                      color: "var(--fg)",
                    }}
                  />
                </div>
              </div>
            )}

            {/* 4. PURIFY & BLOCKING */}
            {tab === "purify" && (
              <div className="space-y-2 divide-y divide-[var(--divider)]">
                <Row
                  title="屏蔽充电专属 / 付费视频"
                  desc="在推荐流与搜索结果中自动隐藏需要付费充电试看的稿件"
                  right={
                    <TogglePill
                      checked={Boolean(draft.hide_charging_videos)}
                      onChange={() =>
                        commit({
                          hide_charging_videos: !draft.hide_charging_videos,
                        })
                      }
                    />
                  }
                />

                <Row
                  title="屏蔽 <60 秒短切片"
                  desc="干掉流水线短视频和搬运切片"
                  right={
                    <TogglePill
                      checked={Boolean(draft.hide_short_vertical)}
                      onChange={() =>
                        commit({
                          hide_short_vertical: !draft.hide_short_vertical,
                        })
                      }
                    />
                  }
                />

                <Row
                  title="豁免已关注 UP 主"
                  desc="你关注的 UP 主发布的任何短视频或作品永不被提纯规则误杀"
                  right={
                    <TogglePill
                      checked={draft.exempt_followed_ups !== false}
                      onChange={() =>
                        commit({
                          exempt_followed_ups: !(
                            draft.exempt_followed_ups !== false
                          ),
                        })
                      }
                    />
                  }
                />

                <Row
                  title="最低赞播比门槛（防 AI 营销号）"
                  desc="自动过滤播放虚高但点赞率极低的 AI 流水线低质视频"
                  right={
                    <SegmentedControl
                      value={draft.min_like_ratio || 0}
                      onChange={(v) => commit({ min_like_ratio: v })}
                      options={[
                        { value: 0, label: "不限" },
                        { value: 1, label: "1%" },
                        { value: 2, label: "2%" },
                        { value: 3, label: "3%" },
                        { value: 5, label: "5%" },
                      ]}
                    />
                  }
                />

                <Row
                  title="最低推荐视频时长"
                  desc="按分钟过滤过短的视频内容"
                  right={
                    <SegmentedControl
                      value={draft.min_rcmd_duration || 0}
                      onChange={(v) => commit({ min_rcmd_duration: v })}
                      options={[
                        { value: 0, label: "不限" },
                        { value: 60, label: "1分" },
                        { value: 180, label: "3分" },
                        { value: 300, label: "5分" },
                        { value: 600, label: "10分" },
                      ]}
                    />
                  }
                />

                <Row
                  title="最低推荐播放量"
                  desc="隐藏极低播放量的冷门或灌水视频"
                  right={
                    <SegmentedControl
                      value={draft.min_rcmd_views || 0}
                      onChange={(v) => commit({ min_rcmd_views: v })}
                      options={[
                        { value: 0, label: "不限" },
                        { value: 1000, label: "1k" },
                        { value: 5000, label: "5k" },
                        { value: 10000, label: "1万" },
                        { value: 50000, label: "5万" },
                      ]}
                    />
                  }
                />

                <Row
                  title="动态流自动过滤带货与广告卡片"
                  desc="屏蔽动态页里的商品挂件与商业推广转发"
                  right={
                    <TogglePill
                      checked={draft.hide_dynamic_ads !== false}
                      onChange={() =>
                        commit({
                          hide_dynamic_ads: !(draft.hide_dynamic_ads !== false),
                        })
                      }
                    />
                  }
                />

                <div className="pt-3 space-y-1.5">
                  <div className="text-[13px] font-medium">
                    视频标题屏蔽关键词（推荐/搜索/动态全端生效）
                  </div>
                  <textarea
                    rows={2}
                    value={draft.blocked_keywords || ""}
                    onChange={(e) =>
                      commit({ blocked_keywords: e.target.value }, true)
                    }
                    placeholder="逗号分隔，如：震惊, 揭秘, 抽奖…"
                    className="w-full p-2.5 rounded-2xl text-[12px] outline-none resize-none"
                    style={{
                      background: "var(--input-bg)",
                      color: "var(--fg)",
                    }}
                  />
                </div>

                <div className="pt-3 space-y-1.5">
                  <div className="text-[13px] font-medium">
                    评论区屏蔽关键词（自动隐藏含该词的低质/引流评论）
                  </div>
                  <textarea
                    rows={2}
                    value={draft.comment_blocked_words || ""}
                    onChange={(e) =>
                      commit({ comment_blocked_words: e.target.value }, true)
                    }
                    placeholder="逗号分隔，如：互赞, 领券, 兼职, 进群…"
                    className="w-full p-2.5 rounded-2xl text-[12px] outline-none resize-none"
                    style={{
                      background: "var(--input-bg)",
                      color: "var(--fg)",
                    }}
                  />
                </div>

                {draft.blocked_ups.length > 0 && (
                  <div className="pt-3 space-y-2">
                    <div className="text-[13px] font-medium">
                      已屏蔽 UP 主 ({draft.blocked_ups.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {draft.blocked_ups.map((u) => (
                        <span
                          key={u.mid}
                          className="lg-surface h-7 px-2.5 rounded-full text-[11.5px] inline-flex items-center gap-1.5"
                        >
                          <span>{u.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              commit({
                                blocked_ups: draft.blocked_ups.filter(
                                  (x) => x.mid !== u.mid,
                                ),
                              })
                            }
                            className="hover:text-rose-500"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 5. PRIVACY & AI */}
            {tab === "privacy_ai" && (
              <div className="space-y-4 divide-y divide-[var(--divider)]">
                <Row
                  title="无痕幽灵观影模式（Ghost Mode）"
                  desc="开启后观看视频绝不上报播放历史与心跳，也不记录本地时光舱，彻底防止首页推荐算法被污染"
                  right={
                    <TogglePill
                      checked={Boolean(draft.ghost_mode)}
                      onChange={() =>
                        commit({ ghost_mode: !draft.ghost_mode })
                      }
                    />
                  }
                />

                {/* Multi-Account Switcher */}
                <div className="pt-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <UserCheck size={14} style={{ color: "var(--brand)" }} />
                    <span>多账号管理 ({accounts.length})</span>
                  </div>
                  {accounts.length === 0 ? (
                    <div
                      className="text-[12px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      扫码登录多个 B 站账号后，可在此或顶部头像菜单一键秒切（大号学习 / 小号娱乐互不干扰）。
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {accounts.map((acc) => (
                        <div
                          key={acc.mid}
                          className="lg-surface p-2.5 rounded-2xl flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            {acc.face && (
                              <img
                                src={acc.face}
                                alt=""
                                className="w-8 h-8 rounded-full object-cover"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold truncate">
                                {acc.uname}
                              </div>
                              <div
                                className="text-[11px]"
                                style={{ color: "var(--fg-muted)" }}
                              >
                                UID {acc.mid}
                                {acc.vip_label ? ` · ${acc.vip_label}` : ""}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {acc.active ? (
                              <span
                                className="px-2.5 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1"
                                style={{
                                  background: "var(--brand-soft)",
                                  color: "var(--brand-ink)",
                                }}
                              >
                                <CheckCircle2 size={11.5} /> 当前使用
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onSwitchAccount(acc.mid)}
                                className="lg-accent-btn h-7.5 px-3 rounded-full text-[11.5px] font-semibold pressable"
                              >
                                切换
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await api.removeAccount(acc.mid).catch(() => {});
                                onAccountsChanged();
                                toast.success(`已移除保存账号 ${acc.uname}`);
                              }}
                              title="移除此账号"
                              className="w-7.5 h-7.5 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)] hover:text-rose-500"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* AI Assistant Settings */}
                <div className="pt-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                      <Sparkles size={14} style={{ color: "var(--brand)" }} />
                      <span>AI 看片与热评避雷助手（OpenAI 兼容）</span>
                    </div>
                    <div className="flex items-center gap-1 text-[11px]">
                      {[
                        {
                          label: "DeepSeek",
                          base: "https://api.deepseek.com/v1",
                          model: "deepseek-chat",
                        },
                        {
                          label: "本地 Ollama",
                          base: "http://127.0.0.1:11434/v1",
                          model: "qwen2.5:7b",
                        },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() =>
                            commit({ ai_api_base: p.base, ai_model: p.model })
                          }
                          className="lg-surface h-6.5 px-2.5 rounded-full pressable"
                          style={{ color: "var(--fg-secondary)" }}
                        >
                          填 {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[12px]">
                    <div className="space-y-1">
                      <div style={{ color: "var(--fg-muted)" }}>API Base URL</div>
                      <input
                        value={draft.ai_api_base}
                        onChange={(e) =>
                          commit({ ai_api_base: e.target.value }, true)
                        }
                        placeholder="https://api.deepseek.com/v1"
                        className="w-full h-9 px-3 rounded-xl outline-none"
                        style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                      />
                    </div>
                    <div className="space-y-1">
                      <div style={{ color: "var(--fg-muted)" }}>模型名称</div>
                      <input
                        value={draft.ai_model}
                        onChange={(e) =>
                          commit({ ai_model: e.target.value }, true)
                        }
                        placeholder="deepseek-chat / gpt-4o-mini"
                        className="w-full h-9 px-3 rounded-xl outline-none"
                        style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <div style={{ color: "var(--fg-muted)" }}>
                        API Key（本地 Ollama 可留空）
                      </div>
                      <input
                        type="password"
                        value={draft.ai_api_key}
                        onChange={(e) =>
                          commit({ ai_api_key: e.target.value }, true)
                        }
                        placeholder="sk-..."
                        className="w-full h-9 px-3 rounded-xl outline-none"
                        style={{ background: "var(--input-bg)", color: "var(--fg)" }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* 6. SYSTEM & DATA BACKUP */}
            {tab === "system_data" && (
              <div className="space-y-3 divide-y divide-[var(--divider)]">
                <Row
                  title="关闭窗口时最小化到系统托盘"
                  desc="挂机听伴听音乐房或特别关心开播提醒不断线"
                  right={
                    <TogglePill
                      checked={draft.minimize_to_tray}
                      onChange={() =>
                        commit({ minimize_to_tray: !draft.minimize_to_tray })
                      }
                    />
                  }
                />

                <Row
                  title="开机自动启动"
                  right={
                    <TogglePill
                      checked={Boolean(draft.launch_at_startup)}
                      onChange={async () => {
                        const next = !draft.launch_at_startup;
                        try {
                          await api.setAutostartEnabled(next);
                          commit({ launch_at_startup: next });
                          toast.success(
                            next ? "已开启开机自动启动" : "已关闭开机自动启动",
                          );
                        } catch (e) {
                          toast.error(`设置开机自启失败：${String(e)}`);
                        }
                      }}
                    />
                  }
                />

                <Row
                  title="接管 bilibili:// 与 bilikino:// 协议链接"
                  right={
                    <TogglePill
                      checked={Boolean(draft.protocol_handler_enabled)}
                      onChange={async () => {
                        const next = !draft.protocol_handler_enabled;
                        try {
                          await api.setProtocolHandlerEnabled(next);
                          commit({ protocol_handler_enabled: next });
                          toast.success(
                            next
                              ? "已注册 bilibili:// 与 bilikino:// 协议接管"
                              : "已取消协议链接接管",
                          );
                        } catch (e) {
                          toast.error(`协议接管设置失败：${String(e)}`);
                        }
                      }}
                    />
                  }
                />

                <Row
                  title="老板键一键静音隐身"
                  desc="任意窗口按下组合键瞬间隐藏软件并静音所有音视频"
                  right={
                    <div className="flex items-center gap-2">
                      <SegmentedControl
                        value={draft.boss_key_shortcut || "Alt+Q"}
                        onChange={(v) => commit({ boss_key_shortcut: v })}
                        options={[
                          { value: "Alt+Q", label: "Alt+Q" },
                          { value: "Alt+H", label: "Alt+H" },
                          { value: "Ctrl+Alt+H", label: "Ctrl+Alt+H" },
                        ]}
                      />
                      <TogglePill
                        checked={draft.boss_key_enabled !== false}
                        onChange={() =>
                          commit({
                            boss_key_enabled: !(
                              draft.boss_key_enabled !== false
                            ),
                          })
                        }
                      />
                    </div>
                  }
                />

                <Row
                  title="全局系统媒体切歌热键"
                  desc="后台播放音乐房或视频时响应 Ctrl+Alt+Space / ← / → 与实体媒体键"
                  right={
                    <TogglePill
                      checked={draft.media_hotkeys_enabled !== false}
                      onChange={() =>
                        commit({
                          media_hotkeys_enabled: !(
                            draft.media_hotkeys_enabled !== false
                          ),
                        })
                      }
                    />
                  }
                />

                <Row
                  title="剪贴板 B 站链接嗅探"
                  desc="默认关闭；开启后仅识别完整 BV 链接并轻提示"
                  right={
                    <TogglePill
                      checked={Boolean(draft.clipboard_sniff)}
                      onChange={() =>
                        commit({ clipboard_sniff: !draft.clipboard_sniff })
                      }
                    />
                  }
                />

                {/* Snapshot & Backup Actions */}
                <div className="pt-3.5 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <ShieldCheck size={14} style={{ color: "var(--brand)" }} />
                    <span>收藏夹快照与全量配置备份</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={syncingSnapshots}
                      onClick={async () => {
                        setSyncingSnapshots(true);
                        const tid = toast.loading("正在扫描备份所有收藏夹…");
                        try {
                          const r = await api.syncAllFavSnapshots();
                          setSnapshotCount(r.total_snapshots);
                          toast.success(
                            `已守护 ${r.total_snapshots} 条收藏（扫描 ${r.folders_scanned} 个收藏夹）`,
                            { id: tid },
                          );
                        } catch (e) {
                          toast.error(String(e), { id: tid });
                        } finally {
                          setSyncingSnapshots(false);
                        }
                      }}
                      className="lg-accent-btn h-8.5 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable"
                    >
                      {syncingSnapshots ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <RefreshCw size={13} />
                      )}
                      <span>全量备份收藏夹快照 ({snapshotCount})</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleExportBackup}
                      className="lg-surface h-8.5 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                    >
                      <Download size={13} /> 导出配置备份 JSON
                    </button>

                    <label className="lg-surface h-8.5 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable cursor-pointer">
                      <Upload size={13} /> 还原配置 JSON
                      <input
                        type="file"
                        accept=".json"
                        onChange={handleImportBackup}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={async () => {
                        const bytes = await api.clearImgCache();
                        toast.success(
                          `已清理 ${(bytes / (1024 * 1024)).toFixed(1)} MB 图片缓存`,
                        );
                      }}
                      className="lg-surface h-8.5 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                    >
                      <Trash2 size={13} /> 清理图片缓存
                    </button>
                  </div>
                </div>

                {specialCares.length > 0 && (
                  <div className="pt-3.5 space-y-2">
                    <div className="text-[13px] font-semibold flex items-center gap-1.5">
                      <BellRing size={13.5} style={{ color: "var(--brand)" }} />
                      <span>特别关心开播/投稿雷达 ({specialCares.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {specialCares.map((u) => (
                        <span
                          key={u.mid}
                          className="lg-surface h-7.5 pl-1.5 pr-2.5 rounded-full text-[11.5px] inline-flex items-center gap-1.5"
                        >
                          {u.face && (
                            <img
                              src={u.face}
                              alt=""
                              className="w-5 h-5 rounded-full object-cover"
                            />
                          )}
                          <span>{u.name}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.toggleSpecialCareUp(u.mid, u.name, u.face);
                              setSpecialCares((prev) =>
                                prev.filter((x) => x.mid !== u.mid),
                              );
                            }}
                            className="hover:text-rose-500"
                          >
                            <X size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 7. DIAGNOSTICS & UPDATES */}
            {tab === "diagnostics" && (
              <div className="space-y-4">
                <div className="lg-surface rounded-[22px] p-4 flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="text-[15px] font-bold flex items-center gap-2">
                      <Layers size={16} style={{ color: "var(--brand)" }} />
                      <span>BiliKino · 哔哩映社 v{pkg.version}</span>
                    </div>
                    <div
                      className="text-[12px]"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      开源免费 · Rust + Tauri v2 原生桌面架构 · 支持应用内无感覆盖升级
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={checkingUpdate}
                    onClick={handleCheckUpdate}
                    className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable shrink-0"
                  >
                    {checkingUpdate ? (
                      <Loader2 size={13.5} className="animate-spin" />
                    ) : (
                      <RefreshCw size={13.5} />
                    )}
                    <span>检查更新</span>
                  </button>
                </div>

                <div className="divide-y divide-[var(--divider)]">
                  <Row
                    title="启动时自动检查新版本"
                    right={
                      <TogglePill
                        checked={draft.auto_check_update !== false}
                        onChange={() =>
                          commit({
                            auto_check_update: !(
                              draft.auto_check_update !== false
                            ),
                          })
                        }
                      />
                    }
                  />
                  <Row
                    title="优先使用国内镜像源下载更新"
                    desc="直连 GitHub 较慢时自动切国内高速加速源"
                    right={
                      <TogglePill
                        checked={Boolean(draft.update_mirror)}
                        onChange={() =>
                          commit({ update_mirror: !draft.update_mirror })
                        }
                      />
                    }
                  />
                </div>

                <div className="lg-surface rounded-[22px] p-4 space-y-2.5">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold">
                    <Cpu size={14} style={{ color: "var(--brand)" }} />
                    <span>故障排查与脱敏诊断报告</span>
                  </div>
                  <p
                    className="text-[12px] leading-relaxed"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    遇到播放卡顿、解码异常或界面问题时，可一键导出脱敏诊断 JSON（严格不包含 Cookie、API Key 或任何账号隐私），附上 GitHub Issue 即可快速定位原因。
                  </p>
                  <div className="flex items-center gap-2 pt-1 flex-wrap">
                    <button
                      type="button"
                      onClick={handleExportDiagnostic}
                      className="lg-accent-btn h-8.5 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable"
                    >
                      <Download size={13} /> 导出脱敏诊断报告
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        api
                          .openExternalUrl(
                            "https://github.com/LexianLix/BiliKino/issues",
                          )
                          .catch(() => {})
                      }
                      className="lg-surface h-8.5 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1.5 pressable"
                    >
                      <ExternalLink size={12.5} /> 前往 GitHub 提交反馈
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>,
    document.body,
  );
}
