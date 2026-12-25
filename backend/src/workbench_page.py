"""Static Workbench page assets and the mode-specific page assembly helpers."""
from __future__ import annotations

import json
import re
from pathlib import Path

import focus_view
import helix_native
import ui_assets
import workbench


_DEMO_TONE_STYLE = """<style>
    .demo-tone { padding: 22px; color: #eceef2; height: 100%; overflow: auto; }
    .demo-tone h2 { margin: 0 0 6px; font-size: 22px; }
    .demo-tone p { color: #9aa2b4; margin: 0 0 18px; }
    .demo-tones { display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 10px; }
    .demo-tone-card { padding: 14px; border: 1px solid #2a2e38; border-radius: 8px; background: #14161b; }
    .demo-tone-card b { display: block; margin-bottom: 5px; }
    .demo-tone-card small { display: block; min-height: 34px; color: #8d93a0; }
    .demo-tone-card button { margin: 10px 6px 0 0; padding: 6px 10px; border: 1px solid #343946; border-radius: 5px; }
    .demo-tone-card button:hover { background: #252933; }
    .demo-tone-status { margin-top: 16px; color: #d7ed65; }
    .t3v > .tray { display: none !important; }
</style>
"""

_OFFLINE_BANNER_STYLE = """
<style>
    .app { height: calc(100% - 36px); margin-top: 36px; }
    .demo-banner { position: fixed; z-index: 10000; inset: 0 0 auto; height: 36px; display: flex; align-items: center;
                justify-content: space-between; gap: 12px; padding: 0 12px; background: #17191e; color: #e8eaee;
                border-bottom: 1px solid #343946; box-shadow: 0 2px 8px rgb(0 0 0 / .24); font: 600 11px/1.2 'Segoe UI', sans-serif;
                letter-spacing: 0; white-space: nowrap; }
        .demo-label { min-width: 0; overflow: hidden; color: #b7bdc8; text-overflow: ellipsis; }
        .demo-label::before { content: ''; display: inline-block; width: 6px; height: 6px; margin: 0 8px 1px 0;
                border-radius: 50%; background: #d7ed65; vertical-align: middle; }
        .demo-tools { display: flex; flex: 0 0 auto; gap: 5px; }
        .demo-tools button { padding: 5px 9px; border: 1px solid #343946; border-radius: 4px; background: #20232a;
                color: #f5f6f7; font: 600 11px/1.2 'Segoe UI', sans-serif; letter-spacing: 0; }
        .demo-tools button:hover { border-color: #687344; background: #292d35; }
    @media (max-width: 720px) {
        .app { height: calc(100% - 68px); margin-top: 68px; }
        .demo-banner { height: 68px; align-items: flex-start; flex-direction: column; justify-content: center; gap: 5px; padding: 5px 10px; }
        .demo-tools { max-width: 100%; flex-wrap: wrap; gap: 4px; }
        .demo-tools button { padding: 4px 7px; }
    }
  .tuner-overlay { position: fixed; z-index: 12000; inset: 70px 20px 20px; display: grid; place-items: center;
    background: rgb(12 13 16 / .96); border: 1px solid #2a2e38; border-radius: 8px; }
  .tuner-box { width: min(520px, calc(100vw - 40px)); text-align: center; }
  .tuner-note { min-height: 132px; display: grid; place-items: center; font: 700 96px/1 'Segoe UI Variable',sans-serif; }
  .tuner-readout { color: #9aa2b4; font: 500 18px/1.4 'Segoe UI',sans-serif; }
  .tuner-actions { display: flex; justify-content: center; gap: 8px; margin-top: 20px; }
</style>
"""

# What both hosts add to the page: the sample Tone list in place of the TONE3000 pane. `host` is the page's host
# (window.chrome.webview), set by the host script. Focus Mode's switch stays live: it leads to the Focus view (/focus).
_DEMO_HELPERS_JS = r"""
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
"""


