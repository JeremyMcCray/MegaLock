// Music for the hero films (director.js), synthesised like every other sound in the game (audio.js).
// A film writes its score once, as notes on instruments; the notes are handed to WebAudio a moment
// before each is due, by the film's own clock, so the music keeps with the picture whatever the
// frame rate does and stops with it.
//
//   score(m) {                                   // m is a Score; its tempo is the film's `bpm`
//     const b = m.shot(2);                       // the beat on which shot 2 starts (or 'splash')
//     m.drums(b, { kick: 'x...x...', snare: '....x...', hat: 'x.x.x.x.' }, { step: 0.25, times: 4 });
//     m.seq('bass', b, 'D2 . D2 D2 | F2 - G2 -', { step: 0.5, vol: 0.8 });
//     m.hit('boom', m.shot('splash'));
//     m.riser(b - 4, 4);                         // four beats, ending on b
//   }

/** 'D3', 'F#4', 'Bb2' -> hertz. Numbers are hertz already. */
export function pitch(p) {
  if (typeof p === 'number') return p;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(p);
  if (!m) throw new Error(`score: "${p}" is not a note (D3, F#4, Bb2...)`);
  const semi = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
  return 440 * 2 ** ((semi - 69) / 12);
}

// Pitched instruments. osc: [wave, times the pitch, loudness, cents sharp] each; a d s r: attack,
// decay, held level, release (s); lp: low-pass from, to (times the pitch, at least `floor` Hz) over
// so many seconds; q its resonance; send: how much goes to the room's echo; vib: [per second, cents,
// after]; trem: [per second, depth]; form: band-pass filters [Hz, q, loudness] in place of the
// low-pass; dist: overdrive; air: breath noise.
const TONES = {
  sub: { osc: [['sine', 1, 1, 0]], a: 0.01, d: 0.1, s: 0.9, r: 0.08, gain: 0.55 },
  bass: { osc: [['sawtooth', 1, 0.6, 0], ['square', 0.5, 0.5, 0]], a: 0.004, d: 0.18, s: 0.55, r: 0.06, lp: [9, 3, 0.16], floor: 180, q: 3, gain: 0.36 },
  pick: { osc: [['sawtooth', 1, 0.7, 0], ['triangle', 1, 0.6, 0]], a: 0.002, d: 0.22, s: 0.25, r: 0.05, lp: [14, 4, 0.1], floor: 260, q: 1.5, gain: 0.34 }, // a picked bass
  pluck: { osc: [['triangle', 1, 0.8, 0], ['sawtooth', 1, 0.3, 4]], a: 0.002, d: 0.28, s: 0, r: 0.05, lp: [12, 2, 0.2], floor: 500, send: 0.25, gain: 0.34 },
  pizz: { osc: [['triangle', 1, 1, 0], ['sine', 2, 0.35, 0]], a: 0.002, d: 0.16, s: 0, r: 0.03, send: 0.3, gain: 0.42 },
  lead: { osc: [['sawtooth', 1, 0.5, -8], ['sawtooth', 1, 0.5, 8], ['square', 1, 0.2, 0]], a: 0.008, d: 0.1, s: 0.75, r: 0.09, lp: [9, 6, 0.2], floor: 1200, q: 1, vib: [5.6, 14, 0.18], send: 0.22, gain: 0.2 },
  square: { osc: [['square', 1, 0.8, 0]], a: 0.003, d: 0.05, s: 0.7, r: 0.04, vib: [6, 10, 0.2], send: 0.12, gain: 0.16 },
  strings: { osc: [['sawtooth', 1, 0.45, -9], ['sawtooth', 1, 0.45, 9], ['sawtooth', 2, 0.14, 3]], a: 0.09, d: 0.2, s: 0.85, r: 0.3, lp: [5, 7, 0.4], floor: 1100, vib: [5.2, 9, 0.25], send: 0.5, gain: 0.17 },
  stab: { osc: [['sawtooth', 1, 0.45, -7], ['sawtooth', 1, 0.45, 7]], a: 0.01, d: 0.14, s: 0.2, r: 0.07, lp: [10, 4, 0.15], floor: 900, send: 0.35, gain: 0.24 }, // strings, bowed short
  pad: { osc: [['sawtooth', 1, 0.35, -11], ['sawtooth', 1, 0.35, 11], ['triangle', 0.5, 0.5, 0]], a: 0.6, d: 0.4, s: 0.9, r: 0.8, lp: [3, 4, 1.5], floor: 500, send: 0.6, gain: 0.15 },
  choir: { osc: [['sawtooth', 1, 0.5, -10], ['sawtooth', 1, 0.5, 10], ['triangle', 1, 0.4, 0]], a: 0.16, d: 0.2, s: 0.9, r: 0.4, form: [[620, 5, 1], [1080, 7, 0.7], [2500, 8, 0.25]], vib: [5, 16, 0.2], send: 0.7, gain: 0.42 },
  brass: { osc: [['sawtooth', 1, 0.5, -5], ['sawtooth', 1, 0.5, 5], ['square', 1, 0.15, 0]], a: 0.03, d: 0.16, s: 0.7, r: 0.1, lp: [3, 8, 0.07], floor: 700, q: 1.2, send: 0.35, gain: 0.23 },
  braam: { osc: [['sawtooth', 1, 0.6, -12], ['sawtooth', 1, 0.6, 12], ['sawtooth', 0.5, 0.6, 0], ['square', 2, 0.12, 5]], a: 0.03, d: 0.5, s: 0.7, r: 0.9, lp: [4, 14, 0.25], floor: 260, q: 1.4, dist: 3, send: 0.5, gain: 0.26 }, // the trailer horn: give it D1..A1
  bell: { osc: [['sine', 1, 0.8, 0], ['sine', 2.76, 0.35, 0], ['sine', 5.4, 0.16, 0]], a: 0.002, d: 1.3, s: 0, r: 0.2, ring: true, send: 0.6, gain: 0.3 },
  musicbox: { osc: [['sine', 1, 0.8, 0], ['sine', 3, 0.22, 4], ['sine', 6.1, 0.08, 0]], a: 0.001, d: 0.8, s: 0, r: 0.2, ring: true, send: 0.45, gain: 0.34 },
  piano: { osc: [['triangle', 1, 0.8, 0], ['sine', 2, 0.3, 1], ['sawtooth', 1, 0.12, 3]], a: 0.002, d: 0.9, s: 0.08, r: 0.18, lp: [12, 3, 0.4], floor: 700, send: 0.25, gain: 0.34 },
  honky: { osc: [['triangle', 1, 0.7, -14], ['triangle', 1, 0.7, 14], ['square', 1, 0.08, 0]], a: 0.002, d: 0.5, s: 0.05, r: 0.08, lp: [14, 4, 0.3], floor: 900, send: 0.15, gain: 0.3 }, // a saloon piano, out of tune
  organ: { osc: [['sine', 1, 0.7, 0], ['sine', 2, 0.5, 0], ['sine', 3, 0.28, 0], ['sine', 4, 0.2, 0], ['sine', 0.5, 0.4, 0]], a: 0.015, d: 0.05, s: 0.95, r: 0.08, trem: [6.2, 0.12], send: 0.5, gain: 0.18 },
  accordion: { osc: [['square', 1, 0.3, -9], ['sawtooth', 1, 0.4, 9], ['square', 2, 0.1, 0]], a: 0.04, d: 0.08, s: 0.85, r: 0.07, lp: [7, 7, 0.1], floor: 1800, trem: [5.5, 0.12], send: 0.2, gain: 0.17 },
  harmonica: { osc: [['square', 1, 0.45, -4], ['sawtooth', 1, 0.45, 5]], a: 0.035, d: 0.1, s: 0.8, r: 0.09, form: [[900, 1.4, 1], [2100, 2.5, 0.7]], trem: [6, 0.22], vib: [5.5, 12, 0.1], air: 0.05, send: 0.35, gain: 0.34 },
  twang: { osc: [['sawtooth', 1, 0.5, 0], ['triangle', 1, 0.6, 5], ['square', 2, 0.08, 0]], a: 0.002, d: 1.1, s: 0.1, r: 0.25, lp: [16, 3, 0.35], floor: 420, q: 2, vib: [5.4, 16, 0.12], trem: [7, 0.2], send: 0.6, gain: 0.34 }, // a baritone guitar in the desert
  surf: { osc: [['sawtooth', 1, 0.45, -3], ['square', 1, 0.3, 3]], a: 0.002, d: 0.22, s: 0.1, r: 0.06, lp: [15, 5, 0.12], floor: 1300, q: 2, send: 0.75, gain: 0.25 }, // drenched in spring reverb
  power: { osc: [['sawtooth', 1, 0.5, -6], ['sawtooth', 1.4983, 0.45, 4], ['sawtooth', 2, 0.35, 6]], a: 0.004, d: 0.3, s: 0.8, r: 0.08, dist: 9, lp: [16, 12, 0.2], floor: 2400, send: 0.2, gain: 0.15 }, // an overdriven power chord on the note
  acid: { osc: [['sawtooth', 1, 0.8, 0]], a: 0.003, d: 0.16, s: 0.3, r: 0.04, lp: [22, 3, 0.16], floor: 260, q: 11, dist: 2, gain: 0.2 },
  banjo: { osc: [['sawtooth', 1, 0.5, 0], ['square', 2, 0.2, 6]], a: 0.001, d: 0.17, s: 0, r: 0.03, lp: [18, 5, 0.08], floor: 1500, q: 2.5, send: 0.1, gain: 0.26 },
  tuba: { osc: [['triangle', 1, 0.8, 0], ['sawtooth', 1, 0.35, 0]], a: 0.022, d: 0.1, s: 0.75, r: 0.06, lp: [3, 5, 0.06], floor: 220, send: 0.12, gain: 0.46 },
  flute: { osc: [['sine', 1, 0.9, 0], ['triangle', 2, 0.1, 0]], a: 0.05, d: 0.1, s: 0.85, r: 0.1, vib: [5, 18, 0.2], air: 0.06, send: 0.45, gain: 0.3 },
  whistle: { osc: [['sine', 1, 1, 0]], a: 0.04, d: 0.1, s: 0.9, r: 0.12, vib: [5.8, 26, 0.16], air: 0.035, send: 0.65, gain: 0.26 },
  theremin: { osc: [['sine', 1, 0.9, 0], ['triangle', 1, 0.2, 0]], a: 0.12, d: 0.1, s: 0.95, r: 0.2, vib: [6.2, 48, 0.05], send: 0.55, gain: 0.26 },
  kazoo: { osc: [['square', 1, 0.5, 0], ['sawtooth', 1, 0.4, 8]], a: 0.025, d: 0.06, s: 0.85, r: 0.05, form: [[700, 1.6, 1], [1700, 3, 0.9]], vib: [6.5, 22, 0.08], gain: 0.34 },
  timpani: { osc: [['sine', 1, 1, 0], ['sine', 1.5, 0.3, 0]], a: 0.002, d: 0.7, s: 0, r: 0.2, ring: true, drop: 1.25, send: 0.45, gain: 0.8 },
};

