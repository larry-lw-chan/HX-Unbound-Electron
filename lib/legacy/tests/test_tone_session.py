"""TONE3000 choose -> download -> library -> payload flow, with fake network and a real temporary library."""

from hashlib import sha256
import json
from pathlib import Path
import threading
import time

import pytest

from floor_inventory import inspect_payload
from nam_library import Library
import nam_library
from test_floor_inventory import wav
from tone_session import ToneSession, key_file, model_name, read_publishable_key
import tone3000

TONE = {'id': 42, 'name': 'Tone name', 'gear': 'amp-cab', 'url': 'https://www.tone3000.com/tones/42'}
MODEL = {'id': 12345, 'name': 'Plexi Clean', 'architecture_version': 2,
         'model_url': 'https://www.tone3000.com/api/v1/models/12345/download'}
KEY = 't3k_pub_test_key'


def nam_bytes(weights=(0.1, 0.2)):
    return json.dumps({'version': '0.5.4', 'architecture': 'WaveNet', 'config': {}, 'weights': list(weights),
                       'metadata': {'name': 'Captured amp', 'gear_type': 'amp'}}).encode('utf-8')


def _converter_script(payload):
    return ("import sys\n"
            "try:\n"
            "    out = sys.argv[sys.argv.index('-o') + 1]\n"
            "except ValueError:\n"
            "    sys.exit(2)\n"
            "open(out, 'wb').write(bytes.fromhex(%r))\n" % payload.hex())


@pytest.fixture
def data_dir(tmp_path, monkeypatch):
    monkeypatch.delenv('T3K_PUBLISHABLE_KEY', raising=False)
    root = tmp_path / 'HX Edit NAM'
    root.mkdir(parents=True)
    monkeypatch.setattr(nam_library, 'FOLDER', root / 'NAM Library')
    return root


@pytest.fixture
def library(data_dir):
    return Library(data_dir / 'NAM Library')


@pytest.fixture
def key(data_dir):
    return data_dir / 'tone3000-publishable-key'


@pytest.fixture
def converter(tmp_path):
    script = tmp_path / 'nam2ir.py'
    script.write_text(_converter_script(wav()), encoding='utf-8')
    return script


def make_session(library, converter, data_dir, *, select, get, **options):
    return ToneSession(library, converter, data_dir / 'workspace', select=select, get=get, **options)


def test_success_downloads_adds_converts_and_registers(data_dir, library, converter, key):
    key.write_text(KEY + '\n', encoding='utf-8')
    data = nam_bytes()
    seen = {}

    def select(client_id, stopped):
        seen['key'] = client_id
        return TONE['id'], 'token-1'

    def get(tone_id, token):
        seen['get'] = (tone_id, token)
        return dict(TONE), [dict(MODEL)]

    def read_url(url, *, token=None):
        seen['read_url'] = (url, token)
        return data

    session = make_session(library, converter, data_dir, select=select, get=get, read_url=read_url)
    assert session.choose() is True
    status = session.wait(10)
    identity = sha256(data).hexdigest()

    assert status == {
        'running': False, 'done': True, 'text': 'Added Plexi Clean 12345 to the NAM library.', 'error': '',
        'cancelled': False, 'tone_id': 42, 'tone_name': 'Tone name', 'model_id': 12345,
        'model_name': 'Plexi Clean 12345', 'identity': identity,
    }
    assert seen == {'key': KEY, 'get': (42, 'token-1'), 'read_url': (MODEL['model_url'], 'token-1')}
    entry = library.entries()[identity]
    assert (entry['name'], entry['irName'], entry['gear'], entry['source']) == (
        'Plexi Clean 12345', 'Plexi Clean 12345', 'amp-cab', TONE['url'])
    assert (library.folder / f'{identity}.nam').read_bytes() == data
    payload = inspect_payload(wav())['contentId']
    assert library.payload_metadata()[payload]['id'] == identity


def test_first_compatible_a2_model_is_chosen(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    data = nam_bytes()
    models = [dict(MODEL, id=1, name='Old architecture', architecture_version=3),
              dict(MODEL, id=2, name='First A2', architecture_version='2'),
              dict(MODEL, id=3, name='Second A2', architecture_version=2)]
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), models),
                           read_url=lambda url, *, token=None: data)
    assert session.choose() is True
    status = session.wait(10)
    assert status['error'] == ''
    assert status['model_id'] == 2
    assert library.entries()[status['identity']]['name'] == 'First A2 2'


