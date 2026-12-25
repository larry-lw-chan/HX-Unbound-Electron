export default function FocusStage() {
  return (
    <>
<div className="plate" id="plateA"><img alt="" /></div>
    <div className="plate" id="plateB"><img alt="" /></div>
    <div className="veil"></div>
    <div className="gear" id="gear"><div className="halo"></div><div className="shadow" id="shadow"></div><canvas id="gearPicture"></canvas></div>
    <div className="hint" id="hint"><b>Focus Mode</b><span id="hintText">Waiting for HX Edit.</span></div>
    <div className="title">
      <div className="cat" id="cat"></div>
      <button className="model" id="modelButton" title="Change the model"><span id="modelName"></span>
        <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5"/></svg></button>
      <button className="capture" id="captureButton" title="Change the capture" hidden><span id="captureName"></span>
        <svg viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 5l5 5 5-5"/></svg></button>
    </div>
    </>
  );
}
