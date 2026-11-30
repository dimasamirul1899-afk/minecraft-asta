// All sound is synthesised with WebAudio: no audio files, nothing borrowed.
// The context is created on the first click, as browsers require.

export class Sound {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noise = null;
    this.muted = false;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    // A browser can refuse a context (privacy settings, no audio device). Sound
    // is decoration: if it fails, the game plays on silently.
    try {
      this.ctx = new Ctor();
    } catch {
      return null;
    }
    this.master = this.ctx.createGain();
    // A player who muted before the context existed must stay muted.
    this.master.gain.value = this.muted ? 0 : 0.5;
    this.master.connect(this.ctx.destination);

    const len = Math.floor(this.ctx.sampleRate * 0.6);
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.noise = buffer;
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.5;
  }

  toggleMute() {
    this.setMuted(!this.muted);
    return this.muted;
  }

  noiseBurst(when, dur, freq, q, gain, type = 'bandpass') {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(filter).connect(g).connect(this.master);
    src.start(when);
    src.stop(when + dur + 0.02);
    return filter;
  }

  tone(when, dur, freq, gain, type = 'sine', slideTo = null) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, when);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(g).connect(this.master);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  mine(blockId) {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    const base = 300 + blockId * 62;
    this.noiseBurst(t, 0.14, base, 1.4, 0.35);
    this.tone(t, 0.10, 120 - blockId * 4, 0.16, 'triangle', 60);
  }

  place(blockId) {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 0.09, 300 + blockId * 44, 0.20, 'square', 240 + blockId * 30);
    this.noiseBurst(t + 0.01, 0.07, 900, 2.0, 0.10);
  }

  shard() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 0.34, 1046, 0.17, 'sine', 1046);
    this.tone(t + 0.07, 0.40, 1568, 0.14, 'sine', 1568);
    this.tone(t + 0.14, 0.5, 2093, 0.09, 'sine');
  }

  flip() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    const swoosh = this.noiseBurst(t, 0.55, 260, 0.7, 0.30, 'lowpass');
    swoosh.frequency.setValueAtTime(220, t);
    swoosh.frequency.exponentialRampToValueAtTime(2400, t + 0.20);
    swoosh.frequency.exponentialRampToValueAtTime(180, t + 0.55);
    this.tone(t, 0.5, 210, 0.16, 'sine', 84);
    this.tone(t + 0.16, 0.3, 640, 0.07, 'triangle', 1500);
  }

  shatter() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.noiseBurst(t, 0.3, 1400, 0.6, 0.22);
    this.tone(t, 0.42, 300, 0.20, 'sawtooth', 70);
  }

  hurt() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 0.55, 320, 0.24, 'sawtooth', 62);
    this.noiseBurst(t, 0.32, 500, 0.9, 0.20, 'lowpass');
  }

  hurtVoid() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 1.1, 460, 0.18, 'sine', 46);
    this.noiseBurst(t, 0.9, 320, 0.5, 0.16, 'lowpass');
  }

  victory() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this.tone(t + i * 0.12, 0.7, f, 0.16, 'triangle');
      this.tone(t + i * 0.12, 0.9, f * 2, 0.06, 'sine');
    });
  }

  defeat() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [392, 329.6, 261.6, 196];
    notes.forEach((f, i) => {
      this.tone(t + i * 0.19, 0.8, f, 0.16, 'triangle');
    });
    this.noiseBurst(t, 1.2, 220, 0.5, 0.12, 'lowpass');
  }

  denied() {
    if (!this.ensure() || this.muted) return;
    const t = this.ctx.currentTime;
    this.tone(t, 0.12, 180, 0.14, 'square', 130);
  }
}
