// Check for Updates in Main: fetch this project's GitHub releases feed once and answer with the
// parsed release text and approved pages. A failed check is reported honestly; nothing is downloaded
// or installed.

import type { UpdateCheckResult } from "../../shared/types/updates";
import { evaluateUpdate, parseReleaseFeed, updateError } from "../../domain/backend/updates/releaseFeed";

const FEED_URL = "https://api.github.com/repos/larry-lw-chan/HX-Unbound-Electron/releases?per_page=5";

export interface UpdateServiceOptions {
  /** The app's running version, compared with the newest release tag. */
  current: string;
  feedUrl?: string;
  fetchImpl?: typeof fetch;
  now?: () => number;
  timeoutMs?: number;
}

export class UpdateService {
  constructor(private readonly options: UpdateServiceOptions) {}

  /** Reads the release feed and returns the update-check result; a failure is a result, not a throw. */
  async check(): Promise<UpdateCheckResult> {
    const current = this.options.current;
    const fetchImpl = this.options.fetchImpl ?? fetch;
    try {
      const response = await fetchImpl(this.options.feedUrl ?? FEED_URL, {
        headers: { accept: "application/vnd.github+json" },
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 10_000),
      });
      if (!response.ok) return updateError(current, `The release feed answered ${response.status}.`);
      const payload: unknown = await response.json();
      return evaluateUpdate(parseReleaseFeed(payload, { now: (this.options.now ?? Date.now)() }), current);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return updateError(current, `The update check could not reach the release feed: ${detail}`);
    }
  }
}