// Drums and one-off sounds, unpitched (`p`, 1 by default, tunes them). Each is [part, ...] where a part is a
// falling tone { f0, f1, t, g } or a burst of noise { n: 'lowpass'|'bandpass'|'highpass', f0, f1, q, t, g, a }.
const HITS = {
  kick: [{ f0: 150, f1: 44, t: 0.26, g: 1 }, { n: 'lowpass', f0: 3200, f1: 400, t: 0.018, g: 0.4 }],
  thump: [{ f0: 95, f1: 38, t: 0.34, g: 0.9 }], // a heartbeat, a heavy step
  snare: [{ f0: 230, f1: 150, t: 0.11, g: 0.45 }, { n: 'highpass', f0: 1500, f1: 1800, t: 0.17, g: 0.5 }],
  brush: [{ n: 'bandpass', f0: 3800, f1: 2600, q: 0.7, t: 0.14, g: 0.3 }],
  clap: [{ n: 'bandpass', f0: 1500, f1: 1200, q: 1.4, t: 0.16, g: 0.8 }, { n: 'bandpass', f0: 1700, f1: 1500, q: 2, t: 0.02, g: 0.6 }],
  snap: [{ n: 'bandpass', f0: 2600, f1: 2000, q: 3, t: 0.07, g: 0.9 }],
  rim: [{ f0: 1700, f1: 1500, t: 0.03, g: 0.35 }, { n: 'bandpass', f0: 2800, f1: 2400, q: 3, t: 0.03, g: 0.4 }],
  tick: [{ f0: 2600, f1: 2300, t: 0.025, g: 0.2 }], // a clock
  hat: [{ n: 'highpass', f0: 7600, f1: 8200, t: 0.045, g: 0.26 }],
  ohat: [{ n: 'highpass', f0: 6800, f1: 7400, t: 0.26, g: 0.24 }],
  shaker: [{ n: 'highpass', f0: 5400, f1: 6200, t: 0.07, g: 0.18, a: 0.02 }],
  ride: [{ n: 'highpass', f0: 6200, f1: 6600, t: 0.4, g: 0.12 }, { f0: 5200, f1: 5180, t: 0.3, g: 0.04 }],
  tom: [{ f0: 190, f1: 82, t: 0.3, g: 0.85 }, { n: 'lowpass', f0: 1800, f1: 300, t: 0.03, g: 0.25 }],
  taiko: [{ f0: 120, f1: 50, t: 0.55, g: 1 }, { n: 'lowpass', f0: 900, f1: 160, t: 0.1, g: 0.6 }],
  stomp: [{ f0: 100, f1: 46, t: 0.2, g: 0.9 }, { n: 'lowpass', f0: 1400, f1: 200, t: 0.13, g: 0.8 }],
  anvil: [{ f0: 1130, f1: 1120, t: 0.6, g: 0.2 }, { f0: 2730, f1: 2715, t: 0.45, g: 0.14 }, { n: 'highpass', f0: 4000, f1: 3000, t: 0.04, g: 0.35 }],
  crash: [{ n: 'highpass', f0: 3800, f1: 4600, t: 1.6, g: 0.42 }, { n: 'bandpass', f0: 6500, f1: 5200, q: 0.6, t: 0.7, g: 0.3 }],
  boom: [{ f0: 88, f1: 26, t: 1.5, g: 1.25 }, { n: 'lowpass', f0: 900, f1: 60, t: 0.6, g: 0.7 }],
  impact: [{ f0: 130, f1: 28, t: 1.1, g: 1.2 }, { n: 'lowpass', f0: 5200, f1: 120, t: 0.5, g: 0.9 }, { n: 'highpass', f0: 4200, f1: 5200, t: 1.1, g: 0.25 }], // for the frame it all lands on
  slash: [{ n: 'bandpass', f0: 7000, f1: 1600, q: 1.2, t: 0.2, g: 0.7, a: 0.01 }, { f0: 3100, f1: 2500, t: 0.3, g: 0.06 }],
  whoosh: [{ n: 'bandpass', f0: 500, f1: 2600, q: 1.1, t: 0.36, g: 0.8, a: 0.2 }],
  scratch: [{ n: 'bandpass', f0: 3800, f1: 500, q: 3, t: 0.22, g: 1, a: 0.02 }, { f0: 900, f1: 130, t: 0.2, g: 0.25 }], // the record stopped
  pop: [{ f0: 380, f1: 900, t: 0.07, g: 0.5 }],
};

