// Pack table rows for the Art-pack page, derived from the local store and the last Floor side.

import type { FloorPackDownload } from "../../../domain/backend/live/floor/types";
import type { FloorInstalled, FloorStateOptions } from "./FloorState";
import { record, type FloorComparison, type Packs } from "./FloorComparison";

/** Implements the `pcCell` helper in the floor pack rows module. */
function pcCell(variant: string, have: { installed: boolean; date?: string }, art: FloorPackDownload | null): Packs {
  const size = variant === "named" ? 246505714 : 246317851;
  if (art && art.variant === variant) {
    if (art.running) {
      return {
        state: art.phase === "unzipping" ? "unpacking" : "downloading",
        done: art.done,
        total: art.total,
      };
    }
    if (art.cancelled) return { state: "failed", error: "Download stopped.", size };
    if (art.error) return { state: "failed", error: art.error, size };
  }
  return have.installed ? { state: "installed", date: have.date ?? null, size } : { state: "not-downloaded", size };
}

/** Implements the `captureCell` helper in the floor pack rows module. */
function captureCell(have: FloorInstalled["captures"], art: FloorPackDownload | null): Packs {
  const size = 35797418;
  if (art && art.variant === "captures") {
    if (art.running) {
      return {
        state: art.phase === "unzipping" ? "unpacking" : "downloading",
        done: art.done,
        total: art.total,
      };
    }
    if (art.cancelled) return { state: "failed", error: "Download stopped.", size };
    if (art.error) return { state: "failed", error: art.error, size };
  }
  return have?.installed
    ? { state: "installed", date: have.date ?? null, size, count: have.count ?? 0 }
    : { state: "not-downloaded", size };
}

/** Implements the `floorCell` helper in the floor pack rows module. */
function floorCell(on: boolean, source: string, partial: boolean, extra: Packs = {}): Packs {
  if (source === "none") return { state: "unknown" };
  if (partial) return { state: "partial", stale: source === "record" };
  return { ...extra, state: on ? "on" : "not-on", stale: source === "record" };
}

/** Implements the `gearRow` helper in the floor pack rows module. */
function gearRow(
  options: FloorStateOptions,
  variant: "named" | "plain",
  source: string,
  want: string | null,
  overlay: Packs | null,
  known: boolean,
): Packs {
  const shown = overlay === null ? null : (overlay["variant"] ?? "named");
  return {
    id: `real-${variant}`,
    kind: "gear",
    group: "helix",
    in_use: want === variant,
    pc: pcCell(variant, options.installed[variant] ?? { installed: false }, options.art),
    floor: floorCell(known && shown === variant, source, options.partial, {
      showing: true,
      count: overlay?.["count"] ?? null,
    }),
  };
}

/** Implements the `captureRow` helper in the floor pack rows module. */
function captureRow(
  options: FloorStateOptions,
  side: { source: string; packs: Packs | null },
  diff: FloorComparison,
  known: boolean,
): Packs {
  const cell = diff.unknown.includes("captures")
    ? { state: "unknown" }
    : diff.set
      ? { state: "not-on", have: diff.set["floor"], of: diff.set["of"], older: true }
      : floorCell(known, side.source, options.partial);
  return {
    id: "capture-set",
    kind: "set",
    group: "captures",
    in_use: options.store.captures > 0,
    count: options.store.captureSetExpected,
    pc: captureCell(options.installed.captures, options.art),
    floor: cell,
    mine: {
      state: known ? (diff.set ? "not-on" : "on") : "unknown",
      count: options.store.captures,
      slots: [],
      links: [],
    },
  };
}

/** Implements the `scenesRow` helper in the floor pack rows module. */
function scenesRow(options: FloorStateOptions, side: { source: string }, diff: FloorComparison): Packs {
  return {
    id: "scenes",
    kind: "scenes",
    group: "backgrounds",
    in_use: true,
    pc: { state: "built-in", count: options.store.sceneIds.length },
    floor: floorCell(diff.scenes.length === 0, side.source, options.partial, { new: diff.scenes.length }),
  };
}

/** Implements the `rowsFor` helper in the floor pack rows module. */
export function rowsFor(
  options: FloorStateOptions,
  side: { source: string; packs: Packs | null },
  diff: FloorComparison,
): Packs[] {
  const want = options.store.choice === "real-named" ? "named" : options.store.choice === "real-plain" ? "plain" : null;
  const overlay = record(record(side.packs?.["gear"])?.["overlay"]);
  const known = side.source === "read" || side.source === "record";
  const rows: Packs[] = [
    gearRow(options, "named", side.source, want, overlay, known),
    gearRow(options, "plain", side.source, want, overlay, known),
    {
      id: "3d",
      kind: "gear",
      group: "helix",
      in_use: want === null,
      pc: { state: "built-in" },
      floor: floorCell(known && !overlay, side.source, options.partial, { showing: !overlay }),
    },
  ];
  rows.push(captureRow(options, side, diff, known), scenesRow(options, side, diff));
  return rows;
}
