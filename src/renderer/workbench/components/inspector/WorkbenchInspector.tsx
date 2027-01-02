// Renders the Workbench inspector shell and selects among its block and control tabs.

import { traceRender } from "../../../shared/dev/renderTrace";
import TempoEndsPanel from "./TempoEndsPanel";
import type { CSSProperties, ReactNode } from "react";
import BlockCard from "./BlockCard";
import BlockControls from "./BlockControls";
import BypassTab from "./BypassTab";
import SnapshotTab from "./SnapshotTab";
import EndpointPicker from "./EndpointPicker";
import ClassicEditArea from "./ClassicEditArea";
import ModelCapturePicker, { BlockPicture } from "../picker/ModelCapturePicker";
import { useOptionalWorkbenchRuntime, useOptionalWorkbenchStore } from "../../WorkbenchContext";
import type { WorkbenchActions } from "../../WorkbenchFacade";
import type { InspectorAdding, InspectorAsk, InspectorBlockView, InspectorModel } from "../../models";
import { blockVersionView } from "../../services/BlockVersionView";

const TABS: Array<[string, string]> = [
  ["controls", "Controls"],
  ["bypass", "Bypass and controllers"],
  ["snaps", "Snapshot values"],
];

/** Implements the `Tabs` helper in the workbench inspector module. */
function Tabs({ active, actions }: { active: string; actions: WorkbenchActions }) {
  return (
    <div className="tabs">
      {TABS.map(([name, label]) => (
        <button
          key={name}
          className={active === name ? "on" : ""}
          onClick={() => actions.inspectorTab && actions.inspectorTab(name)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Implements the `CapturePanel` helper in the workbench inspector module. */
function CapturePanel({
  view,
  state,
  actions,
  ask,
}: {
  view: InspectorBlockView;
  state: InspectorModel["state"];
  actions: WorkbenchActions;
  ask: InspectorAsk;
}) {
  const taken = view.taken;
  const versions = blockVersionView(view.block, state);
  if (!taken) return null;
  return (
    <aside className="capt">
      <h5>
        Amp on this block <span className="num">Number {taken.slot}</span>
      </h5>
      {versions ? (
        <div className="vsw-box">
          <div className="vsw-h">
            <span>Version</span>
            <span>Number {taken.slot} stays</span>
          </div>
          <div className="vsw" role="listbox" aria-label="Version">
            {versions.choices.map((choice) => (
              <button
                key={choice.key}
                role="option"
                aria-selected={choice.current}
                className={
                  "vs-" + choice.key + (choice.current ? " on" : "") + (choice.available || choice.current ? "" : " no")
                }
                disabled={!choice.available && !choice.current}
                title={
                  choice.current
                    ? "This block plays it"
                    : choice.available
                      ? "Switch this block to " + choice.label
                      : "Not on the Floor yet. Make it in the NAM library."
                }
                onClick={() => ask("levels", { do: "useVersion", arg: versions.identity, key: choice.key })}
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="who">
        <img className="pic" alt="" src={taken.urls[0]} />
        <div>
          <b>{taken.name}</b>
          <small>{taken.kind}</small>
        </div>
      </div>
      <dl className="kv">
        <dt>Engine</dt>
        <dd>{view.engine}</dd>
        <dt>This block</dt>
        <dd className="num">
          {view.costShare !== null
            ? view.costShare +
              "% of DSP " +
              (view.block.dsp + 1) +
              (view.isNam ? " (the same for every capture)" : " (measured)")
            : "Not measured yet (remove it, then Undo)"}
        </dd>
        {view.dspShare !== null ? (
          <>
            <dt>DSP {view.block.dsp + 1} in all</dt>
            <dd className="num">{view.dspShare}% in use</dd>
          </>
        ) : null}
      </dl>
      <div className="btnrow">
        <button
          className="btn pri"
          onClick={() => actions.inspectorOpenPicker && actions.inspectorOpenPicker("captures")}
        >
          ⇄ Change capture
        </button>
      </div>
      <p className="later">
        Its level and A/B compare are in the NAM library for now.{" "}
        <button
          onClick={() => actions.setView && actions.setView("open", "library")}
          title="Opens the NAM library over the whole work area"
        >
          Open the NAM library
        </button>
      </p>
    </aside>
  );
}

/** Implements the `classFor` helper in the workbench inspector module. */
function classFor(data: InspectorModel): string {
  if (data.mode === "empty") return "insp";
  if (data.mode === "adding") return "insp adding";
  if (data.mode === "endpoint") return "insp pick endpoint";
  if (data.mode === "picker") return "insp pick";
  if (data.mode === "edit")
    return "insp edit" + (data.block && !data.block.isPlace && !data.block.enabled ? " off" : "");
  return (
    "insp" +
    (data.view && data.view.isNam ? " nam" : "") +
    (data.view && !data.view.enabled ? " off" : "") +
    (data.panelTab === "controls" ? "" : " tabbed") +
    (data.coming ? " coming" : "")
  );
}

/** Implements the `contentFor` helper in the workbench inspector module. */
function contentFor(data: InspectorModel, act: WorkbenchActions, ask: InspectorAsk): ReactNode {
  const { mode, state, catalog, view } = data;
  if (mode === "endpoint") return <EndpointPicker endpoint={data.endpoint} actions={act} />;
  if (mode === "picker") return <ModelCapturePicker picker={data.picker} actions={act} />;
  if (mode === "edit") return <ClassicEditArea data={data} actions={act} ask={ask} />;
  if (mode === "adding") {
    const adding: InspectorAdding = data.adding || {};
    return (
      <div className="card">
        {adding.pics && adding.pics.length ? (
          <BlockPicture view={{ pictures: adding.pics }} />
        ) : (
          <div className="pic place">+</div>
        )}
        <div>
          <h4>Adding {adding.name || "the block"}…</h4>
          <p style={{ color: "var(--dim)" }}>
            Path {(adding.dsp || 0) + 1} · lane {adding.lane ? "B" : "A"} · place {(adding.place || 0) + 1}
          </p>
        </div>
        <span className="hint">It is picked here as soon as HX Edit has it. Undo takes it away again.</span>
      </div>
    );
  }
  if (mode === "empty" || !view) {
    return (
      <div className="empty" style={{ gridColumn: "1 / -1" }}>
        <span>
          <b>{state && state.blocks.length ? "Pick a block" : "Workbench"}</b>
          {state && state.blocks.length
            ? "Click a block in the chain above, or select one on the Floor."
            : "Waiting for a preset from HX Edit."}
        </span>
      </div>
    );
  }
  const block = view.block;
  const model = (block.model && catalog?.models?.[block.model]) || { params: [] };
  const list = (model.params || []).filter((param) => !(view.isNam && param.id === "Index"));
  return (
    <>
      <BlockCard view={view} actions={act} ask={ask} />
      <div className="ctl">
        <Tabs active={data.panelTab} actions={act} />
        {data.panelTab === "controls" ? (
          <BlockControls params={list} block={block} catalog={catalog} state={state} ask={ask} />
        ) : data.panelTab === "bypass" ? (
          <BypassTab block={block} params={list} catalog={catalog} state={state} ask={ask} />
        ) : (
          <SnapshotTab block={block} params={list} catalog={catalog} state={state} ask={ask} />
        )}
      </div>
      {view.isNam && view.taken ? <CapturePanel view={view} state={state} actions={act} ask={ask} /> : null}
      <TempoEndsPanel ask={ask} />
    </>
  );
}

interface WorkbenchInspectorProps {
  data?: InspectorModel | null;
  actions?: WorkbenchActions;
  ask?: InspectorAsk;
}

/** Implements the `WorkbenchInspector` helper in the workbench inspector module. */
export default function WorkbenchInspector({ data, actions, ask }: WorkbenchInspectorProps = {}) {
  traceRender("WorkbenchInspector");
  const context = useOptionalWorkbenchRuntime();
  const inspector = useOptionalWorkbenchStore((state) => state.inspector);
  const model = data || inspector;
  const act = actions || context?.actions || ({} as WorkbenchActions);
  const send = ask || context?.ask || (() => {});
  if (!model) return <section className="insp" id="insp" aria-label="The selected block" />;
  const style = model.view
    ? ({ "--c": model.view.tint.join(" ") } as CSSProperties)
    : model.mode === "endpoint"
      ? ({ "--c": "152 152 152" } as CSSProperties)
      : undefined;
  return (
    <section className={classFor(model)} id="insp" aria-label="The selected block" style={style}>
      {contentFor(model, act, send)}
    </section>
  );
}
