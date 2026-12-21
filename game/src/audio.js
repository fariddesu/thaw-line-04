// audio.js — Offline procedural WebAudio synthesizer for tactile clicks, fuse clunks, frost crackle, and compressor hum

class BayAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.humOsc = null;
    this.humGain = null;
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtor) return null;
      this.ctx = new AudioCtor();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.humGain && this.ctx) {
      this.humGain.gain.setTargetAtTime(this.muted ? 0 : 0.025, this.ctx.currentTime, 0.05);
    }
  }

  updateCompressorHum(heaterFuses) {
    if (this.muted || !this.ctx) return;
    if (!this.humOsc) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.value = 54;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 140;
      gain.gain.value = 0.022;
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      this.humOsc = osc;
      this.humGain = gain;
    }
    const targetFreq = heaterFuses === 0 ? 42 : heaterFuses === 1 ? 52 : 64;
    this.humOsc.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.12);
  }

  playTone(freq, durationSec, type = 'triangle', volume = 0.12, endFreq = null) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.01);
  }

  playClick() {
    this.playTone(420, 0.055, 'triangle', 0.08, 220);
  }

  playFuseClunk() {
    this.playTone(150, 0.11, 'square', 0.14, 62);
    this.playTone(680, 0.04, 'triangle', 0.06, 320);
  }

  playPickup() {
    this.playTone(540, 0.08, 'triangle', 0.11, 720);
    setTimeout(() => this.playTone(810, 0.11, 'sine', 0.1, 960), 65);
  }

  playValveClick(aligned) {
    this.playTone(aligned ? 340 : 210, 0.08, 'sawtooth', 0.09, aligned ? 520 : 120);
  }

  playKeypadBeep() {
    this.playTone(880, 0.06, 'square', 0.08, 860);
  }

  playDenied() {
    this.playTone(175, 0.16, 'sawtooth', 0.13, 110);
    setTimeout(() => this.playTone(135, 0.18, 'sawtooth', 0.12, 95), 110);
  }

  playFrostReveal() {
    this.playTone(920, 0.16, 'sine', 0.09, 1340);
    setTimeout(() => this.playTone(1240, 0.22, 'triangle', 0.08, 1680), 90);
  }

  playUnlock() {
    this.playTone(320, 0.1, 'square', 0.11, 440);
    setTimeout(() => this.playTone(520, 0.14, 'triangle', 0.12, 740), 90);
    setTimeout(() => this.playTone(780, 0.18, 'sine', 0.11, 920), 180);
  }

  playVictory() {
    const notes = [440, 554, 659, 880];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, 0.22, 'triangle', 0.12, n * 1.03), idx * 110);
    });
  }

  trigger(soundName, heaterFuses = 2) {
    if (!soundName) return;
    this.updateCompressorHum(heaterFuses);
    switch (soundName) {
      case 'click': this.playClick(); break;
      case 'fuse': this.playFuseClunk(); break;
      case 'pickup': this.playPickup(); break;
      case 'valve': this.playValveClick(false); break;
      case 'valve_aligned': this.playValveClick(true); break;
      case 'beep': this.playKeypadBeep(); break;
      case 'denied': this.playDenied(); break;
      case 'frost': this.playFrostReveal(); break;
      case 'unlock': this.playUnlock(); break;
      case 'victory': this.playVictory(); break;
      default: break;
    }
  }
}

export const bayAudio = new BayAudioEngine();
