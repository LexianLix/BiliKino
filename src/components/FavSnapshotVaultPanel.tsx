import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArchiveRestore,
  Copy,
  Download,
  ExternalLink,
  FolderHeart,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { api, type FavSnapshotItem, type VideoCard } from "../lib/api";
import { formatDuration } from "../lib/format";

interface FavSnapshotVaultPanelProps {
  refreshToken?: number;
  onPlayVideo: (video: VideoCard) => void;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
}

export function FavSnapshotVaultPanel({
  refreshToken = 0,
  onPlayVideo,
  onOpenUpSpace,
}: FavSnapshotVaultPanelProps) {
  const [items, setItems] = useState<FavSnapshotItem[]>([]);
  const [vaultTotals, setVaultTotals] = useState({ total: 0, invalid: 0 });
  const [keyword, setKeyword] = useState("");
  const [invalidOnly, setInvalidOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [rescuingBvid, setRescuingBvid] = useState<string | null>(null);
  const loadReqIdRef = useRef(0);

  const load = useCallback(async () => {
    const reqId = ++loadReqIdRef.current;
    setLoading(true);
    try {
      const [all, list] = await Promise.all([
        api.getFavSnapshots(null, false),
        keyword.trim() || invalidOnly
          ? api.getFavSnapshots(keyword, invalidOnly)
          : Promise.resolve(null),
      ]);
      if (reqId !== loadReqIdRef.current) return;
      setVaultTotals({
        total: all.length,
        invalid: all.filter((x) => x.invalid).length,
      });
      setItems(list ?? all);
    } catch (e) {
      if (reqId === loadReqIdRef.current) {
        toast.error(String(e));
      }
    } finally {
      if (reqId === loadReqIdRef.current) {
        setLoading(false);
      }
    }
  }, [keyword, invalidOnly]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void load();
    }, 90);
    return () => window.clearTimeout(id);
  }, [load, refreshToken]);

  const handleSyncAll = async () => {
    if (syncing) return;
    setSyncing(true);
    const tid = toast.loading("正在全量扫描所有收藏夹并建立本地防失效快照…");
    try {
      const res = await api.syncAllFavSnapshots();
      toast.success(
        `快照备份完成：扫描 ${res.folders_scanned} 个收藏夹，守护 ${res.total_snapshots} 条视频（发现 ${res.invalid_detected} 条已失效）`,
        { id: tid },
      );
      await load();
    } catch (e) {
      toast.error(String(e), { id: tid });
    } finally {
      setSyncing(false);
    }
  };

  const handleExport = async (format: "csv" | "json") => {
    try {
      const path = await api.exportFavSnapshots(format);
      toast.success(`已导出收藏夹快照（${format.toUpperCase()}）`, {
        description: path,
        action: {
          label: "打开位置",
          onClick: () => api.revealInExplorer(path).catch(() => {}),
        },
      });
    } catch (e) {
      toast.error(String(e));
    }
  };

  const handleRescue = async (item: FavSnapshotItem) => {
    setRescuingBvid(item.bvid);
    try {
      const meta = await api.recoverInvalidVideoMeta(item.bvid, item.aid);
      if (meta && meta.title && meta.title !== "已失效视频") {
        toast.success(`已还原元数据：${meta.title}`);
        await load();
      } else {
        toast.info("公开存档暂未查到原信息，可直接点「搜补档」检索全网");
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setRescuingBvid(null);
    }
  };

  const handleSearchBackup = (item: FavSnapshotItem) => {
    const q =
      item.title && item.title !== "已失效视频"
        ? `${item.title} ${item.owner_name}`.trim()
        : item.bvid;
    const url = `https://www.bing.com/search?q=${encodeURIComponent(`${q} bilibili 补档`)}`;
    api.openExternalUrl(url).catch(() => {});
  };

  const invalidCount = vaultTotals.invalid;

  return (
    <div className="space-y-5">
      {/* Top Hero Banner Card */}
      <div className="lg-surface rounded-[24px] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-[15px] font-bold">
            <ShieldCheck size={17} style={{ color: "var(--brand)" }} />
            <span>收藏夹防失效保险箱 · 跨夹秒搜</span>
          </div>
          <p className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
            每次打开收藏夹都会静默备份标题、封面、UP 主与简介到本地；哪怕视频日后变灰失效，依然能看清原貌并一键搜补档。
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={syncing}
            onClick={handleSyncAll}
            className="lg-accent-btn h-8.5 px-3.5 rounded-full text-[12px] font-semibold flex items-center gap-1.5 pressable disabled:opacity-55"
          >
            {syncing ? (
              <Loader2 size={13} className="animate-spin" />
            ) : (
              <RefreshCw size={13} />
            )}
            <span>{syncing ? "正在全量备份…" : "一键备份全部收藏夹"}</span>
          </button>
          <button
            type="button"
            onClick={() => handleExport("csv")}
            className="lg-surface h-8.5 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 pressable"
            style={{ color: "var(--fg-secondary)" }}
          >
            <Download size={12.5} /> 导出 CSV
          </button>
          <button
            type="button"
            onClick={() => handleExport("json")}
            className="lg-surface h-8.5 px-3 rounded-full text-[12px] font-medium flex items-center gap-1 pressable"
            style={{ color: "var(--fg-secondary)" }}
          >
            <Download size={12.5} /> JSON
          </button>
        </div>
      </div>

      {/* Filter & Cross-Folder Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setInvalidOnly(false)}
            className={`h-8 px-3.5 rounded-full text-[12px] pressable ${
              !invalidOnly ? "lg-lens font-semibold" : "lg-surface"
            }`}
            style={{
              color: !invalidOnly
                ? "var(--lens-fg)"
                : "var(--fg-secondary)",
            }}
          >
            全部快照 ({vaultTotals.total})
          </button>
          <button
            type="button"
            onClick={() => setInvalidOnly(true)}
            className={`h-8 px-3.5 rounded-full text-[12px] pressable flex items-center gap-1 ${
              invalidOnly ? "lg-lens font-semibold" : "lg-surface"
            }`}
            style={{
              color: invalidOnly
                ? "var(--lens-fg)"
                : "var(--fg-secondary)",
            }}
          >
            <ArchiveRestore size={12.5} />
            <span>仅看已失效{invalidCount > 0 ? ` (${invalidCount})` : ""}</span>
          </button>
        </div>

        <div className="lg-capsule h-9 px-3.5 rounded-full flex items-center gap-2 w-72">
          <Search
            size={13.5}
            className="relative z-10 shrink-0"
            style={{ color: "var(--fg-muted)" }}
          />
          <input
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="跨所有收藏夹搜标题 / UP / BV号…"
            className="relative z-10 flex-1 bg-transparent outline-none text-[12px] min-w-0"
            style={{ color: "var(--fg)" }}
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword("")}
              className="relative z-10 opacity-65 hover:opacity-100 text-[12px]"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 rounded-[20px] animate-pulse"
              style={{ background: "var(--skeleton)" }}
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="lg-surface rounded-[24px] py-16 px-6 text-center space-y-2">
          <div
            className="w-11 h-11 mx-auto rounded-2xl flex items-center justify-center"
            style={{ background: "var(--brand-soft)", color: "var(--brand)" }}
          >
            <Sparkles size={20} />
          </div>
          <div className="text-[14px] font-semibold">
            {keyword.trim()
              ? `未找到匹配「${keyword.trim()}」的快照`
              : invalidOnly
                ? "暂未发现已失效视频"
                : "本地快照库为空"}
          </div>
          <p className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
            {keyword.trim()
              ? "请尝试更换关键词或清除筛选条件。"
              : "点击上方「一键备份全部收藏夹」，或日常打开收藏夹即可自动积累防失效本地快照。"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {items.map((it) => {
            const hasRestoredTitle = Boolean(
              it.title && it.title !== "已失效视频",
            );
            return (
              <div
                key={it.bvid}
                className="lg-surface rounded-[20px] p-3 flex gap-3 group transition-all hover:bg-[var(--surface-hover)]"
              >
                <div
                  onClick={() => {
                    if (!it.invalid) {
                      onPlayVideo({
                        bvid: it.bvid,
                        aid: it.aid,
                        cid: 0,
                        title: it.title,
                        cover: it.cover,
                        owner_name: it.owner_name,
                        owner_mid: it.owner_mid,
                        owner_face: "",
                        views: 0,
                        danmaku: 0,
                        duration: it.duration,
                        pubdate: it.captured_at,
                        badge: "",
                      });
                    }
                  }}
                  className={`relative w-32 aspect-[16/9] rounded-xl overflow-hidden shrink-0 ${
                    it.invalid ? "opacity-80" : "cursor-pointer"
                  }`}
                  style={{ background: "var(--skeleton)" }}
                >
                  {it.cover && (
                    <img
                      src={it.cover}
                      alt={it.title}
                      loading="lazy"
                      className={`w-full h-full object-cover ${
                        it.invalid ? "grayscale-[35%]" : ""
                      }`}
                    />
                  )}
                  <span
                    className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-[9.5px] font-semibold text-white backdrop-blur-md"
                    style={{
                      background: it.invalid
                        ? hasRestoredTitle
                          ? "rgba(16, 185, 129, 0.86)"
                          : "rgba(244, 63, 94, 0.86)"
                        : "rgba(16, 18, 22, 0.68)",
                    }}
                  >
                    {it.invalid
                      ? hasRestoredTitle
                        ? "快照保底"
                        : "已失效"
                      : "已守护"}
                  </span>
                  {it.duration > 0 && (
                    <span
                      className="absolute bottom-1 right-1 px-1 py-0.5 rounded text-[9.5px] text-white font-mono tabular"
                      style={{ background: "rgba(16, 18, 22, 0.72)" }}
                    >
                      {formatDuration(it.duration)}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
                  <div>
                    <div
                      onClick={() => {
                        if (!it.invalid) {
                          onPlayVideo({
                            bvid: it.bvid,
                            aid: it.aid,
                            cid: 0,
                            title: it.title,
                            cover: it.cover,
                            owner_name: it.owner_name,
                            owner_mid: it.owner_mid,
                            owner_face: "",
                            views: 0,
                            danmaku: 0,
                            duration: it.duration,
                            pubdate: it.captured_at,
                            badge: "",
                          });
                        }
                      }}
                      className={`text-[12.5px] font-semibold line-clamp-2 leading-snug ${
                        it.invalid
                          ? ""
                          : "cursor-pointer hover:text-[var(--brand)]"
                      }`}
                    >
                      {it.title}
                    </div>
                    <div
                      className="mt-1 flex items-center gap-1.5 text-[11px] flex-wrap"
                      style={{ color: "var(--fg-muted)" }}
                    >
                      {it.owner_name && (
                        <button
                          type="button"
                          onClick={() =>
                            it.owner_mid > 0 &&
                            onOpenUpSpace(it.owner_mid, it.owner_name)
                          }
                          className="truncate max-w-[110px] hover:text-[var(--brand)]"
                        >
                          {it.owner_name}
                        </button>
                      )}
                      {it.folder_title && (
                        <span className="inline-flex items-center gap-0.5 truncate max-w-[100px]">
                          <FolderHeart size={10} /> {it.folder_title}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-[10.5px]">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard
                          ?.writeText(it.bvid)
                          .then(() => toast.success(`已复制 ${it.bvid}`))
                          .catch(() => {});
                      }}
                      className="px-2 py-0.5 rounded-full flex items-center gap-1 hover:bg-[var(--surface-hover)]"
                      style={{
                        background: "var(--input-bg)",
                        color: "var(--fg-secondary)",
                      }}
                    >
                      <Copy size={10} /> {it.bvid}
                    </button>
                    {it.invalid && (
                      <>
                        {!hasRestoredTitle && (
                          <button
                            type="button"
                            disabled={rescuingBvid === it.bvid}
                            onClick={() => handleRescue(it)}
                            className="px-2 py-0.5 rounded-full flex items-center gap-1 font-medium pressable"
                            style={{
                              background: "var(--brand-soft)",
                              color: "var(--brand-ink)",
                            }}
                          >
                            {rescuingBvid === it.bvid ? (
                              <Loader2 size={10} className="animate-spin" />
                            ) : (
                              <ArchiveRestore size={10} />
                            )}
                            捞尸
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSearchBackup(it)}
                          className="px-2 py-0.5 rounded-full flex items-center gap-1 hover:bg-[var(--surface-hover)]"
                          style={{
                            background: "var(--input-bg)",
                            color: "var(--fg-secondary)",
                          }}
                        >
                          <ExternalLink size={10} /> 搜补档
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