def _offline_script(label_text: str = "OFFLINE DEMO · NO AUDIO · NO CONNECTION OR FLOOR SAVE") -> str:
    """The page's host in a plain browser: window.chrome.webview, file inputs for the library's choose requests, the
    demo's Tuner and the banner with the demo's own tools (the Electron app puts these in its preload and menus).
    label_text: what the banner says; a live session names its unit instead (LIVE_LABEL_TEXT)."""
    return r"""
(() => {
  const listeners = new Set();
    let actionQueue = Promise.resolve();
    // (the page's own receive, for the host's notices: the Workbench's or Focus view's)
    const notify = message => { const receive = window.workbenchReceive || window.focusReceive; if (receive) receive(message); };
    const deliver = messages => messages.forEach(data => {
        if (data && data.type === 'demoNavigate') { window.location.href = data.href; return; }   // (/focus, or back)
        if (data && data.type === 'state') window.__demoState = data.state;
        listeners.forEach(callback => callback({data}));
    });
    const send = (path, body) => fetch(path, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)})
        .then(response => response.json()).then(messages => { deliver(messages); return messages; });
    let namInput = null, folderInput = null, pictureInput = null;
    const uploadNamFiles = files => {
        actionQueue = actionQueue.then(async () => {
            for (const file of files) {
                if (!file.name.toLowerCase().endsWith('.nam')) continue;
                const name = file.webkitRelativePath || file.name;
                const response = await fetch('/api/library/import?name=' + encodeURIComponent(name), {
                    method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: file
                });
                deliver(await response.json());
            }
        }).catch(() => notify({type: 'notice', text: 'Could not import the NAM file into the demo.'}));
    };
    const chooseDemoFile = request => {
        if (!request || request.name !== 'choose') return false;
        const choice = request.value || {};
        if (choice.kind === 'nam') { if (namInput) namInput.click(); return true; }
        if (choice.kind === 'namFolder') { if (folderInput) folderInput.click(); return true; }
        if (choice.kind === 'picture') {
            if (pictureInput) { pictureInput.dataset.captureId = choice.id || ''; pictureInput.click(); }
            return true;
        }
        if (choice.kind === 'export' && /^[0-9a-f]{64}$/.test(String(choice.id || ''))) {
            const link = document.createElement('a'); link.href = '/api/library/' + choice.id + '.nam';
            link.download = 'hx-demo-capture.nam'; link.click(); return true;
        }
        notify({type: 'notice', text: 'File dialogs are not available in this view.'});
        return true;
    };
    const uploadDemoPicture = async file => {
        const bytes = new Uint8Array(await file.arrayBuffer()); let binary = '';
        for (let offset = 0; offset < bytes.length; offset += 32768) binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
        await send('/api/library/picture', {id: pictureInput.dataset.captureId, data: btoa(binary)});
    };
    const startTuner = () => {
        const existing = document.getElementById('demo-tuner');
        if (existing) { existing.remove(); return; }
        const overlay = document.createElement('div'); overlay.id = 'demo-tuner'; overlay.className = 'tuner-overlay';
        const box = document.createElement('div'); box.className = 'tuner-box';
        const title = document.createElement('h2'); title.textContent = 'Microphone tuner';
        const note = document.createElement('div'); note.className = 'tuner-note'; note.textContent = '—';
        const readout = document.createElement('div'); readout.className = 'tuner-readout'; readout.textContent = 'Microphone permission needed';
        const actions = document.createElement('div'); actions.className = 'tuner-actions';
        const close = document.createElement('button'); close.className = 'btn'; close.textContent = 'Close';
        close.onclick = () => { overlay.remove(); if (window.__demoTunerStop) window.__demoTunerStop(); };
        actions.append(close); box.append(title, note, readout, actions); overlay.append(box); document.body.append(overlay);
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            readout.textContent = 'No microphone available in this browser'; return;
        }
        navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}}).then(stream => {
            const context = new (window.AudioContext || window.webkitAudioContext)();
            const analyser = context.createAnalyser(); analyser.fftSize = 4096;
            context.createMediaStreamSource(stream).connect(analyser);
            const buffer = new Float32Array(analyser.fftSize);
            let frame = 0;
            const stop = () => { stream.getTracks().forEach(track => track.stop()); context.close(); cancelAnimationFrame(frame); };
            window.__demoTunerStop = stop;
            const names = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
            const detect = input => {
                let rms = 0; for (let i=0;i<input.length;i++) rms += input[i]*input[i];
                rms = Math.sqrt(rms/input.length); if (rms < 0.01) return null;
                let size=input.length, bestOffset=-1, bestCorrelation=0, lastCorrelation=1;
                for (let offset=32;offset<size/2;offset++) {
                    let correlation=0; for (let i=0;i<size/2;i++) correlation += input[i]*input[i+offset];
                    correlation /= size/2;
                    if (correlation > bestCorrelation && correlation > lastCorrelation) { bestCorrelation=correlation; bestOffset=offset; }
                    if (correlation < lastCorrelation) bestCorrelation = correlation;
                    lastCorrelation=correlation;
                }
                if (bestOffset < 0) return null;
                const frequency=context.sampleRate/bestOffset;
                if (frequency < 50 || frequency > 1500) return null;
                const midi=69+12*Math.log2(frequency/440), rounded=Math.round(midi);
                const cents=Math.round((midi-rounded)*100);
                return {name:names[(rounded%12+12)%12], octave:Math.floor(rounded/12)-1, frequency,cents};
            };
            const update = () => {
                analyser.getFloatTimeDomainData(buffer);
                const found=detect(buffer);
                if (found) {
                    note.textContent=found.name+(found.octave>=0?found.octave:'');
                    readout.textContent=found.frequency.toFixed(1)+' Hz · '+(found.cents>=0?'+'+found.cents:found.cents)+' cents';
                    note.style.color=Math.abs(found.cents)<=5?'#d7ed65':Math.abs(found.cents)<=15?'#f0c94a':'#eceef2';
                } else { note.textContent='—'; readout.textContent='Play a note'; note.style.color='#eceef2'; }
                frame=requestAnimationFrame(update);
            }; update();
        }).catch(() => { readout.textContent='Microphone refused or unavailable'; });
    };
""" + _DEMO_HELPERS_JS + r"""
  const webview = {
    addEventListener(type, callback) { if (type === 'message') listeners.add(callback); },
    postMessage(raw) {
      let request;
      try { request = typeof raw === 'string' ? JSON.parse(raw) : raw; }
      catch (_) { return; }
            if (chooseDemoFile(request)) return;
            actionQueue = actionQueue.then(() => send('/api/action', request))
        .catch(() => notify({type: 'notice', text: 'The local demo server is not responding.'}));
    }
  };
  const host = webview;
  window.chrome = window.chrome || {};
  window.chrome.webview = webview;
  document.addEventListener('DOMContentLoaded', () => {
    const banner = document.createElement('div');
    banner.className = 'demo-banner';
        const label = document.createElement('span');
        label.className = 'demo-label';
        label.textContent = __BANNER_LABEL__;
        const tools = document.createElement('span');
        tools.className = 'demo-tools';
        const file = document.createElement('input');
        file.type = 'file'; file.accept = '.json,application/json'; file.hidden = true;
        const nativeFile = document.createElement('input');
        nativeFile.type = 'file'; nativeFile.accept = '.hlx,.hls,.hlb'; nativeFile.hidden = true;
        const button = (text, action) => { const item = document.createElement('button'); item.type = 'button'; item.textContent = text; item.onclick = action; return item; };
            const downloadPreset = () => {
                const link = document.createElement('a');
                link.href = '/api/preset.json'; link.download = 'hx-edit-unbound-demo.json'; link.click();
                notify({type: 'notice', text: 'Preset JSON downloaded; nothing is sent to the Floor.'});
            };
            tools.append(button('Tuner', startTuner),
                         button('Import NAM', () => namInput.click()),
                         button('Open HLS/HLB', () => nativeFile.click()),
                         button('Import JSON', () => file.click()),
                         button('Export HLS · demo', async () => {
                             try {
                                 const response = await fetch('/api/native/export.hls');
                                 if (!response.ok) { deliver(await response.json()); return; }
                                 const link = document.createElement('a');
                                 link.href = URL.createObjectURL(await response.blob());
                                 link.download = 'hx-edit-unbound-demo.hls'; link.click();
                                 URL.revokeObjectURL(link.href);
                             } catch (_) { notify({type: 'notice', text: 'Could not export the demo HLS.'}); }
                         }));
            const saveButton = document.getElementById('save');
            if (saveButton) {
                saveButton.title = 'Download the demo preset as JSON';
                saveButton.addEventListener('click', event => { event.preventDefault(); event.stopImmediatePropagation(); downloadPreset(); }, true);
            }
            document.addEventListener('keydown', event => {
                if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && String(event.key).toLowerCase() === 's') {
                    event.preventDefault(); event.stopImmediatePropagation(); downloadPreset();
                }
            }, true);
        file.onchange = async () => {
            const selected = file.files && file.files[0]; file.value = '';
            if (!selected) return;
            try {
                const document = JSON.parse(await selected.text());
                const messages = await send('/api/preset', document);
                if (messages.some(message => message.type === 'notice')) return;
                notify({type: 'notice', text: 'Preset JSON loaded into the demo memory.'});
            } catch (_) { notify({type: 'notice', text: 'Import refused: the JSON file is not valid.'}); }
        };
        namInput = document.createElement('input'); namInput.type = 'file'; namInput.accept = '.nam'; namInput.multiple = true; namInput.hidden = true;
        folderInput = document.createElement('input'); folderInput.type = 'file'; folderInput.accept = '.nam'; folderInput.multiple = true;
        folderInput.setAttribute('webkitdirectory', ''); folderInput.hidden = true;
        pictureInput = document.createElement('input'); pictureInput.type = 'file'; pictureInput.accept = 'image/png'; pictureInput.hidden = true;
        namInput.onchange = () => { const files = Array.from(namInput.files || []); namInput.value = ''; uploadNamFiles(files); };
        folderInput.onchange = () => { const files = Array.from(folderInput.files || []); folderInput.value = ''; uploadNamFiles(files); };
        pictureInput.onchange = async () => {
            const selected = pictureInput.files && pictureInput.files[0]; pictureInput.value = '';
            if (!selected) return;
            try { await uploadDemoPicture(selected); }
            catch (_) { notify({type: 'notice', text: 'Could not import the temporary PNG.'}); }
        };
        nativeFile.onchange = async () => {
            const selected = nativeFile.files && nativeFile.files[0]; nativeFile.value = '';
            if (!selected) return;
            try {
                const response = await fetch('/api/native/import?name=' + encodeURIComponent(selected.name), {
                    method: 'POST', headers: {'Content-Type': 'application/octet-stream'}, body: selected
                });
                const messages = await response.json();
                deliver(messages);
            } catch (_) { notify({type: 'notice', text: 'Could not import the native Helix file.'}); }
        };
        banner.append(label, tools, file, nativeFile);
        document.body.append(namInput, folderInput, pictureInput);
    document.body.prepend(banner);
        const navObserver = new MutationObserver(() => { renderOfflineTone(); });
        navObserver.observe(document.body, {childList: true, subtree: true});
        renderOfflineTone();
        fetch('/api/boot').then(response => response.json()).then(deliver)
            .catch(() => { label.textContent = __BANNER_ERROR__; });
  });
})();
""".replace("__BANNER_LABEL__", json.dumps(label_text)).replace("__BANNER_ERROR__", json.dumps(label_text.split("·")[0].strip() + " · CATALOG LOAD ERROR"))


