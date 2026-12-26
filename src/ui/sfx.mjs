/**
 * Procedural Web Audio synthesizer for cyberpunk industrial pawnshop feedback.
 * Zero external audio files, strictly UI-only (never touches gameplay RNG).
 */

let ctx = null;
let muted = false;

function getCtx() {
  if (muted || typeof window === 'undefined') return null;
  try {
    if (!ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

function beep({ freq = 440, endFreq = null, duration = 0.08, type = 'square', gain = 0.06, delay = 0 }) {
  const c = getCtx();
  if (!c) return;
  const now = c.currentTime + delay;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
  }
  g.gain.setValueAtTime(0.0001, now);
  g.gain.linearRampToValueAtTime(gain, now + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(g);
  g.connect(c.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const sfx = {
  isMuted() {
    return muted;
  },
  toggleMute() {
    muted = !muted;
    return muted;
  },
  click() {
    beep({ freq: 520, endFreq: 310, duration: 0.045, type: 'triangle', gain: 0.05 });
  },
  shutter() {
    for (let i = 0; i < 4; i++) {
      beep({ freq: 110 + i * 28, endFreq: 75, duration: 0.06, type: 'sawtooth', gain: 0.04, delay: i * 0.055 });
    }
  },
  scan() {
    beep({ freq: 660, endFreq: 1320, duration: 0.11, type: 'sine', gain: 0.055 });
    beep({ freq: 980, endFreq: 1480, duration: 0.08, type: 'triangle', gain: 0.04, delay: 0.09 });
  },
  coin() {
    beep({ freq: 880, endFreq: 1175, duration: 0.07, type: 'square', gain: 0.045 });
    beep({ freq: 1318, endFreq: 1568, duration: 0.12, type: 'square', gain: 0.045, delay: 0.07 });
  },
  alert() {
    beep({ freq: 240, endFreq: 180, duration: 0.14, type: 'sawtooth', gain: 0.065 });
    beep({ freq: 210, endFreq: 150, duration: 0.16, type: 'sawtooth', gain: 0.065, delay: 0.15 });
  },
  siren() {
    beep({ freq: 620, endFreq: 960, duration: 0.18, type: 'sawtooth', gain: 0.055 });
    beep({ freq: 960, endFreq: 580, duration: 0.18, type: 'sawtooth', gain: 0.055, delay: 0.18 });
  },
  gunshot() {
    beep({ freq: 320, endFreq: 42, duration: 0.18, type: 'sawtooth', gain: 0.11 });
    beep({ freq: 140, endFreq: 30, duration: 0.15, type: 'square', gain: 0.08, delay: 0.02 });
  },
  night() {
    beep({ freq: 330, endFreq: 262, duration: 0.18, type: 'sine', gain: 0.05 });
    beep({ freq: 247, endFreq: 196, duration: 0.25, type: 'sine', gain: 0.05, delay: 0.16 });
  },
};
