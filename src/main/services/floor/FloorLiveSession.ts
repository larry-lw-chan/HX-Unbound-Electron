// Runs the pinned floor_look.py live worker as one persistent child process: its JSON stdout lines
// are forwarded as live-look events, the editor's ask lines go to its stdin, and stopping it asks
// the worker to quit then kills a child that does not end.

import { spawn, type ChildProcess } from "node:child_process";
import { createInterface } from "node:readline";

import { parseLiveLookEvent, type LiveLookEvent } from "../../../domain/backend/floorlook/liveLookProtocol";
import { floorToolEnvironment } from "./FloorToolRunner";

export interface FloorLiveSessionOptions {
  command: string;
  script: string;
  /** The store file the worker reads before any look request arrives. */
  storePath?: string;
  /** The last-sent record the worker checks every look against. */
  recordPath?: string;
  /** The catalog resource folder the tool reads model names from. */
  hxEditRes?: string;
  env?: NodeJS.ProcessEnv;
  onEvent: (event: LiveLookEvent) => void;
  /** The worker ended: it said `gone`, or its process closed for another reason. */
  onExit?: (gone: boolean) => void;
  spawnProcess?: (command: string, args: string[], env: NodeJS.ProcessEnv) => ChildProcess;
}

interface FloorLiveSessionPort {
  readonly running: boolean;
  /** Writes one request line; false when the worker is not running or the pipe failed. */
  send(line: string): boolean;
  /** Asks the worker to quit and kills it after a short grace. */
  stop(): void;
}

/** The one live worker child: live look needs it kept between changes. */
export class FloorLiveSession implements FloorLiveSessionPort {
  private child: ChildProcess | null = null;
  private gone = false;

  constructor(private readonly options: FloorLiveSessionOptions) {}

  /** Whether the worker process is still alive. */
  get running(): boolean {
    return this.child !== null && this.child.exitCode === null && !this.child.killed;
  }

  /** Starts the worker once; a second call while it runs leaves it alone. */
  start(): boolean {
    if (this.running) return true;
    const env = floorToolEnvironment(this.options.env ?? process.env);
    const args = [this.options.script, "live"];
    if (this.options.storePath) args.push("--input", this.options.storePath);
    if (this.options.recordPath) args.push("--record", this.options.recordPath);
    args.push("--json");
    if (this.options.hxEditRes) env.HX_EDIT_RES = this.options.hxEditRes;
    const spawnProcess =
      this.options.spawnProcess ??
      ((command: string, argv: string[], childEnv: NodeJS.ProcessEnv) =>
        spawn(command, argv, { env: childEnv, stdio: ["pipe", "pipe", "pipe"], windowsHide: true }));
    try {
      this.child = spawnProcess(this.options.command, args, env);
    } catch {
      return false;
    }
    this.gone = false;
    this.attach(this.child);
    return true;
  }

  /** Writes one request line to the worker's stdin. */
  send(line: string): boolean {
    const stdin = this.child?.stdin;
    if (!this.running || !stdin) return false;
    try {
      stdin.write(line);
      return true;
    } catch {
      return false;
    }
  }

  /** Asks the worker to quit; a worker that lingers is killed after a short grace. */
  stop(): void {
    const child = this.child;
    if (!child) return;
    this.send('{"do":"quit"}\n');
    const timer = setTimeout(() => {
      if (child.exitCode === null && !child.killed) child.kill();
    }, 2000);
    timer.unref?.();
  }

  /** Reads the worker's lines and the process end. */
  private attach(child: ChildProcess): void {
    if (child.stdout) {
      createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
        const event = parseLiveLookEvent(line);
        if (!event) return;
        if (event.event === "gone") this.gone = true;
        this.options.onEvent(event);
      });
    }
    child.stderr?.resume();
    child.once("close", () => {
      if (this.child !== child) return;
      this.child = null;
      this.options.onExit?.(this.gone);
    });
  }
}
