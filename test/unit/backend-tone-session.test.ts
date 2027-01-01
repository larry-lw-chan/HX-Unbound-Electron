import { describe, expect, it } from "vitest";

import {
  API,
  ToneError,
  ToneSession,
  ToneSessionPort,
  createToneClient,
  exchangeToneCode,
  fetchTone,
  modelsQuery,
  readToneUrl,
  toneApiUrl,
  type ToneBrowserOpener,
  type ToneCaptureDetails,
  type ToneClient,
  type ToneConverter,
  type ToneFetch,
  type ToneFetchInit,
  type ToneFetchResponse,
  type ToneLibraryAdapter,
  type ToneSessionOptions,
  type ToneStatus,
} from "../../src/domain/backend/tone3000";

const TONE = {
  id: 42,
  name: "Tone name",
  gear: "amp-cab",
  format: "nam",
  url: "https://www.tone3000.com/tones/42",
};
const MODEL = {
  id: 12345,
  name: "Plexi Clean",
  architecture_version: 2,
  model_url: "https://www.tone3000.com/api/v1/models/12345/download",
};
const KEY = "t3k_pub_test_key";
const NAM = new TextEncoder().encode(
  JSON.stringify({
    version: "0.5.4",
    architecture: "WaveNet",
    config: {},
    weights: [0.1, 0.2],
    metadata: { name: "Captured amp", gear_type: "amp" },
  }),
);
const WAV = new Uint8Array([0x52, 0x49, 0x46, 0x46]);

interface SetupOptions {
  select?: ToneClient["select"];
  getTone?: ToneClient["getTone"];
  download?: ToneClient["download"];
  addData?: ToneLibraryAdapter["addData"];
  registerPayload?: ToneLibraryAdapter["registerPayload"];
  remove?: ToneLibraryAdapter["remove"];
  convert?: ToneConverter["convert"];
  prepare?: ToneSessionOptions["prepare"];
  train?: ToneSessionOptions["train"];
  links?: ToneSessionOptions["links"];
  mode?: string;
  readPublishableKey?: () => string;
  keyLocation?: string;
  openBrowser?: ToneBrowserOpener;
}

interface SetupResult {
  session: ToneSession;
  client: ToneClient;
  selectCalls: Array<{ clientId: string; signal: AbortSignal; openBrowser: ToneBrowserOpener }>;
  getToneCalls: Array<{ toneId: number; token: string }>;
  downloadCalls: Array<{ url: string; token: string }>;
  adds: Array<{ data: Uint8Array; fileName: string; details: ToneCaptureDetails }>;
  removed: string[];
  registered: Array<{ identity: string; wav: Uint8Array }>;
  convertCalls: Array<{ data: Uint8Array; fileName: string }>;
  rememberCalls: Array<{ modelId: number; url: string }>;
}

function setup(options: SetupOptions = {}): SetupResult {
  const selectCalls: SetupResult["selectCalls"] = [];
  const getToneCalls: SetupResult["getToneCalls"] = [];
  const downloadCalls: SetupResult["downloadCalls"] = [];
  const adds: SetupResult["adds"] = [];
  const removed: string[] = [];
  const registered: SetupResult["registered"] = [];
  const convertCalls: SetupResult["convertCalls"] = [];
  const rememberCalls: SetupResult["rememberCalls"] = [];
  const client: ToneClient = {
    select: async (clientId, signal, openBrowser) => {
      selectCalls.push({ clientId, signal, openBrowser });
      if (options.select) return await options.select(clientId, signal, openBrowser);
      return { toneId: 42, token: "token-1" };
    },
    getTone: async (toneId, token) => {
      getToneCalls.push({ toneId, token });
      if (options.getTone) return await options.getTone(toneId, token);
      return { tone: { ...TONE }, models: [{ ...MODEL }] };
    },
    download: async (url, token) => {
      downloadCalls.push({ url, token });
      if (options.download) return await options.download(url, token);
      return NAM;
    },
  };
  const library: ToneLibraryAdapter = {
    addData: async (data, fileName, details) => {
      adds.push({ data, fileName, details });
      if (options.addData) return await options.addData(data, fileName, details);
      return { identity: "capture-1", isNew: true };
    },
    registerPayload: async (identity, wav) => {
      registered.push({ identity, wav });
      if (options.registerPayload) await options.registerPayload(identity, wav);
    },
    remove: async (identity) => {
      removed.push(identity);
      if (options.remove) await options.remove(identity);
    },
  };
  const converter: ToneConverter = {
    convert: async (data, fileName) => {
      convertCalls.push({ data, fileName });
      if (options.convert) return await options.convert(data, fileName);
      return WAV;
    },
  };
  const links = options.links ?? {
    remember: (modelId: number, url: string) => {
      rememberCalls.push({ modelId, url });
      return true;
    },
  };
  const session = new ToneSession({
    client,
    library,
    converter,
    readPublishableKey: options.readPublishableKey ?? (() => KEY),
    keyLocation: options.keyLocation,
    openBrowser: options.openBrowser ?? (() => true),
    prepare: options.prepare,
    mode: options.mode,
    train: options.train,
    links,
  });
  return {
    session,
    client,
    selectCalls,
    getToneCalls,
    downloadCalls,
    adds,
    removed,
    registered,
    convertCalls,
    rememberCalls,
  };
}

