export default function FocusDeck() {
  return (
<section className="deck" id="deck" aria-label="Block controls">
    <div className="bypass" id="bypass"><button className="stomp" id="stomp" aria-pressed="true" title="Bypass"></button><span id="stompText">On</span></div>
    <div className="controls" id="controls"></div>
  </section>
  );
}
