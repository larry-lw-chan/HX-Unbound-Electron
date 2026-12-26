import { createPortal } from 'react-dom';
import { useWorkbench } from '../WorkbenchContext.jsx';

// The unsaved-preset question before a load: Stay here / Don't save / Save, then load.
export default function WorkbenchLeaveDialog() {
  const {ui, actions} = useWorkbench();
  const leave = ui.leave;
  if (!leave) return null;
  const answer = answer => actions && actions.leaveAnswer && actions.leaveAnswer(answer);
  return createPortal(
    <div className="modal" role="dialog" aria-modal="true"
      onClick={event => { if (event.target === event.currentTarget) answer('stay'); }}>
      <div className="guard">
        <h4><i />{leave.title}</h4>
        <p>{leave.message}</p>
        <div className="btnrow">
          <button className="btn" onClick={() => answer('stay')}>Stay here</button>
          <span className="sp" />
          <button className="btn" title={leave.dropTitle} onClick={() => answer('drop')}>Don’t save</button>
          <button className="btn pri" style={{'--c': '176 112 224'}} title={leave.saveTitle}
            onClick={() => answer('save')}>{leave.saveLabel}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
