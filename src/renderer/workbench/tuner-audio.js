const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const WINDOW = 2048;

export function rmsOf(input) {
  let sum = 0;
  for (let i = 0; i < input.length; i++) sum += input[i] * input[i];
  return Math.sqrt(sum / input.length);
}

// YIN: difference function, cumulative mean normalisation, first dip under the threshold.
export function findPitch(input, rate) {
  const tauMax = Math.min(1400, input.length - WINDOW);
  const tauMin = Math.floor(rate / 1500);
  const diff = new Float32Array(tauMax + 1);
  let running = 0;
  for (let tau = 1; tau <= tauMax; tau++) {
    let sum = 0;
    for (let i = 0; i < WINDOW; i++) {
      const delta = input[i] - input[i + tau];
      sum += delta * delta;
    }
    running += sum;
    diff[tau] = running ? sum * tau / running : 1;
  }
  for (let tau = Math.max(2, tauMin); tau < tauMax; tau++) {
    if (diff[tau] >= 0.15) continue;
    while (tau + 1 < tauMax && diff[tau + 1] < diff[tau]) tau++;
    return pitchAt(diff, tau, rate);
  }
  return null;
}

function pitchAt(diff, tau, rate) {
  const a = diff[tau - 1], b = diff[tau], c = diff[tau + 1];
  const shift = (a - 2 * b + c) ? (a - c) / (2 * (a - 2 * b + c)) : 0;
  const hz = rate / (tau + shift);
  if (hz < 40 || hz > 1500) return null;
  const midi = 69 + 12 * Math.log2(hz / 440), rounded = Math.round(midi);
  return {
    name: NAMES[(rounded % 12 + 12) % 12], octave: Math.floor(rounded / 12) - 1,
    hz, cents: Math.round((midi - rounded) * 100),
  };
}
