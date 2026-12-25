import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import FocusPage from './FocusPage.jsx';
import { initFocusView } from './focus-controller.js';

const root = createRoot(document.getElementById('app'));
flushSync(() => root.render(<FocusPage />));
initFocusView();
