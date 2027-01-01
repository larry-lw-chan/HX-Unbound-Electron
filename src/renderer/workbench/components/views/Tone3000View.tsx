// Renders the TONE3000 tray view for choosing, replacing, and importing tone captures.

import { useState } from "react";
import type { CSSProperties } from "react";
import FallbackImage from "../../../shared/components/FallbackImage";
import DemoTonePanel from "../../../shared/components/DemoTonePanel";
import { useOptionalWorkbenchRuntime, useOptionalWorkbenchStore } from "../../WorkbenchContext";
import type { WorkbenchActions } from "../../WorkbenchFacade";
import { endTone3000, previewTone3000 } from "../../services/TonePreviewService";
import ToneViewPanel from "../floor-parity/ToneViewPanel";
import type { ToneGroup, ToneListItem, TonePlaying, ToneProfile, ToneStatus, ToneTrayModel } from "../../view-models";

const boot =
  typeof window !== "undefined" ? window.__HX_BOOT__ || { demo: false, live: false } : { demo: false, live: false };

interface ToneTone {
  profiles: ToneProfile[];
  profile?: number | null;
  title?: string;
}

/** Implements the `ReplaceRow` helper in the TONE3000 view module. */
function chooseReplacement(
  send: (name: string, value?: unknown) => void,
  selected: [number, string, ("store" | "ir-slot")?, string?] | undefined,
): void {
  if (selected) send("tray", { do: "replace", slot: selected[0], storage: selected[2], identity: selected[3] });
}

/** Implements the `ReplaceRow` helper in the TONE3000 view module. */
function ReplaceRow({
  replace,
  send,
}: {
  replace: Array<[number, string, ("store" | "ir-slot")?, string?]>;
  send: (name: string, value?: unknown) => void;
}) {
  const [choice, setChoice] = useState(String(Math.max(0, replace.length - 1)));
  const selected = replace[Number(choice)];
  return (
    <div className="row2">
      <select value={choice} onChange={(event) => setChoice(event.target.value)}>
        {replace.map(([number, name, storage], index) => (
          <option key={`${storage}:${number}:${index}`} value={String(index)}>
            {(storage === "store" ? "Store number " : "User IR slot ") + number} · {name}
          </option>
        ))}
      </select>
      <button
        className="btn sm"
        title="Replaces only that observed occupant after confirmation"
        disabled={!selected || !selected[2] || !selected[3]}
        onClick={() => chooseReplacement(send, selected)}
      >
        Replace
      </button>
    </div>
  );
}

