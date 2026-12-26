import { useEffect, useState } from 'react';
import { useWorkbench } from '../../WorkbenchContext.jsx';

export default function StageScene() {
  const {ui} = useWorkbench();
  const stage = ui.stage;
  const [plates, setPlates] = useState([null, null]);
  const [on, setOn] = useState(0);
  useEffect(() => {
    if (!stage || !stage.on) return;
    const next = on ^ 1;
    setPlates(old => {
      const copy = [...old];
      copy[next] = stage;
      return copy;
    });
    setOn(next);
    // The scene key is the identity; `on` is read at the moment the scene changes.
  }, [stage && stage.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="scene" id="stageScene" aria-hidden="true" hidden={!stage || !stage.on}>
      {plates.map((plate, index) => (
        <i key={index} className={'plate' + (plate && on === index ? ' on' : '')}
          style={plate ? {
            backgroundImage: plate.picture ? 'url("' + plate.picture + '")' : '',
            backgroundPosition: plate.focus ? (100 * plate.focus[0]).toFixed(1) + '% ' + (100 * plate.focus[1]).toFixed(1) + '%' : '',
          } : undefined} />
      ))}
    </div>
  );
}
