// Stored-place actions a page asks for: Save As, rename a preset, rename a setlist, and the ticket
// answers that confirm them. All writes go through the fingerprint write guard, and the content a
// write replaces is kept in the replaced-content store before the write starts.

import type { ServerMessage } from "../../../shared/protocol/messages";
import type {
  PlaceRef,
  PlacesEvent,
  PlacesRequest,
  PresetFingerprint,
  PresetIdentity,
  PresetPlace,
} from "../../../shared/types/floorPlaces";
import { PlaceClipboard, staleSource, type HeldPreset } from "../../../domain/backend/floorplaces/clipboard";
import { planInsert, planMove, type OrderPlan } from "../../../domain/backend/floorplaces/placeOrder";
import { PlaceTickets } from "../../../domain/backend/floorplaces/tickets";
import { FloorWriteGuard, type FloorPlacePort, type FloorWriteOutcome } from "./FloorWriteGuard";
import { runOrder } from "./PresetPlaceOrdering";
import type { ReplacedContentStore } from "./ReplacedContentStore";

/** The Floor-side operations the place service needs, injected so tests use an in-memory Floor. */
export interface PresetPlacePort extends FloorPlacePort {
  list(setlist: number): Promise<PresetPlace[]>;
  /** Reads the bytes of a stored place. */
  readContent(place: PlaceRef): Promise<Uint8Array | null>;
  /** Writes bytes into an app-managed content file and returns its reference. */
  storeContent(name: string, bytes: Uint8Array): Promise<string>;
  /** Renames a place after the fingerprint matches and returns the place read back. */
  rename(place: PlaceRef, name: string, expected: PresetFingerprint): Promise<PresetPlace>;
  /** Setlist names by zero-based index. */
  setlistNames(): Promise<string[]>;
  /** Renames a setlist and confirms the new name by reading the list again. */
  renameSetlist(index: number, name: string): Promise<boolean>;
  /** The preset loaded in the editor and the content file of its bytes. */
  loaded(): Promise<{ identity: PresetIdentity; contentRef: string } | null>;
}

/** Builds the one `places` server message of a given kind. */
function places(event: PlacesEvent): ServerMessage {
  return { type: "places", places: event };
}

/** Returns a `no` places answer with its reason. */
function refusal(text: string): ServerMessage[] {
  return [places({ what: "no", text })];
}

/** Returns the `done` answer for a finished operation. */
function done(text: string): ServerMessage[] {
  return [places({ what: "done", ok: true, text })];
}

/** True when a loaded or shown identity still names the same place, name and content. */
function sameIdentity(current: PresetIdentity, seen: PresetIdentity): boolean {
  if (current.setlist !== seen.setlist || current.number !== seen.number || current.name !== seen.name) return false;
  const a = current.fingerprint;
  const b = seen.fingerprint;
  if (a === null || b === null) return true;
  return a.length === b.length && a.saveCount === b.saveCount && a.contentSum === b.contentSum;
}

export class PresetPlaceService {
  private readonly guard: FloorWriteGuard;
  private readonly clipboard = new PlaceClipboard();
  private readonly tickets = new PlaceTickets<Promise<ServerMessage[]>>();

  /** Creates the service over a place port and the store for replaced content. */
  constructor(
    private readonly port: PresetPlacePort,
    private readonly replaced: ReplacedContentStore,
  ) {
    this.guard = new FloorWriteGuard(port);
  }

  /** Answers one runtime-validated places action from the session dispatch. */
  async handle(request: PlacesRequest): Promise<ServerMessage[]> {
    if (request.what === "read") return this.read(request.setlist);
    if (request.what === "copy") return this.copy(request.from);
    if (request.what === "paste") return this.paste(request.to);
    if (request.what === "insert") return this.insert(request.at, request.after);
    if (request.what === "move") return this.move(request.from, request.at, request.after);
    if (request.what === "saveAs") return this.saveAs(request);
    if (request.what === "rename") return this.rename(request);
    if (request.what === "renameSetlist") return this.renameSetlist(request.setlist, request.name);
    if (request.what === "go") return this.go(request.ticket);
    if (request.what === "cancel") return this.cancel();
    return refusal("That place operation is not available yet.");
  }