async function until(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 100 && !condition(); attempt += 1) await Promise.resolve();
  if (!condition()) throw new Error("condition was not reached");
}

function abortableSelect(): ToneClient["select"] {
  return (_clientId, signal) =>
    new Promise((resolve) => {
      if (signal.aborted) resolve(null);
      else signal.addEventListener("abort", () => resolve(null), { once: true });
    });
}

describe("ToneSession selection flow", () => {
  it("downloads, adds, converts, registers and remembers the link", async () => {
    const opener: ToneBrowserOpener = () => true;
    const result = setup({ openBrowser: opener });
    expect(result.session.choose()).toBe(true);
    const status = await result.session.wait();
    expect(status).toEqual<ToneStatus>({
      running: false,
      done: true,
      text: "Added Plexi Clean 12345 to the NAM library.",
      error: "",
      cancelled: false,
      tone_id: 42,
      tone_name: "Tone name",
      model_id: 12345,
      model_name: "Plexi Clean 12345",
      identity: "capture-1",
    });
    expect(result.selectCalls[0]).toMatchObject({ clientId: KEY, openBrowser: opener });
    expect(result.getToneCalls).toEqual([{ toneId: 42, token: "token-1" }]);
    expect(result.downloadCalls).toEqual([{ url: MODEL.model_url, token: "token-1" }]);
    expect(result.adds[0]).toMatchObject({
      data: NAM,
      fileName: "Plexi Clean 12345.nam",
      details: { name: "Plexi Clean 12345", gear: "amp-cab", source: TONE.url },
    });
    expect(result.convertCalls).toEqual([{ data: NAM, fileName: "Plexi Clean 12345.nam" }]);
    expect(result.registered).toEqual([{ identity: "capture-1", wav: WAV }]);
    expect(result.rememberCalls).toEqual([{ modelId: 12345, url: TONE.url }]);
    expect(JSON.parse(JSON.stringify(status))).toEqual(status);
    const snapshot = result.session.status;
    snapshot.running = true;
    expect(result.session.status.running).toBe(false);
  });

  it("chooses the first compatible A2 model", async () => {
    const result = setup({
      getTone: () =>
        Promise.resolve({
          tone: { ...TONE },
          models: [
            { ...MODEL, id: 1, name: "Old architecture", architecture_version: 3 },
            { ...MODEL, id: 2, name: "First A2", architecture_version: "2" },
            { ...MODEL, id: 3, name: "Second A2", architecture_version: 2 },
          ],
        }),
    });
    expect(result.session.choose()).toBe(true);
    const status = await result.session.wait();
    expect(status.error).toBe("");
    expect(status.model_id).toBe(2);
    expect(status.model_name).toBe("First A2 2");
    expect(result.adds[0]?.details.name).toBe("First A2 2");
    expect(result.downloadCalls[0]?.url).toBe(MODEL.model_url);
  });

  it("uses the trimmed environment or saved key only when it is a Publishable Key", async () => {
    const result = setup({
      readPublishableKey: () => "\n  t3k_pub_saved  \n",
      select: () => Promise.resolve(null),
    });
    expect(result.session.choose()).toBe(true);
    const status = await result.session.wait();
    expect(result.selectCalls[0]?.clientId).toBe("t3k_pub_saved");
    expect(status).toMatchObject({ done: true, running: false, cancelled: false, error: "", tone_id: null });
    expect(status.text).toBe("No tone was selected.");
  });

  it("reports a missing or invalid key without starting a selection", async () => {
    const missing = setup({ readPublishableKey: () => "   " });
    expect(missing.session.choose()).toBe(false);
    expect(missing.selectCalls).toHaveLength(0);
    expect(missing.session.status).toMatchObject({ running: false, done: true });
    expect(missing.session.status.error).toContain("Publishable Key");
    const invalid = setup({ readPublishableKey: () => "t3k_sec_something", keyLocation: "test-key" });
    expect(invalid.session.choose()).toBe(false);
    expect(invalid.session.status.error).toBe(
      "The TONE3000 Publishable Key in test-key is not valid. Use the Publishable Key " +
        "(it starts with t3k_pub_), not a Secret Key.",
    );
    expect(invalid.selectCalls).toHaveLength(0);
  });

  it("allows only one selection at a time and reports no selected tone", async () => {
    let resolveSelection: ((value: { toneId: number; token: string } | null) => void) | undefined;
    const result = setup({
      select: () =>
        new Promise((resolve) => {
          resolveSelection = resolve;
        }),
    });
    expect(result.session.choose()).toBe(true);
    expect(result.session.choose()).toBe(false);
    const snapshot = result.session.status;
    expect(snapshot).toMatchObject({ running: true, done: false });
    snapshot.running = false;
    expect(result.session.status.running).toBe(true);
    resolveSelection?.(null);
    const status = await result.session.wait();
    expect(status).toMatchObject({ running: false, done: true, cancelled: false, error: "" });
    expect(result.adds).toHaveLength(0);
  });
});

