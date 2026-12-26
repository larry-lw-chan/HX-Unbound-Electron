"""Direct Helix USB User-IR support: the control-channel commands, the sample blob and host WAV conversion.

The command tests use a tiny channel stub, not a USB link: IR bootstrap, reads and upload polling are all just
request/reply traffic on `Editor.librarian` (service 2)."""
import math
import struct

import pytest

import floor_usb as usb
import ir_wav


BOOTSTRAP = [
    (usb.OP_END, {}),
    (usb.OP_LIST_SETLISTS, None),
    (usb.OP_LIST_PRESETS, {usb.K_SETLIST: 0, usb.K_ARGS: 2}),
    (usb.OP_READY, None),
    (usb.OP_LIST_IRS, {usb.K_ARGS: 2}),
    (usb.OP_BEGIN, {}),
]


class StubChannel:
    """Records (command, params) and answers with a plain function."""

    def __init__(self, answer=None):
        self.answer = answer or (lambda command, params, channel: None)
        self.calls = []

    def request(self, command, params=None, timeout=None, pending_wait=1.5):
        self.calls.append((command, params))
        return self.answer(command, params, self)


class IrChannel(StubChannel):
    """A control channel that holds IR slots and finishes a deferred upload after N LIST_IRS polls."""

    def __init__(self, slots=None, complete_after=1):
        super().__init__(self.answer_ir)
        self.slots = dict(slots or {})
        self.complete_after = complete_after
        self.pending = None
        self.polls = 0
        self.upload = None
        self.cleared = []

    def answer_ir(self, command, params, channel):
        if command == usb.OP_LIST_IRS:
            if self.pending is not None:
                self.polls += 1
                if self.polls >= self.complete_after:
                    slot, name, _blob = self.pending
                    self.slots[slot] = name
                    self.pending = None
            if not self.slots:
                return None
            return [{usb.K_IR_SLOT: slot, usb.K_NAME: name} for slot, name in sorted(self.slots.items())]
        if command == usb.OP_UPLOAD_IR:
            self.upload = params
            self.pending = (params[usb.K_IR_SLOT], params[usb.K_NAME], params[usb.K_IR_SAMPLES])
            self.polls = 0
            return usb.PENDING
        if command == usb.OP_CLEAR_IR:
            slot = params[usb.K_IR_SLOT]
            self.cleared.append(slot)
            self.slots.pop(slot, None)
            return None
        return None


def make_editor(channel):
    """The IR methods only need Editor.librarian, timeout and trace (no USB link or background thread)."""
    editor = object.__new__(usb.Editor)
    editor._librarian = channel
    editor.timeout = 3.0
    editor.trace = lambda *_: None
    return editor


def fast_ir_poll(monkeypatch):
    monkeypatch.setattr(usb, 'IR_POLL_SECONDS', 0.001)
    monkeypatch.setattr(usb, 'IR_WAIT_SECONDS', 1.0)


# ---- listing, descriptors and samples -----------------------------------------------------------------------------

def test_ir_slots_reads_nil_and_an_array():
    replies = [None, [{usb.K_IR_SLOT: 3, usb.K_NAME: 'Cab'}, {usb.K_IR_SLOT: 0, usb.K_NAME: b'Bass\0'}]]
    channel = StubChannel(lambda command, params, channel: replies.pop(0))
    editor = make_editor(channel)
    assert editor.ir_slots() == []
    assert editor.ir_slots() == [(3, 'Cab'), (0, 'Bass')]
    assert channel.calls == [(usb.OP_LIST_IRS, {usb.K_ARGS: 2}), (usb.OP_LIST_IRS, {usb.K_ARGS: 2})]


