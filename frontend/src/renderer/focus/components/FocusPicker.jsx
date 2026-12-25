export default function FocusPicker() {
  return (
<aside className="picker" id="picker" aria-label="Choose" inert>
      <header><h2 id="pickerTitle"></h2><button id="pickerClose">Close</button></header>
      <input id="pickerSearch" type="search" placeholder="Search every model" autoComplete="off" spellCheck="false" />
      <div className="kinds" id="pickerKinds"></div>
      <div className="rows" id="pickerRows"></div>
    </aside>
  );
}