describe("ToneSession cancellation and closing", () => {
  it("cancels a waiting selection through its AbortSignal", async () => {
    const result = setup({ select: abortableSelect() });
    expect(result.session.choose()).toBe(true);
    result.session.cancel();
    expect(result.session.status.text).toBe("Cancelling...");
    const status = await result.session.wait();
    expect(status).toMatchObject({
      running: false,
      done: true,
      cancelled: true,
      error: "",
      identity: "",
      text: "Cancelled.",
    });
    expect(result.getToneCalls).toHaveLength(0);
    expect(result.adds).toHaveLength(0);
  });

  it("cancels before adding after a download finishes", async () => {
    let resolveDownload: ((data: Uint8Array) => void) | undefined;
    const result = setup({
      download: () =>
        new Promise((resolve) => {
          resolveDownload = resolve;
        }),
    });
    expect(result.session.choose()).toBe(true);
    await until(() => resolveDownload !== undefined);
    result.session.cancel();
    resolveDownload?.(NAM);
    const status = await result.session.wait();
    expect(status).toMatchObject({ cancelled: true, done: true, running: false, error: "" });
    expect(result.adds).toHaveLength(0);
  });

  it("close cancels and refuses later selections", async () => {
    const result = setup({ select: abortableSelect() });
    expect(result.session.choose()).toBe(true);
    await result.session.close(1000);
    expect(result.session.status.cancelled).toBe(true);
    expect(result.session.choose()).toBe(false);
  });

  it("dispose cancels a running selection", async () => {
    const result = setup({ select: abortableSelect() });
    expect(result.session.choose()).toBe(true);
    await result.session.dispose();
    expect(result.session.status.cancelled).toBe(true);
    expect(result.session.choose()).toBe(false);
  });
});