@pytest.mark.parametrize('reply', [
    'not a list', [None], [{usb.K_NAME: 'No slot'}], [{usb.K_IR_SLOT: -1, usb.K_NAME: 'x'}],
    [{usb.K_IR_SLOT: True, usb.K_NAME: 'x'}], [{usb.K_IR_SLOT: 0}],
    [{usb.K_IR_SLOT: 1, usb.K_NAME: 'x'}, {usb.K_IR_SLOT: 1, usb.K_NAME: 'y'}],
])
def test_a_malformed_ir_list_is_refused(reply):
    editor = make_editor(StubChannel(lambda command, params, channel: reply))
    with pytest.raises(usb.ProtocolError):
        editor.ir_slots()


def test_descriptor_returns_the_name_and_optional_checksum_after_the_bootstrap():
    descriptors = [{usb.K_NAME: 'Cab', usb.K_IR_CHECKSUM: 4321}, {usb.K_NAME: 'Cab'}]

    def answer(command, params, channel):
        if command == usb.OP_LIST_IRS:
            return [{usb.K_IR_SLOT: 1, usb.K_NAME: 'Cab'}]
        if command == usb.OP_IR_DESCRIPTOR:
            return descriptors.pop(0)
        return None

    channel = StubChannel(answer)
    editor = make_editor(channel)
    assert editor.ir_descriptor(1) == ('Cab', 4321)
    assert channel.calls[:6] == BOOTSTRAP
    assert channel.calls[6] == (usb.OP_IR_DESCRIPTOR, {usb.K_IR_SLOT: 1})
    assert editor.ir_descriptor(1) == ('Cab', None)
    # The list is authoritative: a slot it does not show is never asked for a descriptor.
    assert editor.ir_descriptor(9) is None
    assert [params for command, params in channel.calls if command == usb.OP_IR_DESCRIPTOR] == [
        {usb.K_IR_SLOT: 1}, {usb.K_IR_SLOT: 1}]


def test_ir_samples_decodes_little_endian_f32_and_sends_the_list_args():
    blob = struct.pack('<3f', 0.5, -0.25, 0.75)

    def answer(command, params, channel):
        if command == usb.OP_LIST_IRS:
            return [{usb.K_IR_SLOT: 2, usb.K_NAME: 'Cab'}]
        if command == usb.OP_IR_SAMPLES:
            return blob
        return None

    channel = StubChannel(answer)
    editor = make_editor(channel)
    assert editor.ir_samples(2) == pytest.approx([0.5, -0.25, 0.75])
    assert [params for command, params in channel.calls if command == usb.OP_IR_SAMPLES] == [
        {usb.K_IR_SLOT: 2, usb.K_ARGS: 2}]


def test_an_empty_slot_is_never_asked_for_descriptor_or_samples():
    def answer(command, params, channel):
        if command == usb.OP_LIST_IRS:
            return [{usb.K_IR_SLOT: 1, usb.K_NAME: 'Cab'}]
        if command in (usb.OP_IR_DESCRIPTOR, usb.OP_IR_SAMPLES):
            raise AssertionError('an IR read was sent for an empty slot: %r' % (command,))
        return None

    channel = StubChannel(answer)
    editor = make_editor(channel)
    assert editor.ir_descriptor(0) is None
    assert editor.ir_samples(0) is None
    assert editor.read_ir(0) is None
    assert not any(command in (usb.OP_IR_DESCRIPTOR, usb.OP_IR_SAMPLES) for command, _ in channel.calls)
    assert sum(1 for command, _ in channel.calls if command == usb.OP_LIST_IRS) == 3


@pytest.mark.parametrize('blob', [
    b'', b'\x00\x00\x00', struct.pack('<f', float('nan')), struct.pack('<f', float('inf')),
    b'\x00' * (4 * 2049),
])
def test_invalid_sample_blobs_are_rejected(blob):
    editor = make_editor(StubChannel(
        lambda command, params, channel: [{usb.K_IR_SLOT: 1, usb.K_NAME: 'Cab'}]
        if command == usb.OP_LIST_IRS else blob))
    with pytest.raises(usb.ProtocolError):
        editor.ir_samples(1)


