"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { buildTemplate } = require("../build/main/app/MenuBuilder");

function actionRecorder(seen) {
  return new Proxy(
    {},
    {
      get: (_target, name) => () => {
        seen.push(String(name));
      },
    },
  );
}

function labels(template) {
  return template.flatMap((menu) => (menu.submenu || []).map((item) => item.label).filter(Boolean));
}

function roles(template) {
  return template.flatMap((menu) => (menu.submenu || []).map((item) => item.role).filter(Boolean));
}

function item(template, label) {
  for (const menu of template) {
    const hit = (menu.submenu || []).find((entry) => entry.label === label);
    if (hit) return hit;
  }
  return null;
}

test("the menus offer the library files, the Tuner and the TONE3000 key, wired to the app actions", () => {
  const seen = [];
  const template = buildTemplate({
    actions: actionRecorder(seen),
    isMac: true,
    devTools: false,
    appName: "HX Edit Unbound",
  });
  const names = labels(template);
  for (const wanted of [
    "Import NAM Captures…",
    "Import a Folder of NAM Captures…",
    "Open Helix File (HLX, HLS, HLB)…",
    "Import Preset JSON…",
    "Export Preset JSON…",
    "Export Helix File…",
    "Import Setlist (HLS)…",
    "Import Bundle (HLB)…",
    "Import Presets (HLX)…",
    "Export Setlist (HLS)…",
    "Export Bundle (HLB)…",
    "Export Preset (HLX)…",
    "Create Backup (HXB)…",
    "Extract Backup…",
    "Restore Backup…",
    "Tuner",
    "TONE3000 Publishable Key…",
    "Reveal Data Folder",
    "Switch Demo Preset",
  ]) {
    assert.ok(names.includes(wanted), wanted);
  }
  item(template, "Tuner").click();
  item(template, "TONE3000 Publishable Key…").click();
  item(template, "Import NAM Captures…").click();
  item(template, "Import Setlist (HLS)…").click();
  item(template, "Export Bundle (HLB)…").click();
  item(template, "Create Backup (HXB)…").click();
  item(template, "Extract Backup…").click();
  item(template, "Restore Backup…").click();
  assert.deepEqual(seen, [
    "tuner",
    "toneKey",
    "importNam",
    "importSetlistFile",
    "exportBundleFile",
    "backupCreate",
    "backupExtract",
    "backupRestore",
  ]);
});

test("the File menu offers reloading the preset from the Helix on USB", () => {
  const seen = [];
  const template = buildTemplate({
    actions: actionRecorder(seen),
    isMac: true,
    devTools: false,
    appName: "HX Edit Unbound",
  });
  const reload = item(template, "Reload From Helix Floor");
  assert.ok(reload, "Reload From Helix Floor is in the menus");
  reload.click();
  assert.deepEqual(seen, ["reloadFloor"]);
});

test("developer tools and reload stay out of release builds", () => {
  const release = buildTemplate({
    actions: actionRecorder([]),
    isMac: true,
    devTools: false,
    appName: "HX Edit Unbound",
  });
  assert.ok(!roles(release).includes("toggleDevTools"));
  assert.ok(!roles(release).includes("reload"));
  const dev = buildTemplate({ actions: actionRecorder([]), isMac: true, devTools: true, appName: "HX Edit Unbound" });
  assert.ok(roles(dev).includes("toggleDevTools"));
  assert.ok(roles(dev).includes("reload"));
});

test("the app menu is macOS-only and File closes the window on macOS, quits elsewhere", () => {
  const mac = buildTemplate({ actions: actionRecorder([]), isMac: true, devTools: false, appName: "HX Edit Unbound" });
  const win = buildTemplate({ actions: actionRecorder([]), isMac: false, devTools: false, appName: "HX Edit Unbound" });
  assert.equal(mac[0].label, "HX Edit Unbound");
  assert.equal(win[0].label, "File");
  assert.ok(roles(mac).includes("quit"));
  assert.ok(roles(win).includes("quit"));
  assert.ok(roles(mac).includes("close"));
});

test("the Help menu offers Check for Updates and calls the checkUpdates action", () => {
  const seen = [];
  const template = buildTemplate({
    actions: actionRecorder(seen),
    isMac: true,
    devTools: false,
    appName: "HX Edit Unbound",
  });
  const hit = item(template, "Check for Updates…");
  assert.ok(hit, "Check for Updates is in the Help menu");
  hit.click();
  assert.deepEqual(seen, ["checkUpdates"]);
});

test("the Workbench menu opens Command Center, Global EQ and Favorites", () => {
  const seen = [];
  const template = buildTemplate({
    actions: actionRecorder(seen),
    isMac: true,
    devTools: false,
    appName: "HX Edit Unbound",
  });
  for (const label of ["Command Center…", "Global EQ…", "Favorites…"]) assert.ok(item(template, label), label);
  item(template, "Command Center…").click();
  item(template, "Global EQ…").click();
  item(template, "Favorites…").click();
  assert.deepEqual(seen, ["commandCenter", "globalEq", "favorites"]);
});
