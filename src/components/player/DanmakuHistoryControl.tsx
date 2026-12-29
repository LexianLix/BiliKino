import { memo, useEffect, useState } from "react";
import { Calendar, History, Loader2, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { api, type DanmakuItem } from "../../lib/api";

interface DanmakuHistoryControlProps {
  cid: number;
  activeDate: string | null;
  onLoadedHistory: (items: DanmakuItem[], date: string) => void;
  onRestoreLive: () => void;
}

function currentYearMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export const DanmakuHistoryControl = memo(function DanmakuHistoryControl({
  cid,
  activeDate,
  onLoadedHistory,
  onRestoreLive,
}: DanmakuHistoryControlProps) {
  const [month, setMonth] = useState(currentYearMonth);
  const [dates, setDates] = useState<string[]>([]);
  const [loadingDates, setLoadingDates] = useState(false);
  const [loadingDay, setLoadingDay] = useState<string | null>(null);

  useEffect(() => {
    if (!cid || !month) return;
    let alive = true;
    setLoadingDates(true);
    api
      .getDanmakuHistoryDates(cid, month)
      .then((list) => {
        if (alive) setDates(list);
      })
      .catch(() => {
        if (alive) setDates([]);
      })
      .finally(() => {
        if (alive) setLoadingDates(false);
      });
    return () => {
      alive = false;
    };
  }, [cid, month]);

  const loadDate = async (day: string) => {
    setLoadingDay(day);
    try {
      const items = await api.getDanmakuHistory(cid, day);
      if (items.length === 0) {
        toast.info(`${day} 当日暂无历史弹幕存档`);
      } else {
        onLoadedHistory(items, day);
        toast.success(`时光机已切换至 ${day} 历史弹幕（共 ${items.length} 条）`);
      }
    } catch (e) {
      toast.error(String(e));
    } finally {
      setLoadingDay(null);
    }
  };

  return (
    <div className="space-y-2 pt-2 border-t border-white/10">
      <div className="flex items-center justify-between gap-2">
        <span className="text-white/80 font-medium inline-flex items-center gap-1.5 text-[11.5px]">
          <History size={12.5} style={{ color: "#7cdbff" }} />
          历史弹幕时光机
        </span>
        {activeDate && (
          <button
            type="button"
            onClick={onRestoreLive}
            className="px-2 py-0.5 rounded-full text-[10.5px] inline-flex items-center gap-1 bg-white/15 hover:bg-white/25 text-white pressable"
          >
            <RotateCcw size={10} /> 回实时
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <Calendar size={12} className="text-white/60 shrink-0" />
        <input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="flex-1 h-7 px-2 rounded-lg text-[11px] bg-white/10 text-white outline-none"
        />
      </div>

      {loadingDates ? (
        <div className="flex items-center gap-1.5 text-[10.5px] text-white/60 py-1">
          <Loader2 size={11} className="animate-spin" /> 检索可穿越日期…
        </div>
      ) : dates.length === 0 ? (
        <div className="text-[10.5px] text-white/50">
          该月暂无历史弹幕索引（需登录后可查）
        </div>
      ) : (
        <div className="flex flex-wrap gap-1 max-h-[76px] overflow-y-auto pr-0.5">
          {dates.slice(-18).map((d) => {
            const isCur = activeDate === d;
            return (
              <button
                key={d}
                type="button"
                disabled={loadingDay === d}
                onClick={() => loadDate(d)}
                className="px-2 py-0.5 rounded-md text-[10.5px] font-mono pressable"
                style={{
                  background: isCur
                    ? "rgba(0, 174, 236, 0.42)"
                    : "rgba(255, 255, 255, 0.11)",
                  color: isCur ? "#ffffff" : "rgba(255, 255, 255, 0.82)",
                }}
              >
                {loadingDay === d ? "…" : d.slice(5)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
});
