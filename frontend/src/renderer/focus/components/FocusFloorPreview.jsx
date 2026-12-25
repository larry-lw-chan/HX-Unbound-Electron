export default function FocusFloorPreview() {
  return (
<aside className="floor" id="floor" aria-label="What the Floor shows">
      <div className="cap"><span>On the Floor</span><span id="floorPage"></span></div>
      <div className="frame"><div className="lcd">
        <img className="bg" id="lcdBg" alt="" /><canvas id="lcdGear"></canvas>
        <div className="line"></div>
        <div className="who"><i></i><b id="lcdCat"></b><span id="lcdModel"></span></div>
        <div className="cols" id="lcdCols"></div>
      </div></div>
    </aside>
  );
}
