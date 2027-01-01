// The TONE3000 selection state machine from tone_session.py, with injected network, browser,
// library and converter adapters. One selection runs at a time; status is a JSON-safe snapshot.

import { isRecord, type UnknownRecord } from "../catalog/catalogRecord";
import { modeTag } from "../library/names";
import type { ToneBrowserOpener, ToneClient, ToneSelection } from "./client";
import type {
  ToneConverter,
  ToneLibraryAdapter,
  ToneLinkMemory,
  ToneSessionOptions,
  ToneStatus,
  ToneTrainer,
  ToneTrainedCapture,
} from "./toneSessionTypes";
import { ToneError, toneErrorMessage } from "./errors";
import {
  prepareModelName,
  publishableKeyProblem,
  readSelectionResult,
  selectA2Model,
  validateDownloadedNam,
  type SelectedModel,
} from "./models";
export type {
  ToneCaptureDetails,
  ToneConverter,
  ToneLibraryAdapter,
  ToneLinkMemory,
  ToneSessionOptions,
  ToneStatus,
  ToneTrainer,
  ToneTrainedCapture,
} from "./toneSessionTypes";

interface RunState {
  identity: string;
  rollback: string | null;
}

const MISSING_KEY =
  "No TONE3000 Publishable Key is saved. Open the TONE3000 window in the app " +
  "and save its Publishable Key (it starts with t3k_pub_).";

/** tone_session.ToneSession._blank: the status before, and after, a selection. */
function emptyToneStatus(): ToneStatus {
  return {
    running: false,
    done: false,
    text: "",
    error: "",
    cancelled: false,
    tone_id: null,
    tone_name: "",
    model_id: null,
    model_name: "",
    identity: "",
  };
}

