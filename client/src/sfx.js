// Sonidos sintetizados con Web Audio: sin archivos externos.
let ctx;
let muted = localStorage.getItem('gracioso:muted') === '1';

export function audio() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Los navegadores solo permiten audio tras un gesto del usuario.
export function unlockAudioOnGesture() {
  const unlock = () => {
    const c = audio();
    // Safari (Mac e iPhone) solo desbloquea el audio si suena algo dentro del gesto.
    try {
      const src = c.createBufferSource();
      src.buffer = c.createBuffer(1, 1, 22050);
      src.connect(c.destination);
      src.start(0);
    } catch {
      /* sin audio */
    }
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
}

export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  localStorage.setItem('gracioso:muted', v ? '1' : '0');
}

/** Toca una nota. */
function note(freq, { at = 0, dur = 0.15, type = 'triangle', vol = 0.2, slide } = {}) {
  const a = audio();
  if (!a || muted) return;
  const t = a.currentTime + at;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

function noise({ at = 0, dur = 0.3, vol = 0.15 } = {}) {
  const a = audio();
  if (!a || muted) return;
  const buf = a.createBuffer(1, a.sampleRate * dur, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = a.createBufferSource();
  const gain = a.createGain();
  gain.gain.value = vol;
  src.buffer = buf;
  src.connect(gain).connect(a.destination);
  src.start(a.currentTime + at);
}

const C = 523.25, E = 659.25, G = 783.99, C6 = 1046.5;

export const SOUNDS = {
  click: () => note(880, { dur: 0.06, type: 'square', vol: 0.08 }),
  hecho: () => note(660, { dur: 0.09, vol: 0.15, slide: 990 }),
  tick: () => note(1200, { dur: 0.04, type: 'square', vol: 0.06 }),
  respuesta: () => [G, C6].forEach((f, i) => note(f, { at: i * 0.12, dur: 0.25, vol: 0.18 })),
  votacion: () => [0, 0.2].forEach((at) => note(440, { at, dur: 0.15, type: 'square', vol: 0.1 })),
  revelar: () => note(330, { dur: 0.25, vol: 0.15, slide: 520 }),
  // "ba dum tss": el remate de los monólogos
  remate: () => {
    note(150, { dur: 0.14, type: 'sine', vol: 0.35, slide: 70 });
    note(110, { at: 0.16, dur: 0.16, type: 'sine', vol: 0.35, slide: 50 });
    noise({ at: 0.42, dur: 0.6, vol: 0.14 });
  },
  final: () => {
    [C, C, C, E, G, E, G, C6].forEach((f, i) => note(f, { at: i * 0.13, dur: 0.22, vol: 0.2, type: 'square' }));
    [0.4, 0.9, 1.4].forEach((at) => noise({ at, dur: 0.4, vol: 0.12 }));
  },
};

export function sfx(name) {
  try {
    SOUNDS[name]?.();
  } catch {
    /* audio no disponible */
  }
}
