// Composition of the live parity port: stored places, preset files and the long job service they share,
// built once per live session over the connected editor.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { ServerMessage } from "../../shared/protocol/messages";
import type { BackupRequest, PresetFileRequest } from "../../shared/types/floorFiles";
import type { LiveSessionService } from "../../domain/backend/live";
import type { LiveParityPort } from "../../domain/backend/live/liveParityDispatch";
import { liveHlxSources } from "../../domain/backend/live";
import { Catalog } from "../../domain/backend/helix";
import { createNativeContainerAdapter } from "../services/NativeContainerAdapter";
import { FloorJobService } from "../services/floor/FloorJobService";
import { LivePresetFilePort } from "../services/floor/LivePresetFilePort";
import { LivePresetPlacePort } from "../services/floor/LivePresetPlacePort";
import { placeParityPort } from "../services/floor/PlaceParityPort";
import { PresetFileService } from "../services/floor/PresetFileService";
import { PresetPlaceService } from "../services/floor/PresetPlaceService";
import { ReplacedContentStore } from "../services/floor/ReplacedContentStore";
import { ParityBackupService } from "../services/floor/ParityBackupService";
import { LiveBackupFloorPort } from "../services/floor/LiveBackupFloorPort";
import type { RestorePart } from "../../domain/backend/floorplaces/restorePlan";
import { notice } from "../../domain/backend/session/messages";
import { openLiveDefaults } from "./LiveDefaultsWiring";

/** Paths come from the renderer's chosen files; there is no dialog inside this worker. */
const NO_BACKUP_DIALOG = {
  saveBackup: async (): Promise<string | null> => null,
  openBackup: async (): Promise<string | null> => null,
  chooseExtractFolder: async (): Promise<string | null> => null,
};

export interface LiveParityServices {
  port: LiveParityPort;
  jobs: FloorJobService;
}

/** Builds the stored-place and preset-file parity services over one live session. */
export async function createLiveParity(
  session: LiveSessionService,
  dataFolder: string,
  resources: string,
  emit: (message: ServerMessage) => void,
): Promise<LiveParityServices> {
  const places = new LivePresetPlacePort(session.editor, dataFolder);
  const defaults = await openLiveDefaults(session, dataFolder);
  const placeService = new PresetPlaceService(places, new ReplacedContentStore(dataFolder));
  const jobs = new FloorJobService(emit);
  const catalog = new Catalog(liveHlxSources((name) => readResource(resources, name)));
  const files = new PresetFileService({
    port: new LivePresetFilePort(places, session, catalog),
    containers: createNativeContainerAdapter(),
    jobs,
  });
  const backup = new ParityBackupService({
    jobs,
    dataFolder,
    floor: new LiveBackupFloorPort(session, places, catalog),
    dialog: NO_BACKUP_DIALOG,
    defaults,
  });
  const placePort = placeParityPort(placeService);
  return {
    jobs,
    port: {
      /** Routes the validated parity families to their live service. */
      handle: (name, value) => {
        if (name === "files") return files.handle(value as PresetFileRequest);
        if (name === "backup") return backupRequest(backup, jobs, value as BackupRequest);
        return placePort.handle(name, value);
      },
    },
  };
}

/** The restore parts named by a request; undefined means every part. */
function partsOf(parts: readonly string[] | undefined): RestorePart[] | undefined {
  if (!parts) return undefined;
  const all: RestorePart[] = ["presets", "irs", "settings", "favourites", "setlistNames", "userDefaults"];
  return all.filter((part) => parts.includes(part));
}

/** Answers one validated backup request; the file path comes from the renderer's chosen file. */
function backupRequest(
  service: ParityBackupService,
  jobs: FloorJobService,
  request: BackupRequest,
): Promise<ServerMessage[]> | ServerMessage[] {
  if (request.what === "create") {
    if (!request.path) return notice("Choose where to save the backup first.");
    return service.create(request.path);
  }
  if (request.what === "extract") {
    if (!request.path || !request.folder) return notice("Choose a backup and a folder to extract it into.");
    return service.extract(request.path, request.folder);
  }
  if (request.what === "preview") {
    if (!request.path) return notice("Choose a backup to review first.");
    return service.preview(request.path, partsOf(request.parts));
  }
  if (request.what === "restore") {
    if (!request.path) return notice("Choose a backup to restore first.");
    return service.restore(partsOf(request.parts), request.path);
  }
  if (request.what === "restoreContinue") return service.restoreContinue();
  if (!jobs.stop()) return notice("No Floor job is running.");
  return notice("The Floor job will stop after this unit.");
}

/** Reads one HX Edit catalog resource for the HLX codec, or undefined when it is not present. */
function readResource(resources: string, name: string): string | undefined {
  try {
    return readFileSync(join(resources, name), "utf8");
  } catch {
    return undefined;
  }
}
