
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
