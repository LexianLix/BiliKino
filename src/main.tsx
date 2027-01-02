import React, { lazy, Suspense } from "react";
import ReactDOM from "react-dom/client";
import "./styles/liquid-glass.css";
import App from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";

const PopoutStage = lazy(() =>
  import("./components/PopoutStage").then((m) => ({ default: m.PopoutStage })),
);

const params = new URLSearchParams(window.location.search);
const popoutKind = params.get("popout");
const popoutTarget = params.get("target") || "";
const popoutTitle = params.get("title") || "";
const popoutTime = Number(params.get("t") || "0") || 0;
const popoutCid = Number(params.get("cid") || "0") || 0;

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <AppErrorBoundary>
      {popoutKind === "video" || popoutKind === "live" ? (
        <Suspense fallback={<div className="w-screen h-screen bg-black" />}>
          <PopoutStage
            kind={popoutKind}
            target={popoutTarget}
            title={popoutTitle}
            initialTime={popoutTime}
            cid={popoutCid}
          />
        </Suspense>
      ) : (
        <App />
      )}
    </AppErrorBoundary>
  </React.StrictMode>,
);
