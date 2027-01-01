// The Workbench's in-app TONE3000 entry: opens the embedded view over the page, says when it is
// open, reports the rectangle the view should cover and closes it. The view itself is main's
// restricted WebContentsView; this panel is the page's entry point and view state only.

import { useEffect, useRef } from "react";

import type { ToneViewReply, ToneViewRequest } from "../../../../shared/ipc/contracts";
import type { ToneViewBounds, ToneViewState } from "../../../../shared/types/floorLookLive";

type ToneViewRequestFn = (request: ToneViewRequest) => Promise<ToneViewReply>;

/** The page's default request: the narrow preload tone-view method. */
function defaultRequest(request: ToneViewRequest): Promise<ToneViewReply> {
  const api = typeof window === "undefined" ? undefined : (window.hxApi ?? window.hxWebview);
  if (!api) return Promise.resolve({ ok: false, state: { open: false, bounds: null } });
  return api.toneView(request);
}

export interface ToneViewPanelProps {
  /** The embedded view state the main process last sent. */
  state?: ToneViewState | null;
  request?: ToneViewRequestFn;
}

/** The embedded TONE3000 site the entry opens. */
export const TONE_VIEW_SITE = "https://www.tone3000.com/";

/** The bounds of a page element as the main view expects them: whole pixels. */
export function toneViewElementBounds(box: {
  left: number;
  top: number;
  width: number;
  height: number;
}): ToneViewBounds {
  return {
    x: Math.round(box.left),
    y: Math.round(box.top),
    width: Math.round(box.width),
    height: Math.round(box.height),
  };
}

/** Renders the in-app TONE3000 entry point and the open/closed view state. */
export default function ToneViewPanel({ state, request = defaultRequest }: ToneViewPanelProps) {
  const slot = useRef<HTMLDivElement | null>(null);
  const open = state?.open === true;
  const report = (): void => {
    const box = slot.current?.getBoundingClientRect();
    if (box) void request({ what: "bounds", bounds: toneViewElementBounds(box) });
  };
  useEffect(() => {
    if (!open) return undefined;
    report();
    window.addEventListener("resize", report);
    return () => window.removeEventListener("resize", report);
  }, [open]);
  const toggle = (): void => {
    if (open) {
      void request({ what: "close" });
      return;
    }
    void request({ what: "open", url: TONE_VIEW_SITE }).then(() => report());
  };
  return (
    <section className="tone-view-panel" aria-label="TONE3000 in this app">
      <div className="tone-view-slot" ref={slot} />
      <h3>TONE3000 in this app</h3>
      <p>
        {open
          ? "TONE3000 is open over the Workbench."
          : "Browse TONE3000 over the Workbench; a picked tone goes to your NAM library."}
      </p>
      <button className="btn pri" onClick={toggle}>
        {open ? "Close TONE3000" : "Open TONE3000 in this app"}
      </button>
    </section>
  );
}