def _embedded_script() -> str:
    """The page inside the Electron app: frontend/src/preload.js has already made the host (window.chrome.webview). Here
    only the sample Tone list is added: no banner, no file inputs, no Tuner of its own (the page has one)."""
    return r"""
(() => {
  const host = window.chrome && window.chrome.webview;
""" + _DEMO_HELPERS_JS + r"""
  document.addEventListener('DOMContentLoaded', () => {
    const navObserver = new MutationObserver(() => { renderOfflineTone(); });
    navObserver.observe(document.body, {childList: true, subtree: true});
    renderOfflineTone();
  });
})();
"""


def _demo_source(source: str) -> str:
    """workbench.html as the offline Workbench shows it: the same page, with the demo's own words (nothing is on the
    Floor) and its own sample Tone list (there is no TONE3000 pane to load the site in). The script insertion point is
    left for the caller."""
    old_pages = "const OLD_PAGES = new Set(['tone']);"
    if source.count(old_pages) != 1:
        raise ValueError("Could not find the TONE3000 host switch.")
    source = source.replace(old_pages, "const OLD_PAGES = new Set();", 1)
    source = source.replace("The captures on the Floor: drag one onto the chain", "Demo NAM captures: drag one onto the chain")
    source = source.replace("No captures on the Floor yet. Add some with the NAM library (in the rail).", "No demo captures are loaded yet.")
    source = source.replace("The Floor's IRs (without the captures' slots): drag one onto the chain", "Demo IR slots: drag one onto the chain")
    source = source.replace("No IRs on the Floor besides the captures. Import IRs on HX Edit's own screen (its IR list).", "No demo IR slots are loaded yet.")
    source = source.replace("all.length + ' on the Floor'", "all.length + ' in the demo'")
    source = source.replace("On the Floor and in Focus Mode", "Visible in this demo")
    source = source.replace("el('h5', '', 'On the Floor')", "el('h5', '', 'In demo memory')")
    source = source.replace("verified ? 'Use on the selected block' : 'Put on the Floor'", "verified ? 'Use on selected block' : 'Add to demo chain'")
    source = source.replace("trial ? 'End preview' : 'Preview'", "trial ? 'End preview' : 'Preview (no audio)'")
    source = source.replace("sub: 'Find captures and send them to the Floor'", "sub: 'Offline sample tones; no audio'")
    click_rule = "if (!block || !isChain(block) || !kind.fits(block)) { toast(kind.select); return; }"
    if source.count(click_rule) != 1:
        raise ValueError("Could not find the drawer click rule.")
    source = source.replace("if (!block || !isChain(block) || !kind.fits(block)) { toast(kind.select); return; }",
                            "if (!block || !isChain(block)) { toast(kind.select); return; }", 1)
    source = source.replace("'On the Floor'", "'In this demo'")
    source = source.replace("'Put on the Floor'", "'Add to demo chain'")
    source = source.replace("'Save for the Floor'", "'Keep in demo session'")
    source = source.replace("Every capture you have, on the Floor or only on this PC", "Offline captures and IRs in demo memory")
    source = source.replace("Floor slots", "Demo slots")
    source = source.replace("Floor · slot ", "Demo · slot ")
    source = source.replace("On the Floor: slot ", "In demo: slot ")
    source = source.replace("Remove from Floor", "Remove from demo")
    source = source.replace("Versions \u00b7 Put on the Floor uses the ticked one", "Versions \u00b7 demo uses the selected one")
    source = source.replace("Put on the Floor uses the original", "Demo uses the original")
    source = source.replace("Captures and IRs share the Floor’s 128 IR slots.", "Captures and IRs share 128 demo slots.")
    return source