  /** Reads every stored place of one setlist. */
  async read(setlist: number): Promise<ServerMessage[]> {
    return [places({ what: "list", setlist, places: await this.port.list(setlist) })];
  }

  /** Copies stored presets, holding their content as it is now; a later source write voids the copy. */
  async copy(from: readonly PlaceRef[]): Promise<ServerMessage[]> {
    const held: HeldPreset[] = [];
    for (const ref of from) {
      const here = await this.port.read(ref);
      if (here.state !== "valid" || !here.fingerprint)
        return refusal(`The place ${ref.setlist + 1}:${ref.number + 1} holds nothing that can be copied.`);
      const bytes = await this.port.readContent(ref);
      if (!bytes) return refusal(`The preset at ${ref.setlist + 1}:${ref.number + 1} could not be read.`);
      held.push({
        from: { ...ref },
        name: here.name,
        fingerprint: here.fingerprint,
        contentRef: await this.port.storeContent(here.name, bytes),
      });
    }
    if (!held.length) return refusal("Choose at least one preset to copy.");
    this.clipboard.hold(held);
    return [places({ what: "copied", from: held.map((item) => item.from) })];
  }

  /** Pastes the held copy at a place (a run of places when several were copied). */
  async paste(to: PlaceRef): Promise<ServerMessage[]> {
    const held = await this.currentCopy();
    if (typeof held === "string") return refusal(held);
    for (const [offset, item] of held.entries()) {
      const place = { setlist: to.setlist, number: to.number + offset };
      const answer = await this.overwrite(place, item.name, item.contentRef);
      if (typeof answer === "string") return refusal(answer);
    }
    return done(`Pasted ${held.length} preset${held.length === 1 ? "" : "s"}.`);
  }

  /** Returns the held copy while its sources still match the Floor, or the reason it is stale. */
  private async currentCopy(): Promise<HeldPreset[] | string> {
    const held = this.clipboard.peek();
    if (!held) return "Nothing has been copied.";
    const now = new Map<string, PresetFingerprint | null>();
    for (const item of held) {
      now.set(`${item.from.setlist}:${item.from.number}`, (await this.port.read(item.from)).fingerprint);
    }
    const stale = staleSource(held, (place) => now.get(`${place.setlist}:${place.number}`) ?? null);
    if (stale) return `The source preset ${stale.name} changed since it was copied; copy it again before pasting.`;
    return [...held];
  }

  /** Replaces one place with the given content after keeping the old content; a reason string is a refusal. */
  private async overwrite(place: PlaceRef, name: string, contentRef: string): Promise<true | string> {
    const here = await this.port.read(place);
    if (here.state === "damaged" || here.state === "unreadable")
      return `The place ${place.setlist + 1}:${place.number + 1} is damaged and is not written.`;
    if (here.state === "valid") {
      const bytes = await this.port.readContent(place);
      if (!bytes) return "The preset being replaced could not be read, so nothing was written.";
      await this.replaced.keep("preset", here.name, bytes);
    }
    const outcome = await this.guard.write(place, here.fingerprint, name, contentRef);
    return outcome.result === "confirmed" ? true : outcome.reason;
  }

  /** Inserts the held copy before or after a place, shifting what follows it down. */
  async insert(at: PlaceRef, after: boolean): Promise<ServerMessage[]> {
    const held = await this.currentCopy();
    if (typeof held === "string") return refusal(held);
    const slots = await this.port.list(at.setlist);
    const plan = planInsert(
      slots,
      at.number + (after ? 1 : 0),
      held.map((item) => item.name),
    );
    if (typeof plan === "string") return refusal(plan);
    return this.runOrderPlan(
      at.setlist,
      slots,
      plan,
      held.map((item) => item.contentRef),
    );
  }

  /** Moves stored presets to sit before or after a place in the same setlist. */
  async move(from: readonly PlaceRef[], at: PlaceRef, after: boolean): Promise<ServerMessage[]> {
    if (from.some((item) => item.setlist !== at.setlist)) return refusal("Moving is within one setlist.");
    const slots = await this.port.list(at.setlist);
    const plan = planMove(
      slots,
      from.map((item) => item.number),
      at.number,
      after,
    );
    if (typeof plan === "string") return refusal(plan);
    return this.runOrderPlan(at.setlist, slots, plan, []);
  }

