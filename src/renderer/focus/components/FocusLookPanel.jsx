export default function FocusLookPanel() {
  return (
<aside className="look" id="look" aria-label="Change look" inert>
      <header><h2>Look</h2><span id="lookChip"></span><button id="lookClose">Done</button></header>
      <div className="scope" role="tablist">
        <button role="tab" data-tab="block">This block</button><button role="tab" data-tab="preset">This preset</button><button role="tab" data-tab="defaults">Defaults</button><span className="div"></span><button role="tab" data-tab="packs">Art packs</button>
      </div>
      <div className="pane" id="lookPane"></div>
      <footer><p id="lookNote"></p><button className="save" id="lookSave">Save for the Floor</button></footer>
    </aside>
  );
}