def test_read_ir_returns_the_name_and_samples():
    def answer(command, params, channel):
        if command == usb.OP_LIST_IRS:
            return [{usb.K_IR_SLOT: 2, usb.K_NAME: 'Cab'}]
        if command == usb.OP_IR_DESCRIPTOR:
            return {usb.K_NAME: 'Cab', usb.K_IR_CHECKSUM: 7}
        if command == usb.OP_IR_SAMPLES:
            return struct.pack('<2f', 1.0, -1.0)
        return None

    editor = make_editor(StubChannel(answer))
    assert editor.read_ir(2) == ('Cab', pytest.approx([1.0, -1.0]))


def test_a_listed_slot_without_samples_is_a_protocol_error():
    editor = make_editor(StubChannel(
        lambda command, params, channel: [{usb.K_IR_SLOT: 1, usb.K_NAME: 'Cab'}]
        if command == usb.OP_LIST_IRS else None))
    with pytest.raises(usb.ProtocolError):
        editor.ir_samples(1)


# ---- upload, clear and the deferred poll --------------------------------------------------------------------------

def test_upload_sends_the_checksum_name_format_and_deferred_end(monkeypatch):
    fast_ir_poll(monkeypatch)
    channel = IrChannel(complete_after=2)
    editor = make_editor(channel)
    samples = [0.0, 0.5, -0.25, 1.0]
    editor.upload_ir(3, 'Cab', samples)

    assert channel.calls[:6] == BOOTSTRAP
    upload = channel.upload
    blob = struct.pack('<4f', *samples)
    assert upload == {
        usb.K_IR_SLOT: 3, usb.K_IR_CHECKSUM: sum(struct.unpack('<4I', blob)) & 0xFFFFFFFF,
        usb.K_NAME: 'Cab', usb.K_IR_FORMAT_A: 1, usb.K_IR_FORMAT_B: 2,
        123: False, 124: False, 125: 0, usb.K_IR_SAMPLES: blob,
    }
    position = next(index for index, (command, _) in enumerate(channel.calls) if command == usb.OP_UPLOAD_IR)
    assert channel.calls[position + 1] == (usb.OP_END, {})
    assert channel.calls[position + 2][0] == usb.OP_LIST_IRS
    assert channel.polls == 2                  # the first list was the old one; only the second shows the name
    assert channel.slots[3] == 'Cab'


@pytest.mark.parametrize('count, code', [(1, 2), (1024, 2), (1025, 3), (2048, 3)])
def test_upload_length_code_tracks_the_sample_count(monkeypatch, count, code):
    fast_ir_poll(monkeypatch)
    channel = IrChannel()
    make_editor(channel).upload_ir(0, 'Cab', [0.0] * count)
    assert channel.upload[usb.K_IR_FORMAT_B] == code
    assert len(channel.upload[usb.K_IR_SAMPLES]) == count * 4


@pytest.mark.parametrize('samples', [
    [], [0.0] * 2049, [float('nan')], [float('inf')], ['x'],
])
def test_upload_rejects_invalid_samples_before_sending(monkeypatch, samples):
    fast_ir_poll(monkeypatch)
    channel = IrChannel()
    with pytest.raises(ValueError):
        make_editor(channel).upload_ir(0, 'Cab', samples)
    assert channel.calls == []


def test_a_same_named_slot_is_cleared_and_relisted_before_the_upload(monkeypatch):
    fast_ir_poll(monkeypatch)
    channel = IrChannel({2: 'Cab'})
    editor = make_editor(channel)
    editor.upload_ir(2, 'Cab ', [0.25])

    upload_at = next(index for index, (command, _) in enumerate(channel.calls) if command == usb.OP_UPLOAD_IR)
    clear_at = next(index for index, (command, _) in enumerate(channel.calls) if command == usb.OP_CLEAR_IR)
    assert channel.cleared == [2]
    assert clear_at < upload_at
    assert channel.calls[clear_at] == (usb.OP_CLEAR_IR, {usb.K_IR_SLOT: 2})
    assert channel.calls[clear_at + 1] == (usb.OP_END, {})
    # after the clear: LIST_IRS polls until the slot is gone, then the whole bootstrap again
    assert any(command == usb.OP_LIST_IRS for command, _ in channel.calls[clear_at + 2:upload_at])
    assert sum(1 for command, _ in channel.calls[:upload_at] if command == usb.OP_BEGIN) == 2
    assert channel.slots[2] == 'Cab '