def _with_demo_script(source: str, style: str, script: str) -> str:
    marker = "<script>\n'use strict';"
    if source.count(marker) != 1:
        raise ValueError("Could not find the Workbench script insertion point.")
    source = source.replace("</head>", style + "</head>", 1)
    return source.replace(marker, "<script>\n" + script + "\n'use strict';", 1)


def offline_page(source: str) -> str:
    """The page in a plain browser: workbench_demo's own script is the page's host, with the demo's banner and tools."""
    return _with_demo_script(_demo_source(source), _DEMO_TONE_STYLE + _OFFLINE_BANNER_STYLE, _offline_script())


def embedded_page(source: str) -> str:
    """The page in the Electron app: frontend/src/preload.js is the page's host, and the app's own menus are its tools."""
    return _with_demo_script(_demo_source(source), _DEMO_TONE_STYLE, _embedded_script())


def live_page(source: str, embedded: bool = False) -> str:
    """The page with a Helix on USB: the unit's own preset, the real words (nothing is demoed), and a banner naming
    the unit and the preset the edit buffer holds. In a plain browser the offline host script stands in for the
    desktop app's preload; the Electron app's own preload is the host."""
    script = (_embedded_script() if embedded else _offline_script(LIVE_LABEL_TEXT)) + _LIVE_BANNER_JS
    return _with_demo_script(source, _DEMO_TONE_STYLE + _LIVE_BANNER_STYLE, script)