describe("ToneSession failures and rollback", () => {
  it("maps an invalid selection result to the session messages", async () => {
    const result = setup({ select: () => Promise.resolve({ toneId: 0, token: "token" }) });
    expect(result.session.choose()).toBe(true);
    const status = await result.session.wait();
    expect(status.error).toBe("TONE3000 did not return a valid tone ID.");
    expect(result.getToneCalls).toHaveLength(0);
  });

  it("reports get and generic errors without touching the library", async () => {
    const result = setup({
      getTone: () => Promise.reject(new ToneError("TONE3000 is rate limiting requests.")),
    });
    expect(result.session.choose()).toBe(true);
    const status = await result.session.wait();
    expect(status).toMatchObject({
      running: false,
      done: true,
      error: "TONE3000 is rate limiting requests.",
      identity: "",
    });
    expect(result.adds).toHaveLength(0);

    const generic = setup({ getTone: () => Promise.reject(new Error("boom")) });
    generic.session.choose();
    expect((await generic.session.wait()).error).toBe("boom");
    expect(generic.adds).toHaveLength(0);
  });

  it("reports download and unusable NAM errors without adding a capture", async () => {
    const unreachable = setup({ download: () => Promise.reject(new ToneError("Could not reach TONE3000.")) });
    unreachable.session.choose();
    expect((await unreachable.session.wait()).error).toBe("Could not reach TONE3000.");
    expect(unreachable.adds).toHaveLength(0);

    const unusable = setup({ download: () => Promise.resolve(new TextEncoder().encode("not a nam")) });
    unusable.session.choose();
    expect((await unusable.session.wait()).error).toContain("unusable .nam");
    expect(unusable.adds).toHaveLength(0);
  });

  it("reports missing compatible profiles and invalid model IDs before downloading", async () => {
    const incompatible = setup({
      getTone: () =>
        Promise.resolve({
          tone: { ...TONE },
          models: [{ ...MODEL, architecture_version: 3 }],
        }),
    });
    incompatible.session.choose();
    expect((await incompatible.session.wait()).error).toBe("This tone has no compatible A2 NAM profiles.");
    expect(incompatible.downloadCalls).toHaveLength(0);

    const invalid = setup({
      getTone: () =>
        Promise.resolve({
          tone: { ...TONE },
          models: [{ ...MODEL, id: "not-a-number" }],
        }),
    });
    invalid.session.choose();
    expect((await invalid.session.wait()).error).toBe("TONE3000 returned an invalid profile ID.");
    expect(invalid.downloadCalls).toHaveLength(0);
  });

  it("removes a newly added capture when conversion fails, keeping an existing one", async () => {
    const failed = setup({ convert: () => Promise.reject(new Error("The NAM converter is missing.")) });
    failed.session.choose();
    const status = await failed.session.wait();
    expect(status.error).toContain("converter");
    expect(status.identity).toBe("");
    expect(failed.removed).toEqual(["capture-1"]);
    expect(failed.registered).toHaveLength(0);

    const existing = setup({
      addData: () => Promise.resolve({ identity: "existing-id", isNew: false }),
      convert: () => Promise.reject(new Error("The NAM converter is missing.")),
    });
    existing.session.choose();
    const kept = await existing.session.wait();
    expect(kept.error).toContain("converter");
    expect(kept.identity).toBe("existing-id");
    expect(existing.removed).toHaveLength(0);
  });

  it("rolls back a newly added capture when payload registration fails", async () => {
    const result = setup({ registerPayload: () => Promise.reject(new Error("payload check failed")) });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.error).toBe("payload check failed");
    expect(status.identity).toBe("");
    expect(result.removed).toEqual(["capture-1"]);
  });

  it("keeps an existing capture when rollback removal fails to save the identity", async () => {
    const result = setup({
      convert: () => Promise.reject(new Error("bad conversion")),
      remove: () => Promise.reject(new Error("cannot remove")),
    });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.error).toBe("bad conversion");
    expect(status.identity).toBe("capture-1");
  });
});

