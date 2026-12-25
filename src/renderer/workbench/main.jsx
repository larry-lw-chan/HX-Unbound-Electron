import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import WorkbenchPage from './WorkbenchPage.jsx';
import { initWorkbench } from './workbench-controller.js';

const root = createRoot(document.getElementById('app'));
flushSync(() => root.render(<WorkbenchPage />));
initWorkbench();
