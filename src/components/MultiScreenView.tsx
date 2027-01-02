import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  X,
  Plus,
  Volume2,
  VolumeX,
  Maximize2,
  RotateCw,
  Radio,
  Columns2,
  LayoutGrid,
  MousePointerClick,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import { api, type LiveRoom } from "../lib/api";

interface MultiScreenViewProps {
  open: boolean;
  initialRooms: LiveRoom[];
  suggestedRooms: LiveRoom[];
  volume?: number;
  onExpandRoom: (room: LiveRoom) => void;
  onClose: () => void;
}

function LiveTilePlayer({
  room,
  muted,
  volume,
  qn,
  onHoverFocus,
  onToggleMute,
  onExpand,
  onRemove,
}: {
  room: LiveRoom;
  muted: boolean;
  volume: number;
  qn: number;
  onHoverFocus: () => void;
  onToggleMute: () => void;
  onExpand: () => void;
  onRemove: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<{ destroy: () => void } | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setErr(null);
    (async () => {
      try {
        const info = await api.getLivePlayInfo(room.room_id, qn);
        if (!alive) return;
        const el = videoRef.current;
        if (!el) return;
        el.volume = Math.max(0, Math.min(1, volume));
        hlsRef.current?.destroy();
        const { default: Hls } = await import("hls.js");
        if (!alive) return;
        if (info.stream_url.includes("/hls?") && Hls.isSupported()) {
          const hls = new Hls({ lowLatencyMode: true, maxBufferLength: 10 });
          hls.loadSource(info.stream_url);
          hls.attachMedia(el);
          hls.on(Hls.Events.MANIFEST_PARSED, () => {
            if (alive) setLoading(false);
            el.play().catch(() => {});
          });
          hls.on(Hls.Events.ERROR, (_e, data) => {
            if (data.fatal && alive) setErr("直播流连接中断");
          });
          hlsRef.current = hls;
        } else {
          el.src = info.stream_url;
          el.onerror = () => {
            if (alive) {
              setErr("当前直播流格式暂不支持分屏解码");
              setLoading(false);
            }
          };
          el.play()
            .then(() => {
              if (alive) setLoading(false);
            })
            .catch(() => {
              if (alive) {
                setErr("分屏流无法播放，请重试");
                setLoading(false);
              }
            });
        }
      } catch (e) {
        if (alive) {
          setErr(String(e));
          setLoading(false);
        }
      }
    })();
    return () => {
      alive = false;
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.room_id, reloadKey, qn]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = muted;
      videoRef.current.volume = Math.max(0, Math.min(1, volume));
    }
  }, [muted, volume]);

  return (
    <div
      onMouseEnter={onHoverFocus}
      className={`relative rounded-[18px] overflow-hidden bg-black group transition-all ${
        !muted ? "ring-2 ring-[#6ad4ff]/80 shadow-2xl" : "ring-1 ring-white/15"
      }`}
    >
      <video
        ref={videoRef}
        muted={muted}
        playsInline
        autoPlay
        className="w-full h-full object-contain bg-black"
      />

      {loading && !err && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/40 text-white/80 text-[12px] gap-2">
          <Loader2 size={15} className="animate-spin" />
          <span>连接 {room.uname}…</span>
        </div>
      )}

      {err && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/70 text-white/80 text-[12px] gap-2 p-4 text-center">
          <span>{err}</span>
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            className="px-3 py-1 rounded-full bg-white/18 hover:bg-white/28 text-white pressable"
          >
            重连
          </button>
        </div>
      )}

      {/* Top Glass HUD */}
      <div className="absolute inset-x-2.5 top-2.5 flex items-center justify-between gap-2 opacity-90 group-hover:opacity-100 transition-opacity">
        <div className="lg-cinema h-8 px-2.5 rounded-full flex items-center gap-2 min-w-0 max-w-[70%]">
          {room.face && (
            <img
              src={room.face}
              alt=""
              className="w-5 h-5 rounded-full object-cover shrink-0"
            />
          )}
          <span className="text-[12px] font-semibold truncate">{room.uname}</span>
          {!muted && (
            <span className="w-2 h-2 rounded-full bg-[#6ad4ff] animate-pulse shrink-0" />
          )}
        </div>

        <div className="lg-cinema h-8 px-1 rounded-full flex items-center gap-0.5 shrink-0">
          <button
            onClick={onToggleMute}
            title={muted ? "开启声音" : "静音"}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/18 pressable"
          >
            {muted ? <VolumeX size={13.5} /> : <Volume2 size={13.5} style={{ color: "#6ad4ff" }} />}
          </button>
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            title="刷新流"
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/18 pressable"
          >
            <RotateCw size={13} />
          </button>
          <button
            onClick={onExpand}
            title="切入单屏直播间（带弹幕聊天）"
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-white/18 pressable"
          >
            <Maximize2 size={13} />
          </button>
          <button
            onClick={onRemove}
            title="移出分屏"
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-rose-500/70 pressable"
          >
            <X size={13.5} />
          </button>
        </div>
      </div>
    </div>
  );
}

