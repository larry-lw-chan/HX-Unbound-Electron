// Floor look: the picked block on its scene, the preset's look, the defaults for each kind, and the Art packs tab.
// The page only projects the looks the session sends; every choice goes back as a "look" ask.

import type { Block } from "../../../shared/types/preset";
import { floorLookInputs, floorLookReading } from "../../../domain/backend/floorlook/floorLookInputs";
import type { FloorLookInputs } from "../../../domain/backend/floorlook/floorLookInputs";
import {
  liveLookChip,
  liveLookCloseWarning,
  liveLookTakesChanges,
} from "../../../domain/backend/floorlook/liveLookState";
import type { LiveLookChip } from "../../../domain/backend/floorlook/liveLookState";
import type { LookState } from "../../../shared/types/floorLookLive";
import { runLookOp } from "./FloorLookActions";
import type { FloorLookContext, FloorLookDeps, FloorLookOp, FloorLookState } from "./FloorLookContext";
import { buildLookModel } from "./FloorLookModel";
import { followLookBlock, lookPublishKey } from "./FloorLookPublish";
import {
  blockScene,
  defaultSceneOf,
  givenPicture,
  kindFor,
  lookBlock,
  lookBlockKey,
  lookKinds,
  lookPictures,
  ownPictureId,
  presetLook,
  sceneName,
  usableScene,
} from "./FloorLookQueries";
import type { PresetLookState } from "./FloorLookTypes";
import type { LookViewModel } from "../view-models";

export type { FloorLookDeps } from "./FloorLookContext";

export class FloorLookService {
  private readonly state: FloorLookState = {
    scope: "block",
    part: "scene",
    kind: "amp",
    find: "",
    followed: "",
    shown: "",
  };
  private readonly deps: FloorLookDeps;
  private readonly ctx: FloorLookContext;

  /** Initializes the FloorLookService instance and its dependencies. */
  constructor(deps: FloorLookDeps) {
    this.deps = deps;
    this.ctx = { deps, state: this.state };
  }

  /** Sets the scope. */
  setScope(scope: string): void {
    this.state.scope = scope;
    this.state.part = "scene";
    this.state.shown = "";
    this.publish();
  }

  /** Sets the part. */
  setPart(part: string): void {
    this.state.part = part;
    this.state.shown = "";
    this.publish();
  }

  /** Sets the kind. */
  setKind(kind: string): void {
    this.state.kind = kind;
    this.state.shown = "";
    this.publish();
  }

  /** Sets the find. */
  setFind(text: string): void {
    this.state.find = String(text || "");
    this.state.shown = "";
    this.publish();
  }

  /** Resets the shown. */
  resetShown(): void {
    this.state.shown = "";
  }

  /** Implements the `do` helper in the floor look service module. */
  do(op: FloorLookOp | null | undefined): void {
    runLookOp(this.ctx, op);
  }

  /** Implements the `publish` operation. */
  publish(): void {
    const view = this.deps.view();
    const full = view.full === "look";
    const half = !view.full && view.half === "look";
    if ((!full && !half) || !this.deps.server.catalog || !this.deps.server.state) return;
    if (!this.deps.server.look) {
      this.deps.setLookView(null);
      this.deps.dispatchTool(half ? "look" : "");
      return;
    }
    followLookBlock(this.ctx);
    const key = lookPublishKey(this.ctx, full, half);
    if (key === this.state.shown) return;
    this.state.shown = key;
    this.deps.setLookView(buildLookModel(this.ctx) as unknown as LookViewModel);
    if (half) this.deps.dispatchTool("look");
  }

  /** The picture inputs the Floor's own look reading names; no .live.json file is needed for these. */
  pictureInputs(): FloorLookInputs {
    return floorLookInputs(floorLookReading(this.deps.server.floor));
  }

  /** The live look state the Floor reported; null when live look is off or not started. */
  liveLook(): LookState | null {
    return this.deps.server.liveLook ?? null;
  }

  /** Whether a look change now goes to the live path; false means the Apply/Save path keeps it. */
  liveLookChangeLive(): boolean {
    return liveLookTakesChanges(this.liveLook());
  }

  /** The chip the Workbench shows for the live look, or null when it has nothing to say. */
  liveLookChip(): LiveLookChip | null {
    return liveLookChip(this.liveLook());
  }

  /** The warning before closing with a look change not saved on the Floor; null when closing is safe. */
  liveLookCloseWarning(): string | null {
    return liveLookCloseWarning(this.liveLook());
  }

  /** Builds the model. */
  buildModel(): Record<string, unknown> {
    return buildLookModel(this.ctx);
  }

  /** Implements the `usableScene` helper in the floor look service module. */
  usableScene(name: string | null | undefined): string | null {
    return usableScene(this.ctx, name);
  }

  /** Implements the `presetLook` helper in the floor look service module. */
  presetLook(): PresetLookState | null {
    return presetLook(this.ctx);
  }

  /** Implements the `defaultSceneOf` helper in the floor look service module. */
  defaultSceneOf(key: string): string | null {
    return defaultSceneOf(this.ctx, key);
  }

  /** Implements the `blockScene` helper in the floor look service module. */
  blockScene(block: Block): { name: string | null; from: string } {
    return blockScene(this.ctx, block);
  }

  /** Implements the `givenPicture` helper in the floor look service module. */
  givenPicture(block: Block): string | null {
    return givenPicture(this.ctx, block);
  }

  /** Implements the `ownPictureId` helper in the floor look service module. */
  ownPictureId(block: Block): string | null {
    return ownPictureId(this.ctx, block);
  }

  /** Implements the `lookPictures` helper in the floor look service module. */
  lookPictures(block: Block): string[] {
    return lookPictures(this.ctx, block);
  }

  /** Implements the `kindFor` helper in the floor look service module. */
  kindFor(block: Block): string {
    return kindFor(this.ctx, block);
  }

  /** Implements the `lookBlock` helper in the floor look service module. */
  lookBlock(): Block | null {
    return lookBlock(this.ctx);
  }

  /** Returns the look block key. */
  lookBlockKey(block: Block | null | undefined): string {
    return lookBlockKey(this.ctx, block);
  }

  /** Implements the `lookKinds` helper in the floor look service module. */
  lookKinds(): [string, string][] {
    return lookKinds(this.ctx);
  }

  /** Returns the scene name. */
  sceneName(name: string | null | undefined): string {
    return sceneName(this.ctx, name);
  }
}
