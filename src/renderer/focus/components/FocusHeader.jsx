export default function FocusHeader() {
  return (
<header className="bar">
    <div className="row1">
      <div className="bar-left">
        <div className="switch" id="preset" hidden>
          <button className="step" id="presetPrev" title="Previous preset" aria-label="Previous preset"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 2 4 7l5 5"/></svg></button>
          <button className="name" id="presetButton" title="Choose a preset" aria-expanded="false"><span className="num" id="presetNum"></span><span id="presetName"></span>
            <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5"/></svg></button>
          <button className="step" id="presetNext" title="Next preset" aria-label="Next preset"><svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 2l5 5-5 5"/></svg></button>
        </div>
        <button className="snap" id="snapButton" title="Choose a snapshot" aria-expanded="false" hidden><i id="snapNum"></i><span id="snapName"></span>
          <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5"/></svg></button>
      </div>
      <div className="bar-right">
        <div className="pair">
          <button className="icon" id="undo" title="Undo (Ctrl+Z)" aria-label="Undo"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 3 2 6l3 3"/><path d="M2 6h7a4 4 0 0 1 0 8H6"/></svg></button>
          <button className="icon" id="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M11 3l3 3-3 3"/><path d="M14 6H7a4 4 0 0 0 0 8h3"/></svg></button>
        </div>
        <div className="dsp" id="dsp" aria-label="DSP load"></div>
        <div className="views">
          <button className="pill" id="lookButton" aria-pressed="false" aria-expanded="false" title="Backgrounds and pictures, for this preset or for all" hidden>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.5 10.5l3.5-3.5 3 3 2.5-2.5 4 4"/><circle cx="10.6" cy="5.8" r="1.1" fill="currentColor" stroke="none"/></svg>
            Change look</button>
          <button className="pill" id="floorToggle" aria-pressed="true">Floor preview</button>
        </div>
      </div>
    </div>

    <div className="viewsw" role="group" aria-label="View"><button id="back" aria-pressed="false" title="Back to the editor (Esc)">Editor</button><button className="on" aria-pressed="true" tabIndex="-1">Focus</button></div>
    <nav className="chain" id="chain" aria-label="Signal chain"></nav>
    <div className="drop presets" id="presetList" hidden></div>
    <div className="drop" id="snapList" hidden></div>
    <div className="toast" id="toast" role="status" hidden></div>
  </header>
  );
}
