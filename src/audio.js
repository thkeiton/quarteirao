// Sons sintetizados na hora (nenhum arquivo de áudio).
let ctx, master, noise;
export function initAudio(volume) {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    master.gain.value = volume;
    ctx.resume();
  } catch { ctx = null; }
}
function hiss(dur, freq, gain, type = 'lowpass', delay = 0) {
  const t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f); f.connect(g); g.connect(master); s.start(t, Math.random() * 0.5, dur);
}
function tone(freq, dur, gain, type = 'square', delay = 0, to = freq) {
  const t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur);
}
// app minimizado: cala tudo (e não acumula sons para tocar de uma vez na volta)
export const suspendAudio = () => ctx?.suspend().catch(() => {});
export const resumeAudio = () => ctx?.resume().catch(() => {});
export function sound(name, dist = 0) {
  if (!ctx || document.hidden) return;
  const v = 1 / (1 + dist / 14);
  switch (name) {
    case 'pistol': hiss(0.16, 2600, 0.6 * v); tone(190, 0.09, 0.3 * v, 'square', 0, 60); break;
    case 'smg': hiss(0.11, 3200, 0.45 * v); tone(230, 0.06, 0.2 * v, 'square', 0, 80); break;
    case 'rifle': hiss(0.2, 2000, 0.7 * v); tone(140, 0.12, 0.35 * v, 'sawtooth', 0, 40); break;
    case 'sniper': hiss(0.6, 1400, 0.9 * v); tone(100, 0.3, 0.5 * v, 'sawtooth', 0, 30); break;
    case 'knife': hiss(0.1, 3000, 0.25, 'highpass'); break;
    case 'boom': hiss(1.1, 600, 1.2 * v); tone(80, 0.6, 0.7 * v, 'sine', 0, 25); break;
    case 'reload': hiss(0.05, 1800, 0.3, 'bandpass'); hiss(0.05, 1200, 0.35, 'bandpass', 0.35); hiss(0.07, 2500, 0.35, 'bandpass', 0.7); break;
    case 'empty': tone(1200, 0.03, 0.08); break;
    case 'step': hiss(0.06, 500, 0.12 * v); break;
    case 'hit': tone(900, 0.05, 0.12); break;
    case 'head': tone(1500, 0.12, 0.2, 'triangle'); tone(2200, 0.1, 0.12, 'triangle', 0.03); break;
    case 'hurt': tone(130, 0.16, 0.3, 'sawtooth', 0, 70); break;
    case 'buy': tone(660, 0.07, 0.12); tone(990, 0.09, 0.12, 'square', 0.07); break;
    case 'no': tone(160, 0.12, 0.15); break;
    case 'go': tone(520, 0.12, 0.15); tone(780, 0.2, 0.15, 'square', 0.13); break;
    case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.18, 0.14, 'square', i * 0.11)); break;
    case 'streak': [660, 880, 1100, 1320].forEach((f, i) => tone(f, 0.1, 0.12, 'square', i * 0.06)); break;
    case 'shell': tone(3200, 0.04, 0.035, 'triangle', 0.28, 2400); tone(2600, 0.04, 0.025, 'triangle', 0.4, 2000); break;
    case 'land': hiss(0.09, 350, 0.22); break;
    case 'bird': { const f = 2200 + Math.random() * 900; [0, 0.11, 0.2].forEach(d => tone(f, 0.07, 0.025, 'sine', d, f * 1.3)); break; }
    case 'cricket': [0, 0.07, 0.14, 0.21].forEach(d => tone(4300, 0.035, 0.012, 'triangle', d)); break;
    case 'lose': [392, 330, 262].forEach((f, i) => tone(f, 0.25, 0.14, 'square', i * 0.18)); break;
  }
}