def test_model_name_is_ascii_sanitized_and_keeps_the_id(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    data = nam_bytes()
    model = dict(MODEL, id=987654321,
                 name='A very long / name: with ünïcode <chars> and a lot more to cut')
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [model]),
                           read_url=lambda url, *, token=None: data)
    assert session.choose() is True
    status = session.wait(10)
    name = status['model_name']
    assert name.endswith(' 987654321')
    assert len(name) <= 31
    assert name.isascii()
    assert not any(ch in name for ch in '<>:"/\\|?*')
    assert library.entries()[status['identity']]['name'] == name
    assert model_name({'id': 7, 'name': ''}) == 'T3K 7'
    assert model_name({'id': 7, 'name': 'CON.txt'}) == '_CON.txt 7'


def test_missing_key_is_reported_without_starting_a_selection(data_dir, library, converter):
    called = []
    session = make_session(library, converter, data_dir, select=lambda *args: called.append(args),
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert key_file() == data_dir / 'tone3000-publishable-key'
    assert session.choose() is False
    status = session.status
    assert status['running'] is False and status['done'] is True
    assert 'Publishable Key' in status['error']
    assert session.wait(1)['error'] == status['error']
    assert called == []
    assert library.entries() == {}


@pytest.mark.parametrize('value', ['t3k_sec_something', 't3k_pub_', 't3k_pub_has space', 't3k_pub_bad\tkey'])
def test_an_invalid_key_is_reported(data_dir, library, converter, key, value):
    key.write_text(value, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda *args: pytest.fail('select must not run'),
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is False
    assert session.status['done'] is True and session.status['running'] is False
    assert 'not valid' in session.status['error']


def test_the_environment_key_wins_over_the_file(data_dir, library, converter, key, monkeypatch):
    key.write_text('t3k_pub_from_file', encoding='utf-8')
    monkeypatch.setenv('T3K_PUBLISHABLE_KEY', '  t3k_pub_from_env \n')
    seen = []
    session = make_session(library, converter, data_dir,
                           select=lambda client_id, stop: seen.append(client_id),
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is True
    status = session.wait(5)
    assert seen == ['t3k_pub_from_env']
    assert status['done'] is True and status['running'] is False and status['cancelled'] is False
    assert status['error'] == ''


def test_the_saved_key_is_trimmed_and_the_workspace_created(data_dir, library, converter, key):
    key.write_text('\n  t3k_pub_saved  \n', encoding='utf-8')
    seen = []
    session = make_session(library, converter, data_dir,
                           select=lambda client_id, stop: seen.append(client_id),
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert read_publishable_key() == 't3k_pub_saved'
    assert session.choose() is True
    status = session.wait(5)
    assert seen == ['t3k_pub_saved']
    assert status['done'] is True and status['error'] == ''
    assert (data_dir / 'workspace').is_dir()


def test_the_default_select_passes_the_browser_opener_to_select_tone(data_dir, library, converter, key, monkeypatch):
    key.write_text(KEY, encoding='utf-8')
    seen = []

    def fake_select_tone(client_id, stopped, *, open_browser):
        seen.append((client_id, open_browser))
        assert open_browser('https://www.tone3000.com/api/v1/oauth/authorize') is True
        return None

    opener = lambda url: True
    monkeypatch.setattr(tone3000, 'select_tone', fake_select_tone)
    session = ToneSession(library, converter, data_dir / 'workspace', open_browser=opener)
    assert session.choose() is True
    status = session.wait(5)
    assert seen == [(KEY, opener)]
    assert status['done'] is True and status['error'] == '' and status['cancelled'] is False


def test_no_tone_selected_is_not_an_error(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda client_id, stop: None,
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is True
    status = session.wait(5)
    assert status['done'] is True and status['running'] is False
    assert (status['cancelled'], status['error'], status['tone_id']) == (False, '', None)
    assert library.entries() == {}


def test_cancel_stops_a_waiting_selection_without_changing_the_library(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    entered = threading.Event()

    def select(client_id, stopped):
        entered.set()
        assert stopped.wait(5) is True
        return None

    session = make_session(library, converter, data_dir, select=select,
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is True
    assert entered.wait(2)
    session.cancel()
    status = session.wait(5)
    assert status['cancelled'] is True and status['done'] is True and status['running'] is False
    assert status['error'] == '' and status['identity'] == ''
    assert library.entries() == {}


def test_close_cancels_the_selection(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    entered = threading.Event()
    session = make_session(library, converter, data_dir,
                           select=lambda client_id, stop: entered.set() or stop.wait(5) and None,
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is True
    assert entered.wait(2)
    session.close(timeout=5)
    assert session.wait(5)['cancelled'] is True
    assert session.choose() is False


def test_get_error_is_reported_without_touching_the_library(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')

    def get(tone_id, token):
        raise tone3000.ToneError('TONE3000 is rate limiting requests.')

    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'), get=get)
    assert session.choose() is True
    status = session.wait(5)
    assert status['done'] is True and status['running'] is False
    assert status['error'] == 'TONE3000 is rate limiting requests.'
    assert status['identity'] == ''
    assert library.entries() == {}


def test_a_download_error_is_reported_without_adding_to_the_library(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')

    def read_url(url, *, token=None):
        raise tone3000.ToneError('Could not reach TONE3000.')

    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL)]), read_url=read_url)
    assert session.choose() is True
    status = session.wait(5)
    assert status['done'] is True and status['running'] is False
    assert 'Could not reach TONE3000' in status['error']
    assert library.entries() == {}


def test_a_conversion_failure_removes_a_newly_added_capture(data_dir, library, key, tmp_path):
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, tmp_path / 'missing-nam2ir.py', data_dir,
                           select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL)]),
                           read_url=lambda url, *, token=None: nam_bytes())
    assert session.choose() is True
    status = session.wait(10)
    assert status['done'] is True and status['running'] is False
    assert 'converter' in status['error']
    assert status['identity'] == ''
    assert library.entries() == {}


def test_an_unusable_download_is_not_added(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL)]),
                           read_url=lambda url, *, token=None: b'this is not a .nam file')
    assert session.choose() is True
    status = session.wait(5)
    assert status['done'] is True and status['running'] is False
    assert 'unusable .nam' in status['error']
    assert library.entries() == {}


