// HX Edit's .hxb container: an "AF6L" header, a 36-byte row table and zlib-packed blocks. This module
// owns only the container; the JSON content of the blocks is shaped by the backup mapping next to it.

const HEADER = 24;
const ROW = 36;
const VERSION = 1;
const LARGEST = 64 << 20;
/** Blocks that HX Edit stores without compression. */
const PLAIN = new Set(["IDXH", "MNLS"]);

export interface HxbPart {
  tag: string;
  data: Uint8Array;
  /** Force storage without zlib; the default compresses everything except the index and names. */
  plain?: boolean;
}

export interface HxbContainer {
  parts: HxbPart[];
}

/** Copies bytes into an ArrayBuffer-backed view for the web streams. */
function copied(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(data.byteLength));
  out.set(data);
  return out;
}

/** Compresses one zlib stream. */
async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream("deflate");
  const writer = stream.writable.getWriter();
  void writer.write(copied(data));
  void writer.close();
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Joins byte chunks. */
function concat(chunks: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

/** Inflates at most `limit` bytes; anything larger is a damaged backup. */
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate");
  const writer = stream.writable.getWriter();
  const feeding = (async () => {
    try {
      await writer.write(copied(data));
      await writer.close();
    } catch {
      // The reader rejects with the real error; this only keeps its counterpart from going unhandled.
    }
  })();
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.length;
    if (total > limit) throw new Error("The backup block is larger than its table says.");
    chunks.push(next.value);
  }
  await feeding;
  return concat(chunks);
}

/** Writes a tag into a 4-byte box, padding with NULs. */
function tagBytes(tag: string): Uint8Array {
  const out = new Uint8Array(4);
  out.set(new TextEncoder().encode(tag).slice(0, 4));
  return out;
}

/** Reads a 4-byte tag as text, trimming NUL padding. */
function tagText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes).replace(/\0+$/, "");
}

/** Reads a little-endian u64, refusing values JavaScript cannot hold exactly. */
function u64(view: DataView, offset: number): number {
  const value = view.getBigUint64(offset, true);
  if (value > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("The backup's sizes are out of range.");
  return Number(value);
}

/** Writes a little-endian u64. */
function setU64(view: DataView, offset: number, value: number): void {
  view.setBigUint64(offset, BigInt(value), true);
}

interface HeldPart {
  tag: string;
  stored: Uint8Array;
  plain: boolean;
  raw: number;
}

/** Compresses or copies each part, keeping the compressed flag the row records. */
async function holdParts(parts: readonly HxbPart[]): Promise<HeldPart[]> {
  const held: HeldPart[] = [];
  for (const part of parts) {
    const plain = part.plain ?? PLAIN.has(part.tag);
    held.push({ tag: part.tag, stored: plain ? part.data : await deflate(part.data), plain, raw: part.data.length });
  }
  return held;
}

/** Builds the 36-byte row table for the held blocks. */
function buildRows(held: readonly HeldPart[], tableAt: number): Uint8Array {
  const rows = new Uint8Array(ROW * held.length);
  const view = new DataView(rows.buffer);
  let at = HEADER;
  for (const [index, part] of held.entries()) {
    const row = index * ROW;
    rows.set(tagBytes(part.tag), row);
    setU64(view, row + 4, at);
    setU64(view, row + 12, part.stored.length);
    view.setUint32(row + 20, part.plain ? 0 : 1, true);
    setU64(view, row + 24, part.raw);
    at += part.stored.length;
  }
  if (at !== tableAt) throw new Error("The backup block table does not match its blocks.");
  return rows;
}

/** Encodes a whole .hxb container in HX Edit's canonical layout. */
export async function encodeHxbContainer(container: HxbContainer): Promise<Uint8Array> {
  const held = await holdParts(container.parts);
  const tableAt = held.reduce((sum, part) => sum + part.stored.length, HEADER);
  const rows = buildRows(held, tableAt);
  const out = new Uint8Array(tableAt + rows.length);
  const view = new DataView(out.buffer);
  out.set(new TextEncoder().encode("AF6L"), 0);
  view.setUint32(4, VERSION, true);
  setU64(view, 8, tableAt);
  setU64(view, 16, held.length);
  let at = HEADER;
  for (const part of held) {
    out.set(part.stored, at);
    at += part.stored.length;
  }
  out.set(rows, tableAt);
  return out;
}

interface Row {
  tag: string;
  at: number;
  size: number;
  plain: boolean;
  raw: number;
}

/** Reads one row of the block table, checking every field the canonical layout fixes. */
function readRow(view: DataView, bytes: Uint8Array, row: number, tableAt: number, next: number): Row {
  const at = row * ROW + tableAt;
  const tag = tagText(bytes.slice(at, at + 4));
  const offset = u64(view, at + 4);
  const size = u64(view, at + 12);
  const flags = view.getUint32(at + 20, true);
  const raw = u64(view, at + 24);
  if (flags > 1) throw new Error("The backup block has an unknown storage flag.");
  if (view.getUint32(at + 32, true) !== 0) throw new Error("The backup block has reserved data set.");
  if (raw > LARGEST || offset !== next || offset + size > tableAt)
    throw new Error("The backup blocks overlap, have gaps, or run into the table.");
  return { tag, at: offset, size, plain: flags === 0, raw };
}

/** Decodes a whole .hxb container; a malformed, overlapping or truncated file is refused. */
export async function decodeHxbContainer(data: Uint8Array): Promise<HxbContainer> {
  if (data.length < HEADER) throw new Error("The backup is damaged, or no backup of HX Edit.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (new TextDecoder().decode(data.slice(0, 4)) !== "AF6L") throw new Error("The file is no backup of HX Edit.");
  if (view.getUint32(4, true) !== VERSION) throw new Error("The backup is of an unknown HX Edit format.");
  const tableAt = u64(view, 8);
  const count = u64(view, 16);
  if (tableAt < HEADER || count * ROW !== data.length - tableAt)
    throw new Error("The backup block table is outside the file.");
  const parts: HxbPart[] = [];
  let next = HEADER;
  for (let index = 0; index < count; index += 1) {
    const row = readRow(view, data, index, tableAt, next);
    next = row.at + row.size;
    const held = data.slice(row.at, next);
    const body = row.plain ? held : await inflate(held, row.raw);
    if (body.length !== row.raw) throw new Error("The backup block is not the size its table says.");
    parts.push({ tag: row.tag, data: body, ...(row.plain ? { plain: true } : {}) });
  }
  if (next !== tableAt) throw new Error("The backup block data does not end at its table.");
  return { parts };
}
