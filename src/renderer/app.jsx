import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import FocusPage from './focus/FocusPage.jsx';
import WorkbenchPage from './workbench/WorkbenchPage.jsx';
import { initFocusView } from './focus/focus-controller.js';
import { initWorkbench } from './workbench/workbench-controller.js';

// Each HTML shell names its page so one React entry can mount either tree. The controller still owns the imperative
// DOM behaviour; it runs once the React shell it drives is in place.
const pages = {
  workbench: { Page: WorkbenchPage, init: initWorkbench },
  focus: { Page: FocusPage, init: initFocusView },
};
const { Page, init } = pages[document.body.dataset.page] || pages.workbench;
const root = createRoot(document.getElementById('app'));
flushSync(() => root.render(<Page />));
init();
