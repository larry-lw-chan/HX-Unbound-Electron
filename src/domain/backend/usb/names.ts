// Text helpers for the unit's NUL-terminated names and its raw preset bytes.

import { UsbArgumentError } from "./errors";

const textDecoder = new TextDecoder();

/** Decodes the name. */
export function decodeName(value: unknown): string {
  if (value instanceof Uint8Array) {
    const end = value.indexOf(0);
    return textDecoder.decode(end >= 0 ? value.subarray(0, end) : value);
  }
  if (typeof value === "string") {
    const end = value.indexOf("\0");
    return end >= 0 ? value.slice(0, end) : value;
  }
  return value ? String(value) : "";
}

/** Returns the IR text. */
export function irText(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return decodeName(value);
  return null;
}

/** Implements the `asciiField` helper in the names module. */
export function asciiField(name: string, width = 16): Uint8Array {
  const bytes = new Uint8Array(Math.max(width, name.length + 1));
  for (let index = 0; index < name.length; index++) {
    const code = name.charCodeAt(index);
    if (code > 0x7f) throw new UsbArgumentError("a Helix preset name is ASCII text");
    bytes[index] = code;
  }
  return bytes;
}

/** Checks whether the value is a byte array. */
