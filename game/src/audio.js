// Procedural Web Audio: engine hum pitched by speed, countdown beeps,
// item chimes, boost whoosh and a little finish fanfare. No audio files,
// everything is oscillators and filtered noise, created on first input
// so the browser autoplay policy is satisfied.

export class KartAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);

    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 420;
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(this.engineFilter).connect(this.engineGain).connect(this.master);
    this.engineOsc.start();
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  setEngine(speedFraction, boosting) {
    if (!this.ctx || !this.engineOsc) return;
    const t = this.ctx.currentTime;
    const freq = 55 + speedFraction * 165 + (boosting ? 38 : 0);
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineFilter.frequency.setTargetAtTime(340 + speedFraction * 900, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.028 + speedFraction * 0.05, t, 0.09);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(this.master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  countdown(final) {
    this.tone(final ? 880 : 440, final ? 0.5 : 0.22, 'square', 0.12);
  }

  pickup() {
    this.tone(660, 0.12, 'triangle', 0.18);
    this.tone(990, 0.16, 'triangle', 0.18, null, 0.09);
  }

  boost() {
    this.tone(240, 0.42, 'sawtooth', 0.1, 720);
  }

  shellFire() {
    this.tone(900, 0.3, 'sine', 0.14, 320);
  }

  spin() {
    this.tone(620, 0.55, 'triangle', 0.16, 140);
  }

  shield() {
    this.tone(523, 0.2, 'sine', 0.14);
    this.tone(784, 0.28, 'sine', 0.14, null, 0.1);
  }

  lap() {
    this.tone(784, 0.16, 'triangle', 0.16);
    this.tone(1046, 0.24, 'triangle', 0.16, null, 0.13);
  }

  fanfare() {
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.18, null, i * 0.16));
  }
}