/** Checks whether the value is a abort error. */
function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/** Waits the for task. */
async function waitForTask(task: Promise<void> | null, timeoutMs?: number): Promise<void> {
  if (!task) return;
  if (timeoutMs === undefined) {
    await task;
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      task,
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Reads the client selection. */
function readClientSelection(value: unknown): { toneId: number; token: string } {
  if (!isRecord(value)) throw new ToneError("TONE3000 did not return a selected tone.");
  return readSelectionResult([value["toneId"], value["token"]]);
}

/** Looks up the parts. */
function lookupParts(found: unknown): { tone: UnknownRecord; models: unknown[] } {
  if (!isRecord(found)) throw new ToneError("TONE3000 returned an invalid tone.");
  return {
    tone: isRecord(found["tone"]) ? found["tone"] : {},
    models: Array.isArray(found["models"]) ? found["models"] : [],
  };
}

/** Selects the lookup model. */
function selectLookupModel(found: unknown, toneId: number): SelectedModel {
  const { tone, models } = lookupParts(found);
  return selectA2Model(tone, models, toneId);
}

export class ToneSession {
  private readonly client: ToneClient;
  private readonly library: ToneLibraryAdapter;
  private readonly converter: ToneConverter;
  private readonly readKey: () => string;
  private readonly keyLocation: string;
  private readonly openBrowser: ToneBrowserOpener;
  private readonly prepare?: (model: UnknownRecord, token: string) => Uint8Array | Promise<Uint8Array>;
  private readonly mode: string;
  private readonly train?: ToneTrainer;
  private readonly links?: ToneLinkMemory;
  private current: ToneStatus = emptyToneStatus();
  private controller: AbortController | null = null;
  private task: Promise<void> | null = null;
  private closed = false;

  /** Initializes the ToneSession instance and its dependencies. */
  constructor(options: ToneSessionOptions) {
    this.client = options.client;
    this.library = options.library;
    this.converter = options.converter;
    this.readKey = options.readPublishableKey ?? (() => "");
    this.keyLocation = options.keyLocation ?? "the TONE3000 window";
    this.openBrowser = options.openBrowser ?? (() => false);
    this.prepare = options.prepare;
    this.mode = options.mode ?? "original";
    this.train = options.train;
    this.links = options.links;
  }

  /** A JSON-serialisable copy; changing it never changes the session's state. */
  get status(): ToneStatus {
    return { ...this.current };
  }

  /** Start one selection; false when running, closed, or the Publishable Key is unusable. */
  choose(): boolean {
    if (this.closed || this.current.running) return false;
    let clientId: string;
    try {
      clientId = this.requireKey();
    } catch (error) {
      if (this.closed) return false;
      this.current = { ...emptyToneStatus(), done: true, error: toneErrorMessage(error) };
      return false;
    }
    if (this.closed || this.current.running) return false;
    const controller = new AbortController();
    this.controller = controller;
    this.current = {
      ...emptyToneStatus(),
      running: true,
      text: "Opening the TONE3000 catalog in your browser...",
    };
    const task = this.execute(clientId, controller.signal);
    this.task = task;
    void task.finally(() => {
      if (this.task === task) this.task = null;
    });
    return true;
  }

  /** Loads one tone picked in the embedded TONE3000 view through the same download and library flow. */
  pickTone(toneId: number): boolean {
    if (this.closed || this.current.running) return false;
    try {
      this.requireKey();
    } catch (error) {
      if (this.closed) return false;
      this.current = { ...emptyToneStatus(), done: true, error: toneErrorMessage(error) };
      return false;
    }
    const controller = new AbortController();
    this.controller = controller;
    this.current = { ...emptyToneStatus(), running: true, text: "Loading the selected tone from TONE3000..." };
    const task = this.executePicked(toneId, controller.signal);
    this.task = task;
    void task.finally(() => {
      if (this.task === task) this.task = null;
    });
    return true;
  }

  /** Ask the selection to stop; a waiting browser callback notices through its AbortSignal. */
  cancel(): void {
    this.controller?.abort();
    if (this.current.running) this.set({ text: "Cancelling..." });
  }

  /** Cancel and wait up to timeoutMs; a blocked download or trainer may outlive the close. */
  async close(timeoutMs = 2000): Promise<void> {
    this.closed = true;
    this.cancel();
    await waitForTask(this.task, timeoutMs);
  }

  /** Implements the `dispose` helper in the session module. */
  async dispose(): Promise<void> {
    await this.close();
  }

  /** Wait for the current selection, then return its status snapshot. */
  async wait(timeoutMs?: number): Promise<ToneStatus> {
    await waitForTask(this.task, timeoutMs);
    return this.status;
  }

  /** Requires the key. */
  private requireKey(): string {
    const raw = this.readKey();
    const value = typeof raw === "string" ? raw.trim() : "";
    if (!value) throw new ToneError(MISSING_KEY);
    const problem = publishableKeyProblem(value, this.keyLocation);
    if (problem) throw new ToneError(problem);
    return value;
  }

  /** Implements the `set` operation. */
  private set(fields: Partial<ToneStatus>): void {
    this.current = { ...this.current, ...fields };
  }

  /** Implements the `finish` helper in the session module. */
  private finish(options: { text?: string; error?: string; identity?: string; cancelled?: boolean }): void {
    const next = {
      ...this.current,
      running: false,
      done: true,
      cancelled: options.cancelled ?? false,
    };
    if (options.text !== undefined) next.text = options.text;
    if (options.error) next.error = options.error;
    if (options.identity !== undefined) next.identity = options.identity;
    this.current = next;
  }

  /** Implements the `finishCancelled` helper in the session module. */
  private finishCancelled(): void {
    this.finish({ cancelled: true, text: "Cancelled." });
  }

  /** Implements the `finishWithoutSelection` helper in the session module. */
  private finishWithoutSelection(signal: AbortSignal): void {
    if (signal.aborted) {
      this.finishCancelled();
      return;
    }
    this.finish({ text: "No tone was selected." });
  }

  /** Returns the profile name. */
  private profileName(selected: SelectedModel): string {
    const tag = modeTag(this.mode);
    return tag ? prepareModelName(selected.model, tag, selected.number) : selected.name;
  }

  /** Returns the download model. */
  private async downloadModel(model: UnknownRecord, url: string, token: string): Promise<unknown> {
    if (this.prepare) return await this.prepare(model, token);
    return await this.client.download(url, token);
  }

  /** Implements the `execute` operation. */
  private async execute(clientId: string, signal: AbortSignal): Promise<void> {
    const state: RunState = { identity: "", rollback: null };
    try {
      await this.runSelection(clientId, signal, state);
    } catch (error) {
      await this.rollback(state);
      this.finish({ error: toneErrorMessage(error) });
    }
  }

  /** Runs the embedded-view pick: the same completion without the browser sign-in selection. */
  private async executePicked(toneId: number, signal: AbortSignal): Promise<void> {
    const state: RunState = { identity: "", rollback: null };
    try {
      await this.completeSelection({ toneId, token: "" }, signal, state);
    } catch (error) {
      await this.rollback(state);
      this.finish({ error: toneErrorMessage(error) });
    }
  }

  /** Runs the selection. */
  private async runSelection(clientId: string, signal: AbortSignal, state: RunState): Promise<void> {
    if (signal.aborted) {
      this.finishCancelled();
      return;
    }
    const selection = await this.selectTone(clientId, signal);
    if (selection === null) {
      this.finishWithoutSelection(signal);
      return;
    }
    if (signal.aborted) {
      this.finishCancelled();
      return;
    }
    await this.completeSelection(readClientSelection(selection), signal, state);
  }

  /** Runs the shared lookup, download, library and Floor flow for a chosen tone. */
  private async completeSelection(chosen: ToneSelection, signal: AbortSignal, state: RunState): Promise<void> {
    this.set({ text: "Loading the selected tone...", tone_id: chosen.toneId });
    const found: unknown = await this.client.getTone(chosen.toneId, chosen.token);
    const selected = selectLookupModel(found, chosen.toneId);
    const name = this.profileName(selected);
    this.set({
      text: `Downloading ${name}...`,
      tone_name: selected.toneName,
      model_id: selected.number,
      model_name: name,
    });
    const data = await this.downloadModel(selected.model, selected.url, chosen.token);
    if (signal.aborted) {
      this.finishCancelled();
      return;
    }
    const nam = validateDownloadedNam(data);
    await this.storeCapture(nam, name, selected, state);
    await this.convertAndRegister(nam, name, state);
    await this.rememberLink(selected.number, selected.source);
    this.finish({ text: `Added ${name} to the NAM library.`, identity: state.identity });
  }

  /** Selects the tone. */
  private async selectTone(clientId: string, signal: AbortSignal): Promise<ToneSelection | null> {
    try {
      return await this.client.select(clientId, signal, this.openBrowser);
    } catch (error) {
      if (signal.aborted && isAbortError(error)) return null;
      throw error;
    }
  }

  /** Implements the `storeCapture` helper in the session module. */
  private async storeCapture(nam: Uint8Array, name: string, selected: SelectedModel, state: RunState): Promise<void> {
    this.set({ text: `Adding ${name} to the NAM library...` });
    const added = await this.library.addData(nam, `${name}.nam`, {
      name,
      gear: selected.gear || null,
      source: selected.source,
    });
    state.identity = added.identity;
    if (added.isNew) state.rollback = added.identity;
    this.set({ text: `Converting ${name} for the Floor...`, identity: state.identity });
  }

  /** Implements the `prepareCapture` helper in the session module. */
  private async prepareCapture(nam: Uint8Array, fileName: string, name: string): Promise<ToneTrainedCapture> {
    if (!modeTag(this.mode)) return { data: nam, fileName };
    if (!this.train) throw new ToneError("This conversion mode needs a trainer.");
    this.set({ text: `Training ${name} for the Floor...` });
    const trained = await this.train(nam, fileName, this.mode);
    if (trained === null) throw new ToneError("Conversion cancelled.");
    return trained;
  }

  /** Converts the capture. */
  private async convertCapture(capture: ToneTrainedCapture): Promise<Uint8Array> {
    if (!/\.nam$/i.test(capture.fileName)) return capture.data;
    return await this.converter.convert(capture.data, capture.fileName);
  }

  /** Converts the and register. */
  private async convertAndRegister(nam: Uint8Array, name: string, state: RunState): Promise<void> {
    const prepared = await this.prepareCapture(nam, `${name}.nam`, name);
    const wav = await this.convertCapture(prepared);
    await this.library.registerPayload(state.identity, wav);
    state.rollback = null;
  }

  /** Implements the `rememberLink` helper in the session module. */
  private async rememberLink(modelId: number, source: string): Promise<void> {
    if (!this.links) return;
    try {
      await this.links.remember(modelId, source);
    } catch {
      // The link is a convenience; the capture has already been kept.
    }
  }

  /** Implements the `rollback` helper in the session module. */
  private async rollback(state: RunState): Promise<void> {
    if (state.rollback === null) return;
    try {
      await this.library.remove(state.rollback);
      this.set({ identity: "" });
    } catch {
      // A failed removal keeps the identity so the UI can still find the kept capture.
    }
  }
}