export function MultiScreenView({
  open,
  initialRooms,
  suggestedRooms,
  volume = 0.85,
  onExpandRoom,
  onClose,
}: MultiScreenViewProps) {
  const [rooms, setRooms] = useState<LiveRoom[]>(initialRooms);
  const [activeAudioRoomId, setActiveAudioRoomId] = useState<number>(
    initialRooms[0]?.room_id || 0,
  );
  const [hoverAudio, setHoverAudio] = useState(true);
  const [tileQn, setTileQn] = useState<number>(400); // Default 400 (蓝光/省带宽) for smooth multi-stream
  const [roomInput, setRoomInput] = useState("");
  const [adding, setAdding] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      const seed = initialRooms.slice(0, 4);
      setRooms((prev) => (prev.length > 0 ? prev : seed));
      if (seed[0]) {
        setActiveAudioRoomId((cur) => (cur ? cur : seed[0].room_id));
      }
    }
    wasOpenRef.current = open;
  }, [open, initialRooms]);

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

  const addRoomObj = (r: LiveRoom) => {
    if (rooms.some((x) => x.room_id === r.room_id)) {
      toast.info(`${r.uname} 已在分屏中`);
      return;
    }
    if (rooms.length >= 4) {
      toast.info("最多支持 4 屏同看，请先移出一个直播间");
      return;
    }
    setRooms((prev) => [...prev, r]);
    if (rooms.length === 0) setActiveAudioRoomId(r.room_id);
  };

  const handleAddByInput = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = roomInput.trim();
    if (!raw || adding) return;
    setAdding(true);
    try {
      const m = raw.match(/(\d{2,})/);
      const rid = m ? Number(m[1]) : 0;
      if (!rid) {
        toast.error("请输入直播间号或 live.bilibili.com 链接");
        return;
      }
      const detail = await api.getLiveRoomDetail(rid);
      addRoomObj({
        room_id: detail.room_id,
        uid: detail.uid,
        uname: detail.title || `直播间 #${detail.room_id}`,
        face: "",
        title: detail.title,
        cover: "",
        area_name: detail.area_name,
        online: detail.online,
        is_following: false,
      });
      setRoomInput("");
    } catch (err) {
      toast.error(String(err));
    } finally {
      setAdding(false);
    }
  };

  const availableSuggestions = suggestedRooms.filter(
    (s) => !rooms.some((r) => r.room_id === s.room_id),
  );

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          data-bilikino-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 bg-[#0b0d13]/95 backdrop-blur-xl text-white flex flex-col p-4 gap-3 select-none"
        >
          {/* Top Multi-Screen Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="lg-cinema h-9.5 px-3.5 rounded-full flex items-center gap-2 text-[13px] font-semibold">
                {rooms.length <= 2 ? <Columns2 size={15} /> : <LayoutGrid size={15} />}
                <span>多屏同看 ({rooms.length}/4)</span>
              </div>

              <button
                onClick={() => setHoverAudio((v) => !v)}
                className="lg-cinema h-9.5 px-3.5 rounded-full flex items-center gap-1.5 text-[12px] pressable"
                style={{ color: hoverAudio ? "#6ad4ff" : "rgba(255,255,255,0.7)" }}
              >
                <MousePointerClick size={14} />
                <span>鼠标悬停自动切音：{hoverAudio ? "开" : "关"}</span>
              </button>

              <div className="lg-cinema h-9.5 p-1 rounded-full flex items-center gap-0.5 text-[11.5px]">
                {(
                  [
                    [10000, "原画"],
                    [400, "蓝光"],
                    [150, "高清省流"],
                  ] as const
                ).map(([q, label]) => (
                  <button
                    key={q}
                    onClick={() => setTileQn(q)}
                    className="h-7.5 px-2.5 rounded-full pressable"
                    style={{
                      background:
                        tileQn === q ? "rgba(0, 174, 236, 0.34)" : "transparent",
                      color: tileQn === q ? "#7cdbff" : "rgba(255,255,255,0.72)",
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <form onSubmit={handleAddByInput} className="lg-cinema h-9.5 px-3 rounded-full flex items-center gap-2">
                <input
                  value={roomInput}
                  onChange={(e) => setRoomInput(e.target.value)}
                  placeholder="粘贴直播间号或链接添加…"
                  className="bg-transparent outline-none text-[12px] w-44 text-white placeholder:text-white/40"
                />
                <button
                  type="submit"
                  disabled={adding || !roomInput.trim()}
                  className="w-6 h-6 rounded-full bg-white/16 hover:bg-white/28 flex items-center justify-center pressable disabled:opacity-40"
                >
                  <Plus size={13} />
                </button>
              </form>
            </div>

            <button
              onClick={onClose}
              className="lg-cinema h-9.5 px-4 rounded-full flex items-center gap-1.5 text-[12.5px] font-medium pressable"
            >
              <X size={15} /> 退出多屏
            </button>
          </div>

          {/* Quick Add Row from Currently Live Streamers */}
          {rooms.length < 4 && availableSuggestions.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar py-0.5">
              <span className="text-[11.5px] text-white/55 shrink-0 flex items-center gap-1">
                <Radio size={12} style={{ color: "#fb7299" }} /> 快速添加：
              </span>
              {availableSuggestions.slice(0, 10).map((s) => (
                <button
                  key={s.room_id}
                  onClick={() => addRoomObj(s)}
                  className="lg-cinema h-8 pl-1.5 pr-3 rounded-full flex items-center gap-1.5 text-[11.5px] shrink-0 pressable hover:bg-white/15"
                >
                  {s.face && (
                    <img
                      src={s.face}
                      alt=""
                      className="w-5 h-5 rounded-full object-cover"
                    />
                  )}
                  <span className="max-w-[96px] truncate">{s.uname}</span>
                  <Plus size={11.5} className="opacity-70" />
                </button>
              ))}
            </div>
          )}

          {/* Split Screen Grid */}
          {rooms.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center text-white/60 gap-2">
              <LayoutGrid size={36} className="opacity-40" />
              <div className="text-[14px]">点击上方开播主播或输入房间号，开启 2–4 屏同看</div>
            </div>
          ) : (
            <div
              className={`flex-1 min-h-0 grid gap-3 ${
                rooms.length === 1
                  ? "grid-cols-1"
                  : rooms.length === 2
                    ? "grid-cols-1 md:grid-cols-2"
                    : "grid-cols-1 md:grid-cols-2 grid-rows-2"
              }`}
            >
              {rooms.map((r) => (
                <LiveTilePlayer
                  key={r.room_id}
                  room={r}
                  muted={activeAudioRoomId !== r.room_id}
                  volume={volume}
                  qn={tileQn}
                  onHoverFocus={() => {
                    if (hoverAudio) setActiveAudioRoomId(r.room_id);
                  }}
                  onToggleMute={() =>
                    setActiveAudioRoomId((cur) =>
                      cur === r.room_id ? 0 : r.room_id,
                    )
                  }
                  onExpand={() => {
                    onClose();
                    onExpandRoom(r);
                  }}
                  onRemove={() =>
                    setRooms((prev) =>
                      prev.filter((x) => x.room_id !== r.room_id),
                    )
                  }
                />
              ))}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
