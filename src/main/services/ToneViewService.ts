// Main-side embedded TONE3000 view: one dedicated child view in its own session partition with no
// preload and no Node, over the Workbench rectangle the page reports. Navigation and window-open
// requests follow the TONE3000 allowlist plus this visit's callback URL; a tone is picked only from
// that callback. The view closes on renderer close, preset/block change or link loss, and the same
// close ends the existing block preview.

import type { ServerMessage } from "../../shared/protocol/messages";
import type { ToneViewBounds, ToneViewState } from "../../shared/types/floorLookLive";
import { toneViewNavigation, toneViewPicked } from "../../domain/backend/tone3000/toneViewPolicy";

export interface ToneViewChild {
  load(url: string): void;
  setBounds(bounds: ToneViewBounds): void;
  destroy(): void;
  /** The navigation guard: false prevents a page from loading. */
  setNavigationGuard(allowed: (url: string) => boolean): void;
  /** Called when a page has loaded (the callback URL is where a tone is picked). */
  onNavigated(listener: (url: string) => void): void;
  /** The window-open guard: true lets that URL load in this view, false refuses it. */
  setWindowOpenGuard(allowed: (url: string) => boolean): void;
}

export interface ToneViewCreateOptions {
  partition: string;
  preload: null;
  nodeIntegration: false;
  contextIsolation: true;
  sandbox: true;
}

export interface ToneViewFactory {
  create(options: ToneViewCreateOptions): ToneViewChild;
  attach(view: ToneViewChild): void;
  detach(view: ToneViewChild): void;
}

export interface ToneViewServiceOptions {
  factory: ToneViewFactory;
  /** A tone was picked from the visit's callback URL. */
  onPicked?: (toneId: string) => void;
  /** The view closed: the existing block preview stops here. */
  onClose?: () => void;
  emit?: (message: ServerMessage) => void;
  partition?: string;
}

/** Whether a bounds report is usable: finite numbers with a positive size. */
export function validToneViewBounds(bounds: ToneViewBounds | null | undefined): bounds is ToneViewBounds {
  if (!bounds) return false;
  const values = [bounds.x, bounds.y, bounds.width, bounds.height];
  return values.every((value) => Number.isFinite(value)) && bounds.width > 0 && bounds.height > 0;
}

/** The rounded rectangle applied to the child view. */
function roundedBounds(bounds: ToneViewBounds): ToneViewBounds {
  return {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.round(bounds.width),
    height: Math.round(bounds.height),
  };
}

export class ToneViewService {
  private view: ToneViewChild | null = null;
  private callback: string | null = null;
  private bounds: ToneViewBounds | null = null;
  private title = "";

  constructor(private readonly options: ToneViewServiceOptions) {}

  /** The view state the page shows: open or closed and the rectangle it was given. */
  state(): ToneViewState {
    return { open: this.view !== null, bounds: this.bounds, ...(this.title ? { title: this.title } : {}) };
  }

  /** Opens a TONE3000 page (or this visit's callback) in the restricted child view. */
  open(url: string, callback?: string | null): boolean {
    if (!toneViewNavigation(url, callback).allowed) return false;
    const replacing = this.view !== null;
    this.closeView();
    if (replacing) this.options.onClose?.();
    this.callback = callback ?? null;
    const view = this.options.factory.create({
      partition: this.options.partition ?? "tone3000",
      preload: null,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    });
    this.view = view;
    view.setNavigationGuard((target) => this.mayNavigate(target));
    view.setWindowOpenGuard((target) => this.mayNavigate(target));
    view.onNavigated((target) => this.navigated(target));
    this.options.factory.attach(view);
    this.applyBounds();
    view.load(url);
    this.emit();
    return true;
  }

  /** The page reports the rectangle for the view; a missing or unusable rectangle keeps the view unplaced. */
  setBounds(bounds: ToneViewBounds | null): void {
    this.bounds = validToneViewBounds(bounds) ? roundedBounds(bounds) : null;
    this.applyBounds();
    this.emit();
  }

  /** The view title as the page reported it. */
  setTitle(title: string): void {
    this.title = title;
  }

  /** The Workbench page closed or left the tone page: the view goes and the block preview stops. */
  rendererClosed(): void {
    this.close();
  }

  /** Another preset loaded: the view goes and the block preview stops. */
  presetChanged(): void {
    this.close();
  }

  /** Another block selected: the view goes and the block preview stops. */
  blockChanged(): void {
    this.close();
  }

  /** The Floor link went: the view goes and the block preview stops. */
  linkLost(): void {
    this.close();
  }

  /** Closes the view (if open), detaching it and ending the existing preview through onClose. */
  close(): void {
    if (this.view === null) return;
    this.closeView();
    this.emit();
    this.options.onClose?.();
  }

  /** Whether this visit may navigate to or open a URL: TONE3000 pages and only this visit's callback. */
  mayNavigate(url: string): boolean {
    return toneViewNavigation(url, this.callback).allowed;
  }

  /** Applies the last rectangle to the view. */
  private applyBounds(): void {
    if (this.view && this.bounds) this.view.setBounds(this.bounds);
  }

  /** A page has loaded: a navigation to the callback URL is the only way a tone is picked. */
  private navigated(url: string): void {
    const toneId = toneViewPicked(url, this.callback);
    if (toneId !== null) this.options.onPicked?.(toneId);
  }

  /** Detaches and destroys the current view and forgets the visit. */
  private closeView(): void {
    const view = this.view;
    this.view = null;
    this.callback = null;
    if (!view) return;
    this.options.factory.detach(view);
    view.destroy();
  }

  /** Sends the view state message to the Workbench page. */
  private emit(): void {
    this.options.emit?.({ type: "toneView", toneView: this.state() });
  }
}
