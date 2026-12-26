"""Floor look / Art packs for the live Electron session.

The page's Floor look and Art packs views are driven by the same ``floor_send`` state and actions the legacy
Workbench used.  This adapter supplies the live session's NAM library and IR-slot memory, persists the look
settings, and sends the resulting floor-send.json to the staged Floor tool.  A real send still needs the
HX Unbound Floor tools and its firmware developer file; without them ``floor_send.readiness`` reports what is
missing and the page shows the existing "no-tools" guidance.
"""
from __future__ import annotations

import json
import os

import floor_send
from focus_view import checked_floor_ask


def _relaunch_command():
    """The Electron command the send window may run again (main.js passes it in the backend environment)."""
    raw = os.environ.get('HX_EDIT_UNBOUND_RELAUNCH', '')
    try:
        found = json.loads(raw)
    except (ValueError, TypeError):
        return []
    return [str(part) for part in found] if isinstance(found, list) else []


class LiveFloor:
    def __init__(self, session):
        self.session = session
        self.actions = floor_send.FloorActions(
            session.library_backend.library,
            memory_of=lambda: session.slots,
            say=self._say,
            post=self._post,
            relaunch=_relaunch_command(),
            settings=session.demo_settings,
        )

    # -- messages to the page (worker-thread safe through SessionBase.push) -----------------------

    def _say(self, words, busy=False):
        # (progress already reaches the page as the Art packs state; only errors/one-off answers need a toast)
        if busy or not isinstance(words, str) or not words:
            return
        self.session.push({'type': 'notice', 'text': words})

    def _post(self, art):
        # FloorActions posts from the download thread: update its state, then hand the page the new Art packs view.
        self.actions.art_event(art)
        self.session.push({'type': 'floor', 'floor': self.actions.state(fresh=False)})

    def state(self, fresh=True):
        return self.actions.state(fresh=fresh)

    def messages(self, fresh=True):
        return [{'type': 'floor', 'floor': self.state(fresh=fresh)}]

    def notice(self, text):
        return [{'type': 'notice', 'text': text}]

    def save_look(self):
        """Write floor-send.json for the Floor tool (the page's Looks → Save for the Floor)."""
        try:
            path, _store = floor_send.write_store(self.session.library_backend.library, self.session.slots,
                                                  self.session.demo_settings, with_models=False)
        except (OSError, ValueError, floor_send.SendError) as error:
            return self.notice(f'The Floor look could not be saved: {error}')
        return self.messages(fresh=True) + self.notice(
            f'Floor look saved to {path.name}; the Floor tool applies it when HX Edit closes.')

    # -- page asks --------------------------------------------------------------------------------

    def handle(self, value):
        checked = checked_floor_ask(value)
        if checked is None:
            return self.notice('Unknown Art packs request.')
        doing, argument = checked
        if doing == 'refresh':
            # (the Library may not have been opened yet: read the IR slots once so the look store knows its captures)
            slots = getattr(self.session, 'slots', None)
            if slots is not None and not getattr(slots, 'synced', False):
                try:
                    slots.sync()
                    slots.apply_state()
                except Exception as error:                 # (a look still opens with the slots it last knew)
                    self.session.trace(f'floor look: could not read the IR slots ({error})')
            return self.messages(fresh=True)
        if doing == 'use':
            if not self.actions.use(argument):
                return self.notice('That gear choice is not available.')
            try:
                import nam_catalog
                import focus_view
                nam_catalog.write_settings(self.session.demo_settings)
                self.session.look = focus_view.look_view(self.session.demo_settings)
            except OSError as error:
                self.session.trace(f'floor look: could not keep the gear choice ({error})')
            return self.messages(fresh=True)
        if doing == 'artGet':
            started = self.actions.art_get(argument)
            return self.messages(fresh=False) + ([] if started else self.notice('That Art pack download is not available.'))
        if doing == 'artStop':
            self.actions.art_stop()
            return self.messages(fresh=False)
        if doing == 'restarted':
            self.actions.restarted()
            return self.messages(fresh=True)
        if doing == 'check':
            try:
                seen = self.session.check_floor_status()
            except Exception as error:                 # (a closed link or an editor that could not be opened again)
                self.session.trace(f'floor check: {error}')
                return self.notice(f'The Floor could not be read: {error}')
            return self.messages(fresh=True) + ([] if seen is not None else self.notice('The Floor did not answer in time.'))
        if doing in ('send', 'apply'):
            started = self.actions.hand_over(doing)
            return self.messages(fresh=True) + ([] if started else self.notice('The send window could not start.'))
        return self.messages(fresh=True)
