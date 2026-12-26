import Rail from './Rail.jsx';

export default function WorkbenchSide() {
  return (
<div className="side" id="side">
    <Rail />
    <aside className="drawer" id="drawer" aria-label="On the Floor" hidden></aside>
  </div>
  );
}