def live_focus_page(source: str, embedded: bool = False) -> str:
    """Focus view with a Helix on USB: the same live session behind it as the Workbench."""
    script = _embedded_script() if embedded else _offline_script(LIVE_LABEL_TEXT)
    return _with_demo_script(source, _LIVE_BANNER_STYLE, script + _LIVE_BANNER_JS)


def offline_focus_page(source: str) -> str:
    """Focus view in a plain browser: Focus Mode's own page (focus_view.html), with the demo's host and banner. It is
    the same demo session as the Workbench: the preset, the block you picked and the undo history are the same."""
    return _with_demo_script(source, _OFFLINE_BANNER_STYLE, _offline_script())


def embedded_focus_page(source: str) -> str:
    """Focus view in the Electron app: frontend/src/preload.js is the page's host, nothing is added."""
    return source


# ---- the live Workbench page (a Helix on USB: floor_live.LiveSession) --------------------------------------------
# The same page, with the unit's own words (nothing is demoed) and a banner naming the unit and the preset the edit
# buffer holds. It reads /api/live, which floor_live.LiveSession.device_status answers.
LIVE_LABEL_TEXT = "LIVE · HELIX ON USB · READING THE EDIT BUFFER…"
_LIVE_BANNER_STYLE = """
<style>
    .app { height: calc(100% - 36px); margin-top: 36px; }
    .live-banner { position: fixed; z-index: 10000; inset: 0 0 auto; height: 36px; display: flex; align-items: center;
                gap: 10px; padding: 0 12px; background: #101a12; color: #e8eaee; border-bottom: 1px solid #2f4a33;
                font: 600 11px/1.2 'Segoe UI', sans-serif; letter-spacing: 0; white-space: nowrap;
                box-shadow: 0 2px 8px rgb(0 0 0 / .24); }
        .live-label { min-width: 0; overflow: hidden; color: #cfe7d2; text-overflow: ellipsis; }
        .live-label::before { content: ''; display: inline-block; width: 6px; height: 6px; margin: 0 8px 1px 0;
                border-radius: 50%; background: #5fd07a; vertical-align: middle; }
        .live-label.offline::before { background: #d7ed65; }
    @media (max-width: 720px) { .app { height: calc(100% - 68px); margin-top: 68px; }
        .live-banner { height: 68px; align-items: flex-start; flex-direction: column; justify-content: center; padding: 5px 10px; } }
</style>
"""