  /** Runs a computed order plan and turns its result into a places answer. */
  private async runOrderPlan(
    setlist: number,
    slots: readonly PresetPlace[],
    plan: OrderPlan,
    copies: readonly string[],
  ): Promise<ServerMessage[]> {
    const result = await runOrder({
      port: this.port,
      guard: this.guard,
      replaced: this.replaced,
      setlist,
      slots,
      plan,
      copies,
    });
    return result.confirmed ? done(result.text) : refusal(result.text);
  }

  /** Saves the loaded preset to the chosen setlist place and name, after re-checking what was shown. */
  async saveAs(input: {
    setlist: number;
    number: number;
    name: string;
    seen: PresetIdentity;
  }): Promise<ServerMessage[]> {
    const loaded = await this.port.loaded();
    if (!loaded) return refusal("There is no loaded preset to save.");
    if (!sameIdentity(loaded.identity, input.seen))
      return refusal("The loaded preset changed since this dialog opened; nothing was written.");
    const place = { setlist: input.setlist, number: input.number };
    const here = await this.port.read(place);
    if (here.state === "damaged" || here.state === "unreadable") return refusal("A damaged place is not written.");
    if (here.state !== "valid") return this.writeSaved(place, here, loaded.contentRef, input.name);
    const ticket = this.tickets.ask(
      {
        title: "Replace this preset?",
        lines: [`${here.name} at ${input.setlist + 1}:${input.number + 1}`],
        button: "Replace",
      },
      () => this.writeSaved(place, here, loaded.contentRef, input.name),
    );
    return [
      places({ what: "ask", ticket: ticket.id, title: ticket.title, lines: ticket.lines, button: ticket.button }),
    ];
  }

  /** Writes a saved preset after keeping whatever the destination held. */
  private async writeSaved(
    place: PlaceRef,
    here: PresetPlace,
    contentRef: string,
    name: string,
  ): Promise<ServerMessage[]> {
    if (here.state === "valid") {
      const bytes = await this.port.readContent(place);
      if (!bytes) return refusal("The preset being replaced could not be read, so nothing was written.");
      await this.replaced.keep("preset", here.name, bytes);
    }
    const outcome = await this.guard.write(place, here.fingerprint, name, contentRef);
    return this.answer(outcome, `Saved “${name}”.`);
  }

  /** Renames a stored preset after its fingerprint still matches what the dialog showed. */
  async rename(input: {
    setlist: number;
    number: number;
    name: string;
    seen: PresetIdentity;
  }): Promise<ServerMessage[]> {
    const place = { setlist: input.setlist, number: input.number };
    const here = await this.port.read(place);
    if (here.state !== "valid" || !here.fingerprint) return refusal("That place holds no preset that can be renamed.");
    if (!sameIdentity({ ...place, name: here.name, fingerprint: here.fingerprint }, input.seen))
      return refusal("The preset changed since the name was shown; nothing was renamed.");
    const after = await this.port.rename(place, input.name, input.seen.fingerprint ?? here.fingerprint);
    if (after.name !== input.name) return refusal("The rename could not be confirmed by reading the place back.");
    return done(`Renamed to “${input.name}”.`);
  }

  /** Renames a setlist and confirms the new name by reading the setlist list again. */
  async renameSetlist(index: number, name: string): Promise<ServerMessage[]> {
    const confirmed = await this.port.renameSetlist(index, name);
    return confirmed ? done(`Setlist renamed to “${name}”.`) : refusal("The setlist name could not be confirmed.");
  }

  /** Runs the operation a ticket asked about, or answers that the confirmation is stale. */
  async go(ticket: string): Promise<ServerMessage[]> {
    const answer = this.tickets.go(ticket);
    return answer ? answer : refusal("That confirmation is no longer current.");
  }

  /** Voids a pending confirmation. */
  cancel(): ServerMessage[] {
    this.tickets.cancel();
    return done("Cancelled.");
  }

  /** Turns a write-guard outcome into the places `done` or `no` answer. */
  private answer(outcome: FloorWriteOutcome, success: string): ServerMessage[] {
    if (outcome.result === "confirmed") return done(success);
    return refusal(outcome.reason);
  }
}
