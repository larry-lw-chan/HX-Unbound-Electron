"""Host-side audio for Helix impulse responses: WAV in, 48 kHz mono float samples out.

The device's IR store has no sample-rate field: it expects 48 kHz mono samples and holds at most 2048 of them.
`samples_from_wav` reads ordinary RIFF/WAVE files (8/16/24/32-bit PCM or 32-bit float), mixes channels by
averaging them and resamples with a Lanczos-windowed sinc (the same 32-source-sample kernel as TonePush's
`ir.rs`). `wav_from_samples` writes the canonical form the rest of the app inspects: 48 kHz, mono, 32-bit float.

Only the standard library is used here, so WAV import works without numpy or soundfile.
"""
from __future__ import annotations

import math
import numbers
import struct

SAMPLE_RATE = 48000
MAX_SAMPLES = 2048
_MAX_RATE = 768000
_MAX_CHANNELS = 32
_LANCZOS_RADIUS = 32


class WavError(ValueError):
    """A WAV file this module cannot turn into device samples."""


def _sinc(value: float) -> float:
    if abs(value) < 1e-12:
        return 1.0
    angle = math.pi * value
    return math.sin(angle) / angle


def _finite(value) -> bool:
    if isinstance(value, bool) or not isinstance(value, numbers.Real):
        return False
    try:
        return math.isfinite(value)
    except OverflowError:
        return False


def _fmt(body: bytes) -> tuple[int, int, int, int, int]:
    """(encoding, channels, sample_rate, block_align, bits) from a fmt chunk body."""
    if len(body) < 16:
        raise WavError('the WAV fmt chunk is truncated')
    encoding, channels, rate, _byte_rate, align, bits = struct.unpack_from('<HHIIHH', body, 0)
    if encoding == 0xFFFE:                  # WAVE_FORMAT_EXTENSIBLE: the real tag starts the SubFormat GUID
        if len(body) < 26:
            raise WavError('the WAV extensible fmt chunk is truncated')
        encoding = struct.unpack_from('<H', body, 24)[0]
    if encoding not in (1, 3):
        raise WavError('unsupported WAV encoding %d (use PCM or 32-bit float)' % encoding)
    if not 1 <= channels <= _MAX_CHANNELS:
        raise WavError('unsupported WAV channel count %d' % channels)
    if not 1 <= rate <= _MAX_RATE:
        raise WavError('unsupported WAV sample rate %d' % rate)
    if bits not in (8, 16, 24, 32) or (encoding == 3 and bits != 32):
        raise WavError('unsupported WAV sample width: %d-bit %s' % (
            bits, 'float' if encoding == 3 else 'PCM'))
    if align != channels * bits // 8:
        raise WavError('the WAV block alignment does not match its format')
    return encoding, channels, rate, align, bits


