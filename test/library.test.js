"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const { attachmentName } = require("../build/main/services/libraryFiles");
const { createLibrary } = require("../build/main/services/LibraryDialogService");

function tempDir(prefix = "hx-library-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function fakeDialog({ open = [], save = [] } = {}) {
  const calls = [];
  return {
    calls,
    async showOpenDialog(window, options) {
      calls.push({ kind: "open", options });
      return open.shift() || { canceled: true, filePaths: [] };
    },
    async showSaveDialog(window, options) {
      calls.push({ kind: "save", options });
      return save.shift() || { canceled: true };
    },
  };
}

function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, options = {}) => {
    calls.push({ url, options });
    for (const [pattern, reply] of routes) {
      if (url.includes(pattern)) return typeof reply === "function" ? reply(url, options) : reply;
    }
    return { ok: true, headers: { get: () => null }, json: async () => [] };
  };
  return { calls, fetchImpl };
}

function jsonReply(value, { ok = true, headers = {} } = {}) {
  return {
    ok,
    headers: { get: (name) => headers[name.toLowerCase()] || null },
    json: async () => value,
    arrayBuffer: async () => Uint8Array.from(Buffer.from(JSON.stringify(value))).buffer,
  };
}

function binaryReply(buffer, { ok = true, filename = null } = {}) {
  return {
    ok,
    headers: {
      get: (name) =>
        name.toLowerCase() === "content-disposition" && filename ? `attachment; filename="${filename}"` : null,
    },
    json: async () => [],
    arrayBuffer: async () => buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength),
  };
}

function fakeImage(size, png = Buffer.from("89504e470d0a1a0a", "hex")) {
  const changes = [];
  const make = (dimensions, record) => ({
    isEmpty: () => false,
    getSize: () => dimensions,
    resize(options) {
      record.push(options);
      return make({ width: options.width, height: options.height }, record);
    },
    toPNG: () => png,
  });
  return { image: make(size, changes), changes };
}

test("a chosen NAM capture is read and sent to the library", async () => {
  const folder = tempDir();
  const capture = path.join(folder, "Brit Gold.nam");
  fs.writeFileSync(capture, '{"architecture":"WaveNet"}');
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: [capture] }] });
  const { calls, fetchImpl } = fakeFetch([
    ["/api/library/import", jsonReply([{ type: "library", library: { rows: [] } }])],
  ]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  const messages = await library.choose({ kind: "nam" });
  assert.equal(messages[0].type, "library");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "http://127.0.0.1:9999/api/library/import?name=Brit%20Gold.nam");
  assert.equal(calls[0].options.method, "POST");
  assert.equal(calls[0].options.body.toString(), '{"architecture":"WaveNet"}');
});

test("files dropped on a drawer are read and sent to that drawer's import route", async () => {
  const folder = tempDir();
  const capture = path.join(folder, "Plexi.nam");
  const impulse = path.join(folder, "Vintage 4x12.wav");
  fs.writeFileSync(capture, '{"architecture":"WaveNet"}');
  fs.writeFileSync(impulse, "RIFF-wav-bytes");
  const { calls, fetchImpl } = fakeFetch([
    ["/api/library/capture", jsonReply([{ type: "state" }])],
    ["/api/library/ir", jsonReply([{ type: "state" }])],
  ]);
  const library = createLibrary({
    dialog: fakeDialog({}),
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl,
  });

  const captures = await library.importDropped({ kind: "captures", paths: [capture] });
  assert.equal(captures[0].type, "state");
  assert.equal(calls[0].url, "http://127.0.0.1:9999/api/library/capture?name=Plexi.nam");
  assert.equal(calls[0].options.body.toString(), '{"architecture":"WaveNet"}');

  const irs = await library.importDropped({ kind: "irs", paths: [impulse] });
  assert.equal(irs[0].type, "state");
  assert.equal(calls[1].url, "http://127.0.0.1:9999/api/library/ir?name=Vintage%204x12.wav");
  assert.equal(calls[1].options.body.toString(), "RIFF-wav-bytes");
});

