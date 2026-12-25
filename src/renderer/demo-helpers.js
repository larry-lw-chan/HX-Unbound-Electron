(() => {
  const boot = window.__HX_BOOT__ || {};
  if (!boot.demo) return;
  const host = window.hxWebview;

  const renderOfflineTone = () => {
    const web = document.querySelector('#vbody .t3web');
    if (!web || web.dataset.offlineTone === 'ready') return;
    web.dataset.offlineTone = 'ready';
    const page = document.createElement('section'); page.className = 'demo-tone';
    const heading = document.createElement('h2'); heading.textContent = 'TONE3000 · demo selection';
    const intro = document.createElement('p'); intro.textContent = 'Three sample captures to assign to the selected block. Visual preview only: no audio and no network.';
    const cards = document.createElement('div'); cards.className = 'demo-tones';
    const status = document.createElement('div'); status.className = 'demo-tone-status'; status.setAttribute('role', 'status');
    const samples = [
      {slot: 1, name: 'Brit Gold Demo', detail: 'Amp · crunchy British combo'},
      {slot: 2, name: 'US Deluxe Demo', detail: 'Amp · clean American vintage'},
      {slot: 3, name: 'Warm Bass Demo', detail: 'Amp · round studio bass'}
    ];
    for (const sample of samples) {
      const card = document.createElement('article'); card.className = 'demo-tone-card';
      const name = document.createElement('b'); name.textContent = sample.name;
      const detail = document.createElement('small'); detail.textContent = sample.detail;
      const preview = document.createElement('button'); preview.type = 'button'; preview.textContent = 'Preview';
      preview.onclick = () => { status.textContent = 'Visual preview only: no sound in the offline demo.'; };
      const use = document.createElement('button'); use.type = 'button'; use.textContent = 'Assign to block';
      use.onclick = () => { if (host) host.postMessage(JSON.stringify({name: 'demoTone', value: {slot: sample.slot}})); };
      card.append(name, detail, preview, use); cards.append(card);
    }
    page.append(heading, intro, cards, status); web.replaceChildren(page);
  };

  const watch = () => {
    const navObserver = new MutationObserver(renderOfflineTone);
    navObserver.observe(document.body, {childList: true, subtree: true});
    renderOfflineTone();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch);
  else watch();
})();
