// Builds the per-block NAM version selector from the Workbench state: the selected capture's identity
// and which of the amp's versions are present on the Floor.

import type { CaptureKind } from "../../../shared/types/floorFirmware";
import type { InspectorState } from "../models";
import { AMP_VERSION_NAMES, AMP_VERSION_ORDER } from "./AmpNumberView";

const BLOCK_VERSIONS: Readonly<Record<string, CaptureKind>> = {
  HD2_AmpNAMLite: "original",
  HD2_AmpNAMLite16: "light16",
  HD2_AmpNAMLite14: "light14",
  HD2_AmpNAMPedal: "pedal",
  HD2_AmpNAMA2Full: "full",
};

const CAPTURE_KINDS: ReadonlySet<string> = new Set(AMP_VERSION_ORDER);

interface BlockVersionChoice {
  key: CaptureKind;
  label: string;
  current: boolean;
  available: boolean;
}

export interface BlockVersionView {
  identity: string;
  current: CaptureKind;
  choices: BlockVersionChoice[];
}

interface CaptureRow {
  slot?: number;
  id?: unknown;
  variant?: unknown;
}

/** The capture identity and version a row names, whether it is an original, an IR version or a store version. */
function rowVersion(row: CaptureRow): { identity: string; key: CaptureKind } | null {
  const id = typeof row.id === "string" ? row.id : "";
  if (!id) return null;
  const variant =
    typeof row.variant === "string" && CAPTURE_KINDS.has(row.variant) ? (row.variant as CaptureKind) : null;
  if (variant) return { identity: id, key: variant };
  for (const key of AMP_VERSION_ORDER) {
    if (key !== "original" && id.endsWith(`:${key}`)) return { identity: id.slice(0, -key.length - 1), key };
  }
  return { identity: id, key: "original" };
}

/** The versions offered for one NAM block, or null when the block has no capture to describe. */
export function blockVersionView(
  block: { model?: string; slot?: number },
  state: InspectorState | null,
): BlockVersionView | null {
  const current = BLOCK_VERSIONS[block.model ?? ""];
  if (!current || !state || typeof block.slot !== "number") return null;
  const rows = [...(state.captures || []), ...(state.versionCaptures || [])] as CaptureRow[];
  const named = rows.flatMap((row) => {
    const version = rowVersion(row);
    return version ? [{ row, ...version }] : [];
  });
  const active =
    named.find((item) => item.row.slot === block.slot && item.key === current) ??
    named.find((item) => item.row.slot === block.slot);
  if (!active) return null;
  const available = new Set(named.filter((item) => item.identity === active.identity).map((item) => item.key));
  available.add(current);
  const choices = AMP_VERSION_ORDER.map((key) => ({
    key,
    label: AMP_VERSION_NAMES[key],
    current: key === current,
    available: available.has(key),
  }));
  return { identity: active.identity, current, choices };
}