test("a dropped file of the wrong kind is refused without a request", async () => {
  const folder = tempDir();
  const text = path.join(folder, "notes.txt");
  const ir = path.join(folder, "cab.wav");
  fs.writeFileSync(text, "notes");
  fs.writeFileSync(ir, "wav");
  const { calls, fetchImpl } = fakeFetch([]);
  const library = createLibrary({
    dialog: fakeDialog({}),
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl,
  });

  const capture = await library.importDropped({ kind: "captures", paths: [text, ir] });
  assert.ok(capture.every((message) => message.type === "notice"));
  const impulses = await library.importDropped({ kind: "irs", paths: [text] });
  assert.equal(impulses[0].type, "notice");
  assert.equal(calls.length, 0);
});

test("a drop request with no files or too many files is refused", async () => {
  const { calls, fetchImpl } = fakeFetch([]);
  const library = createLibrary({
    dialog: fakeDialog({}),
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl,
  });
  assert.equal((await library.importDropped({ kind: "captures", paths: [] }))[0].type, "notice");
  assert.equal((await library.importDropped({ kind: "nope", paths: ["/tmp/a.nam"] }))[0].type, "notice");
  const many = Array.from({ length: 201 }, (_, index) => `/tmp/${index}.nam`);
  assert.equal((await library.importDropped({ kind: "captures", paths: many }))[0].type, "notice");
  assert.equal(calls.length, 0);
});

test("a folder of captures is walked for .nam files, subfolders included", async () => {
  const folder = tempDir();
  fs.mkdirSync(path.join(folder, "sub"));
  fs.writeFileSync(path.join(folder, "one.nam"), "a");
  fs.writeFileSync(path.join(folder, "notes.txt"), "b");
  fs.writeFileSync(path.join(folder, "sub", "two.NAM"), "c");
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: [folder] }] });
  const { calls, fetchImpl } = fakeFetch([["/api/library/import", jsonReply([{ type: "library" }])]]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  await library.choose({ kind: "namFolder" });
  assert.deepEqual(
    calls.map((call) => decodeURIComponent(call.url.split("name=")[1])),
    ["one.nam", "two.NAM"],
  );
});

test("a cancelled dialog asks the backend for nothing", async () => {
  const { calls, fetchImpl } = fakeFetch([]);
  const dialog = fakeDialog({});
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });
  assert.deepEqual(await library.choose({ kind: "nam" }), []);
  assert.deepEqual(await library.choose({ kind: "namFolder" }), []);
  assert.deepEqual(await library.choose({ kind: "picture", id: "x" }), []);
  assert.equal(calls.length, 0);
});

test("a picture is shrunk to 256 px and sent as a PNG", async () => {
  const { image, changes } = fakeImage({ width: 1024, height: 512 }, Buffer.from("pixels"));
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: ["/tmp/amp.png"] }] });
  const { calls, fetchImpl } = fakeFetch([["/api/library/picture", jsonReply([{ type: "library" }])]]);
  const library = createLibrary({
    dialog,
    nativeImage: { createFromPath: () => image },
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl,
  });

  const messages = await library.choose({ kind: "picture", id: "abc" });
  assert.equal(messages[0].type, "library");
  assert.deepEqual(changes, [{ width: 256, height: 128, quality: "best" }]);
  assert.deepEqual(JSON.parse(calls[0].options.body), { id: "abc", data: Buffer.from("pixels").toString("base64") });
});

test("a small picture keeps its size", async () => {
  const { image, changes } = fakeImage({ width: 64, height: 64 });
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: ["/tmp/small.png"] }] });
  const { fetchImpl } = fakeFetch([["/api/library/picture", jsonReply([{ type: "library" }])]]);
  const library = createLibrary({
    dialog,
    nativeImage: { createFromPath: () => image },
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl,
  });
  await library.choose({ kind: "picture", id: "abc" });
  assert.deepEqual(changes, []);
});