/** Implements the `ProfilePick` helper in the TONE3000 view module. */
function ProfilePick({
  tone,
  send,
}: {
  tone: ToneTone | null | undefined;
  send: (name: string, value?: unknown) => void;
}) {
  if (!tone || tone.profiles.length <= 1) return null;
  const current = tone.profile === null || tone.profile === undefined ? null : tone.profiles[tone.profile] || null;
  return (
    <label className="profile">
      Profile
      <select
        value={current ? String(current.id) : ""}
        onChange={(event) => {
          if (event.target.value) send("tray", { do: "profile", id: Number(event.target.value) });
        }}
      >
        {tone.profile === null || tone.profile === undefined ? <option value="">Choose a profile…</option> : null}
        {tone.profiles.map((profile) => (
          <option key={profile.id} value={String(profile.id)}>
            {profile.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Implements the `ToneItem` helper in the TONE3000 view module. */
function ToneItem({ item }: { item: ToneListItem }) {
  const getting = item.state === "getting";
  const failed = item.state === "failed";
  return (
    <div className={"ti" + (failed ? " hot" : "")}>
      <FallbackImage urls={item.iconUrls || []} small loading="lazy" alt="" />
      <b>{item.name}</b>
      <small>{item.sub}</small>
      <div className="act">
        {getting ? (
          <>
            <span className="wait">Getting ready</span>
            <u>
              <i />
            </u>
          </>
        ) : null}
        {failed ? <span className="bad">{item.tag}</span> : null}
        {item.state === "floor" ? <span className="ok">{item.tag}</span> : null}
      </div>
    </div>
  );
}

/** Implements the `Tray` helper in the TONE3000 view module. */
function Tray({
  tray,
  send,
  onOpenLibrary,
}: {
  tray: ToneTrayModel;
  send: (name: string, value?: unknown) => void;
  onOpenLibrary?: () => void;
}) {
  const tone = tray.tone;
  const playing: TonePlaying | null | undefined = tray.playing;
  return (
    <aside className="tray">
      <div>
        <b style={{ fontSize: 16, fontWeight: 600 }}>From TONE3000</b>
        <div className="note2">Click a tone on the site to hear it. Nothing changes for good until you say so.</div>
      </div>
      <div className="list">
        <div className="plays">
          <h5>Plays on</h5>
          {tray.noChoiceNote ? <div className="note2">{tray.noChoiceNote}</div> : null}
          {tray.ask ? <div className="askline">Which block should play it? Click one.</div> : null}
          {tray.choices.length ? (
            <div className={"tiles" + (tray.ask ? " asking" : "")}>
              {tray.choices.map((choice) => (
                <button
                  key={choice.dsp + ":" + choice.id}
                  className={(choice.on ? "on" : "") + (choice.enabled ? "" : " off") + (choice.pedal ? " pedal" : "")}
                  title={choice.title}
                  disabled={choice.pedal || choice.on}
                  onClick={() => send("tray", { do: "target", dsp: choice.dsp, id: choice.id })}
                >
                  <FallbackImage urls={choice.pictures || []} small alt="" />
                  {choice.name}
                  <small>{choice.pedal ? "NAM Pedal block" : choice.path}</small>
                </button>
              ))}
            </div>
          ) : null}
          {tray.target && tray.choices.length > 1 ? (
            <div className="note2">
              Picked the wrong one? Click the other block: the preview moves there and this block gets its own capture
              back.
            </div>
          ) : null}
        </div>
        {playing ? (
          <div className="np">
            <div className="row">
              <FallbackImage urls={playing.iconUrls || []} small loading="lazy" alt="" />
              <div>
                <b>{playing.name}</b>
                <small>
                  <span className="eq">
                    {[5, 10, 7].map((height) => (
                      <i key={height} style={{ height }} />
                    ))}
                  </span>
                  Playing on <em>{playing.where}</em>. Nothing is saved.{playing.kept ? " It is in your library." : ""}
                </small>
              </div>
            </div>
            <ProfilePick tone={tone} send={send} />
            <div className="acts">
              <button
                className="btn"
                title="End the preview: the block plays its own capture again"
                onClick={() => endTone3000(send, tray.trial)}
              >
                Stop
              </button>
              <button
                className="btn pri"
                style={{ "--c": "176 112 224" } as CSSProperties}
                disabled={!tray.canSave}
                title="Save the exact auditioned capture to the current firmware's permitted destination. The preset is not saved."
                onClick={() => send("tray", { do: "save", trial: tray.trial })}
              >
                Save on Floor
              </button>
              {!playing.kept ? (
                <button
                  className="btn wide"
                  title="Add it to your library on this PC. Nothing changes on the Floor."
                  onClick={() => send("tray", { do: "keep", trial: tray.trial })}
                >
                  Keep on this PC
                </button>
              ) : null}
            </div>
          </div>
        ) : tone && tone.profiles.length > 1 ? (
          <div className="np">
            <div className="row">
              <FallbackImage urls={[]} small alt="" />
              <div>
                <b>{tone.title}</b>
                <small>Pick a profile to hear it.</small>
              </div>
            </div>
            <ProfilePick tone={tone} send={send} />
          </div>
        ) : null}
        {tray.said ? (
          <div className={"said" + (tray.busy ? " busy" : "")}>
            <span>{tray.said}</span>
          </div>
        ) : null}
        {tray.replace.length ? <ReplaceRow replace={tray.replace} send={send} /> : null}
        {tray.canRetry || tray.offerPreview || tray.offerPage ? (
          <div className="row2">
            {tray.canRetry ? (
              <button className="btn sm" onClick={() => send("tray", { do: "retry" })}>
                Try again
              </button>
            ) : null}
            {tray.offerPreview ? (
              <button
                className="btn sm"
                title="Hear the tone picked on the block again"
                onClick={() => previewTone3000(send)}
              >
                Preview
              </button>
            ) : null}
            {tray.offerPage ? (
              <button
                className="link"
                title="Open this tone's page on TONE3000"
                onClick={() => send("tray", { do: "source" })}
              >
                View on TONE3000
              </button>
            ) : null}
          </div>
        ) : null}
        {tray.groups.map((group: ToneGroup) => (
          <div key={group.title} style={{ display: "contents" }}>
            <h5>{group.title}</h5>
            {group.items.map((item, index) => (
              <ToneItem key={item.name + ":" + index} item={item} />
            ))}
          </div>
        ))}
        {tray.emptyText ? <span className="note2">{tray.emptyText}</span> : null}
        {tray.text ? <span className="note2">{tray.text}</span> : null}
      </div>
      <div className="bar">
        Free slots on the Floor <b className="num">{tray.floorFree}</b>
        <span className="sp" />
        <button className="btn sm" onClick={() => onOpenLibrary?.()}>
          Open the library
        </button>
      </div>
    </aside>
  );
}

interface Tone3000ViewProps {
  tone?: ToneStatus | null;
  ask?: (name: string, value?: unknown) => void;
  demo?: boolean;
  onOpenLibrary?: () => void;
  tray?: ToneTrayModel | null;
  actions?: Partial<WorkbenchActions>;
}

/** Returns the TONE3000 view. */
export default function Tone3000View({ tone, ask, demo, onOpenLibrary, tray, actions }: Tone3000ViewProps = {}) {
  const context = useOptionalWorkbenchRuntime();
  const storedTone = useOptionalWorkbenchStore((state) => state.server.tone);
  const toneOpenError = useOptionalWorkbenchStore((state) => state.toneOpenError);
  const toneViewState = useOptionalWorkbenchStore((state) => state.server.toneView ?? null);
  const status: ToneStatus = tone || (storedTone as ToneStatus | null) || {};
  const send: (name: string, value?: unknown) => void = ask || context?.ask || (() => {});
  const act: Partial<WorkbenchActions> = actions || context?.actions || {};
  const isDemo = demo !== undefined ? demo : boot.demo;
  const main = (
    <div
      className="tonev"
      style={{
        maxWidth: 760,
        margin: "8px auto",
        padding: "8px 24px 24px",
        display: "grid",
        gap: 14,
        alignContent: "start",
      }}
    >
      <h2>TONE3000</h2>
      <ToneViewPanel state={toneViewState} />
      <p>
        TONE3000 opens in your browser. Sign in there, choose an A2 tone and the first compatible model is downloaded
        into your NAM library. Then open Library to put that capture on the Floor.
      </p>
      {status.running ? (
        <>
          <div className="waiting">
            {toneOpenError ? (
              <div className="notopen">
                <b>TONE3000 did not open.</b>
                <span>{toneOpenError}</span>
                <button className="btn" onClick={() => act.toneRetry?.()}>
                  Try again
                </button>
              </div>
            ) : (
              status.text || "Waiting for your choice on TONE3000…"
            )}
          </div>
          <button className="btn" onClick={() => send("tone", { do: "cancel" })}>
            Cancel
          </button>
        </>
      ) : (
        <button className="btn pri" onClick={() => send("tone", { do: "choose" })}>
          Browse TONE3000…
        </button>
      )}
      {status.error ? <p className="note2">{status.error}</p> : null}
      {!status.running && !status.done ? (
        <p className="note2">
          A saved Publishable Key is needed. Use Workbench → TONE3000 Publishable Key… to add or replace it.
        </p>
      ) : null}
      {status.done && status.identity ? (
        <p className="note2">
          Added to the NAM library: {status.model_name || status.tone_name || status.identity}
          {status.model_id ? " · model " + status.model_id : ""}
        </p>
      ) : null}
      {status.done && status.identity && onOpenLibrary ? (
        <button className="btn" onClick={onOpenLibrary}>
          Open the NAM library
        </button>
      ) : null}
      {isDemo ? <DemoTonePanel ask={send} /> : null}
    </div>
  );
  if (!tray) return main;
  return (
    <div className="t3v">
      <div className="t3web">{main}</div>
      <Tray tray={tray} send={send} onOpenLibrary={onOpenLibrary} />
    </div>
  );
}
