// HX Edit's value formatting and scaling rules, as pure functions.
//
// The rules come from the model catalog's HelixControls.json. Nothing here reads a page-wide
// `window.catalog` or `window.slotLabel`: callers pass the catalog, the parameter, its value and
// (when the page knows it) the IR slot label.

export function printf(format, x) {
  return String(format).replace(/%(\+?)(?:\.(\d+))?([fd%])/g, (_, plus, digits, type) => {
    if (type === '%') return '%';
    let text = type === 'd' ? String(Math.round(x)) : x.toFixed(digits ? +digits : 0);
    if (parseFloat(text) === 0) text = text.replace('-', '');
    return plus && parseFloat(text) >= 0 ? '+' + text : text;
  });
}

export function positions(catalog, p) {
  const rules = (catalog && catalog.controls && catalog.controls[p.display]) || {};
  return rules.isDiscrete && Array.isArray(rules.format) ? rules.format : null;
}

export function shown(catalog, p, v, slotLabel) {
  const rules = (catalog && catalog.controls && catalog.controls[p.display]) || {};
  if (v === undefined || v === null) return '';
  // (a slot of the IR store, named by the page where it knows the name: the Workbench's IRs, slotLabel)
  if (p.id === 'Index' && typeof slotLabel === 'function') {
    const label = slotLabel(v);
    if (label) return label;
  }
  const names = positions(catalog, p);
  if (typeof v === 'boolean') return (names && names.length === 2 ? names : ['Off', 'On'])[v ? 1 : 0];
  if (names) return names[Math.round(v) - (typeof p.min === 'number' ? p.min : 0)] ?? String(v);
  const d = rules.minimumValue !== undefined && p.max > p.min
    ? rules.minimumValue + (v - p.min) / (p.max - p.min) * (rules.maximumValue - rules.minimumValue)
    : v * (rules.dspToDisplayScale || 1);
  let format = rules.formatUnits || rules.format || '%.1f', scale = 1;
  if (Array.isArray(rules.format)) {
    const range = rules.format.find(r => d >= r.lowerBound && d < r.upperBound) || rules.format[rules.format.length - 1];
    format = range.formatUnits || range.format; scale = range.unitsMultiplier || 1;
  }
  return printf(format, d * scale);
}

// times and frequencies turn evenly by ratio
export const wide = p => typeof p.min === 'number' && p.min > 0 && p.max / p.min >= 50;

// 0..1 position of the control
export function turn(p, v) {
  if (typeof v !== 'number' || !(p.max > p.min)) return 0;
  const t = wide(p) && v > 0
    ? Math.log(v / p.min) / Math.log(p.max / p.min)
    : (v - p.min) / (p.max - p.min);
  return Math.min(1, Math.max(0, t));
}

export const clamp = x => Math.min(1, Math.max(0, x));

// The control's own value at a position 0..1 of its travel, whatever its tempo switch says: the
// inverse of turn().
export function ownValueAt(p, x) {
  x = clamp(x);
  if (p.kind === 'steps' || p.whole === true) return p.min + Math.round(x * (p.max - p.min));
  return wide(p) ? p.min * Math.pow(p.max / p.min, x) : p.min + x * (p.max - p.min);
}