describe("ToneSession preparation, modes and link memory", () => {
  it("lets prepare replace the download", async () => {
    const prepared = new TextEncoder().encode(
      JSON.stringify({
        architecture: "WaveNet",
        weights: [0.5],
      }),
    );
    const result = setup({ prepare: () => Promise.resolve(prepared) });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.error).toBe("");
    expect(result.downloadCalls).toHaveLength(0);
    expect(result.adds[0]?.data).toBe(prepared);
  });

  it("trains a mode-tagged capture before converting a .nam", async () => {
    const result = setup({
      mode: "16-quick",
      train: (capture, fileName, mode) => {
        expect(fileName).toBe("Plexi Clean L16 12345.nam");
        expect(mode).toBe("16-quick");
        expect(capture).toBe(NAM);
        return { data: NAM, fileName: "Plexi Clean L16 12345.nam" };
      },
    });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.model_name).toBe("Plexi Clean L16 12345");
    expect(status.text).toBe("Added Plexi Clean L16 12345 to the NAM library.");
    expect(result.adds[0]?.fileName).toBe("Plexi Clean L16 12345.nam");
    expect(result.convertCalls).toEqual([{ data: NAM, fileName: "Plexi Clean L16 12345.nam" }]);
    expect(result.registered[0]).toEqual({ identity: "capture-1", wav: WAV });
  });

  it("keeps a trained pedal .wav without running the .nam converter", async () => {
    const result = setup({
      mode: "pedal",
      train: () => ({ data: WAV, fileName: "Plexi Clean PED 12345.wav" }),
    });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.model_name).toBe("Plexi Clean PED 12345");
    expect(result.convertCalls).toHaveLength(0);
    expect(result.registered).toEqual([{ identity: "capture-1", wav: WAV }]);
  });

  it("reports a missing trainer and a cancelled train, rolling back a new capture", async () => {
    const noTrainer = setup({ mode: "pedal" });
    noTrainer.session.choose();
    const missing = await noTrainer.session.wait();
    expect(missing.error).toBe("This conversion mode needs a trainer.");
    expect(noTrainer.removed).toEqual(["capture-1"]);

    const cancelled = setup({ mode: "16-quick", train: () => null });
    cancelled.session.choose();
    const status = await cancelled.session.wait();
    expect(status.error).toBe("Conversion cancelled.");
    expect(cancelled.removed).toEqual(["capture-1"]);
    expect(cancelled.convertCalls).toHaveLength(0);
  });

  it("ignores link-memory failures after a successful capture", async () => {
    const result = setup({
      links: { remember: () => Promise.reject(new Error("disk full")) },
    });
    result.session.choose();
    const status = await result.session.wait();
    expect(status.error).toBe("");
    expect(status.identity).toBe("capture-1");
  });
});

function responseHeaders(values: Record<string, string> = {}): ToneFetchResponse["headers"] {
  return {
    get: (name) => {
      for (const [key, value] of Object.entries(values)) {
        if (key.toLowerCase() === name.toLowerCase()) return value;
      }
      return null;
    },
  };
}

function response(
  status: number,
  body: Uint8Array | string = new Uint8Array(),
  values: Record<string, string> = {},
): ToneFetchResponse {
  const data = typeof body === "string" ? new TextEncoder().encode(body) : body;
  return { status, headers: responseHeaders(values), arrayBuffer: async () => data };
}

function fetchRecorder(
  handler: (url: string, init?: ToneFetchInit) => ToneFetchResponse | Promise<ToneFetchResponse>,
): { fetchImpl: ToneFetch; requests: Array<{ url: string; init?: ToneFetchInit }> } {
  const requests: Array<{ url: string; init?: ToneFetchInit }> = [];
  const fetchImpl: ToneFetch = async (url, init) => {
    requests.push({ url, init });
    return await handler(url, init);
  };
  return { fetchImpl, requests };
}

function jsonResponse(value: unknown, status = 200): ToneFetchResponse {
  return response(status, JSON.stringify(value));
}

