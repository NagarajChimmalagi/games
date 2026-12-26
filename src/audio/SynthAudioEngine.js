import { EVENTS } from '../core/events.js';

const PENTATONIC = Object.freeze([523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51]);

/**
 * Procedural lullaby-box loop: a D-major four-bar progression (D · Bm · G · A)
 * written as eighth-note arpeggios over a soft pad. No samples - every note
 * is a sine/triangle voice, so the "music" is a few KB of code.
 */
const MUSIC_STEP_SECONDS = 0.34;
const MUSIC_LOOKAHEAD = 0.6;
const MUSIC_BARS = Object.freeze([
  Object.freeze([293.66, 440.0, 369.99, 440.0, 587.33, 440.0, 369.99, 440.0]), // D4 A4 F#4 A4 D5 ...
  Object.freeze([246.94, 369.99, 293.66, 369.99, 493.88, 369.99, 293.66, 369.99]), // B3 F#4 D4 F#4 B4 ...
  Object.freeze([196.0, 293.66, 246.94, 293.66, 392.0, 293.66, 246.94, 293.66]), // G3 D4 B3 D4 G4 ...
  Object.freeze([220.0, 329.63, 277.18, 329.63, 440.0, 329.63, 277.18, 329.63]), // A3 E4 C#4 E4 A4 ...
]);
const MUSIC_PADS = Object.freeze([
  Object.freeze([146.83, 220.0, 369.99]), // D3 A3 F#4
  Object.freeze([123.47, 185.0, 293.66]), // B2 F#3 D4
  Object.freeze([98.0, 146.83, 246.94]), // G2 D3 B3
  Object.freeze([110.0, 164.81, 277.18]), // A2 E3 C#4
]);
const MUSIC_STEPS = MUSIC_BARS.length * 8;

const THEME_MUSIC = Object.freeze({
  'forest-mushrooms': { bars: [[261.63,392.0,329.63,392.0,523.25,392.0,329.63,392.0],[293.66,440.0,349.23,440.0,587.33,440.0,349.23,440.0],[246.94,392.0,329.63,392.0,493.88,392.0,329.63,392.0],[220.0,349.23,293.66,349.23,440.0,349.23,293.66,349.23]], pads: [[130.81,196.0,329.63],[146.83,220.0,349.23],[123.47,196.0,329.63],[110.0,174.61,293.66]] },
  'forest-fox': { bars: [[349.23,523.25,440.0,523.25,698.46,523.25,440.0,523.25],[329.63,493.88,392.0,493.88,659.25,493.88,392.0,493.88],[261.63,392.0,329.63,392.0,523.25,392.0,329.63,392.0],[293.66,440.0,349.23,440.0,587.33,440.0,349.23,440.0]], pads: [[174.61,261.63,440.0],[164.81,246.94,392.0],[130.81,196.0,329.63],[146.83,220.0,349.23]] },
  'forest-bridge': { bars: [[196.0,293.66,246.94,293.66,392.0,293.66,246.94,293.66],[220.0,329.63,261.63,329.63,440.0,329.63,261.63,329.63],[174.61,261.63,220.0,261.63,349.23,261.63,220.0,261.63],[196.0,293.66,246.94,293.66,392.0,293.66,246.94,293.66]], pads: [[98.0,146.83,246.94],[110.0,164.81,261.63],[87.31,130.81,220.0],[98.0,146.83,246.94]] },
  'forest-pond': { bars: [[493.88,739.99,587.33,739.99,987.77,739.99,587.33,739.99],[440.0,659.25,554.37,659.25,880.0,659.25,554.37,659.25],[392.0,587.33,493.88,587.33,783.99,587.33,493.88,587.33],[440.0,659.25,554.37,659.25,880.0,659.25,554.37,659.25]], pads: [[246.94,369.99,587.33],[220.0,329.63,554.37],[196.0,293.66,493.88],[220.0,329.63,554.37]] },
  'temple-tree': { bars: [[329.63,493.88,392.0,493.88,659.25,493.88,392.0,493.88],[349.23,523.25,440.0,523.25,698.46,523.25,440.0,523.25],[392.0,587.33,493.88,587.33,783.99,587.33,493.88,587.33],[329.63,493.88,392.0,493.88,659.25,493.88,392.0,493.88]], pads: [[164.81,246.94,392.0],[174.61,261.63,440.0],[196.0,293.66,493.88],[164.81,246.94,392.0]] },
  'temple-gate': { bars: [[220.0,329.63,261.63,329.63,440.0,329.63,261.63,329.63],[246.94,369.99,293.66,369.99,493.88,369.99,293.66,369.99],[261.63,392.0,329.63,392.0,523.25,392.0,329.63,392.0],[220.0,329.63,261.63,329.63,440.0,329.63,261.63,329.63]], pads: [[110.0,164.81,261.63],[123.47,185.0,293.66],[130.81,196.0,329.63],[110.0,164.81,261.63]] },
  'temple-bell': { bars: [[523.25,783.99,659.25,783.99,1046.5,783.99,659.25,783.99],[493.88,739.99,587.33,739.99,987.77,739.99,587.33,739.99],[440.0,659.25,554.37,659.25,880.0,659.25,554.37,659.25],[392.0,587.33,493.88,587.33,783.99,587.33,493.88,587.33]], pads: [[261.63,392.0,659.25],[246.94,369.99,587.33],[220.0,329.63,554.37],[196.0,293.66,493.88]] },
  'temple-cranes': { bars: [[392.0,587.33,493.88,587.33,783.99,587.33,493.88,587.33],[440.0,659.25,554.37,659.25,880.0,659.25,554.37,659.25],[349.23,523.25,440.0,523.25,698.46,523.25,440.0,523.25],[392.0,587.33,493.88,587.33,783.99,587.33,493.88,587.33]], pads: [[196.0,293.66,493.88],[220.0,329.63,554.37],[174.61,261.63,440.0],[196.0,293.66,493.88]] },
});