/** Every instrument a score can name: seq() takes the first list, drums() and hit() the second. */
export const TONE_IDS = Object.keys(TONES);
export const HIT_IDS = Object.keys(HITS);

export class Score {
  /** `starts` is the second each shot starts on, the splash's last. */
  constructor(bpm = 120, starts = [0]) {
    this.bpm = bpm;
    this.beat = 60 / bpm;
    this.starts = starts;
    this.notes = []; // { t (s), id, f (Hz) or p, dur (s), vol, kind }
    this.i = 0;
    this.vol = 1;
    this.bus = null;
  }

  // ---------------------------------------------------------------- writing it

  /** The beat a shot starts on: its number (0 is the first), or 'splash'. */
  shot(i) {
    const n = i === 'splash' ? this.starts.length - 1 : i;
    if (this.starts[n] === undefined) throw new Error(`score: there is no shot ${i}`);
    return this.starts[n] / this.beat;
  }

  /** Seconds as beats, for sounds that follow the picture and not the tempo. */
  sec(s) {
    return s / this.beat;
  }

  /** One note: instrument, beat it starts on, pitch ('D3', several: 'D3+A3', or hertz), how many beats, how loud. */
  note(id, at, notes, beats = 1, vol = 1) {
    if (!TONES[id]) throw new Error(`score: no instrument "${id}": ${TONE_IDS.join(' ')}`);
    for (const p of typeof notes === 'number' ? [notes] : notes.split('+')) this.notes.push({ t: at * this.beat, id, f: pitch(p), dur: beats * this.beat, vol, kind: 'tone' });
    return this;
  }