_LIVE_BANNER_JS = r"""
    const liveBanner = () => {
        // (a plain browser already has the offline script's own banner: only its label changes; the desktop app's page
        // has none, so the live banner is made here)
        let label = document.querySelector('.live-banner .live-label') || document.querySelector('.demo-banner .demo-label');
        if (!label) {
            const banner = document.createElement('div');
            banner.className = 'live-banner';
            label = document.createElement('span');
            label.className = 'live-label';
            label.textContent = 'HELIX · reading the edit buffer…';
            banner.append(label);
            document.body.prepend(banner);
        }
        const readJson = response => {
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        };
        let refreshing = false, loading = false, pending = false;
        const loadState = () => {
            const receive = window.workbenchReceive || window.focusReceive;
            if (typeof receive !== 'function') { window.location.reload(); return; }
            if (loading) { pending = true; return; }
            loading = true;
            const done = () => {
                loading = false;
                if (pending) { pending = false; loadState(); }
            };
            fetch('/api/boot').then(readJson).then(messages => {
                for (const message of Array.isArray(messages) ? messages : []) receive(message);
            }).catch(() => { window.location.reload(); }).finally(done);
        };
        const refresh = () => {
            if (refreshing) return;
            refreshing = true;
            fetch('/api/live').then(readJson).then(status => {
                if (status && status.live) {
                    label.className = 'live-label';
                    label.textContent = `LIVE · ${status.model || 'Helix'} · setlist ${(status.setlist || 0) + 1} preset ${(status.preset || 0) + 1}`
                        + ` · ${status.name || '(unnamed)'}${status.modified ? ' · edited' : ''}`;
                    if (status.changed) loadState();         // (the unit's own preset switch or knob move: catch up)
                } else {
                    label.className = 'live-label offline';
                    label.textContent = `NOT CONNECTED${status && status.error ? ' · ' + status.error : ''}`;
                }
            }).catch(() => { label.className = 'live-label offline'; label.textContent = 'NOT CONNECTED · the unit is not answering'; })
                .finally(() => { refreshing = false; });
        };
        refresh();
        setInterval(refresh, 5000);
    };
    document.addEventListener('DOMContentLoaded', liveBanner);
"""


