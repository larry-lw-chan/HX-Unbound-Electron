import { useEffect, useState } from 'react';
import { findPitch, rmsOf } from '../tuner-audio.js';

const EMPTY_READING = {note: '—', detail: '', cents: null};
const AUDIO_OPTIONS = {echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: {ideal: 8}};

function audioOptions(deviceId) {
  return deviceId ? {...AUDIO_OPTIONS, deviceId: {exact: deviceId}} : AUDIO_OPTIONS;
}

function stopped(stream, context, frame) {
  cancelAnimationFrame(frame);
  if (stream) stream.getTracks().forEach(track => track.stop());
  if (context) context.close();
}

function inputList(devices) {
  return devices.filter(device => device.kind === 'audioinput')
    .map(device => ({id: device.deviceId, label: device.label || 'Audio input'}));
}

function readingFor(found, level, where) {
  if (found) {
    return {
      note: found.name + found.octave, cents: found.cents,
      detail: found.hz.toFixed(1) + ' Hz\n' + (found.cents > 0 ? '+' : '') + found.cents + ' cents' + where,
    };
  }
  return {
    note: '—', cents: null,
    detail: level < 0.0003 ? 'No signal on this input' + where : 'Level ' + Math.round(20 * Math.log10(level)) + ' dB, play one note' + where,
  };
}

function analysersFor(context, stream) {
  const source = context.createMediaStreamSource(stream);
  const channels = Math.max(1, Math.min(16, source.channelCount || stream.getAudioTracks()[0].getSettings().channelCount || 1));
  const sourceSplitter = context.createChannelSplitter(channels);
  source.connect(sourceSplitter);
  const analysers = Array.from({length: channels}, (_, index) => {
    const analyser = context.createAnalyser();
    analyser.fftSize = 4096;
    sourceSplitter.connect(analyser, index);
    return analyser;
  });
  return {analysers, channels, buffers: analysers.map(() => new Float32Array(4096))};
}

function loudestChannel(analysers, buffers) {
  let channel = 0, level = 0;
  analysers.forEach((analyser, index) => {
    analyser.getFloatTimeDomainData(buffers[index]);
    const rms = rmsOf(buffers[index]);
    if (rms > level) { level = rms; channel = index; }
  });
  return {channel, level};
}

export function useTunerAudio(open) {
  const [device, setDevice] = useState('');
  const [inputs, setInputs] = useState([]);
  const [reading, setReading] = useState(EMPTY_READING);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false, stream = null, context = null, frame = 0;
    const fail = detail => setReading({...EMPTY_READING, detail});
    async function listen() {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return fail('No audio input available here');
      try { stream = await navigator.mediaDevices.getUserMedia({audio: audioOptions(device)}); }
      catch (error) {
        if (!cancelled) fail('Input refused or unavailable (' + (error && error.name || 'error') + ')');
        return;
      }
      if (cancelled) return stopped(stream, context, frame);
      const devices = inputList(await navigator.mediaDevices.enumerateDevices());
      if (cancelled) return;
      setInputs(devices);
      const current = stream.getAudioTracks()[0].getSettings().deviceId;
      const helix = devices.find(input => /helix|line 6/i.test(input.label));
      if (!device && helix && helix.id !== current) return setDevice(helix.id);
      const chosen = device || current || (devices[0] && devices[0].id) || '';
      if (!device && chosen) setDevice(chosen);
      context = new AudioContext();
      await context.resume();
      if (cancelled) return stopped(stream, context, frame);
      const {analysers, channels, buffers} = analysersFor(context, stream);
      const tick = () => {
        const {channel, level} = loudestChannel(analysers, buffers);
        const found = level >= 0.003 ? findPitch(buffers[channel], context.sampleRate) : null;
        const where = channels > 1 ? '\nch ' + (channel + 1) + '/' + channels : '';
        setReading(readingFor(found, level, where));
        frame = requestAnimationFrame(tick);
      };
      tick();
    }
    listen();
    return () => { cancelled = true; stopped(stream, context, frame); };
  }, [open, device]);
  return {device, inputs, reading, setDevice};
}
