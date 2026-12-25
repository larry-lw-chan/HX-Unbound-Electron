
(() => {
  const host = window.chrome && window.chrome.webview;

__DEMO_HELPERS__

  document.addEventListener('DOMContentLoaded', () => {
    const navObserver = new MutationObserver(() => { renderOfflineTone(); });
    navObserver.observe(document.body, {childList: true, subtree: true});
    renderOfflineTone();
  });
})();