  /**
   * A line of notes: words `step` beats apart. 'D3' plays, 'D3+A3' is a chord, '-' holds the last one
   * on, '.' is a rest, '>D3' is louder and '<D3' softer; bar lines are for the reader. o: { step: 0.5, vol: 1,
   * gate: 0.9 (how much of its step a note sounds for), times: 1, up: 0 (semitones) }. Returns the beat it ends on.
   */
  seq(id, at, line, o = {}) {
    const step = o.step || 0.5;
    const words = line.split(/[\s|]+/).filter(Boolean);
    const times = o.times || 1;
    for (let r = 0; r < times; r++) {
      let last = null;
      words.forEach((w, i) => {
        const b = at + (r * words.length + i) * step;
        if (w === '.') last = null;
        else if (w === '-') {
          if (last) for (const n of last) n.dur += step * this.beat;
        } else {
          const loud = w[0] === '>' ? 1.35 : w[0] === '<' ? 0.6 : 1;
          const from = this.notes.length;
          this.note(id, b, w.replace(/^[<>]/, ''), step * (o.gate || 0.9), (o.vol === undefined ? 1 : o.vol) * loud);
          last = this.notes.slice(from);
          if (o.up) for (const n of last) n.f *= 2 ** (o.up / 12);
        }
      });
    }
    return at + words.length * step * times;
  }

