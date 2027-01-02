import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Clock,
  Flame,
  Film,
  Share2,
  Sparkles,
  UserRound,
  RotateCw,
  Tag,
  FastForward,
} from "lucide-react";
import { toast } from "sonner";
import {
  api,
  type SponsorStats,
  type WatchAnalyticsSummary,
} from "../lib/api";

interface WatchStatsViewProps {
  refreshToken?: number;
  onOpenUpSpace: (mid: number, fallbackName?: string) => void;
}

function formatHoursMin(mins: number): string {
  if (mins < 60) return `${mins} 分钟`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h} 小时 ${m} 分` : `${h} 小时`;
}

export function WatchStatsView({
  refreshToken = 0,
  onOpenUpSpace,
}: WatchStatsViewProps) {
  const [data, setData] = useState<WatchAnalyticsSummary | null>(null);
  const [sponsorStats, setSponsorStats] = useState<SponsorStats>({
    total_saved_seconds: 0,
    total_skipped_count: 0,
  });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    api
      .getSponsorStats()
      .then(setSponsorStats)
      .catch(() => {});
    api
      .getWatchAnalytics()
      .then(setData)
      .catch((e) => toast.error(`读取观影数据失败: ${String(e)}`))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshToken]);

  const peakHour = useMemo<number | null>(() => {
    if (!data || data.hourly_minutes.length === 0) return null;
    let bestH = -1;
    let bestV = 0;
    data.hourly_minutes.forEach((v, idx) => {
      if (v > bestV) {
        bestV = v;
        bestH = idx;
      }
    });
    return bestH >= 0 ? bestH : null;
  }, [data]);
  const peakHourLabel =
    peakHour !== null ? `${String(peakHour).padStart(2, "0")}:00` : "—";

  const maxHourly = useMemo(
    () => Math.max(1, ...(data?.hourly_minutes ?? [1])),
    [data],
  );
  const maxHeat = useMemo(
    () => Math.max(1, ...(data?.heatmap.map((h) => h.minutes) ?? [1])),
    [data],
  );

  const handleExportShareCard = async () => {
    if (!data || exporting) return;
    setExporting(true);
    try {
      const w = 1080;
      const h = 700;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas 不可用");

      // Apple Liquid Glass dark-aurora gradient backdrop
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#0b1220");
      bg.addColorStop(0.5, "#101b32");
      bg.addColorStop(1, "#0c1424");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const orb1 = ctx.createRadialGradient(200, 120, 10, 200, 120, 360);
      orb1.addColorStop(0, "rgba(0, 174, 236, 0.34)");
      orb1.addColorStop(1, "rgba(0, 174, 236, 0)");
      ctx.fillStyle = orb1;
      ctx.fillRect(0, 0, w, h);

      const orb2 = ctx.createRadialGradient(880, 560, 10, 880, 560, 380);
      orb2.addColorStop(0, "rgba(251, 114, 153, 0.28)");
      orb2.addColorStop(1, "rgba(251, 114, 153, 0)");
      ctx.fillStyle = orb2;
      ctx.fillRect(0, 0, w, h);

      const roundRect = (x: number, y: number, rw: number, rh: number, r: number) => {
        ctx.beginPath();
        ctx.roundRect(x, y, rw, rh, r);
      };

      // Outer glass frame
      roundRect(42, 42, w - 84, h - 84, 32);
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = "#00aeec";
      ctx.font = "700 18px 'Microsoft YaHei UI', sans-serif";
      ctx.fillText("BILIKINO · 观影时光舱", 82, 104);

      ctx.fillStyle = "#f4f7fc";
      ctx.font = "800 36px 'Microsoft YaHei UI', sans-serif";
      ctx.fillText("我的 B 站私人放映报告", 82, 152);

      // 4 Stat Cards
      const stats = [
        { label: "累计观影", val: formatHoursMin(data.total_minutes) },
        { label: "本周观看", val: formatHoursMin(data.week_minutes) },
        { label: "累计片数", val: `${data.total_videos} 部` },
        { label: "连续打卡", val: `${data.streak_days} 天` },
      ];
      stats.forEach((st, i) => {
        const cx = 82 + i * 234;
        roundRect(cx, 190, 214, 114, 22);
        ctx.fillStyle = "rgba(255, 255, 255, 0.08)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
        ctx.stroke();

        ctx.fillStyle = "rgba(235, 240, 250, 0.65)";
        ctx.font = "500 16px 'Microsoft YaHei UI', sans-serif";
        ctx.fillText(st.label, cx + 22, 228);

        ctx.fillStyle = "#ffffff";
        ctx.font = "700 24px 'Microsoft YaHei UI', sans-serif";
        ctx.fillText(st.val, cx + 22, 274, 174);
      });

      // Top UPs box
      roundRect(82, 330, 444, 274, 24);
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.stroke();
      ctx.fillStyle = "#f4f7fc";
      ctx.font = "700 20px 'Microsoft YaHei UI', sans-serif";
      ctx.fillText("最常追更 UP 主", 108, 372);
      data.top_ups.slice(0, 5).forEach((up, idx) => {
        const y = 416 + idx * 36;
        ctx.fillStyle = idx === 0 ? "#00aeec" : "rgba(255,255,255,0.5)";
        ctx.font = "700 16px Consolas, monospace";
        ctx.fillText(`#${idx + 1}`, 108, y);
        ctx.fillStyle = "#ffffff";
        ctx.font = "600 15px 'Microsoft YaHei UI', sans-serif";
        const displayName = up.name.length > 11 ? `${up.name.slice(0, 11)}…` : up.name;
        ctx.fillText(displayName, 148, y, 180);
        ctx.save();
        ctx.textAlign = "right";
        ctx.fillStyle = "rgba(235,240,250,0.68)";
        ctx.font = "500 13.5px 'Microsoft YaHei UI', sans-serif";
        ctx.fillText(`${formatHoursMin(up.minutes)} · ${up.count}条`, 504, y, 160);
        ctx.restore();
      });

      // Right Heatmap Summary
      roundRect(552, 330, 444, 274, 24);
      ctx.fillStyle = "rgba(255, 255, 255, 0.06)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.stroke();
      ctx.fillStyle = "#f4f7fc";
      ctx.font = "700 20px 'Microsoft YaHei UI', sans-serif";
      ctx.fillText(`近 12 周观影热力 · 高峰 ${peakHourLabel}`, 578, 372, 396);

      const cell = 24;
      const gap = 6;
      data.heatmap.forEach((pt, idx) => {
        const col = Math.floor(idx / 7);
        const row = idx % 7;
        const x = 578 + col * (cell + gap);
        const y = 396 + row * (cell + gap);
        const ratio = pt.minutes / maxHeat;
        ctx.fillStyle =
          pt.minutes === 0
            ? "rgba(255,255,255,0.08)"
            : ratio > 0.65
              ? "#00aeec"
              : ratio > 0.3
                ? "rgba(0, 174, 236, 0.62)"
                : "rgba(0, 174, 236, 0.30)";
        roundRect(x, y, cell, cell, 6);
        ctx.fill();
      });

      const b64 = canvas.toDataURL("image/png");
      const savedPath = await api.saveMediaClipBytes(
        `BiliKino_时光舱报告_${Date.now()}.png`,
        b64,
        true,
      );
      toast.success("分享卡片已保存并复制到剪贴板，Ctrl+V 直接分享！", {
        action: {
          label: "定位文件",
          onClick: () => api.revealInExplorer(savedPath).catch(() => {}),
        },
      });
    } catch (e) {
      toast.error(`导出分享卡片失败: ${String(e)}`);
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-28 rounded-[22px] animate-pulse"
            style={{ background: "var(--skeleton)" }}
          />
        ))}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div className="space-y-5 pb-20">
      {/* Header Banner */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div
            className="w-10 h-10 rounded-[16px] flex items-center justify-center"
            style={{
              background: "var(--brand-soft)",
              color: "var(--brand)",
            }}
          >
            <Sparkles size={19} />
          </div>
          <div>
            <h2 className="text-[17px] font-bold">观影时光舱</h2>
            <p className="text-[12px]" style={{ color: "var(--fg-muted)" }}>
              本地隐私统计 · 零数据上传 · 随时导出液态玻璃报告长图
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            className="lg-surface h-9 px-3.5 rounded-full text-[12.5px] font-medium inline-flex items-center gap-1.5 pressable"
          >
            <RotateCw size={13.5} /> 刷新
          </button>
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportShareCard}
            className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold inline-flex items-center gap-1.5 pressable disabled:opacity-50"
          >
            <Share2 size={13.5} /> {exporting ? "绘制中…" : "导出分享长图"}
          </button>
        </div>
      </div>

      {/* Top 5 KPI Bento Cards (including SponsorBlock Time Saved!) */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3.5">
        {[
          {
            icon: Clock,
            label: "今日观影",
            value: formatHoursMin(data.today_minutes),
            sub: `本周累计 ${formatHoursMin(data.week_minutes)}`,
          },
          {
            icon: Activity,
            label: "近 30 天总时长",
            value: formatHoursMin(data.month_minutes),
            sub: `历史总计 ${formatHoursMin(data.total_minutes)}`,
          },
          {
            icon: Film,
            label: "已看视频数",
            value: `${data.total_videos} 部`,
            sub: `最活跃时段 ${peakHourLabel}`,
          },
          {
            icon: Flame,
            label: "连续打卡",
            value: `${data.streak_days} 天`,
            sub: data.streak_days >= 3 ? "沉浸观影状态极佳" : "今天看一部打卡吧",
          },
          {
            icon: FastForward,
            label: "空降省下时间",
            value:
              sponsorStats.total_saved_seconds >= 60
                ? formatHoursMin(Math.round(sponsorStats.total_saved_seconds / 60))
                : `${sponsorStats.total_saved_seconds} 秒`,
            sub: `SponsorBlock 已跳过 ${sponsorStats.total_skipped_count} 次恰饭`,
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="lg-surface p-4 rounded-[22px] space-y-2"
            >
              <div className="flex items-center justify-between">
                <span
                  className="text-[12px] font-medium"
                  style={{ color: "var(--fg-secondary)" }}
                >
                  {card.label}
                </span>
                <Icon size={15} style={{ color: "var(--brand)" }} />
              </div>
              <div className="text-[22px] font-bold tabular tracking-tight">
                {card.value}
              </div>
              <div className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
                {card.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Heatmap + 24h Viewing Clock */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="lg-surface p-5 rounded-[24px] space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold">近 12 周观影热力图</h3>
            <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
              悬停格子查看每日时长
            </span>
          </div>
          <div
            className="grid gap-1.5"
            style={{
              gridTemplateColumns: "repeat(12, minmax(0, 1fr))",
              gridTemplateRows: "repeat(7, 1fr)",
              gridAutoFlow: "column",
            }}
          >
            {data.heatmap.map((pt) => {
              const ratio = pt.minutes / maxHeat;
              const opacity =
                pt.minutes === 0
                  ? 1
                  : ratio > 0.68
                    ? 0.95
                    : ratio > 0.34
                      ? 0.58
                      : 0.28;
              return (
                <div
                  key={pt.date}
                  title={`${pt.date} · ${pt.minutes} 分钟 (${pt.count} 条)`}
                  className="aspect-square rounded-[6px] transition-transform hover:scale-125"
                  style={{
                    background:
                      pt.minutes === 0 ? "var(--input-bg)" : "var(--brand)",
                    opacity,
                  }}
                />
              );
            })}
          </div>
        </div>

        <div className="lg-surface p-5 rounded-[24px] flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-[14px] font-bold">24 小时活跃时钟</h3>
            <span className="text-[11px]" style={{ color: "var(--fg-muted)" }}>
              黄金时段：{peakHourLabel}
            </span>
          </div>
          <div className="h-[156px] flex items-end gap-1 pt-2">
            {data.hourly_minutes.map((m, hour) => {
              const pct = Math.max(m > 0 ? 10 : 4, Math.round((m / maxHourly) * 100));
              const isPeak = peakHour !== null && hour === peakHour;
              return (
                <div
                  key={hour}
                  title={`${String(hour).padStart(2, "0")}:00 - ${m} 分钟`}
                  className="flex-1 flex flex-col items-center gap-1 h-full justify-end group"
                >
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-[6px] transition-all"
                      style={{
                        height: `${pct}%`,
                        background:
                          m > 0 ? "var(--brand)" : "var(--input-bg)",
                        opacity: isPeak ? 1 : m > 0 ? 0.48 : 1,
                      }}
                    />
                  </div>
                  <span
                    className="h-3.5 leading-[14px] text-[9.5px] font-mono tabular select-none"
                    style={{ color: "var(--fg-muted)" }}
                  >
                    {hour % 4 === 0 ? hour : ""}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Top UPs + Top Tags */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="lg-surface p-5 rounded-[24px] space-y-3">
          <div className="flex items-center gap-2">
            <UserRound size={15} style={{ color: "var(--brand)" }} />
            <h3 className="text-[14px] font-bold">最常追更 UP 主 TOP 8</h3>
          </div>
          {data.top_ups.length === 0 ? (
            <p className="text-[12.5px] py-4" style={{ color: "var(--fg-muted)" }}>
              多看几个视频后，这里会自动浮现你的真爱 UP 主榜单。
            </p>
          ) : (
            <div className="space-y-2">
              {data.top_ups.map((up, idx) => (
                <button
                  key={`${up.name}-${idx}`}
                  type="button"
                  onClick={() => up.mid > 0 && onOpenUpSpace(up.mid, up.name)}
                  className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-[14px] hover:bg-[var(--surface-hover)] text-left pressable"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-5 text-[11.5px] font-mono font-bold text-center"
                      style={{
                        color: idx < 3 ? "var(--brand)" : "var(--fg-muted)",
                      }}
                    >
                      #{idx + 1}
                    </span>
                    <span className="text-[13px] font-medium truncate">
                      {up.name}
                    </span>
                  </div>
                  <span
                    className="text-[11.5px] font-mono shrink-0"
                    style={{ color: "var(--fg-secondary)" }}
                  >
                    {formatHoursMin(up.minutes)} · {up.count}条
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg-surface p-5 rounded-[24px] space-y-3">
          <div className="flex items-center gap-2">
            <Tag size={15} style={{ color: "var(--brand)" }} />
            <h3 className="text-[14px] font-bold">偏好分区与高频标签</h3>
          </div>
          {data.top_tags.length === 0 ? (
            <p className="text-[12.5px] py-4" style={{ color: "var(--fg-muted)" }}>
              观看视频后自动记录标签分布。
            </p>
          ) : (
            <div className="space-y-2.5">
              {data.top_tags.map((tg) => {
                const maxM = Math.max(1, data.top_tags[0]?.minutes ?? 1);
                const pct = Math.max(12, Math.round((tg.minutes / maxM) * 100));
                return (
                  <div key={tg.tag} className="space-y-1">
                    <div className="flex items-center justify-between text-[12.5px]">
                      <span className="font-medium">#{tg.tag}</span>
                      <span
                        className="text-[11px] font-mono"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {formatHoursMin(tg.minutes)} · {tg.count}条
                      </span>
                    </div>
                    <div
                      className="h-2 rounded-full overflow-hidden"
                      style={{ background: "var(--input-bg)" }}
                    >
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: "var(--brand)",
                          opacity: 0.85,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
