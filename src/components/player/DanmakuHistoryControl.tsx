import { memo, useEffect, useState } from "react";
import {
  Calendar,
  ChevronDown,
  ChevronRight,
  History,
  Loader2,
  RotateCcw,
} from "lucide-react";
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
  const [expanded, setExpanded] = useState(Boolean(activeDate));
  const [month, setMonth] = useState(currentYearMonth);
  const [dates, setDates] = useState<string[]>([]);
  const [loadingDates, setLoadingDates] = useState(false);
  const [loadingDay, setLoadingDay] = useState<string | null>(null);

  useEffect(() => {
    if (!expanded || !cid || !month) return;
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
  }, [expanded, cid, month]);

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
    <div className="space-y-2 pt-2 border-t border-white/12">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex-1 flex items-center justify-between text-white/85 hover:text-white font-medium text-[11.5px] py-0.5"
        >
          <span className="inline-flex items-center gap-1.5">
            <History size={12.5} style={{ color: "#7cdbff" }} />
            <span>
              历史弹幕时光机{activeDate ? ` (${activeDate})` : ""}
            </span>
          </span>
          {expanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        </button>
        {activeDate && (
          <button
            type="button"
            onClick={onRestoreLive}
            className="px-2 py-0.5 rounded-full text-[10.5px] inline-flex items-center gap-1 bg-white/18 hover:bg-white/28 text-white pressable shrink-0"
          >
            <RotateCcw size={10} /> 回实时
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Calendar size={12} className="text-white/65 shrink-0" />
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              style={{ colorScheme: "dark" }}
              className="flex-1 h-7 px-2 rounded-lg text-[11px] bg-white/12 text-white outline-none"
            />
          </div>

          {loadingDates ? (
            <div className="flex items-center gap-1.5 text-[10.5px] text-white/65 py-1">
              <Loader2 size={11} className="animate-spin" /> 检索可穿越日期…
            </div>
          ) : dates.length === 0 ? (
            <div className="text-[10.5px] text-white/55">
              该月暂无历史弹幕索引（需登录后可查）
            </div>
          ) : (
            <div className="flex flex-wrap gap-1 max-h-[72px] overflow-y-auto kino-scroll pr-0.5">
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
                        ? "rgba(0, 174, 236, 0.45)"
                        : "rgba(255, 255, 255, 0.12)",
                      color: isCur ? "#ffffff" : "rgba(255, 255, 255, 0.86)",
                    }}
                  >
                    {loadingDay === d ? "…" : d.slice(5)}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
});
