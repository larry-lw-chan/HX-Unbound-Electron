// Electron's WebContentsView behind the embedded TONE3000 view: the one place that touches Electron.
// The view is created with the service's restricted webPreferences (own partition, no preload, no
// Node, sandboxed), attached to the Workbench window's content view, and guarded on navigation
// and window-open by the service's allowlist.

import type { BrowserWindow, WebContentsView as ElectronView, WebPreferences } from "electron";

import type { ToneViewChild, ToneViewFactory } from "./ToneViewService";

export interface ToneViewElectronDeps {
  /** Builds the Electron WebContentsView with the given webPreferences. */
  newView: (webPreferences: WebPreferences) => ElectronView;
  /** The Workbench window the view is attached to, if it is still open. */
  window: () => BrowserWindow | null;
}

/** Builds the port the tone view service uses over an Electron WebContentsView. */
export function electronToneViewFactory(deps: ToneViewElectronDeps): ToneViewFactory {
  const native = new WeakMap<ToneViewChild, ElectronView>();
  return {
    create(options) {
      const preferences: WebPreferences = {
        partition: options.partition,
        nodeIntegration: options.nodeIntegration,
        contextIsolation: options.contextIsolation,
        sandbox: options.sandbox,
      };
      const view = deps.newView(preferences);
      const child = toneViewChild(view);
      native.set(child, view);
      return child;
    },
    attach(child) {
      const view = native.get(child);
      const window = deps.window();
      if (view && window) window.contentView.addChildView(view);
    },
    detach(child) {
      const view = native.get(child);
      const window = deps.window();
      if (view && window) window.contentView.removeChildView(view);
    },
  };
}

/** Wraps one Electron WebContentsView in the tone view service's child port. */
function toneViewChild(view: ElectronView): ToneViewChild {
  const contents = view.webContents;
  let navigationAllowed: (url: string) => boolean = () => false;
  let openAllowed: (url: string) => boolean = () => false;
  let navigated: (url: string) => void = () => undefined;
  contents.on("will-navigate", (event, url) => {
    if (!navigationAllowed(url)) event.preventDefault();
  });
  contents.on("did-navigate", (_event, url) => navigated(url));
  contents.setWindowOpenHandler(({ url }) => {
    if (openAllowed(url)) void contents.loadURL(url);
    return { action: "deny" };
  });
  return {
    load: (url) => void contents.loadURL(url),
    setBounds: (bounds) => view.setBounds(bounds),
    destroy: () => contents.close(),
    setNavigationGuard: (allowed) => {
      navigationAllowed = allowed;
    },
    onNavigated: (listener) => {
      navigated = listener;
    },
    setWindowOpenGuard: (allowed) => {
      openAllowed = allowed;
    },
  };
}
