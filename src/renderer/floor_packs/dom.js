// Small DOM helpers shared by the Art packs tab and the Floor chip.

const doc = typeof document !== 'undefined' ? document : null;

export function make(tag, cls, text) {
  const n = doc.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined && text !== null) n.textContent = text;
  return n;
}
export function status(tone, text, small, warn) {
  const st = make('span', 'ap-st ' + (tone || 'none'));
  st.append(make('span', '', text));
  if (small || warn) {
    const words = make('small', '', small || '');
    if (warn) words.append(make('span', 'ap-warn', warn));
    st.append(words);
  }
  return st;
}
