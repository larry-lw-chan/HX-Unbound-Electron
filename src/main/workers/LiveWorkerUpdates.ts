// Check for Updates answers for the live worker: run the update check or open an approved release
// page in the player's browser.

import type { ServerMessage } from "../../shared/protocol/messages";
import { notice } from "../../domain/backend/session/messages";
import { approvedReleaseUrl } from "../../domain/backend/updates/releaseFeed";
import { UpdateService } from "../services/UpdateService";
import { isRecord, type LiveWorkerBrowser } from "./LiveWorkerSupport";

/** Runs one Check for Updates, or opens an approved release page in the player's browser. */
export async function checkUpdatesAnswer(
  version: string,
  browser: LiveWorkerBrowser | undefined,
  value: unknown,
): Promise<ServerMessage[]> {
  if (isRecord(value) && value.what === "open") {
    if (!approvedReleaseUrl(value.url)) return notice("That release page is not an approved GitHub release address.");
    const opened = browser ? await browser.open(String(value.url)) : false;
    return opened ? [] : notice("The release page could not be opened in the browser.");
  }
  const service = new UpdateService({ current: version });
  return [{ type: "updates", updates: await service.check() }];
}
