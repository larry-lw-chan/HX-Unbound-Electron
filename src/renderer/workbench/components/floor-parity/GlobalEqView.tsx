// Global EQ view: the Floor's global (not per-preset) equalizer state — bypass, mid gain and the band
// gains — with undo, redo and save. Presentational: the page passes the state and action callbacks.

import type { GlobalEqState } from "../../../../shared/types/floorAux";

/** Every action the Global EQ view can send. */
interface GlobalEqActions {
  onOn?: (value: boolean) => void;
  onMidGain?: (value: number) => void;
  onBand?: (band: number, value: number) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onSave?: () => void;
}

export interface GlobalEqViewProps {
  state: GlobalEqState;
  actions?: GlobalEqActions;
}

/** The mid gain input bounded by its maximum. */
function MidGainControl({ state, actions }: { state: GlobalEqState; actions?: GlobalEqActions }) {
  return (
    <label className="geq-mid">
      Mid gain
      <input
        type="number"
        aria-label="Mid gain"
        min={-state.midGainMost}
        max={state.midGainMost}
        step={0.5}
        value={state.midGain}
        onChange={(event) => actions?.onMidGain?.(Number(event.target.value))}
      />
      <span>±{state.midGainMost} dB</span>
    </label>
  );
}

/** One band strength slider. */
function BandControl({ band, value, actions }: { band: number; value: number; actions?: GlobalEqActions }) {
  return (
    <label className="geq-band">
      Band {band + 1}
      <input
        type="range"
        aria-label={`Band ${band + 1}`}
        min={-12}
        max={12}
        step={0.5}
        value={value}
        onChange={(event) => actions?.onBand?.(band, Number(event.target.value))}
      />
      <output>{value} dB</output>
    </label>
  );
}

/** Renders the Global EQ state and its controls. */
export default function GlobalEqView({ state, actions }: GlobalEqViewProps) {
  return (
    <div className="global-eq" aria-label="Global EQ">
      <h3>Global EQ</h3>
      <label className="geq-on">
        <input type="checkbox" checked={state.on} onChange={(event) => actions?.onOn?.(event.target.checked)} />
        On
      </label>
      <MidGainControl state={state} actions={actions} />
      {state.values.map((value, band) => (
        <BandControl key={band} band={band} value={value} actions={actions} />
      ))}
      <div className="geq-toolbar">
        <button className="btn" onClick={() => actions?.onUndo?.()}>
          Undo
        </button>
        <button className="btn" onClick={() => actions?.onRedo?.()}>
          Redo
        </button>
        <button className="btn" onClick={() => actions?.onSave?.()}>
          Save
        </button>
      </div>
    </div>
  );
}
