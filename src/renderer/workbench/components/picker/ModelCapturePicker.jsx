import { useMemo, useState } from 'react';

// The model / capture picker over the Workbench inspector. The catalog is passed in so this
// component stays reusable (Focus view's picker has the same shape but different styling).
export default function ModelCapturePicker({
  catalog, captures = [], query: initialQuery = '', onChooseModel, onChooseCapture, onClose,
}) {
  const [query, setQuery] = useState(initialQuery);
  const models = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return Object.entries((catalog && catalog.models) || {})
      .filter(([, model]) => !needle || model.name.toLowerCase().includes(needle))
      .slice(0, 80);
  }, [catalog, query]);
  const found = useMemo(() => captures.filter(capture => !query || capture.name.toLowerCase().includes(query.toLowerCase())),
    [captures, query]);
  return (
    <aside className="picker" aria-label="Choose">
      <header><h2>Change the model</h2><button onClick={onClose}>Close</button></header>
      <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search every model" />
      <div className="rows">
        {models.map(([symbol, model]) => (
          <button key={symbol} className="row" onClick={() => onChooseModel && onChooseModel({symbol})}>
            <img alt="" src={(model.pictures || [])[0] || undefined} /><span>{model.name}</span>
          </button>
        ))}
        {found.map(capture => (
          <button key={capture.slot} className="row" onClick={() => onChooseCapture && onChooseCapture(capture)}>
            <span>{capture.name}</span>
          </button>
        ))}
      </div>
    </aside>
  );
}
