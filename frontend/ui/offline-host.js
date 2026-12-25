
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
__DEMO_HELPERS__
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