def test_a_tone_without_compatible_models_is_not_downloaded(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL, architecture_version=3)]),
                           read_url=lambda *args, **kwargs: pytest.fail('read_url must not run'))
    assert session.choose() is True
    status = session.wait(5)
    assert status['error'] == 'This tone has no compatible A2 NAM profiles.'
    assert status['done'] is True
    assert library.entries() == {}


def test_an_invalid_model_id_is_reported_without_downloading(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL, id='not-a-number')]),
                           read_url=lambda *args, **kwargs: pytest.fail('read_url must not run'))
    assert session.choose() is True
    status = session.wait(5)
    assert status['error'] == 'TONE3000 returned an invalid profile ID.'
    assert library.entries() == {}


def test_an_existing_capture_is_converted_and_registered_again(data_dir, library, converter, key):
    data = nam_bytes(weights=(0.3, 0.4))
    identity, new = library.add_data(data, 'User name.nam', name='User name', source='file')
    assert new is True
    library._payload_index.clear()          # as after an app restart the index is empty
    key.write_text(KEY, encoding='utf-8')
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL)]),
                           read_url=lambda url, *, token=None: data)
    assert session.choose() is True
    status = session.wait(10)
    assert status['error'] == '' and status['identity'] == identity
    assert list(library.entries()) == [identity]
    assert library.entries()[identity]['source'] == TONE['url']
    assert library.entries()[identity]['name'] == 'User name'
    payload = inspect_payload(wav())['contentId']
    assert library.payload_metadata()[payload]['id'] == identity


def test_prepare_can_replace_the_download(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    data = nam_bytes()
    called = []
    session = make_session(library, converter, data_dir, select=lambda group, stop: (42, 't'),
                           get=lambda tone_id, token: (dict(TONE), [dict(MODEL)]),
                           prepare=lambda model, token: data,
                           read_url=lambda *args, **kwargs: called.append(args))
    assert session.choose() is True
    status = session.wait(10)
    assert status['error'] == '' and status['identity'] == sha256(data).hexdigest()
    assert called == []


def test_status_is_a_safe_snapshot_while_the_selection_runs(data_dir, library, converter, key):
    key.write_text(KEY, encoding='utf-8')
    entered = threading.Event()
    release = threading.Event()

    def select(client_id, stopped):
        entered.set()
        while not release.is_set() and not stopped.is_set():
            time.sleep(0.005)
        return None

    session = make_session(library, converter, data_dir, select=select,
                           get=lambda tone_id, token: pytest.fail('get must not run'))
    assert session.choose() is True
    assert entered.wait(2)
    snapshot = session.status
    assert snapshot['running'] is True and snapshot['done'] is False
    snapshot['running'] = False
    assert session.status['running'] is True
    release.set()
    assert session.wait(5)['done'] is True