def _read_wav(raw) -> tuple[int, list[float]]:
    """(sample_rate, mono samples) from a RIFF/WAVE file, mixed to mono but not yet resampled."""
    if not isinstance(raw, (bytes, bytearray, memoryview)):
        raise WavError('a WAV is binary data')
    data = bytes(raw)
    if len(data) < 12 or data[:4] != b'RIFF' or data[8:12] != b'WAVE':
        raise WavError('not a RIFF/WAVE file')
    declared = struct.unpack_from('<I', data, 4)[0]
    end = 8 + declared
    if end < 12 or end > len(data):
        raise WavError('the WAV RIFF size does not fit the data')
    fmt, samples = None, None
    position = 12
    while position < end:
        if position + 8 > end:
            raise WavError('the WAV ends partway through a chunk header')
        name, size = struct.unpack_from('<4sI', data, position)
        start, stop = position + 8, position + 8 + size
        if stop > end:
            raise WavError('the WAV %r chunk is truncated' % name.decode('latin-1'))
        body = data[start:stop]
        if name == b'fmt ':
            if fmt is not None:
                raise WavError('the WAV has more than one fmt chunk')
            fmt = _fmt(body)
        elif name == b'data':
            if samples is not None:
                raise WavError('the WAV has more than one data chunk')
            samples = body
        # An odd chunk is padded; a missing pad after the final chunk is tolerated.
        position = min(stop + (size & 1), end)
    if fmt is None:
        raise WavError('the WAV has no fmt chunk')
    if samples is None:
        raise WavError('the WAV has no data chunk')

    encoding, channels, rate, align, bits = fmt
    if not samples or len(samples) % align:
        raise WavError('the WAV data chunk has no complete sample frames')
    if encoding == 3:
        unscaled = list(struct.unpack('<%df' % (len(samples) // 4), samples))
        if not all(math.isfinite(value) for value in unscaled):
            raise WavError('the WAV contains a non-finite sample')
    elif bits == 8:
        unscaled = [(byte - 128) / 128.0 for byte in samples]
    elif bits == 16:
        unscaled = [value / 32768.0 for value in struct.unpack('<%dh' % (len(samples) // 2), samples)]
    elif bits == 24:
        unscaled = []
        for position in range(0, len(samples), 3):
            value = samples[position] | samples[position + 1] << 8 | samples[position + 2] << 16
            if value & 0x800000:
                value -= 0x1000000
            unscaled.append(value / 8388608.0)
    else:
        unscaled = [value / 2147483648.0
                    for value in struct.unpack('<%di' % (len(samples) // 4), samples)]

    if channels == 1:
        mixed = unscaled
    else:
        frames = len(unscaled) // channels
        mixed = [sum(unscaled[frame * channels:(frame + 1) * channels]) / channels
                 for frame in range(frames)]
    if not mixed or not all(math.isfinite(value) for value in mixed):
        raise WavError('the WAV contains no finite samples')
    return rate, mixed


def _resample(samples: list[float], source_rate: int) -> list[float]:
    if source_rate == SAMPLE_RATE:
        return list(samples[:MAX_SAMPLES])
    wanted = min((len(samples) * SAMPLE_RATE + source_rate - 1) // source_rate, MAX_SAMPLES)
    ratio = source_rate / SAMPLE_RATE
    cutoff = min(1.0, SAMPLE_RATE / source_rate)
    radius = _LANCZOS_RADIUS
    out = []
    for output in range(wanted):
        source = output * ratio
        centre = int(math.floor(source))
        first = max(0, centre - (radius - 1))
        last = min(len(samples) - 1, centre + radius)
        total = 0.0
        for index in range(first, last + 1):
            distance = index - source
            total += samples[index] * cutoff * _sinc(cutoff * distance) * _sinc(distance / radius)
        out.append(total)
    if not out or not all(math.isfinite(value) for value in out):
        raise WavError('resampling the WAV produced no finite samples')
    return out


def samples_from_wav(raw) -> list[float]:
    """Read a WAV (PCM 8/16/24/32 or float32), mix it to mono and resample it to 48 kHz, at most 2048 samples."""
    rate, samples = _read_wav(raw)
    if not samples:
        raise WavError('the WAV contains no audio frames')
    if not all(math.isfinite(value) for value in samples):
        raise WavError('the WAV contains a non-finite sample')
    return _resample(samples, rate)


def wav_from_samples(samples, sample_rate: int = SAMPLE_RATE) -> bytes:
    """A canonical mono 32-bit float WAV (48 kHz by default): the form `floor_inventory.inspect_payload` reads."""
    values = list(samples)
    if not values or len(values) > MAX_SAMPLES:
        raise WavError('a device IR WAV needs 1 to %d samples' % MAX_SAMPLES)
    if not all(_finite(value) for value in values):
        raise WavError('a device IR WAV needs finite samples')
    if isinstance(sample_rate, bool) or not isinstance(sample_rate, int) or not 1 <= sample_rate <= _MAX_RATE:
        raise WavError('the WAV sample rate is out of range')
    try:
        blob = struct.pack('<%df' % len(values), *values)
    except (OverflowError, struct.error) as error:
        raise WavError('a sample does not fit in an f32') from error
    if not all(math.isfinite(value) for value in struct.unpack('<%df' % len(values), blob)):
        raise WavError('a sample does not fit in a finite f32')
    header = struct.pack('<4sI4s4sIHHIIHH4sI', b'RIFF', 36 + len(blob), b'WAVE',
                         b'fmt ', 16, 3, 1, sample_rate, sample_rate * 4, 4, 32, b'data', len(blob))
    return header + blob


__all__ = ['SAMPLE_RATE', 'MAX_SAMPLES', 'WavError', 'samples_from_wav', 'wav_from_samples']
