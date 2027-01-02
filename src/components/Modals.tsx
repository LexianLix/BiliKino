import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { listen } from "@tauri-apps/api/event";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  RefreshCw,
  CheckCircle2,
  Smartphone,
  Sparkles,
  Bookmark,
  Check,
  Loader2,
  Download,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type FavFolder,
  type QrSession,
  type UpdateCheckResult,
  type UpdateDownloadProgress,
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

  const qrReqIdRef = useRef(0);

  const loadQr = async () => {
    const reqId = ++qrReqIdRef.current;
    setLoading(true);
    setStatusText("正在生成登录二维码…");
    try {
      const qr = await api.qrGenerate();
      if (reqId !== qrReqIdRef.current) return;
      setSession(qr);
      setStatusText("请使用哔哩哔哩 App 扫一扫");
    } catch (e) {
      if (reqId === qrReqIdRef.current) setStatusText(String(e));
    } finally {
      if (reqId === qrReqIdRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadQr();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onCloseRef.current();
        }
      };
      window.addEventListener("keydown", onKey, true);
      return () => {
        qrReqIdRef.current += 1;
        window.removeEventListener("keydown", onKey, true);
      };
    } else {
      qrReqIdRef.current += 1;
      setSession(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open || !session) return;
    let alive = true;
    let inFlight = false;
    const timer = window.setInterval(async () => {
      if (inFlight || !alive) return;
      inFlight = true;
      try {
        const res = await api.qrPoll(session.qrcode_key);
        if (!alive) return;
        if (res.code === 0) {
          window.clearInterval(timer);
          setStatusText("登录成功");
          const prof = res.profile ?? (await api.getProfile().catch(() => null));
          if (!alive) return;
          if (prof) {
            onLoggedInRef.current(prof);
          }
          onCloseRef.current();
        } else if (res.code === 86090) {
          setStatusText("已扫码，请在手机上点击确认登录");
        } else if (res.code === 86038) {
          window.clearInterval(timer);
          setStatusText("二维码已过期，请点击刷新");
        }
      } catch {
        // ignore transient poll hiccup
      } finally {
        inFlight = false;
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
          data-bilikino-modal="true"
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
      className="w-10.5 h-6 rounded-full p-0.5 transition-colors pressable shrink-0"
      style={{
        background: checked ? "var(--surface-active)" : "var(--input-bg)",
        border: checked ? "1px solid transparent" : "1px solid var(--divider)",
      }}
    >
      <div
        className="w-4.5 h-4.5 rounded-full shadow-sm transition-transform duration-200"
        style={{
          background: checked ? "var(--surface-active-fg)" : "#ffffff",
          transform: checked ? "translateX(18px)" : "translateX(0px)",
        }}
      />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Real Bilibili Favorite Folder Picker Modal (Liquid Glass)               */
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
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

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
          data-bilikino-modal="true"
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
                <Bookmark size={16} style={{ color: "var(--brand)" }} />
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
                  style={{ color: "var(--brand)" }}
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
                          ? "var(--brand-soft)"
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
                            ? "var(--surface-active)"
                            : "var(--input-bg)",
                          color: checked
                            ? "var(--surface-active-fg)"
                            : "transparent",
                          border: checked ? "none" : "1px solid var(--divider)",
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
                className="lg-accent-btn h-8.5 px-5 rounded-full text-[12.5px] font-semibold pressable disabled:opacity-50"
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
/* 3. Built-in GitHub Release In-Place Update Modal (Liquid Glass)            */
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
  const [updating, setUpdating] = useState(false);
  const [progress, setProgress] = useState<UpdateDownloadProgress | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !updating) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, updating, onClose]);

  useEffect(() => {
    if (!open) {
      setUpdating(false);
      setProgress(null);
      return;
    }
    let disposed = false;
    let unlisten: (() => void) | null = null;
    listen<UpdateDownloadProgress>("bilikino-update-progress", (ev) => {
      if (disposed) return;
      setProgress(ev.payload);
      if (ev.payload.error) {
        setUpdating(false);
      }
    }).then((fn) => {
      if (disposed) fn();
      else unlisten = fn;
    });
    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [open]);

  const handleInPlaceUpgrade = async () => {
    if (!info || updating) return;
    const primary = useMirror
      ? info.mirror_setup_url || info.setup_url
      : info.setup_url || info.mirror_setup_url;
    const fallback = useMirror ? info.setup_url : info.mirror_setup_url;
    if (!primary) {
      api.openExternalUrl(info.html_url).catch(() => {});
      return;
    }
    setUpdating(true);
    setProgress({
      pct: 0,
      downloaded: 0,
      total: 0,
      stage: "正在连接下载服务器…",
      done: false,
      error: "",
    });
    try {
      const msg = await api.downloadAndInstallUpdate(primary, fallback || null);
      toast.success(msg);
    } catch (e) {
      toast.error(String(e));
      setUpdating(false);
    }
  };

  return createPortal(
    <AnimatePresence>
      {open && info && (
        <motion.div
          data-bilikino-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={() => !updating && onClose()}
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
            className="lg-modal w-full max-w-[460px] rounded-[28px] p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[16px] font-bold">
                <Sparkles size={17} style={{ color: "var(--brand)" }} />
                <span>发现新版本 v{info.latest_version}</span>
              </div>
              {!updating && (
                <button
                  onClick={onClose}
                  className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-[var(--surface-hover)]"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
              当前版本 v{info.current_version} → 最新版本 v{info.latest_version}
            </div>

            <div className="lg-surface rounded-2xl p-3.5 max-h-52 overflow-y-auto kino-scroll text-[12.5px] leading-relaxed whitespace-pre-wrap">
              {info.notes || "包含全新液态玻璃界面与功能体验升级。"}
            </div>

            {progress && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11.5px]">
                  <span style={{ color: "var(--fg-secondary)" }}>
                    {progress.error || progress.stage}
                  </span>
                  <span className="font-mono tabular" style={{ color: "var(--brand)" }}>
                    {Math.round(progress.pct)}%
                  </span>
                </div>
                <div
                  className="h-2 rounded-full overflow-hidden"
                  style={{ background: "var(--input-bg)" }}
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-200"
                    style={{
                      width: `${Math.min(100, Math.max(2, progress.pct))}%`,
                      background: progress.error ? "#f43f5e" : "var(--brand)",
                    }}
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-[12px]">
              <span style={{ color: "var(--fg-secondary)" }}>
                使用国内镜像加速下载（失败自动切源）
              </span>
              <TogglePill checked={useMirror} onChange={onToggleMirror} />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
              <button
                disabled={updating}
                onClick={() => api.openExternalUrl(info.html_url).catch(() => {})}
                className="lg-surface h-9 px-3.5 rounded-full text-[12px] font-medium flex items-center gap-1 pressable disabled:opacity-45"
              >
                GitHub 页面 <ExternalLink size={12} />
              </button>
              <button
                disabled={updating}
                onClick={handleInPlaceUpgrade}
                className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable disabled:opacity-60"
              >
                {updating ? (
                  <Loader2 size={13.5} className="animate-spin" />
                ) : (
                  <Download size={13.5} />
                )}
                <span>{updating ? "正在下载并无感升级…" : "应用内一键升级"}</span>
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
