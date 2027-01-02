import React from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { AlertTriangle, Check, Copy, RotateCw, X } from "lucide-react";

interface State {
  hasError: boolean;
  errorMsg: string;
  errorStack: string;
  copied: boolean;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: "", errorStack: "", copied: false };
  }

  static getDerivedStateFromError(error: unknown): Partial<State> {
    const err = error instanceof Error ? error : new Error(String(error));
    return {
      hasError: true,
      errorMsg: err.message || "未知渲染异常",
      errorStack: err.stack || "",
      copied: false,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo) {
    console.error("[BiliKino ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const handleCopy = () => {
      const payload = `BiliKino Runtime Error\nMessage: ${this.state.errorMsg}\n\n${this.state.errorStack}`;
      navigator.clipboard
        ?.writeText(payload)
        .then(() => {
          this.setState({ copied: true });
          window.setTimeout(() => this.setState({ copied: false }), 2200);
        })
        .catch(() => {});
    };

    return (
      <div
        className="w-screen h-screen flex flex-col select-none"
        style={{
          background: "var(--bg-solid, #0e1014)",
          color: "var(--fg, #f4f6fa)",
        }}
      >
        <div
          data-tauri-drag-region
          className="h-11 px-4 flex items-center justify-between shrink-0"
        >
          <span
            data-tauri-drag-region
            className="text-[12px] font-semibold opacity-70"
          >
            BiliKino · 崩溃保护
          </span>
          <button
            type="button"
            onClick={() => getCurrentWindow().close().catch(() => window.close())}
            title="关闭窗口"
            className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-rose-500/80 hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 flex items-center justify-center p-6">
          <div
            className="lg-popover max-w-lg w-full rounded-[26px] p-6 space-y-4"
            style={{ border: "1px solid var(--divider, rgba(255,255,255,0.12))" }}
          >
            <div className="flex items-center gap-3">
              <div
                className="w-10 h-10 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  background: "rgba(245, 158, 11, 0.16)",
                  color: "#f59e0b",
                }}
              >
                <AlertTriangle size={20} />
              </div>
              <div>
                <h2 className="text-[16px] font-bold">视图遇到临时异常</h2>
                <p
                  className="text-[12px]"
                  style={{ color: "var(--fg-muted, #9aa4b2)" }}
                >
                  BiliKino 崩溃防护已拦截错误，本地偏好与收藏快照完全安全。
                </p>
              </div>
            </div>

            <pre
              className="text-[11.5px] font-mono p-3 rounded-2xl overflow-auto max-h-40 select-text whitespace-pre-wrap break-all"
              style={{
                background: "var(--input-bg, rgba(255,255,255,0.06))",
                color: "var(--fg-secondary, #cbd5e1)",
              }}
            >
              {this.state.errorMsg}
            </pre>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="lg-surface h-9 px-3.5 rounded-full text-[12.5px] font-medium flex items-center gap-1.5 pressable"
              >
                {this.state.copied ? <Check size={13.5} /> : <Copy size={13.5} />}
                <span>{this.state.copied ? "已复制日志" : "复制错误日志"}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  this.setState({
                    hasError: false,
                    errorMsg: "",
                    errorStack: "",
                    copied: false,
                  });
                  window.location.reload();
                }}
                className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable"
              >
                <RotateCw size={13.5} /> 立即恢复界面
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