describe("TONE3000 download helpers with injected fetch", () => {
  it("reads an authenticated model URL with the expected headers", async () => {
    const { fetchImpl, requests } = fetchRecorder(() => response(200, NAM));
    const data = await readToneUrl(fetchImpl, MODEL.model_url, { token: "token-1" });
    expect(data).toEqual(NAM);
    expect(requests).toEqual([
      {
        url: MODEL.model_url,
        init: {
          method: "GET",
          headers: {
            "User-Agent": "HX Edit NAM (TONE3000 Select)",
            Authorization: "Bearer token-1",
          },
          body: undefined,
          redirect: "manual",
          signal: undefined,
        },
      },
    ]);
  });

  it("refuses a token on a URL that is not the TONE3000 API", async () => {
    const { fetchImpl, requests } = fetchRecorder(() => response(200, NAM));
    await expect(readToneUrl(fetchImpl, "https://evil.example/api/v1/model", { token: "token" })).rejects.toThrow(
      "TONE3000 returned an unexpected model URL.",
    );
    expect(requests).toHaveLength(0);
  });

  it("maps HTTP statuses and the download limit", async () => {
    const statuses: Array<[number, string]> = [
      [401, "TONE3000 denied access. Reopen the catalog and sign in again."],
      [403, "TONE3000 denied access. Reopen the catalog and sign in again."],
      [429, "TONE3000 is rate limiting requests. Try again in a moment."],
      [500, "TONE3000 returned HTTP 500."],
    ];
    for (const [status, message] of statuses) {
      const { fetchImpl } = fetchRecorder(() => response(status));
      await expect(readToneUrl(fetchImpl, MODEL.model_url, { token: "token" })).rejects.toThrow(message);
    }
    const { fetchImpl } = fetchRecorder(() => response(200, new Uint8Array([1, 2, 3, 4])));
    await expect(readToneUrl(fetchImpl, MODEL.model_url, { token: "token", limit: 3 })).rejects.toThrow(
      "The TONE3000 response exceeded the download limit.",
    );
  });

  it("follows an https redirect without the Authorization header and refuses an insecure one", async () => {
    const responses = [
      response(302, new Uint8Array(), { Location: "https://tone3000.com/api/v1/models/12345/download" }),
      response(200, NAM),
    ];
    const { fetchImpl, requests } = fetchRecorder(() => responses.shift() ?? response(500));
    await expect(readToneUrl(fetchImpl, MODEL.model_url, { token: "token-1" })).resolves.toEqual(NAM);
    expect(requests).toHaveLength(2);
    expect(requests[1]?.url).toBe("https://tone3000.com/api/v1/models/12345/download");
    expect(requests[1]?.init?.headers).toEqual({ "User-Agent": "HX Edit NAM (TONE3000 Select)" });

    const insecure = fetchRecorder(() => response(302, new Uint8Array(), { Location: "http://tone3000.com/x" }));
    await expect(readToneUrl(insecure.fetchImpl, MODEL.model_url, { token: "token" })).rejects.toThrow(
      "TONE3000 returned an insecure redirect.",
    );
    expect(insecure.requests).toHaveLength(1);
  });

  it("claims a fetch failure as a TONE3000 network error", async () => {
    const fetchImpl: ToneFetch = async () => {
      throw new Error("offline");
    };
    await expect(readToneUrl(fetchImpl, MODEL.model_url)).rejects.toThrow(
      "Could not reach TONE3000. Check your connection and try again.",
    );
  });

  it("exchanges an authorization code with a form POST", async () => {
    const { fetchImpl, requests } = fetchRecorder(() => jsonResponse({ access_token: "token-1" }));
    const token = await exchangeToneCode(fetchImpl, {
      code: "abc",
      verifier: "ver",
      redirectUri: "http://127.0.0.1:1234/callback",
      clientId: "t3k_pub_x",
    });
    expect(token).toBe("token-1");
    expect(requests[0]?.url).toBe(`${API}/oauth/token`);
    expect(requests[0]?.init?.method).toBe("POST");
    expect(requests[0]?.init?.body).toBe(
      "grant_type=authorization_code&code=abc&code_verifier=ver" +
        "&redirect_uri=http%3A%2F%2F127.0.0.1%3A1234%2Fcallback&client_id=t3k_pub_x",
    );
    expect(requests[0]?.init?.headers).toMatchObject({
      "Content-Type": "application/x-www-form-urlencoded",
    });
    const noToken = fetchRecorder(() => jsonResponse({}));
    await expect(
      exchangeToneCode(noToken.fetchImpl, {
        code: "abc",
        verifier: "ver",
        redirectUri: "http://127.0.0.1:1/cb",
        clientId: "t3k_pub_x",
      }),
    ).rejects.toThrow("TONE3000 did not return an access token.");
  });
});