def test_a_same_name_in_another_slot_does_not_clear(monkeypatch):
    fast_ir_poll(monkeypatch)
    channel = IrChannel({0: 'Cab'})
    make_editor(channel).upload_ir(1, 'Cab', [0.25])
    assert channel.cleared == []


def test_an_upload_that_never_shows_its_name_fails_after_the_wait(monkeypatch):
    monkeypatch.setattr(usb, 'IR_POLL_SECONDS', 0.001)
    monkeypatch.setattr(usb, 'IR_WAIT_SECONDS', 0.02)
    channel = IrChannel(complete_after=10 ** 9)
    with pytest.raises(usb.FloorUsbError, match='did not show'):
        make_editor(channel).upload_ir(0, 'Cab', [0.25])


def test_clear_ir_bootstraps_sends_clear_end_and_relists():
    channel = IrChannel({1: 'Cab'})
    editor = make_editor(channel)
    editor.clear_ir(1)
    assert channel.calls[:6] == BOOTSTRAP
    assert channel.calls[6:] == [
        (usb.OP_CLEAR_IR, {usb.K_IR_SLOT: 1}),
        (usb.OP_END, {}),
        (usb.OP_LIST_IRS, {usb.K_ARGS: 2}),
    ]
    assert channel.cleared == [1]
    assert channel.upload is None


@pytest.mark.parametrize('slot', [-1, 1.0, True, '1'])
def test_ir_slots_are_zero_based_non_negative_integers(slot):
    channel = StubChannel()
    editor = make_editor(channel)
    for call in (editor.ir_descriptor, editor.ir_samples, editor.read_ir, editor.clear_ir):
        with pytest.raises(ValueError):
            call(slot)
    with pytest.raises(ValueError):
        editor.upload_ir(slot, 'Cab', [0.0])
    assert channel.calls == []


# ---- host WAV conversion -------------------------------------------------------------------------------------------

def _fmt_body(encoding, channels, rate, bits):
    align = channels * bits // 8
    return struct.pack('<HHIIHH', encoding, channels, rate, rate * align, align, bits)


def _riff(fmt_body, data):
    chunks = b'fmt ' + struct.pack('<I', len(fmt_body)) + fmt_body
    chunks += b'data' + struct.pack('<I', len(data)) + data
    if len(data) & 1:
        chunks += b'\0'
    return b'RIFF' + struct.pack('<I', 4 + len(chunks)) + b'WAVE' + chunks


def _pcm(bits, values):
    if bits == 8:
        return bytes(value & 0xFF for value in values)
    if bits == 16:
        return struct.pack('<%dh' % len(values), *values)
    if bits == 24:
        return b''.join((value & 0xFFFFFF).to_bytes(3, 'little') for value in values)
    return struct.pack('<%di' % len(values), *values)


def _wav(encoding, bits, values, rate=48000, channels=1):
    data = (struct.pack('<%df' % len(values), *values) if encoding == 3 else _pcm(bits, values))
    return _riff(_fmt_body(encoding, channels, rate, bits), data)


@pytest.mark.parametrize('encoding, bits, values, expected', [
    (1, 8, [0, 128, 255], [-1.0, 0.0, 127 / 128]),
    (1, 16, [-32768, 0, 16384], [-1.0, 0.0, 0.5]),
    (1, 24, [-8388608, 0, 4194304], [-1.0, 0.0, 0.5]),
    (1, 32, [-2147483648, 0, 1073741824], [-1.0, 0.0, 0.5]),
    (3, 32, [0.25, -0.5, 0.75], [0.25, -0.5, 0.75]),
])
def test_wav_pcm_widths_and_float32_decode_to_normalised_samples(encoding, bits, values, expected):
    assert ir_wav.samples_from_wav(_wav(encoding, bits, values)) == pytest.approx(expected)