test("a capture export is saved where the player chose, and a bad id is refused", async () => {
  const folder = tempDir();
  const target = path.join(folder, "hx-demo-capture.nam");
  const identity = "a".repeat(64);
  const dialog = fakeDialog({ save: [{ canceled: false, filePath: target }] });
  const { calls, fetchImpl } = fakeFetch([[`/api/library/${identity}.nam`, binaryReply(Buffer.from("capture-bytes"))]]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  const messages = await library.choose({ kind: "export", id: identity });
  assert.equal(messages[0].type, "notice");
  assert.equal(fs.readFileSync(target, "utf8"), "capture-bytes");

  const before = calls.length;
  const refused = await library.choose({ kind: "export", id: "not-an-id" });
  assert.equal(refused[0].type, "notice");
  assert.equal(calls.length, before);
});

test("a Helix file is sent to the backend whole", async () => {
  const folder = tempDir();
  const file = path.join(folder, "Set List.hls");
  fs.writeFileSync(file, "helix-bytes");
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: [file] }] });
  const { calls, fetchImpl } = fakeFetch([["/api/native/import", jsonReply([{ type: "state" }])]]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  const messages = await library.openNative();
  assert.equal(messages[0].type, "state");
  assert.equal(calls[0].url, "http://127.0.0.1:9999/api/native/import?name=Set%20List.hls");
  assert.equal(calls[0].options.body.toString(), "helix-bytes");
});

test("an imported preset JSON is sent to the backend and acknowledged", async () => {
  const folder = tempDir();
  const file = path.join(folder, "preset.json");
  fs.writeFileSync(file, JSON.stringify({ blocks: [], values: {} }));
  const dialog = fakeDialog({
    open: [
      { canceled: false, filePaths: [file] },
      { canceled: false, filePaths: [file] },
    ],
  });
  const { calls, fetchImpl } = fakeFetch([["/api/preset", jsonReply([{ type: "state" }])]]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  const messages = await library.importJson();
  assert.equal(messages[0].type, "state");
  assert.equal(messages.at(-1).type, "notice");
  assert.deepEqual(JSON.parse(calls[0].options.body), { blocks: [], values: {} });

  fs.writeFileSync(file, "not json");
  const invalid = await library.importJson();
  assert.equal(calls.length, 1);
  assert.equal(invalid.length, 1);
  assert.equal(invalid[0].type, "notice");
});

test("the preset and the HLX export are written where the player chose", async () => {
  const folder = tempDir();
  const jsonTarget = path.join(folder, "preset.json");
  const hlxTarget = path.join(folder, "setlist.hlx");
  const dialog = fakeDialog({
    save: [
      { canceled: false, filePath: jsonTarget },
      { canceled: false, filePath: hlxTarget },
    ],
  });
  const { calls, fetchImpl } = fakeFetch([
    ["/api/preset.json", binaryReply(Buffer.from('{"blocks":[]}'), { filename: "hx-edit-unbound-demo.json" })],
    ["/api/native/export.hls", binaryReply(Buffer.from("hlx-bytes"), { filename: "hx-edit-unbound-demo.hlx" })],
  ]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });

  await library.exportPreset();
  assert.equal(fs.readFileSync(jsonTarget, "utf8"), '{"blocks":[]}');
  await library.exportHls();
  assert.equal(fs.readFileSync(hlxTarget, "utf8"), "hlx-bytes");
  assert.equal(calls.length, 2);
  const save = dialog.calls.at(-1).options;
  assert.match(save.defaultPath, /hx-edit-unbound-demo\.hlx$/);
  assert.deepEqual(save.filters, [{ name: "Helix preset", extensions: ["hlx"] }]);

  // the offline demo's export is still a setlist, whatever the last import was
  const demoHls = path.join(folder, "demo-setlist.hls");
  const demoDialog = fakeDialog({ save: [{ canceled: false, filePath: demoHls }] });
  const demoFetch = fakeFetch([
    ["/api/native/export.hls", binaryReply(Buffer.from("hls-bytes"), { filename: "hx-edit-unbound-demo.hls" })],
  ]);
  const demoLibrary = createLibrary({
    dialog: demoDialog,
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl: demoFetch.fetchImpl,
  });
  await demoLibrary.exportHls();
  assert.equal(fs.readFileSync(demoHls, "utf8"), "hls-bytes");
  assert.deepEqual(demoDialog.calls.at(-1).options.filters, [{ name: "Helix setlist", extensions: ["hls"] }]);
});