/**
 * Fully procedural ASMR foley engine. No audio files: paper crinkles are
 * filtered pink-noise envelopes and lantern chimes are additive sine bells.
 * The AudioContext is only created after the first user gesture.
 */
export class SynthAudioEngine {
  /**
   * @param {import('../core/EventBus.js').EventBus} bus
   * @param {{muted?: boolean, windowRef?: Window}} [options]
   */
  constructor(bus, options = {}) {
    this._bus = bus;
    this._win = options.windowRef || (typeof window !== 'undefined' ? window : null);
    this._ctx = null;
    this._master = null;
    this._comp = null;
    this._noise = null;
    this._musicGain = null;
    this._musicTimer = 0;
    this._musicNext = 0;
    this._musicStep = 0;
    this._musicPausedByVisibility = false;
    this._theme = null;
    this._activeBars = MUSIC_BARS;
    this._activePads = MUSIC_PADS;
    this._userMuted = options.muted === true;
    this._platformMuted = false;
    this._adMuted = false;
    this._disposed = false;

    this._unsubscribers = [
      bus.on(EVENTS.AUDIO_MUTE_CHANGED, (muted) => { this._userMuted = muted === true; this._syncMusicGain(); }),
      bus.on(EVENTS.PORTAL_SETTINGS_CHANGED, ({ muted } = {}) => { this._platformMuted = muted === true; this._syncMusicGain(); }),
      bus.on(EVENTS.THEME_CHANGED, (payload = {}) => {
        const id = payload?.theme ?? null;
        this._theme = id;
        const t = id && THEME_MUSIC[id];
        this._activeBars = t ? t.bars : MUSIC_BARS;
        this._activePads = t ? t.pads : MUSIC_PADS;
        this._musicStep = 0;
      }),
      // Audio is muted only once the ad actually starts playing (never on request).
      bus.on(EVENTS.AD_STARTED, () => { this._adMuted = true; this._syncMusicGain(); }),
      bus.on(EVENTS.AD_FINISHED, () => { this._adMuted = false; this._syncMusicGain(); }),
      bus.on(EVENTS.AD_FAILED, () => { this._adMuted = false; this._syncMusicGain(); }),
      bus.on(EVENTS.SHEET_FOLDED, () => this._playFold(true)),
      bus.on(EVENTS.SHEET_UNFOLDED, () => this._playFold(false)),
      bus.on(EVENTS.LANTERN_IGNITED, (payload) => this._playChime(payload?.index ?? 0)),
      bus.on(EVENTS.LEVEL_COMPLETED, () => this._playVictory()),
      bus.on(EVENTS.UI_CLICK, () => this._playClick()),
      bus.on(EVENTS.SHEET_FOLD_REJECTED, () => this._playThud()),
      bus.on(EVENTS.STORYBOOK_UNLOCKED, () => this._playSparkle()),
      bus.on(EVENTS.AD_REWARD_GRANTED, () => this._playReward()),
      bus.on(EVENTS.REWARD_DOUBLED, () => this._playCoinShimmer()),
      bus.on(EVENTS.HAZARD_TOUCHED, () => this._playHazard()),
    ];

    // Capture-phase gestures unlock audio even when a control stops propagation.
    this._unlock = () => { this._ensureContext(); };
    this._unlockEvents = ['pointerdown', 'touchstart', 'keydown', 'click'];
    if (this._win?.addEventListener) {
      for (const name of this._unlockEvents) {
        this._win.addEventListener(name, this._unlock, { capture: true, passive: true });
      }
    }

    // Background lullaby pauses in hidden tabs so it never piles up.
    this._onVisibility = () => {
      if (!this._win?.document) return;
      if (this._win.document.visibilityState === 'hidden') {
        this._musicPausedByVisibility = true;
        this._stopMusicTimer();
      } else if (this._musicPausedByVisibility) {
        this._musicPausedByVisibility = false;
        this._startMusic();
      }
    };
    this._win?.document?.addEventListener?.('visibilitychange', this._onVisibility);
  }

