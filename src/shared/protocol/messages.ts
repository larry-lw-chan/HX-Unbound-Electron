// Messages the local backend (or the app) sends to a page: a typed discriminated union.

import type { WorkbenchOptions, WorkbenchPrefs } from "../types/app";
import type { Catalog } from "../types/catalog";
import type { PresetState } from "../types/preset";
import type { LibraryState } from "../types/library";
import type { FloorLookState } from "../types/floor";
import type { LevelsState } from "../types/levels";
import type { ToneTrayState } from "../types/tone3000";
import type { DeviceOperation } from "../types/firmwareOperation";
import type { FirmwareCapabilityState } from "../types/floorFirmware";
import type {
  CaptureMigrationView,
  VersionChangePlan,
  VersionChangeProgress,
  VersionChangeResult,
} from "../types/floorCaptureIdentity";
import type { SnapshotAmpProgress, SnapshotAmpResult } from "../types/snapshotAmps";
import type { SettingsChangeOutcome, SettingsReading } from "../types/floorSettings";
import type { MetronomeOutcome, MetronomeState } from "../types/metronome";
import type { TransferOutcome } from "../types/floorCapture";
import type { FloorJobView, PlacesEvent } from "../types/floorPlaces";
import type { CommandCenterView, Favourite, FavouritesView, GlobalEqState, PresetEnds } from "../types/floorAux";
import type { BackupRequest, FileReport, PresetFileRequest, RestorePreviewFile } from "../types/floorFiles";
import type { LookState, ToneViewState } from "../types/floorLookLive";
import type { UpdateCheckResult } from "../types/updates";

interface NoticeMessage {
  type: "notice";
  text: string;
}
interface CatalogMessage {
  type: "catalog";
  catalog: Catalog;
}
interface StateMessage {
  type: "state";
  state: PresetState;
}
interface DspMessage {
  type: "dsp";
  dsp: Record<string, unknown>;
}
interface DspCostsMessage {
  type: "dspCosts";
  costs: Record<string, number>;
}
interface LookMessage {
  type: "look";
  look: Record<string, unknown> | null;
}
interface FloorMessage {
  type: "floor";
  floor: FloorLookState | null;
}
interface LibraryMessage {
  type: "library";
  library: LibraryState | null;
}
interface SessionMessage {
  type: "session";
  kind: string;
  data?: Record<string, unknown> | null;
}
interface ToneMessage {
  type: "tone";
  tone: ToneTrayState | null;
}
interface OptionsMessage {
  type: "options";
  options: WorkbenchOptions;
}
interface PinsMessage {
  type: "pins";
  pins: string[];
}
interface UsageMessage {
  type: "usage";
  usage: unknown[];
}
interface PreviewsMessage {
  type: "previews";
  previews: unknown[];
}
interface ShownMessage {
  type: "shown";
  shown: boolean;
}
interface PrefsMessage {
  type: "prefs";
  prefs: WorkbenchPrefs;
}
interface DemoToneNavigateMessage {
  type: "demoNavigate";
  href: string;
}
interface ToolClosedMessage {
  type: "toolClosed";
}
interface LevelsMessage {
  type: "levels";
  levels: LevelsState;
}
interface FirmwareCapabilitiesMessage {
  type: "firmwareCapabilities";
  state: FirmwareCapabilityState;
}
interface FirmwareOperationMessage {
  type: "firmwareOperation";
  operation: DeviceOperation;
}
interface CaptureMigrationMessage {
  type: "captureMigration";
  job: CaptureMigrationView;
}
interface SnapshotAmpMessage {
  type: "snapshotAmp";
  result: SnapshotAmpResult;
}
interface SnapshotAmpProgressMessage {
  type: "snapshotAmpProgress";
  progress: SnapshotAmpProgress;
}
interface FloorSettingsReadingMessage {
  type: "floorSettingsReading";
  reading: SettingsReading;
}
interface FloorSettingsChangeMessage {
  type: "floorSettingsChange";
  outcome: SettingsChangeOutcome;
}
interface MetronomeMessage {
  type: "metronome";
  state: MetronomeState;
}
interface MetronomeChangeMessage {
  type: "metronomeChange";
  outcome: MetronomeOutcome;
}
interface VersionChangeMessage {
  type: "versionChange";
  result: VersionChangeResult;
}
interface VersionChangeProgressMessage {
  type: "versionChangeProgress";
  progress: VersionChangeProgress;
}
interface VersionChangePlanMessage {
  type: "versionChangePlan";
  plan: VersionChangePlan;
}
interface CaptureTransferMessage {
  type: "captureTransfer";
  outcome: TransferOutcome;
  name?: string;
  drawer?: "captures" | "irs";
}
interface JobMessage {
  type: "job";
  job: FloorJobView;
}
interface PlacesMessage {
  type: "places";
  places: PlacesEvent;
}
interface FavouritesMessage {
  type: "favourites";
  favourites: FavouritesView;
}
interface FavouritesImportMessage {
  type: "favouritesImport";
  favourites: Favourite[];
}
interface FileReportMessage {
  type: "fileReport";
  report: FileReport;
}
interface FileChosenMessage {
  type: "fileChosen";
  request: PresetFileRequest;
}
interface BackupChosenMessage {
  type: "backupChosen";
  request: BackupRequest;
}
interface RestorePreviewMessage {
  type: "restorePreview";
  restore: RestorePreviewFile | null;
}
interface CommandCenterMessage {
  type: "commandCenter";
  commandCenter: CommandCenterView;
}
interface GeqMessage {
  type: "geq";
  geq: GlobalEqState;
}
interface EndsMessage {
  type: "ends";
  ends: PresetEnds;
}
interface TempoDestinationMessage {
  type: "tempoDestination";
  tempoDestination: "snapshot" | "preset" | "global" | null;
}
interface UpdatesMessage {
  type: "updates";
  updates: UpdateCheckResult;
}
interface LiveLookMessage {
  type: "liveLook";
  look: LookState;
}
interface ToneViewMessage {
  type: "toneView";
  toneView: ToneViewState;
}

export type ServerMessage =
  | NoticeMessage
  | CatalogMessage
  | StateMessage
  | DspMessage
  | DspCostsMessage
  | LookMessage
  | FloorMessage
  | LibraryMessage
  | SessionMessage
  | ToneMessage
  | OptionsMessage
  | PinsMessage
  | UsageMessage
  | PreviewsMessage
  | ShownMessage
  | PrefsMessage
  | DemoToneNavigateMessage
  | ToolClosedMessage
  | LevelsMessage
  | FirmwareCapabilitiesMessage
  | FirmwareOperationMessage
  | CaptureMigrationMessage
  | SnapshotAmpMessage
  | SnapshotAmpProgressMessage
  | FloorSettingsReadingMessage
  | FloorSettingsChangeMessage
  | MetronomeMessage
  | MetronomeChangeMessage
  | VersionChangeMessage
  | VersionChangeProgressMessage
  | VersionChangePlanMessage
  | CaptureTransferMessage
  | JobMessage
  | PlacesMessage
  | FavouritesMessage
  | FavouritesImportMessage
  | FileReportMessage
  | FileChosenMessage
  | BackupChosenMessage
  | RestorePreviewMessage
  | CommandCenterMessage
  | GeqMessage
  | TempoDestinationMessage
  | EndsMessage
  | UpdatesMessage
  | LiveLookMessage
  | ToneViewMessage;

/** The static boot configuration the app injects as /api/boot.js. */