  /**
   * Drum patterns, one string a drum, `step` beats a character: x a hit, X a hard one, o a soft one,
   * anything else a rest (spaces and | are skipped). o: { step: 0.25, vol: 1, times: 1 }. Returns the beat it ends on.
   */
  drums(at, lanes, o = {}) {
    const step = o.step || 0.25;
    let end = at;
    for (const id in lanes) {
      const s = lanes[id].replace(/[\s|]/g, '');
      const times = o.times || 1;
      for (let r = 0; r < times; r++) {
        for (let i = 0; i < s.length; i++) {
          const v = { x: 0.8, X: 1.15, o: 0.4 }[s[i]];
          if (v) this.hit(id, at + (r * s.length + i) * step, v * (o.vol === undefined ? 1 : o.vol));
        }
      }
      end = Math.max(end, at + s.length * step * times);
    }
    return end;
  }

  /** One drum or one-off sound. `p` tunes it (2 is an octave up). */
  hit(id, at, vol = 1, p = 1) {
    if (!HITS[id]) throw new Error(`score: no drum "${id}": ${HIT_IDS.join(' ')}`);
    this.notes.push({ t: at * this.beat, id, p, dur: 0, vol, kind: 'hit' });
    return this;
  }

  /** A rush of noise and a rising tone over `beats`, to land on whatever comes at its end. */
  riser(at, beats = 4, vol = 1) {
    this.notes.push({ t: at * this.beat, id: 'riser', dur: beats * this.beat, vol, kind: 'riser' });
    return this;
  }

  /** A cymbal played backwards: swells over `beats` and stops dead. */
  swell(at, beats = 2, vol = 1) {
    this.notes.push({ t: at * this.beat, id: 'swell', dur: beats * this.beat, vol, kind: 'swell' });
    return this;
  }

  /** Wind, rain, a crowd, the sea: soft noise for `beats` around `hz`, breathing in and out. */
  air(at, beats, hz = 500, vol = 1) {
    this.notes.push({ t: at * this.beat, id: 'air', f: hz, dur: beats * this.beat, vol, kind: 'air' });
    return this;
  }

  // ---------------------------------------------------------------- playing it

  /** Get the notes in order; call once when the score is written. */
  ready() {
    this.notes.sort((a, b) => a.t - b.t);
    return this;
  }

