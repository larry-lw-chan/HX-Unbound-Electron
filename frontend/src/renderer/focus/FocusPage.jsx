import FocusHeader from './components/FocusHeader.jsx';
import FocusStage from './components/FocusStage.jsx';
import FocusLookPanel from './components/FocusLookPanel.jsx';
import FocusPicker from './components/FocusPicker.jsx';
import FocusFloorPreview from './components/FocusFloorPreview.jsx';
import FocusDeck from './components/FocusDeck.jsx';

export default function FocusPage() {
  return (
    <>
      <FocusHeader />
      <main className="scene" id="scene">
        <FocusStage />
        <FocusLookPanel />
        <FocusPicker />
        <FocusFloorPreview />
      </main>
      <FocusDeck />
    </>
  );
}
