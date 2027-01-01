import { afterEach, describe, expect, it } from "vitest";
import { encode } from "@msgpack/msgpack";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { loadDemoCatalog } from "../../src/main/services/DemoCatalogLoader";
import { LiveSessionService } from "../../src/domain/backend/live";
import { FakeLiveEditor, liveDefaults, liveSymbolEntries } from "./fixtures/liveSessionFixture";

const temporary: string[] = [];

afterEach(() => {
  for (const folder of temporary.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function workspace(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hx-demo-catalog-"));
  temporary.push(root);
  return root;
}

function write(file: string, data: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
}

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(bytes);
  bytes.writeUInt32BE(width, 16);
  bytes.writeUInt32BE(height, 20);
  return bytes;
}

const definitions = [
  {
    symbolicID: "HD2_AmpTest",
    name: "Amp Default Name",
    category: 1,
    load: 30,
    load_stereo: 45,
    params: [
      { symbolicID: "Drive", name: "Drive", displayType: "drive", valueType: 1, min: 0, max: 1, default: 0.5 },
      { symbolicID: "Whole", name: "Whole", displayType: "whole", valueType: 0, min: 0, max: 128, default: 0 },
      { symbolicID: "@enabled" },
    ],
  },
  {
    symbolicID: "HD2_CabTest",
    name: "Cab Default Name",
    category: 2,
    load: 20,
    params: [{ symbolicID: "LowCut", name: "Low Cut", displayType: "lowcut", valueType: 1, min: 20, max: 500 }],
  },
];

const tree = {
  categories: [
    {
      name: "Amp",
      color: "0xFF0000",
      subcategories: [
        {
          id: "mono",
          name: "Mono",
          models: [
            {
              id: "HD2_AmpTest",
              name: "US Deluxe",
              image: "amp.png",
              params: [{ Drive: "Drive" }, { Whole: "Whole" }],
            },
          ],
        },
      ],
    },
    {
      name: "Cab",
      color: "0x0000FF",
      models: [{ id: "HD2_CabTest", name: "Cab 2x12", image: "cab.png", params: [{ LowCut: "Low Cut" }] }],
    },
  ],
};

const controls = {
  drive: { format: ["0", "10"], isDiscrete: true },
  whole: { format: ["0", "128"] },
  lowcut: { format: ["20", "500"] },
  input_type: { format: ["Multi", "USB"] },
  output_type: { format: ["Multi", "XLR"] },
  footswitchLED: { format: ["Red", "Blue"] },
};

function fixture(): {
  resources: string;
  renderer: string;
  realGear: string;
  env: NodeJS.ProcessEnv;
  settings: { showGearAs: string; realNames: boolean };
} {
  const root = workspace();
  const resources = path.join(root, "res");
  const renderer = path.join(root, "renderer");
  const realGear = path.join(root, "realgear");
  write(path.join(resources, "HelixModelDefs.bin"), encode(definitions));
  write(path.join(resources, "HX_ModelCatalog.bin"), encode(tree));
  write(path.join(resources, "HelixControls.json"), JSON.stringify(controls));
  write(
    path.join(renderer, "static", "img", "helix_model_icons", "icons.json"),
    JSON.stringify({
      icons: { "amp.png": { render: "amp_render", full: "full/amp_render.png" } },
    }),
  );
  write(path.join(renderer, "static", "img", "helix_model_icons", "hxedit", "amp.png"), png(128, 128));
  write(path.join(renderer, "static", "img", "helix_model_icons", "hxedit", "cab.png"), png(128, 128));
  write(path.join(renderer, "static", "img", "helix_model_icons", "full", "amp_render.png"), png(450, 450));
  write(path.join(realGear, "amp_render.png"), png(450, 450));
  write(
    path.join(renderer, "static", "img", "nam_capture_icons", "icons.json"),
    JSON.stringify({
      icons: [{ id: "amp_icon", group: "amp", keywords: ["mar"] }],
      generic: { amp: ["amp_icon"], rig: [], cab: [], pedal: [], other: [] },
    }),
  );
  write(
    path.join(renderer, "static", "img", "focus_backgrounds", "focus_backgrounds.json"),
    JSON.stringify({
      styles: [{ id: "stage", name: "Stage", group: "scene", background: "backgrounds/stage.png" }],
    }),
  );
  write(
    path.join(renderer, "static", "img", "focus_backgrounds", "styles.json"),
    JSON.stringify({
      stage: { plate: "stage.png", focus: [0.5, 0.4], zoom: 1.2, gain: 0.9 },
    }),
  );
  write(path.join(renderer, "static", "img", "focus_backgrounds", "backgrounds", "stage.png"), png(800, 480));
  write(path.join(renderer, "static", "img", "focus_backgrounds", "plates", "stage.png"), png(1024, 640));
  return {
    resources,
    renderer,
    realGear,
    env: { HX_EDIT_REAL_GEAR_ART: realGear },
    settings: { showGearAs: "real-named", realNames: true },
  };
}

describe("loadDemoCatalog", () => {
  it("builds the demo catalog from HX Edit files and the renderer picture folders", async () => {
    const { resources, renderer, env, settings } = fixture();
    const loaded = await loadDemoCatalog({ resources, rendererRoot: renderer, env, settings });
    const amp = loaded.catalog.models?.["HD2_AmpTest"];
    expect(amp).toMatchObject({ name: "US Deluxe", category: "Amp", key: "amp" });
    expect(amp?.params?.map((param) => param.id)).toEqual(["Drive", "Whole"]);
    expect(amp?.pictures).toEqual([
      "/assets/realgear/amp_render.png",
      "/assets/full/amp_render.png",
      "/assets/models/amp.png",
    ]);
    expect(amp?.scene).toBe("stage");
    expect(loaded.catalog.loads?.["HD2_AmpTest"]).toBe(30);
    expect(loaded.catalog.loadsStereo?.["HD2_AmpTest"]).toBe(45);
    expect(loaded.catalog.inputs).toEqual(["Multi", "USB"]);
    expect(loaded.catalog.outputs).toEqual(["Multi", "XLR"]);
    expect(loaded.catalog.ledColors).toEqual(["Red", "Blue"]);
    expect(loaded.catalog.captureTabs).toMatchObject({ Amp: ["NAM Amp", "NAM Amp + cab"] });
    expect(loaded.catalog.lists?.some((list) => list.name === "Amp")).toBe(true);
    const controls = loaded.catalog.controls as Record<string, unknown>;
    expect(controls["drive"]).toMatchObject({ format: ["0", "10"], isDiscrete: true });
    expect(loaded.catalog.pictures).toHaveProperty("model:amp.png");
  });

  it("uses the recorded real-gear variant subfolder instead of the shared parent", async () => {
    const { resources, renderer, realGear, env } = fixture();
    delete env.HX_EDIT_REAL_GEAR_ART;
    const shared = path.join(path.dirname(realGear), "art", "real-gear");
    write(path.join(shared, "named", "amp_render.png"), png(450, 450));
    write(path.join(shared, "plain", "amp_render.png"), png(450, 450));
    for (const choice of ["real-named", "real-plain"] as const) {
      const loaded = await loadDemoCatalog({
        resources,
        rendererRoot: renderer,
        env,
        settings: {
          showGearAs: choice,
          realNames: true,
          realGearArt: { folder: shared, variant: choice === "real-named" ? "plain" : "named" },
        },
      });
      expect(loaded.folders.realgear).toBe(path.join(shared, choice === "real-named" ? "named" : "plain"));
      expect(loaded.catalog.models?.["HD2_AmpTest"]?.pictures).toContain("/assets/realgear/amp_render.png");
    }
  });

  it("does not expose the downloaded real-gear folder for a 3D display choice", async () => {
    const { resources, renderer, realGear, env } = fixture();
    delete env.HX_EDIT_REAL_GEAR_ART;
    const shared = path.join(path.dirname(realGear), "art", "real-gear");
    write(path.join(shared, "named", "amp_render.png"), png(450, 450));
    const settings = {
      showGearAs: "real-3d",
      realNames: true,
      realGearArt: { folder: shared, variant: "named" },
    };
    const loaded = await loadDemoCatalog({ resources, rendererRoot: renderer, env, settings });
    expect(loaded.folders.realgear).toBeUndefined();
    expect(loaded.catalog.models?.["HD2_AmpTest"]?.pictures).not.toContain("/assets/realgear/amp_render.png");
    expect(loaded.catalog.models?.["HD2_AmpTest"]?.pictures).toContain("/assets/models/amp.png");
  });

  it("falls back per model when the chosen pack lacks that render, and accepts a direct custom folder", async () => {
    const { resources, renderer, realGear, env } = fixture();
    delete env.HX_EDIT_REAL_GEAR_ART;
    const shared = path.join(path.dirname(realGear), "art", "real-gear");
    write(path.join(shared, "named", "some_other_render.png"), png(450, 450));
    const missing = await loadDemoCatalog({
      resources,
      rendererRoot: renderer,
      env,
      settings: { showGearAs: "real-named", realNames: true, realGearArt: { folder: shared, variant: "named" } },
    });
    expect(missing.folders.realgear).toBe(path.join(shared, "named"));
    expect(missing.catalog.models?.["HD2_AmpTest"]?.pictures).not.toContain("/assets/realgear/amp_render.png");
    const custom = await loadDemoCatalog({
      resources,
      rendererRoot: renderer,
      env,
      settings: { showGearAs: "real-named", realNames: true, realGearArt: realGear },
    });
    expect(custom.folders.realgear).toBe(realGear);
    expect(custom.catalog.models?.["HD2_AmpTest"]?.pictures).toContain("/assets/realgear/amp_render.png");
  });

  it("finds a complete downloaded capture picture set in the application data folder", async () => {
    const { resources, renderer, realGear, env } = fixture();
    const dataFolder = path.join(path.dirname(realGear), "data");
    const full = path.join(dataFolder, "art", "nam-gear-art", "full");
    write(path.join(full, "amp_icon.png"), png(450, 450));
    const complete = await loadDemoCatalog({ resources, rendererRoot: renderer, env, dataFolder });
    expect(complete.folders.capturesfull).toBe(full);

    fs.rmSync(path.join(full, "amp_icon.png"));
    const incomplete = await loadDemoCatalog({ resources, rendererRoot: renderer, env, dataFolder });
    expect(incomplete.folders.capturesfull).toBeUndefined();
    expect(incomplete.folders.captures).toBe(path.join(renderer, "static", "img", "nam_capture_icons"));
  });

  it("builds scenes with optional plates and keeps the local asset URLs", async () => {
    const { resources, renderer, env } = fixture();
    const loaded = await loadDemoCatalog({ resources, rendererRoot: renderer, env });
    expect(loaded.catalog.scenes?.["stage"]).toMatchObject({
      name: "Stage",
      pictures: ["/assets/plates/stage.png", "/assets/scenes/stage.png"],
      w: 1024,
      h: 640,
      zoom: 1.2,
      gain: 0.9,
    });
    expect(loaded.folders).toMatchObject({
      models: path.join(renderer, "static", "img", "helix_model_icons", "hxedit"),
      full: path.join(renderer, "static", "img", "helix_model_icons", "full"),
      captures: path.join(renderer, "static", "img", "nam_capture_icons"),
      scenes: path.join(renderer, "static", "img", "focus_backgrounds", "backgrounds"),
      plates: path.join(renderer, "static", "img", "focus_backgrounds", "plates"),
    });
  });

  it("keeps the session options the NAM library needs", async () => {
    const { resources, renderer, env } = fixture();
    const loaded = await loadDemoCatalog({ resources, rendererRoot: renderer, env });
    expect(loaded.options.iconRules?.iconIds).toEqual(["amp_icon"]);
    expect(loaded.options.pickerGroups).toEqual([
      { label: "Amps", ids: ["amp_icon"] },
      {
        label: "Amp + cab",
        ids: [],
      },
      { label: "Cabs", ids: [] },
      { label: "Pedals", ids: [] },
      { label: "Other gear", ids: [] },
    ]);
    expect(loaded.options.pictures).toEqual({});
  });

  it("shares the loaded settings with the session so a look change keeps the gear choice", async () => {
    const { resources, renderer, env, settings } = fixture();
    const loaded = await loadDemoCatalog({ resources, rendererRoot: renderer, env, settings });
    expect(loaded.options.settings).toBe(settings);
    const saved: unknown[] = [];
    const session = new LiveSessionService(loaded.catalog, {
      ...loaded.options,
      editor: new FakeLiveEditor(),
      symbolEntries: liveSymbolEntries(),
      defaults: liveDefaults(),
      ports: { settings: { save: (value) => saved.push(value) } },
    });
    await session.handle({ name: "look", value: { scope: "default", category: "default", scene: "stage" } });
    expect(saved.at(-1)).toBe(settings);
    expect(settings.showGearAs).toBe("real-named");
    expect(settings.realNames).toBe(true);
  });
});
