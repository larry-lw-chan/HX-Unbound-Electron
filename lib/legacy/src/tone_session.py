"""Choose a TONE3000 tone in the system browser, then add one of its A2 captures to the NAM library.

The Electron app has no TONE3000 browser of its own: ``choose`` runs the existing
``tone3000.select_tone`` flow in a background thread and hands the authorize URL to
``webbrowser.open`` (or the injected ``open_browser``).  Everything the UI needs is in
``status``; failures are reported there instead of escaping the thread.
"""

import os
from pathlib import Path
import re
import threading
import webbrowser

import nam_library
import tone3000
from nam_convert import IR_NAME_LIMIT, convert_batch


KEY_ENV = 'T3K_PUBLISHABLE_KEY'
KEY_PREFIX = 't3k_pub_'
KEY_FILE = 'tone3000-publishable-key'


def key_file():
    """The saved Publishable Key: the sibling of ``nam_library.FOLDER`` the Electron app writes."""
    return Path(nam_library.FOLDER).parent / KEY_FILE


def _valid_key(value):
    return (value.startswith(KEY_PREFIX) and len(value) > len(KEY_PREFIX)
            and all(' ' < ch <= '~' for ch in value))


def read_publishable_key():
    """The Publishable Key from ``T3K_PUBLISHABLE_KEY`` (wins) or the saved key file.

    Raises ValueError with a message the UI can show when it is missing or not a
    Publishable Key.  A Publishable Key is the OAuth client_id, never a Secret Key.
    """
    value = os.environ.get(KEY_ENV, '').strip()
    where = KEY_ENV
    if not value:
        path = key_file()
        where = str(path)
        try:
            value = path.read_text(encoding='utf-8').strip()
        except FileNotFoundError:
            raise ValueError('No TONE3000 Publishable Key is saved. Open the TONE3000 window in the app and save '
                             'its Publishable Key (it starts with t3k_pub_).') from None
        except OSError as error:
            raise ValueError(f'Could not read the saved TONE3000 Publishable Key: {error}') from None
    if not value:
        raise ValueError(f'The TONE3000 Publishable Key in {where} is empty.')
    if not _valid_key(value):
        raise ValueError(f'The TONE3000 Publishable Key in {where} is not valid. Use the Publishable Key '
                         '(it starts with t3k_pub_), not a Secret Key.')
    return value


def _number(value, message='TONE3000 returned an invalid profile ID.'):
    """A positive integer from an ID field, refusing booleans and non-numeric values."""
    if isinstance(value, bool):
        raise tone3000.ToneError(message)
    if isinstance(value, int):
        number = value
    elif isinstance(value, str) and re.fullmatch(r'[0-9]{1,18}', value.strip()):
        number = int(value.strip())
    else:
        raise tone3000.ToneError(message)
    if number <= 0:
        raise tone3000.ToneError(message)
    return number


def model_number(model):
    """The numeric TONE3000 model ID, or ToneError when the model data is unusable."""
    if not isinstance(model, dict):
        raise tone3000.ToneError('TONE3000 returned an invalid profile.')
    number = _number(model.get('id'))
    if len(str(number)) > IR_NAME_LIMIT - len('T3K '):
        raise tone3000.ToneError('TONE3000 returned an invalid profile ID.')
    return number


def model_name(model, number=None):
    """A library/IR name for a TONE3000 model: sanitized, at most IR_NAME_LIMIT characters, ending in the model ID.

    It follows tone3000.prepare_model's rules (ASCII only, no filename-reserved characters, no DOS device names),
    because HX Edit stores the IR name from the file name and a long name would hide the ID at its end.
    """
    number = model_number(model) if number is None else number
    digits = str(number)
    raw = model.get('name') if isinstance(model, dict) else ''
    if not isinstance(raw, str):
        raw = ''
    # HX Edit can rewrite non-ASCII paths in the native import batch.
    label = raw.encode('ascii', 'ignore').decode('ascii')
    label = re.sub(r'[<>:"/\\|?*\x00-\x1f\x7f]', '_', label).strip(' .')
    if '.' in label and tone3000.WINDOWS_DEVICE.fullmatch(label.split('.', 1)[0].rstrip()):
        label = '_' + label
    label = label[:IR_NAME_LIMIT - len(digits) - 1].rstrip(' .')
    return f'{label} {digits}' if label else f'T3K {digits}'