def test_stereo_is_mixed_to_mono_by_averaging():
    raw = _wav(1, 16, [10000, -10000, 20000, 0], channels=2)
    assert ir_wav.samples_from_wav(raw) == pytest.approx([0.0, 10000 / 32768])


def test_a_24_bit_extensible_wav_is_read():
    body = struct.pack('<HHIIHH', 0xFFFE, 1, 48000, 144000, 3, 24)
    body += struct.pack('<HHI', 22, 24, 4)
    body += struct.pack('<H', 1) + bytes([0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xAA, 0, 0x38, 0x9B, 0x71])
    raw = _riff(body, _pcm(24, [0, 4194304, -4194304]))
    assert ir_wav.samples_from_wav(raw) == pytest.approx([0.0, 0.5, -0.5])


def test_resampling_keeps_duration_and_the_2048_sample_limit():
    assert len(ir_wav.samples_from_wav(_wav(1, 16, [0] * 441, rate=44100))) == 480
    assert len(ir_wav.samples_from_wav(_wav(1, 16, [0] * 4096, rate=96000))) == 2048
    assert len(ir_wav.samples_from_wav(_wav(1, 16, [0] * 3000))) == 2048


def test_downsampling_filters_content_above_the_new_nyquist_limit():
    alternating = [1 if index % 2 == 0 else -1 for index in range(4096)]
    down = ir_wav.samples_from_wav(_wav(1, 16, [value * 32767 for value in alternating], rate=96000))
    assert len(down) == 2048
    assert all(abs(sample) < 0.02 for sample in down[32:-32])


@pytest.mark.parametrize('raw', [
    b'', b'not a wav',
    # a zero-length data chunk
    _riff(_fmt_body(1, 1, 48000, 16), b''),
    # a NaN float
    _wav(3, 32, [float('nan')]),
    # an odd number of bytes for a stereo 16-bit frame
    _riff(_fmt_body(1, 2, 48000, 16), b'\0\0\0'),
    # a data chunk that promises more bytes than are present
    _riff(_fmt_body(1, 1, 48000, 16), b'\0\0')[:-1],
])
def test_invalid_or_empty_wavs_are_rejected(raw):
    with pytest.raises(ir_wav.WavError):
        ir_wav.samples_from_wav(raw)


def test_a_zero_sample_rate_is_rejected():
    raw = _riff(_fmt_body(1, 1, 0, 16), b'\0\0')
    with pytest.raises(ir_wav.WavError):
        ir_wav.samples_from_wav(raw)


def test_wav_from_samples_is_the_canonical_48k_mono_float32_form():
    samples = [0.125, -0.25, 0.5]
    raw = ir_wav.wav_from_samples(samples)
    assert raw[:4] == b'RIFF' and raw[8:12] == b'WAVE'
    assert struct.unpack_from('<HHIIHH', raw, 20) == (3, 1, 48000, 192000, 4, 32)
    assert ir_wav.samples_from_wav(raw) == pytest.approx(samples)
    from floor_inventory import inspect_payload
    assert inspect_payload(raw)['kind'] == 'ir'


@pytest.mark.parametrize('samples', [[], [float('nan')], [float('inf')], [0.0] * 2049, [True]])
def test_wav_from_samples_rejects_empty_nonfinite_and_oversized_samples(samples):
    with pytest.raises(ir_wav.WavError):
        ir_wav.wav_from_samples(samples)


def test_wav_from_samples_round_trips_its_f32_values():
    samples = [0.1, -0.2, 0.3, 0.0]
    raw = ir_wav.wav_from_samples(samples)
    back = ir_wav.samples_from_wav(raw)
    assert back == list(struct.unpack('<4f', struct.pack('<4f', *samples)))
    assert all(math.isfinite(value) for value in back)
