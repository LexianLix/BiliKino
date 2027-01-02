import React from "react";
import { AlertTriangle, Copy, RotateCw } from "lucide-react";

interface State {
  hasError: boolean;
  errorMsg: string;
  errorStack: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMsg: "", errorStack: "" };
  }

  static getDerivedStateFromError(error: unknown): State {
    const err = error instanceof Error ? error : new Error(String(error));
    return {
      hasError: true,
      errorMsg: err.message || "未知渲染异常",
      errorStack: err.stack || "",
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
      navigator.clipboard?.writeText(payload).catch(() => {});
    };

    return (
      <div
        className="w-screen h-screen flex items-center justify-center p-6 select-none"
        style={{
          background: "var(--bg, #0d1016)",
          color: "var(--fg, #f4f6fa)",
        }}
      >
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
              <Copy size={13.5} /> 复制错误日志
            </button>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMsg: "", errorStack: "" });
                window.location.reload();
              }}
              className="lg-accent-btn h-9 px-4 rounded-full text-[12.5px] font-semibold flex items-center gap-1.5 pressable"
            >
              <RotateCw size={13.5} /> 立即恢复界面
            </button>
          </div>
        </div>
      </div>
    );
  }
}