def _a2(model):
    """Whether a model that ``get_tone`` returned is architecture 2.  A missing field trusts get_tone."""
    return model.get('architecture_version') in (None, 2, '2')


def _tone_url(tone, tone_id):
    try:
        return tone3000.tone_url(tone)
    except (KeyError, TypeError, ValueError):
        return f'{tone3000.ORIGIN}/tones/{tone_id}'


def _nam_bytes(data):
    if isinstance(data, (bytes, bytearray, memoryview)):
        raw = bytes(data)
    else:
        raise tone3000.ToneError('TONE3000 did not return a .nam file.')
    if not raw:
        raise tone3000.ToneError('TONE3000 returned an empty .nam file.')
    try:
        nam_library.check_nam(raw)
    except ValueError as error:
        raise tone3000.ToneError(f'TONE3000 returned an unusable .nam file: {error}.') from None
    return raw


def _message(error):
    return str(error).strip() or type(error).__name__


class ToneSession:
    """One TONE3000 selection at a time; ``choose`` runs it in a daemon thread.

    ``library`` is a :class:`nam_library.Library` (or a test double with the same
    ``add_data``, ``register_payload`` and ``folder``), ``converter`` is the nam2ir.py
    path and ``workspace`` is where the converter keeps its output.

    Injectable callables (all optional; the defaults are the real TONE3000 flow):

    * ``select(client_id, stopped) -> (tone_id, token) | None``
    * ``get(tone_id, token) -> (tone, models)``
    * ``prepare(model, token) -> .nam bytes`` (replaces the download; default calls
      ``read_url(model_url, token=token)``)
    * ``open_browser(url) -> truthy`` (default ``webbrowser.open``)
    * ``read_url(url, *, token=None) -> bytes``
    * ``convert(capture_path) -> converted .wav path`` (default ``convert_batch``)

    ``status`` is a copy of the thread-safe state: ``running``, ``text``, ``error``,
    ``done``, ``cancelled``, ``tone_id``, ``tone_name``, ``model_id``, ``model_name``
    and ``identity`` (the library capture id once it was added).
    """

    def __init__(self, library, converter, workspace, *, select=None, get=None, prepare=None,
                 open_browser=None, read_url=None, convert=None):
        self.library = library
        self.converter = Path(converter)
        self.workspace = Path(workspace)
        self._select = select
        self._get = get or tone3000.get_tone
        self._prepare = prepare
        self._open_browser = open_browser or webbrowser.open
        self._read_url = read_url or tone3000.read_url
        self._convert = convert
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread = None
        self._closed = False
        self._status = self._blank()

    @staticmethod
    def _blank():
        return {'running': False, 'done': False, 'text': '', 'error': '', 'cancelled': False,
                'tone_id': None, 'tone_name': '', 'model_id': None, 'model_name': '', 'identity': ''}

    @property
    def status(self):
        """A snapshot safe to read from any thread (the caller cannot change the session's copy)."""
        with self._lock:
            return dict(self._status)

    def _set(self, **fields):
        with self._lock:
            self._status.update(fields)

    def _finish(self, *, text=None, error='', identity=None, cancelled=False):
        with self._lock:
            self._status['running'] = False
            self._status['done'] = True
            self._status['cancelled'] = cancelled
            if text is not None:
                self._status['text'] = text
            if error:
                self._status['error'] = error
            if identity is not None:
                self._status['identity'] = identity

    def choose(self):
        """Start choosing a tone in the background.  False when already running, closed, or the key is unusable."""
        with self._lock:
            if self._closed:
                return False
            if self._status['running'] and self._thread is not None and self._thread.is_alive():
                return False
        try:
            client_id = read_publishable_key()
        except ValueError as error:
            with self._lock:
                if self._closed:
                    return False
                self._status = self._blank()
                self._status.update(done=True, error=str(error))
                self._thread = None
            return False
        with self._lock:
            if self._closed:
                return False
            if self._status['running'] and self._thread is not None and self._thread.is_alive():
                return False
            self._stop.clear()
            self._status = self._blank()
            self._status.update(running=True, text='Opening the TONE3000 catalog in your browser...')
            thread = threading.Thread(target=self._run, args=(client_id,), name='tone3000-select', daemon=True)
            self._thread = thread
        thread.start()
        return True

    def cancel(self):
        """Ask the selection to stop; the callback server notices within its 0.25 s request timeout."""
        self._stop.set()
        with self._lock:
            if self._status['running']:
                self._status['text'] = 'Cancelling...'

    def close(self, timeout=2.0):
        """Cancel and wait up to ``timeout`` seconds for the thread (a blocked download may outlive this)."""
        with self._lock:
            self._closed = True
        self.cancel()
        thread = self._thread
        if thread is not None and thread is not threading.current_thread():
            thread.join(timeout)

    def wait(self, timeout=None):
        """Wait for the current selection thread, then return its status snapshot."""
        thread = self._thread
        if thread is not None:
            thread.join(timeout)
        return self.status

    def _select_default(self, client_id, stopped):
        return tone3000.select_tone(client_id, stopped, open_browser=self._open_browser)

    def _run(self, client_id):
        added = None
        try:
            if self._stop.is_set():
                self._finish(cancelled=True, text='Cancelled.')
                return
            self.workspace.mkdir(parents=True, exist_ok=True)
            select = self._select or self._select_default
            result = select(client_id, self._stop)
            if result is None:
                cancelled = self._stop.is_set()
                self._finish(cancelled=cancelled,
                             text='Cancelled.' if cancelled else 'No tone was selected.')
                return
            if self._stop.is_set():
                self._finish(cancelled=True, text='Cancelled.')
                return
            try:
                tone_id, token = result
            except (TypeError, ValueError):
                raise tone3000.ToneError('TONE3000 did not return a selected tone.') from None
            tone_id = _number(tone_id, 'TONE3000 did not return a valid tone ID.')
            if not isinstance(token, str) or not token:
                raise tone3000.ToneError('TONE3000 did not return an access token.')

            self._set(text='Loading the selected tone...', tone_id=tone_id)
            found = self._get(tone_id, token)
            try:
                tone, models = found
            except (TypeError, ValueError):
                raise tone3000.ToneError('TONE3000 returned an invalid tone.') from None
            if not isinstance(tone, dict):
                tone = {}
            if not isinstance(models, (list, tuple)):
                models = []
            tone_name = tone.get('name') if isinstance(tone.get('name'), str) else ''
            model = next((item for item in models if isinstance(item, dict) and _a2(item)), None)
            if model is None:
                raise tone3000.ToneError('This tone has no compatible A2 NAM profiles.')
            number = model_number(model)
            name = model_name(model, number)
            url = model.get('model_url')
            if not isinstance(url, str) or not url:
                raise tone3000.ToneError('TONE3000 did not return a downloadable A2 profile.')
            source = _tone_url(tone, tone_id)
            self._set(text=f'Downloading {name}...', tone_name=tone_name, model_id=number, model_name=name)

            if self._prepare is not None:
                data = self._prepare(model, token)
            else:
                data = self._read_url(url, token=token)
            if self._stop.is_set():
                self._finish(cancelled=True, text='Cancelled.')
                return
            data = _nam_bytes(data)

            gear = tone.get('gear') if isinstance(tone.get('gear'), str) else ''
            self._set(text=f'Adding {name} to the NAM library...')
            identity, new = self.library.add_data(data, name + '.nam', name=name,
                                                  gear=gear or None, source=source)
            if new:
                added = identity
            self._set(text=f'Converting {name} for the Floor...', identity=identity)
            capture = Path(self.library.folder) / f'{identity}.nam'
            wav = self._convert_capture(capture)
            self.library.register_payload(identity, wav)
            added = None      # the capture is kept, even if this was not a new entry
            self._finish(text=f'Added {name} to the NAM library.', identity=identity)
        except Exception as error:
            if added is not None:
                try:
                    self.library.remove(added)
                except Exception:
                    pass
                else:
                    self._set(identity='')
            self._finish(error=_message(error))

    def _convert_capture(self, capture):
        if self._convert is not None:
            return self._convert(capture)
        return convert_batch([capture], self.workspace, self.converter)[0]
