// Renders the selected block's summary card with picture, model, bypass, and replace actions.

import { BlockPicture, POWER, SWAP, TRASH } from "../picker/ModelCapturePicker";
import type { WorkbenchActions } from "../../WorkbenchFacade";
import type { InspectorAsk, InspectorBlockView, InspectorPickerModel } from "../../models";

interface BlockCardProps {
  view?: InspectorBlockView | null;
  actions: WorkbenchActions;
  ask: InspectorAsk;
  pickerModel?: InspectorPickerModel | null;
}

/** Implements the `BlockCard` helper in the block card module. */
export default function BlockCard({ view, actions, ask, pickerModel = null }: BlockCardProps) {
  if (!view) return null;
  const block = view.block;
  if (view.isPlace) {
    return (
      <div className="card">
        <div className="pic place">+</div>
        <div>
          <h4>New block</h4>
          <p style={{ color: "var(--dim)" }}>
            Path {block.dsp + 1} · lane {view.lane ? "B" : "A"} · place {(view.place ?? 0) + 1}
          </p>
        </div>
        <span className="hint">Click a model or a capture to add it here. Undo takes it away again.</span>
        {pickerModel ? null : (
          <div className="btnrow">
            <button className="btn" onClick={() => actions.inspectorClose()}>
              Cancel
            </button>
          </div>
        )}
      </div>
    );
  }
  const model = pickerModel;
  const lined = model ? model.lined : null;
  const replaced = model ? model.replaced : null;
  return (
    <div className="card">
      <BlockPicture view={view} />
      <div style={{ minWidth: 0 }}>
        <h4 title={view.name}>{view.name}</h4>
        <p>
          <span className={"led" + (view.enabled ? "" : " off")} />
          <span>{view.status}</span>
        </p>
      </div>
      {model ? (
        <>
          {lined ? (
            <>
              <div className="swapbox">
                <img className="swappic" alt="" src={(lined.pics || [])[0]} />
                <div>
                  <small>Replace with</small>
                  <b>{lined.name}</b>
                  <span>
                    {lined.full
                      ? "Not enough room on DSP " + (block.dsp + 1)
                      : (lined.share ? lined.share + " of DSP " : "DSP ") + (block.dsp + 1)}
                  </span>
                </div>
              </div>
              <button
                className="btn pri swapgo"
                disabled={lined.full}
                title={lined.full ? "It does not fit: " + lined.why : "Replace " + view.name + " (Enter)"}
                onClick={() => actions.inspectorPick(lined.item, "double")}
              >
                Replace
              </button>
            </>
          ) : null}
          {!lined && replaced ? (
            <div className="swapnote">
              <b>Replaced {replaced.was}.</b>
              <span>Undo in the top bar puts it back.</span>
            </div>
          ) : null}
          <span className="hint">
            {lined
              ? "Click another model to line it up, or close."
              : "Click a model to line it up here. Double-click it, or press Enter, to replace at once."}
          </span>
          <div className="btnrow">
            <button className="btn" title="Close the picker (Esc)" onClick={() => actions.inspectorClose()}>
              Close
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="btnrow">
            <button
              className="btn pri"
              disabled={!view.isChain && !view.isEnd}
              title={
                view.isChain
                  ? "Choose another model or a capture for this block"
                  : view.isEnd
                    ? "Choose where this " +
                      (block.id.startsWith("input") ? "input takes its signal from" : "output sends its signal")
                    : "The split and the mixer keep their model"
              }
              onClick={() => (view.isEnd ? actions.inspectorOpenEndpoint() : actions.inspectorOpenPicker(""))}
            >
              <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: SWAP }} />
              {view.isEnd ? (block.id.startsWith("input") ? "Change input" : "Change output") : "Change model"}
            </button>
            {view.bypass ? (
              <button
                className="btn power"
                aria-pressed={view.enabled}
                title={view.enabled ? "On: click to bypass" : "Bypassed: click to turn on"}
                onClick={() =>
                  ask("set", { dsp: block.dsp, id: block.id, key: "@enabled", value: !view.enabled, phase: "single" })
                }
                dangerouslySetInnerHTML={{ __html: POWER }}
              />
            ) : null}
            {view.isChain ? (
              <button
                className="btn danger"
                title="Remove this block (Delete). Undo puts it back."
                aria-label="Remove this block"
                onClick={() => actions.inspectorRemove(block)}
                dangerouslySetInnerHTML={{ __html: TRASH }}
              />
            ) : null}
          </div>
          {view.isNam ? (
            <>
              <button className="btn pri" onClick={() => actions.inspectorOpenPicker("captures")}>
                <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: SWAP }} /> Change capture
              </button>
            </>
          ) : null}
          {view.isChain ? (
            <div className="btnrow">
              <button
                className="btn"
                title="Reset this block to its model defaults; undo puts it back."
                onClick={() => ask("defaults", { what: "reset", at: { dsp: block.dsp, id: block.id } })}
              >
                Reset
              </button>
              <button
                className="btn"
                title="Save this block's values as the default for this model."
                onClick={() => ask("defaults", { what: "save" })}
              >
                Save default
              </button>
              <button
                className="btn"
                title="Use your saved defaults for this model."
                onClick={() => ask("defaults", { what: "use", at: { dsp: block.dsp, id: block.id } })}
              >
                Use default
              </button>
            </div>
          ) : null}
          {view.route ? (
            <div className="btnrow">
              <button
                className="btn"
                title={view.route.hint + " Undo puts it back."}
                onClick={() => ask("route", { dsp: block.dsp, id: block.id })}
              >
                <span style={{ display: "contents" }} dangerouslySetInnerHTML={{ __html: SWAP }} />
                {view.route.label}
              </button>
            </div>
          ) : null}
          {view.splitTypes ? (
            <div className="btnrow">
              <div
                className="seg kinds"
                title="The split's type (HX Edit's Split Y, A/B, Crossover, Dynamic). Undo puts the old one back."
              >
                {view.splitTypes.map((type) => (
                  <button
                    key={type.symbol}
                    className={type.on ? "on" : ""}
                    onClick={() => {
                      if (!type.on) ask("splitType", { dsp: block.dsp, id: "split", symbol: type.symbol });
                    }}
                  >
                    {type.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
