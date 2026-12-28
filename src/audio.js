// Synthesised sound effects (WebAudio). No audio files: every sound is an oscillator or noise burst.

const DEFS = {
  // name: [wave, startHz, endHz, seconds, gain, noiseMix]
  jump: ['triangle', 320, 520, 0.11, 0.5, 0],
  airjump: ['triangle', 480, 820, 0.13, 0.5, 0.1],
  walljump: ['square', 260, 620, 0.12, 0.35, 0.2],
  dash: ['sawtooth', 240, 70, 0.22, 0.4, 0.7],
  dashjump: ['sawtooth', 300, 900, 0.2, 0.4, 0.4],
  downdash: ['sawtooth', 700, 90, 0.2, 0.4, 0.3],
  land: ['sine', 120, 50, 0.1, 0.5, 0.5],
  slam: ['sine', 110, 28, 0.45, 0.9, 0.6],
  slide: ['sawtooth', 110, 80, 0.3, 0.12, 1],
  mantle: ['triangle', 200, 300, 0.12, 0.35, 0.3],
  pad: ['sine', 220, 990, 0.3, 0.5, 0],
  denied: ['square', 130, 100, 0.09, 0.25, 0],
  hit: ['square', 200, 110, 0.05, 0.16, 0.5],
  crit: ['square', 520, 260, 0.08, 0.2, 0.3],
  kill: ['triangle', 300, 90, 0.09, 0.22, 0.4],
  xp: ['sine', 880, 1320, 0.06, 0.16, 0],
  gold: ['triangle', 1200, 1700, 0.07, 0.18, 0],
  levelup: ['triangle', 440, 1320, 0.5, 0.5, 0],
  hurt: ['sawtooth', 220, 70, 0.22, 0.6, 0.4],
  shot: ['square', 900, 160, 0.08, 0.3, 0.6],
  bow: ['triangle', 700, 240, 0.1, 0.3, 0.3],
  swing: ['sawtooth', 380, 120, 0.12, 0.25, 0.8],
  fire: ['sawtooth', 200, 420, 0.2, 0.25, 0.8],
  zap: ['square', 1500, 200, 0.12, 0.25, 0.5],
  frost: ['sine', 1400, 500, 0.3, 0.3, 0.4],
  boom: ['sine', 140, 36, 0.3, 0.7, 0.8],
  roar: ['sawtooth', 90, 45, 0.8, 0.6, 0.5],
  chest: ['triangle', 520, 1040, 0.35, 0.5, 0],
  shrine: ['sine', 330, 660, 0.6, 0.5, 0],
  pot: ['square', 400, 150, 0.1, 0.3, 0.9],
  statue: ['sine', 990, 1980, 0.45, 0.5, 0.15],
  power: ['triangle', 660, 1320, 0.3, 0.5, 0],
  ui: ['triangle', 600, 700, 0.05, 0.25, 0],
  // Aaron's gear: the anchor shot out, biting in, and steam venting
  hook: ['square', 1100, 260, 0.16, 0.28, 0.55],
  latch: ['square', 220, 70, 0.14, 0.45, 0.6],
  steam: ['sawtooth', 2600, 1500, 0.3, 0.32, 1],
  // Tusk running something through at a charge (gore.js): a meaty thud
  gore: ['sawtooth', 170, 50, 0.14, 0.42, 0.6],
  // a firework going off: a crackle of noise, falling
  firework: ['square', 1600, 380, 0.2, 0.24, 0.85],
  // a shadow soldier's critical cut (weapons.js, abilities.js): a high, bright ring off the edge,
  // with a hiss of steel at the start
  edge: ['sine', 2600, 2050, 0.34, 0.32, 0.3],
  // Hush swapping to Natter (natter.js): a soft puff of smoke, and a whistle rising as she spins out of it
  poof: ['sine', 380, 120, 0.22, 0.5, 0.9],
  twirl: ['sine', 600, 1800, 0.26, 0.22, 0],
  // Ruckus's band (beat.js): the bass drum on one beat ("oom") and the cymbals clapped shut on the
  // next ("pah"), the horn's bass note under the drum, the note a move on the beat rings out (its
  // pitch climbs the scale with his Groove), the click of a move off the beat, the horn playing an
  // Earworm, and a cymbal crash
  oom: ['sine', 150, 46, 0.17, 0.55, 0.25],
  pah: ['square', 2000, 1500, 0.05, 0.14, 1],
  tuba: ['sawtooth', 98, 94, 0.22, 0.26, 0.05],
  note: ['triangle', 660, 655, 0.24, 0.32, 0],
  clack: ['square', 320, 210, 0.04, 0.14, 0.6],
  toot: ['square', 392, 523, 0.14, 0.2, 0.1],
  crash: ['square', 3200, 900, 0.55, 0.3, 1],
};