describe("TONE3000 fetch client helpers", () => {
  it("validates a tone and merges A2 models across pages", async () => {
    const pages: Record<string, unknown> = {
      [toneApiUrl(42)]: TONE,
      [`${API}/models?${modelsQuery(42, 1)}`]: {
        data: [
          { ...MODEL, id: 1, architecture_version: 3 },
          { ...MODEL, id: 2, name: "First A2", architecture_version: 2 },
        ],
        total_pages: 2,
      },
      [`${API}/models?${modelsQuery(42, 2)}`]: {
        data: [{ ...MODEL, id: 3, name: "Second A2", architecture_version: "2" }],
        total_pages: 2,
      },
    };
    const { fetchImpl, requests } = fetchRecorder((url) => jsonResponse(pages[url] ?? {}));
    const found = await fetchTone(fetchImpl, 42, "token-1");
    expect(found.tone).toEqual(TONE);
    expect(found.models).toEqual([
      { ...MODEL, id: 2, name: "First A2", architecture_version: 2 },
      { ...MODEL, id: 3, name: "Second A2", architecture_version: "2" },
    ]);
    expect(requests.map((request) => request.url)).toEqual([
      toneApiUrl(42),
      `${API}/models?${modelsQuery(42, 1)}`,
      `${API}/models?${modelsQuery(42, 2)}`,
    ]);
  });

  it("rejects a non-NAM tone and a tone with no A2 profiles", async () => {
    const invalidTone = fetchRecorder(() => jsonResponse({ ...TONE, format: "hlx", gear: "amp" }));
    await expect(fetchTone(invalidTone.fetchImpl, 42, "token")).rejects.toThrow(
      "Choose a NAM amp, amp + cab or pedal tone.",
    );

    const noModels = fetchRecorder((url) => {
      if (url === toneApiUrl(42)) return jsonResponse(TONE);
      return jsonResponse({ data: [{ ...MODEL, architecture_version: 3 }], total_pages: 1 });
    });
    await expect(fetchTone(noModels.fetchImpl, 42, "token")).rejects.toThrow("This tone has no A2 profiles.");
  });

  it("creates a client whose select flow is injected and whose HTTP calls use fetch", async () => {
    const { fetchImpl } = fetchRecorder(() => response(200, NAM));
    const select: ToneClient["select"] = () => Promise.resolve({ toneId: 42, token: "token-1" });
    const client = createToneClient({ fetch: fetchImpl, select });
    const signal = new AbortController().signal;
    const opener: ToneBrowserOpener = () => true;
    expect(await client.select("t3k_pub_x", signal, opener)).toEqual({ toneId: 42, token: "token-1" });
    expect(await client.download(MODEL.model_url, "token-1")).toEqual(NAM);
  });
});

describe("ToneSessionPort", () => {
  it("returns page messages and a serialisable status for the session", async () => {
    const result = setup();
    const port = new ToneSessionPort(result.session);
    expect(port.status).toMatchObject({ running: false, done: false });
    const chosen = port.choose();
    expect(chosen).toHaveLength(1);
    expect(chosen[0]).toMatchObject({ type: "tone", tone: { running: true } });
    await result.session.wait();
    expect(port.status).toMatchObject({ done: true, identity: "capture-1" });
    expect(JSON.parse(JSON.stringify(port.status))).toEqual(port.status);
    expect(port.cancel()[0]).toMatchObject({ type: "tone" });
  });

  it("returns a notice and the failed status when a selection cannot start", () => {
    const result = setup({ readPublishableKey: () => "" });
    const port = new ToneSessionPort(result.session);
    const messages = port.choose();
    expect(messages).toHaveLength(2);
    expect(messages[0]).toMatchObject({ type: "notice" });
    expect(messages[1]).toMatchObject({
      type: "tone",
      tone: { done: true, error: expect.stringContaining("Publishable Key") },
    });
  });
});

describe("ToneSession pick from the embedded view", () => {
  it("loads the picked tone through the same download, library and link flow without the browser selection", async () => {
    const result = setup();
    expect(result.session.pickTone(42)).toBe(true);
    await result.session.wait();
    expect(result.selectCalls).toHaveLength(0);
    expect(result.getToneCalls).toEqual([{ toneId: 42, token: "" }]);
    expect(result.adds).toHaveLength(1);
    expect(result.registered).toHaveLength(1);
    expect(result.rememberCalls).toHaveLength(1);
    expect(result.session.status).toMatchObject({ done: true, identity: "capture-1", tone_id: 42 });
  });

  it("refuses to pick while a selection is running and without a publishable key", () => {
    const result = setup();
    const port = new ToneSessionPort(result.session);
    result.session.pickTone(42);
    expect(result.session.pickTone(43)).toBe(false);
    void result.session.cancel();
    const keyless = setup({ readPublishableKey: () => "" });
    expect(keyless.session.pickTone(42)).toBe(false);
    expect(keyless.session.status.error).toContain("Publishable Key");
  });

  it("reports the started pick through the tone port and its page messages", () => {
    const result = setup();
    const port = new ToneSessionPort(result.session);
    const messages = port.pick(42);
    expect(messages[0]).toMatchObject({ type: "tone", tone: { running: true } });
    expect(result.getToneCalls).toEqual([{ toneId: 42, token: "" }]);
  });
});