  get effectiveMuted() {
    return this._userMuted || this._platformMuted || this._adMuted;
  }

  _ensureContext() {
    if (this._disposed) return null;
    if (this._ctx) {
      if (this._ctx.state === 'suspended') this._ctx.resume().catch(() => {});
      return this._ctx;
    }
    const Ctor = this._win?.AudioContext || this._win?.webkitAudioContext;
    if (!Ctor) return null;
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = 0.55;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 3;
      comp.attack.value = 0.004;
      comp.release.value = 0.22;
      master.connect(comp);
      comp.connect(ctx.destination);
      this._ctx = ctx;
      this._master = master;
      this._comp = comp;
      this._noise = this._makePinkNoise(ctx, 2.4);
      this._musicGain = ctx.createGain();
      this._musicGain.gain.value = this.effectiveMuted ? 0 : 1;
      this._musicGain.connect(master);
      this._startMusic();
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return ctx;
    } catch (error) {
      console.warn('[SynthAudioEngine] Web Audio unavailable.', error);
      return null;
    }
  }

  _canPlay() {
    if (this.effectiveMuted) return null;
    if (!this._ctx) return null;
    if (this._ctx.state === 'suspended') this._ctx.resume().catch(() => {});
    return this._ctx;
  }

  // ── Background lullaby ──────────────────────────────────────────────────

  _syncMusicGain() {
    const ctx = this._ctx;
    const gain = this._musicGain;
    if (!ctx || !gain) return;
    try {
      const target = this.effectiveMuted ? 0 : 1;
      gain.gain.cancelScheduledValues(ctx.currentTime);
      gain.gain.setTargetAtTime(target, ctx.currentTime, 0.06);
    } catch { /* silent */ }
  }

  _stopMusicTimer() {
    if (this._musicTimer) {
      clearTimeout(this._musicTimer);
      this._musicTimer = 0;
    }
  }

  _startMusic() {
    if (this._disposed || !this._ctx || this._musicTimer) return;
    if (this._win?.document?.visibilityState === 'hidden') return;
    this._musicNext = this._ctx.currentTime + 0.12;
    this._pumpMusic();
  }

  _pumpMusic() {
    this._musicTimer = 0;
    const ctx = this._ctx;
    if (this._disposed || !ctx) return;
    try {
      if (this._musicNext < ctx.currentTime - 0.3) {
        // The tab was throttled/frozen; re-enter on the bar without a burst.
        this._musicNext = ctx.currentTime + 0.08;
      }
      while (this._musicNext < ctx.currentTime + MUSIC_LOOKAHEAD) {
        if (!this.effectiveMuted) this._playMusicStep(this._musicStep, this._musicNext);
        this._musicStep = (this._musicStep + 1) % MUSIC_STEPS;
        this._musicNext += MUSIC_STEP_SECONDS;
      }
    } catch { /* a failed music step must never affect gameplay */ }
    this._musicTimer = setTimeout(() => {
      this._musicTimer = 0;
      this._pumpMusic();
    }, 180);
  }

  _playMusicStep(step, when) {
    const ctx = this._ctx;
    const out = this._musicGain;
    if (!ctx || !out) return;
    const bar = Math.floor(step / 8);
    const pos = step % 8;
    const note = this._activeBars[bar][pos];

    // Music-box tine: warm sine fundamental + soft octave + tiny glass overtone.
    this._tine(ctx, out, note, when, 1.05, pos === 0 || pos === 4 ? 0.062 : 0.043, pos % 2 === 0 ? -0.22 : 0.22);
    if (pos === 4) this._tine(ctx, out, note * 2, when + 0.018, 0.6, 0.016, 0.3);

    // Pad swells once per bar and breathes underneath the tines.
    if (pos === 0) {
      const chord = this._activePads[bar];
      for (let i = 0; i < chord.length; i++) {
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.value = chord[i];
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, when);
        env.gain.linearRampToValueAtTime(0.03 - i * 0.005, when + 0.9);
        env.gain.setValueAtTime(0.03 - i * 0.005, when + 2.0);
        env.gain.linearRampToValueAtTime(0.0001, when + MUSIC_STEP_SECONDS * 8 + 0.25);
        osc.connect(env);
        env.connect(out);
        osc.start(when);
        osc.stop(when + MUSIC_STEP_SECONDS * 8 + 0.3);
      }
    }
  }

  _tine(ctx, out, freq, when, duration, volume, pan) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, when);
    env.gain.exponentialRampToValueAtTime(volume, when + 0.012);
    env.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    let tail = env;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      env.connect(panner);
      tail = panner;
    }
    tail.connect(out);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.value = freq;
    const overtone = ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.value = freq * 2.004;
    const overtoneGain = ctx.createGain();
    overtoneGain.gain.value = 0.16;
    fundamental.connect(env);
    overtone.connect(overtoneGain);
    overtoneGain.connect(env);
    fundamental.start(when);
    overtone.start(when);
    fundamental.stop(when + duration + 0.04);
    overtone.stop(when + duration + 0.04);
  }

  /** Paul Kellet's refined pink-noise filter, rendered once per session. */
  _makePinkNoise(ctx, seconds) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.969 * b2 + white * 0.153852;
      b3 = 0.8665 * b3 + white * 0.3104856;
      b4 = 0.55 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.016898;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  // ── Foley: paper crease / unfold ────────────────────────────────────────

  _playFold(folding) {
    const ctx = this._canPlay();
    if (!ctx || !this._noise) return;
    try {
      const t = ctx.currentTime;
      const rattle = 0.94 + Math.random() * 0.12;

      // Main sheet: band-passed noise whose centre sweeps as the fibres bend.
      const src = ctx.createBufferSource();
      src.buffer = this._noise;
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = 0.75;
      const gain = ctx.createGain();
      const startFreq = (folding ? 560 : 1750) * rattle;
      const peakFreq = (folding ? 2250 : 820) * rattle;
      const endFreq = (folding ? 900 : 430) * rattle;
      band.frequency.setValueAtTime(startFreq, t);
      band.frequency.exponentialRampToValueAtTime(peakFreq, t + 0.075);
      band.frequency.exponentialRampToValueAtTime(endFreq, t + 0.27);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(folding ? 0.46 : 0.4, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.09);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      src.connect(band); band.connect(gain); gain.connect(this._master);
      src.start(t, Math.random() * 1.2, 0.32);
      src.stop(t + 0.33);

      // Crisp top layer: tiny high-passed crinkles at the crease snap.
      const crinkle = ctx.createBufferSource();
      crinkle.buffer = this._noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 3200 * rattle;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.0001, t);
      cg.gain.exponentialRampToValueAtTime(0.085, t + 0.008);
      cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      crinkle.connect(hp); hp.connect(cg); cg.connect(this._master);
      crinkle.start(t + 0.012, Math.random(), 0.13);
      crinkle.stop(t + 0.15);
    } catch {
      // A failed synth voice must never affect gameplay.
    }
  }

  _playClick() {
    const ctx = this._canPlay();
    if (!ctx || !this._noise) return;
    try {
      const t = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = this._noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.value = 1900;
      hp.Q.value = 1.1;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.14, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
      src.connect(hp); hp.connect(g); g.connect(this._master);
      src.start(t, Math.random(), 0.06);
      src.stop(t + 0.07);
    } catch { /* silent */ }
  }

  _playThud() {
    const ctx = this._canPlay();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(150, t);
      osc.frequency.exponentialRampToValueAtTime(82, t + 0.13);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(g); g.connect(this._master);
      osc.start(t); osc.stop(t + 0.18);
    } catch { /* silent */ }
  }

  // ── Bells ───────────────────────────────────────────────────────────────

  _bell(freq, when, duration = 1.0, volume = 0.24, pan = 0) {
    const ctx = this._ctx;
    if (!ctx) return;
    try {
      const out = ctx.createGain();
      out.gain.value = 1;
      let tail = out;
      if (ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = Math.max(-1, Math.min(1, pan));
        out.connect(panner);
        tail = panner;
      }
      tail.connect(this._master);

      // Marimba/celesta hybrid: warm fundamental, soft octave, glassy fifth.
      const partials = [
        { ratio: 1, gain: 1.0, decay: 1.0, type: 'sine' },
        { ratio: 2.0, gain: 0.26, decay: 0.48, type: 'sine' },
        { ratio: 3.0, gain: 0.1, decay: 0.28, type: 'triangle' },
        { ratio: 4.02, gain: 0.055, decay: 0.16, type: 'sine' },
      ];
      for (const p of partials) {
        const osc = ctx.createOscillator();
        osc.type = p.type;
        osc.frequency.value = freq * p.ratio;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume * p.gain), when + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, when + duration * p.decay);
        osc.connect(g); g.connect(out);
        osc.start(when);
        osc.stop(when + duration * p.decay + 0.04);
      }
    } catch { /* silent */ }
  }

  _playChime(index) {
    const ctx = this._canPlay();
    if (!ctx) return;
    const note = PENTATONIC[((index % PENTATONIC.length) + PENTATONIC.length) % PENTATONIC.length];
    const when = ctx.currentTime + 0.01 + (index % 3) * 0.035;
    const pan = (index % 2 === 0 ? -0.25 : 0.25);
    this._bell(note, when, 1.15, 0.25, pan);
    this._bell(note * 1.5, when + 0.075, 0.65, 0.075, -pan);
  }

  _playVictory() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const t = ctx.currentTime + 0.03;
    const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    arp.forEach((freq, i) => {
      this._bell(freq, t + i * 0.095, 1.5, 0.23, (i - 2.5) * 0.14);
    });
    // Warm low pad underneath the sparkle.
    [130.81, 196.0, 261.63].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.075, t + 0.25 + i * 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 2.3);
      osc.connect(g); g.connect(this._master);
      osc.start(t); osc.stop(t + 2.35);
    });
  }

  _playSparkle() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const t = ctx.currentTime;
    [783.99, 1046.5, 1318.51, 1567.98].forEach((f, i) => this._bell(f, t + i * 0.06, 0.8, 0.17, i * 0.2 - 0.3));
  }

  _playReward() {
    const ctx = this._canPlay();
    if (!ctx) return;
    const t = ctx.currentTime + 0.02;
    [659.25, 880.0, 1046.5, 1318.51, 1760.0].forEach((f, i) => this._bell(f, t + i * 0.07, 1.0, 0.18, (i - 2) * 0.18));
  }

  _playCoinShimmer() {
    const ctx = this._canPlay();
    if (!ctx || !this._noise) return;
    try {
      const t = ctx.currentTime;
      [1046.5, 1318.51, 1567.98, 2093.0].forEach((f, i) => this._bell(f, t + i * 0.045, 0.65, 0.12, i * 0.16 - 0.25));
      const src = ctx.createBufferSource();
      src.buffer = this._noise;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 5200;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.045, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
      src.connect(hp); hp.connect(g); g.connect(this._master);
      src.start(t, Math.random(), 0.55);
      src.stop(t + 0.58);
    } catch { /* silent */ }
  }

  _playHazard() {
    const ctx = this._canPlay();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(185, t);
      osc.frequency.linearRampToValueAtTime(110, t + 0.26);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.13, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      osc.connect(g); g.connect(this._master);
      osc.start(t); osc.stop(t + 0.36);
    } catch { /* silent */ }
  }

  dispose() {
    this._disposed = true;
    this._stopMusicTimer();
    for (const off of this._unsubscribers) off();
    this._win?.document?.removeEventListener?.('visibilitychange', this._onVisibility);
    if (this._win?.removeEventListener) {
      for (const name of this._unlockEvents) {
        this._win.removeEventListener(name, this._unlock, { capture: true });
      }
    }
    try { this._ctx?.close(); } catch { /* already closed */ }
    this._ctx = null;
  }
}