  /** The room the band plays in: a bus with an echo and a limiter, into the game's own volume. */
  open(audio) {
    const ctx = audio.ctx;
    if (!ctx || !audio.master || this.bus) return;
    this.ctx = ctx;
    this.noise = audio.noise;
    this.bus = ctx.createGain();
    this.bus.gain.value = 0.62 * this.vol;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -14;
    lim.knee.value = 12;
    lim.ratio.value = 5;
    lim.attack.value = 0.004;
    lim.release.value = 0.16;
    this.bus.connect(lim);
    lim.connect(audio.master);
    const len = Math.floor(ctx.sampleRate * 1.9);
    const ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2.6;
    }
    this.room = ctx.createConvolver();
    this.room.buffer = ir;
    const wet = ctx.createGain();
    wet.gain.value = 0.5;
    this.room.connect(wet);
    wet.connect(this.bus);
    this.lim = lim;
  }

  /** Hand over whatever is due in the next moment; `T` is the film's clock. Every frame. */
  pump(T) {
    if (!this.bus) {
      while (this.i < this.notes.length && this.notes[this.i].t < T) this.i++;
      return;
    }
    const now = this.ctx.currentTime;
    while (this.i < this.notes.length && this.notes[this.i].t <= T + 0.14) {
      const n = this.notes[this.i++];
      if (n.t < T - 0.2) continue; // long gone: the picture was held up
      this.sound(n, now + Math.max(0, n.t - T) + 0.005);
    }
  }

  /** A drum struck at once, for a blow the picture has just landed (director.js: s.hit). */
  strikeNow(id, vol = 1, p = 1) {
    if (!HITS[id]) throw new Error(`score: no drum "${id}": ${HIT_IDS.join(' ')}`);
    if (this.bus) this.sound({ id, p, vol, kind: 'hit' }, this.ctx.currentTime + 0.002);
  }

  /** Fade out and let go of the room. */
  close(secs = 0.3) {
    if (!this.bus) return;
    const { ctx, bus, lim, room } = this;
    this.bus = null;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(bus.gain.value, now);
    bus.gain.linearRampToValueAtTime(0.0001, now + secs);
    setTimeout(() => {
      bus.disconnect();
      lim.disconnect();
      room.disconnect();
    }, secs * 1000 + 80);
  }

  sound(n, t) {
    if (n.kind === 'tone') this.tone(TONES[n.id], n, t);
    else if (n.kind === 'hit') for (const part of HITS[n.id]) this.strike(part, n, t);
    else this.rush(n, t);
  }

  tone(d, n, t) {
    const ctx = this.ctx;
    const end = t + (d.ring ? Math.max(n.dur, d.d) : n.dur);
    const stop = end + d.r + 0.02;
    const amp = ctx.createGain();
    const peak = Math.max(0.0002, d.gain * n.vol);
    const held = Math.max(0.0002, peak * Math.max(0.0008, d.s));
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.linearRampToValueAtTime(peak, t + d.a);
    // eased and not ramped, so that a note let go of before it has decayed still dies away
    amp.gain.setTargetAtTime(held, t + d.a, d.d / 3);
    amp.gain.setTargetAtTime(0.0001, Math.max(end, t + d.a + 0.002), d.r / 3.5);
    let head = ctx.createGain(); // what the oscillators play into
    const into = head;
    if (d.dist) {
      const sh = ctx.createWaveShaper();
      const curve = new Float32Array(257);
      for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i / 128 - 1) * d.dist);
      sh.curve = curve;
      head.connect(sh);
      head = sh;
    }
    if (d.form) {
      const sum = ctx.createGain();
      for (const [hz, q, g] of d.form) {
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = hz;
        bp.Q.value = q;
        const gg = ctx.createGain();
        gg.gain.value = g;
        head.connect(bp);
        bp.connect(gg);
        gg.connect(sum);
      }
      head = sum;
    } else if (d.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = d.q || 0.7;
      const hz = (k) => Math.min(15000, Math.max(d.floor || 200, n.f * k));
      f.frequency.setValueAtTime(hz(d.lp[0]), t);
      f.frequency.exponentialRampToValueAtTime(hz(d.lp[1]), t + d.lp[2]);
      head.connect(f);
      head = f;
    }
    head.connect(amp);
    let lfo = null;
    if (d.vib && n.dur > d.vib[2]) {
      lfo = ctx.createOscillator();
      lfo.frequency.value = d.vib[0];
      const lg = ctx.createGain();
      lg.gain.setValueAtTime(0, t + d.vib[2]);
      lg.gain.linearRampToValueAtTime(d.vib[1], t + d.vib[2] + 0.25);
      lfo.connect(lg);
      lfo.start(t);
      lfo.stop(stop);
      lfo = lg;
    }
    for (const [wave, k, g, cents] of d.osc) {
      const o = ctx.createOscillator();
      o.type = wave;
      o.frequency.setValueAtTime(n.f * k * (d.drop || 1), t);
      if (d.drop) o.frequency.exponentialRampToValueAtTime(n.f * k, t + 0.09);
      o.detune.value = cents;
      if (lfo) lfo.connect(o.detune);
      const og = ctx.createGain();
      og.gain.value = g;
      o.connect(og);
      og.connect(into);
      o.start(t);
      o.stop(stop);
    }
    if (d.air && this.noise) {
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const ag = ctx.createGain();
      ag.gain.value = d.air;
      s.connect(ag);
      ag.connect(amp);
      s.start(t);
      s.stop(stop);
    }
    let out = amp;
    if (d.trem) {
      const tg = ctx.createGain();
      tg.gain.value = 1 - d.trem[1];
      const o = ctx.createOscillator();
      o.frequency.value = d.trem[0];
      const og = ctx.createGain();
      og.gain.value = d.trem[1];
      o.connect(og);
      og.connect(tg.gain);
      o.start(t);
      o.stop(stop);
      amp.connect(tg);
      out = tg;
    }
    out.connect(this.bus);
    if (d.send) {
      const sg = ctx.createGain();
      sg.gain.value = d.send;
      out.connect(sg);
      sg.connect(this.room);
    }
  }

  strike(part, n, t) {
    const ctx = this.ctx;
    const p = n.p || 1;
    const g = ctx.createGain();
    const peak = Math.max(0.0002, part.g * n.vol * 0.8);
    const a = part.a || 0.0015;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(0.0005, t + a + part.t);
    g.connect(this.bus);
    if (part.t > 0.12) {
      const sg = ctx.createGain();
      sg.gain.value = 0.16;
      g.connect(sg);
      sg.connect(this.room);
    }
    const stop = t + a + part.t + 0.03;
    if (part.n) {
      if (!this.noise) return;
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = part.n;
      if (part.q) f.Q.value = part.q;
      f.frequency.setValueAtTime(Math.min(16000, part.f0 * p), t);
      f.frequency.exponentialRampToValueAtTime(Math.min(16000, part.f1 * p), t + part.t);
      s.connect(f);
      f.connect(g);
      s.start(t, Math.random() * 0.3);
      s.stop(stop);
    } else {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.setValueAtTime(part.f0 * p, t);
      o.frequency.exponentialRampToValueAtTime(Math.max(18, part.f1 * p), t + part.t * 0.6);
      o.connect(g);
      o.start(t);
      o.stop(stop);
    }
  }

  /** The long noises: a riser, a cymbal backwards, air. */
  rush(n, t) {
    if (!this.noise) return;
    const ctx = this.ctx;
    const end = t + n.dur;
    const s = ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0002, t);
    if (n.kind === 'riser') {
      f.type = 'bandpass';
      f.Q.value = 1.2;
      f.frequency.setValueAtTime(300, t);
      f.frequency.exponentialRampToValueAtTime(7000, end);
      g.gain.exponentialRampToValueAtTime(0.5 * n.vol, end);
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(880, end);
      const og = ctx.createGain();
      og.gain.setValueAtTime(0.0002, t);
      og.gain.exponentialRampToValueAtTime(0.09 * n.vol, end);
      og.gain.linearRampToValueAtTime(0.0001, end + 0.03);
      o.connect(og);
      og.connect(this.bus);
      og.connect(this.room);
      o.start(t);
      o.stop(end + 0.05);
    } else if (n.kind === 'swell') {
      f.type = 'highpass';
      f.frequency.value = 4200;
      g.gain.exponentialRampToValueAtTime(0.42 * n.vol, end);
    } else {
      f.type = 'bandpass';
      f.Q.value = 0.6;
      f.frequency.value = n.f;
      const peak = 0.16 * n.vol;
      g.gain.linearRampToValueAtTime(peak, t + Math.min(0.8, n.dur * 0.3));
      for (let q = 1.6; q < n.dur - 1; q += 1.6) g.gain.linearRampToValueAtTime(peak * (0.6 + Math.random() * 0.6), t + q);
      g.gain.linearRampToValueAtTime(peak * 0.7, Math.max(t + 0.05, end - 0.4));
    }
    g.gain.linearRampToValueAtTime(0.0001, end + 0.04);
    s.connect(f);
    f.connect(g);
    g.connect(this.bus);
    s.start(t);
    s.stop(end + 0.06);
  }
}
