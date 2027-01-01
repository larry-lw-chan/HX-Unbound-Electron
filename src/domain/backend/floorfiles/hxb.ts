// HX Edit's .hxb container: an "AF6L" header, zlib-packed parts and a 36-byte row table. This module owns
// only the container; the JSON content of the parts is shaped by the individual format codecs.

const HEAD_SIZE = 48;
const ROW_SIZE = 36;
const HXDI_AT = 24;
const FLOOR = 2162689;
const FILE_VERSION = 0x03800000;
const BUILD = 0x07d01f5e;
const LARGEST = 64 << 20;
const PLAIN = new Set(["HXDI", "DESC", "SLNM"]);

export interface HxbPart {
  tag: string;
  data: Uint8Array;
}

export interface HxbContainer {
  made: number;
  parts: HxbPart[];
}

/** Encodes 4 ASCII bytes in the order the file stores a tag (reversed). */
function tagBytes(tag: string): Uint8Array {
  const bytes = new TextEncoder().encode(tag.padEnd(4, "\0").slice(0, 4));
  return Uint8Array.from(bytes).reverse();
}

/** Reads a reversed 4-byte tag. */
function tagOf(bytes: Uint8Array): string {
  return new TextDecoder().decode(Uint8Array.from(bytes).reverse());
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

/** Inflates at most `limit` bytes; anything larger is a damaged backup. */
async function inflate(data: Uint8Array, limit: number): Promise<Uint8Array> {
  const stream = new DecompressionStream("deflate");
  const writer = stream.writable.getWriter();
  void writer.write(copied(data));
  void writer.close();
  const reader = stream.readable.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    total += next.value.length;
    if (total > limit) throw new Error("The backup part is larger than its stated size.");
    chunks.push(next.value);
  }
  return concat(chunks);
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

/** Writes a little-endian u64 into a DataView. */
function setU64(view: DataView, offset: number, value: number): void {
  view.setBigUint64(offset, BigInt(value), true);
}

/** Reads a little-endian u64. */
function getU64(view: DataView, offset: number): number {
  return Number(view.getBigUint64(offset, true));
}

interface EncodedBody {
  part: HxbPart;
  held: Uint8Array;
}

/** Compresses or copies every non-HXDI part. */
async function encodeBodies(parts: readonly HxbPart[]): Promise<EncodedBody[]> {
  const bodies: EncodedBody[] = [];
  for (const part of parts) {
    if (part.tag === "HXDI") continue;
    const held = PLAIN.has(part.tag) ? part.data : await deflate(part.data);
    bodies.push({ part, held });
  }
  return bodies;
}

/** Builds the 36-byte row for every part. */
function buildRows(parts: readonly HxbPart[], bodies: readonly EncodedBody[], tableAt: number): Uint8Array {
  const rows = new Uint8Array(ROW_SIZE * parts.length);
  const view = new DataView(rows.buffer);
  let at = HEAD_SIZE;
  for (const [index, part] of parts.entries()) {
    const body = bodies.find((entry) => entry.part === part);
    const held = body?.held ?? new Uint8Array(24);
    rows.set(tagBytes(part.tag), index * ROW_SIZE);
    setU64(view, index * ROW_SIZE + 4, part.tag === "HXDI" ? HXDI_AT : at);
    setU64(view, index * ROW_SIZE + 12, held.length);
    view.setUint32(index * ROW_SIZE + 20, body ? (PLAIN.has(part.tag) ? 0 : 1) : 0, true);
    setU64(view, index * ROW_SIZE + 24, part.tag === "HXDI" ? 24 : part.data.length);
    if (body) at += held.length;
  }
  void tableAt;
  return rows;
}

/** Builds the 48-byte AF6L header. */
function buildHeader(count: number, tableAt: number, made: number): Uint8Array {
  const header = new Uint8Array(HEAD_SIZE);
  const view = new DataView(header.buffer);
  header.set(new TextEncoder().encode("AF6L"), 0);
  view.setUint32(4, 1, true);
  view.setUint32(8, tableAt, true);
  view.setUint32(12, 0, true);
  view.setUint32(16, count, true);
  view.setUint32(20, 0, true);
  view.setUint32(24, FLOOR, true);
  view.setUint32(28, FILE_VERSION, true);
  view.setUint32(32, BUILD, true);
  view.setUint32(36, 0, true);
  view.setUint32(40, Math.trunc(made), true);
  view.setUint32(44, 0, true);
  return header;
}

/** Encodes a whole .hxb container. The HXDI row's bytes come from the header itself. */
export async function encodeHxbContainer(container: HxbContainer): Promise<Uint8Array> {
  const parts = container.parts.some((part) => part.tag === "HXDI")
    ? container.parts
    : [{ tag: "HXDI", data: new Uint8Array(24) }, ...container.parts];
  const bodies = await encodeBodies(parts);
  const tableAt = HEAD_SIZE + bodies.reduce((sum, body) => sum + body.held.length, 0);
  const rows = buildRows(parts, bodies, tableAt);
  const header = buildHeader(parts.length, tableAt, container.made);
  const out = new Uint8Array(tableAt + rows.length);
  out.set(header, 0);
  let at = HEAD_SIZE;
  for (const body of bodies) {
    out.set(body.held, at);
    at += body.held.length;
  }
  out.set(rows, tableAt);
  return out;
}

/** Decodes a whole .hxb container. A malformed or truncated file is refused. */
export async function decodeHxbContainer(data: Uint8Array): Promise<HxbContainer> {
  if (data.length < HEAD_SIZE) throw new Error("The backup is damaged, or no backup of HX Edit.");
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  if (new TextDecoder().decode(data.slice(0, 4)) !== "AF6L") throw new Error("The file is no backup of HX Edit.");
  if (view.getUint32(4, true) !== 1) throw new Error("The file is no backup of HX Edit.");
  if (view.getUint32(24, true) !== FLOOR) throw new Error("The backup is of another device, not of a Helix Floor.");
  const table = view.getUint32(8, true);
  const count = view.getUint32(16, true);
  const made = view.getUint32(40, true);
  const parts: HxbPart[] = [];
  for (let n = 0; n < count; n += 1) {
    const rowAt = table + n * ROW_SIZE;
    if (rowAt + ROW_SIZE > data.length) throw new Error("The backup is damaged.");
    const tag = tagOf(data.slice(rowAt, rowAt + 4));
    const at = getU64(view, rowAt + 4);
    const size = getU64(view, rowAt + 12);
    const packed = view.getUint32(rowAt + 20, true) !== 0;
    const plain = getU64(view, rowAt + 24);
    if (plain > LARGEST || at + size > data.length) throw new Error("The backup is damaged.");
    const held = data.slice(at, at + size);
    const part = packed ? await inflate(held, plain) : held;
    if (part.length !== plain) throw new Error("The backup is damaged.");
    parts.push({ tag, data: part });
  }
  return { made, parts };
}