test("an HLX export with nothing native loaded shows the backend's notice instead of a dialog", async () => {
  const dialog = fakeDialog({});
  const { fetchImpl } = fakeFetch([
    ["/api/native/export.hls", jsonReply([{ type: "notice", text: "Import a HLS first" }], { ok: false })],
  ]);
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });
  const messages = await library.exportHls();
  assert.equal(messages[0].type, "notice");
  assert.equal(dialog.calls.length, 0);
});

test("the attachment filename is read from the header", () => {
  assert.equal(attachmentName('attachment; filename="hx-edit-unbound-demo.json"'), "hx-edit-unbound-demo.json");
  assert.equal(attachmentName("attachment; filename=plain.hls"), "plain.hls");
  assert.equal(attachmentName(null), null);
});

test("an unknown choose kind is answered with a notice", async () => {
  const dialog = fakeDialog({});
  const library = createLibrary({
    dialog,
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl: async () => jsonReply([]),
  });
  const messages = await library.choose({ kind: "something-else" });
  assert.equal(messages[0].type, "notice");
  assert.equal(dialog.calls.length, 0);
});

test("the parity choose kinds hand the chosen setlist and bundle files to the page", async () => {
  const folder = tempDir();
  const hlxTarget = path.join(folder, "preset.hlx");
  const hls = path.join(folder, "Set List.hls");
  const backupTarget = path.join(folder, "Floor.hxb");
  fs.writeFileSync(hls, "helix-bytes");
  const dialog = fakeDialog({
    save: [
      { canceled: false, filePath: hlxTarget },
      { canceled: false, filePath: backupTarget },
    ],
    open: [{ canceled: false, filePaths: [hls] }],
  });
  const library = createLibrary({
    dialog,
    nativeImage: {},
    baseUrl: "http://127.0.0.1:9999/",
    fetchImpl: async () => jsonReply([]),
  });

  const chosen = await library.choose({ kind: "exportPreset", seen: { setlist: 0, number: 3 } });
  assert.equal(chosen[0].type, "fileChosen");
  assert.deepEqual(chosen[0].request, {
    what: "exportPreset",
    paths: [hlxTarget],
    seen: { setlist: 0, number: 3 },
  });
  assert.deepEqual(dialog.calls[0].options.filters[0].extensions, ["hlx"]);

  const bundle = await library.choose({ kind: "importSetlist" });
  assert.equal(bundle[0].type, "fileChosen");
  assert.deepEqual(bundle[0].request, { what: "importSetlist", paths: [hls] });
  assert.deepEqual(dialog.calls[1].options.filters[0].extensions, ["hls"]);

  const backed = await library.choose({ kind: "backup" });
  assert.equal(backed[0].type, "backupChosen");
  assert.deepEqual(backed[0].request, { what: "create", path: backupTarget });
  assert.deepEqual(dialog.calls[2].options.filters[0].extensions, ["hxb"]);
});

test("a failed library request reports the server status instead of parsing its body", async () => {
  const folder = tempDir();
  const capture = path.join(folder, "Brit Gold.nam");
  fs.writeFileSync(capture, '{"architecture":"WaveNet"}');
  const dialog = fakeDialog({ open: [{ canceled: false, filePaths: [capture] }] });
  let parsed = false;
  const fetchImpl = async () => ({
    ok: false,
    status: 503,
    headers: { get: () => null },
    json: async () => {
      parsed = true;
      return [];
    },
  });
  const library = createLibrary({ dialog, nativeImage: {}, baseUrl: "http://127.0.0.1:9999/", fetchImpl });
  const messages = await library.choose({ kind: "nam" });
  assert.equal(parsed, false);
  assert.equal(messages[0].type, "notice");
  assert.match(messages[0].text, /503/);
});