// Short tunes for the rare big moment, played by name through play() like any other sound.
// Each note: [semitones above the root, when it starts (s), how long it rings (s), gain].
const TUNES = {
  // every rally shrine on the stage taken in one chain (objects.js): a quick climb up the chord,
  // then the chord itself an octave up, held, with a bright note on top. The chord lands at
  // 0.38 s, which is when the first firework goes off (SWEEP.FIRST in objects.js).
  fanfare: {
    wave: 'triangle',
    root: 523.25, // C5
    notes: [
      [0, 0.08, 0.14, 0.3],
      [4, 0.17, 0.14, 0.3],
      [7, 0.26, 0.14, 0.3],
      [12, 0.38, 1.1, 0.24],
      [16, 0.38, 1.1, 0.16],
      [19, 0.38, 1.1, 0.16],
      [24, 0.38, 0.6, 0.07],
    ],
  },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.volume = 0.6;
    this.last = {};
    this.noise = null;
    this.xpPitch = 0;
    this.xpT = 0;
  }

  /** Browsers only allow audio after a user gesture, so this is called from the first click. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noise = buf;
    } catch (e) {
      this.ctx = null;
    }
  }

  setVolume(v) {
    this.volume = v;
    if (this.master) this.master.gain.value = v;
  }

  play(name, vol = 1, pitch = 1) {
    const ctx = this.ctx;
    const def = DEFS[name];
    const tune = TUNES[name];
    if (!ctx || !(def || tune) || this.volume <= 0) return;
    const now = ctx.currentTime;
    // the same sound fired many times in one frame would just be loud mush
    if (this.last[name] && now - this.last[name] < 0.035) return;
    this.last[name] = now;
    if (tune) return this.tune(tune, vol, pitch, now);
    const [wave, f0, f1, dur, gain, mix] = def;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain * vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    g.connect(this.master);
    if (mix < 1) {
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.setValueAtTime(f0 * pitch, now);
      o.frequency.exponentialRampToValueAtTime(Math.max(20, f1 * pitch), now + dur);
      const og = ctx.createGain();
      og.gain.value = 1 - mix * 0.6;
      o.connect(og);
      og.connect(g);
      o.start(now);
      o.stop(now + dur + 0.02);
    }
    if (mix > 0 && this.noise) {
      const n = ctx.createBufferSource();
      n.buffer = this.noise;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(Math.max(200, f0 * 6 * pitch), now);
      f.frequency.exponentialRampToValueAtTime(Math.max(100, f1 * 3 * pitch), now + dur);
      const ng = ctx.createGain();
      ng.gain.value = mix;
      n.connect(f);
      f.connect(ng);
      ng.connect(g);
      n.start(now);
      n.stop(now + dur + 0.02);
    }
  }

  /** A tune from TUNES, starting at `now`: each note a plain tone that comes in at once and rings away. */
  tune(t, vol, pitch, now) {
    const ctx = this.ctx;
    for (const [semi, at, dur, gain] of t.notes) {
      const t0 = now + at;
      const o = ctx.createOscillator();
      o.type = t.wave;
      o.frequency.value = t.root * pitch * Math.pow(2, semi / 12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain * vol, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g);
      g.connect(this.master);
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    }
  }

  /** XP pickups climb in pitch while you keep collecting, then reset. */
  xp() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.xpT > 0.6) this.xpPitch = 0;
    this.xpT = now;
    this.xpPitch = Math.min(14, this.xpPitch + 1);
    this.play('xp', 0.8, Math.pow(2, this.xpPitch / 12));
  }
}
