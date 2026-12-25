export default function WorkbenchSide() {
  return (
<div className="side" id="side">
    <nav className="rail" id="rail" aria-label="Library"></nav>
    <aside className="drawer" id="drawer" aria-label="On the Floor" hidden></aside>
    <div className="toolbox" id="toolbox" aria-label="Tools" hidden></div>
  </div>
  );
}
