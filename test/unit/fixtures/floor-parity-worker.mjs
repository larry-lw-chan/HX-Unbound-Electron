// Stand-in for the USB session worker used by the parity foundation tests.
// It answers the same request shape as LiveSessionWorkerClient: open/ask/firmware (+ close).

import { parentPort } from "node:worker_threads";

const places = new Map();

function placeKey(place) {
  return `${place.setlist}:${place.number}`;
}

function snapshot(place) {
  const stored = places.get(placeKey(place));
  if (!stored) return { ...place, state: "empty", name: "", fingerprint: null };
  return { ...place, state: stored.damaged ? "damaged" : "valid", name: stored.name, fingerprint: stored.fingerprint };
}

function handleFirmware(request) {
  const base = { id: request.id, ok: true, result: "confirmed" };
  if (request.method === "place-read") {
    return { ...base, value: snapshot(request.params.place) };
  }
  if (request.method === "place-list") {
    const list = [...places.entries()]
      .filter(([key]) => key.startsWith(`${request.params.setlist}:`))
      .map(([, stored]) => snapshot(stored.place));
    return { ...base, value: list };
  }
  if (request.method === "place-write") {
    const place = request.params.place;
    const current = snapshot(place);
    if (JSON.stringify(current.fingerprint) !== JSON.stringify(request.params.expected))
      return { id: request.id, ok: true, result: "refused", detail: "The stored place changed before the write." };
    const stored = {
      place,
      name: request.params.name ?? "",
      damaged: false,
      fingerprint: {
        length: request.params.content.length,
        saveCount: (places.get(placeKey(place))?.fingerprint?.saveCount ?? 0) + 1,
        contentSum: `sim-${request.params.content.length}`,
      },
    };
    places.set(placeKey(place), stored);
    return { ...base, value: snapshot(place) };
  }
  if (request.method === "place-rename") {
    const place = request.params.place;
    const stored = places.get(placeKey(place));
    if (!stored) return { id: request.id, ok: true, result: "refused", detail: "There is no preset there." };
    stored.name = request.params.name;
    return { ...base, value: snapshot(place) };
  }
  return { id: request.id, ok: true, result: "confirmed", value: null };
}

function answer(request) {
  const common = { id: request.id, ok: true, method: request.method };
  if (request.method === "open") {
    parentPort.postMessage({ ...common, payload: { folders: { models: "/models" }, boot: [{ type: "catalog" }] } });
    return;
  }
  if (request.method === "firmware") {
    parentPort.postMessage({ ...common, payload: handleFirmware(request.request) });
    return;
  }
  if (request.method === "ask") {
    parentPort.postMessage({ ...common, payload: [{ type: "notice", text: "simulated parity worker" }] });
    return;
  }
  if (request.method === "status") {
    parentPort.postMessage({ ...common, payload: { live: true, model: "Helix Floor", changed: false } });
    return;
  }
  parentPort.postMessage({ ...common, payload: null });
}

parentPort.on("message", (request) => {
  answer(request);
});
