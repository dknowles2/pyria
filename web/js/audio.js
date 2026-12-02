// Lightweight Web Audio API 8-bit chiptune sound effects

const MUTE_KEY = 'pyria_audio_muted';

class RetroAudio {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem(MUTE_KEY) === 'true';
  }

  ensureContext() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  isMuted() {
    return this.muted;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(MUTE_KEY, String(this.muted));
    if (!this.muted) {
      this.playClick();
    }
    return this.muted;
  }

  playTone(freq, duration = 0.08, type = 'square', volume = 0.07, delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playClick() {
    this.playTone(660, 0.045, 'square', 0.045, 0);
  }

  playStep() {
    this.playTone(170, 0.035, 'triangle', 0.035, 0);
  }

  playBump() {
    this.playTone(110, 0.07, 'sawtooth', 0.04, 0);
  }

  playCodeRun() {
    this.playTone(440, 0.05, 'square', 0.05, 0);
    this.playTone(587.33, 0.06, 'square', 0.05, 0.055);
  }

  playChest() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this.playTone(f, 0.1, 'square', 0.06, i * 0.07);
    });
  }

  playForge() {
    this.playTone(330, 0.07, 'sawtooth', 0.06, 0);
    this.playTone(523.25, 0.08, 'square', 0.06, 0.08);
    this.playTone(783.99, 0.14, 'triangle', 0.07, 0.16);
  }

  playSuccess() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((f, i) => {
      this.playTone(f, i === notes.length - 1 ? 0.24 : 0.09, 'square', 0.065, i * 0.08);
    });
  }

  playDragonRescue() {
    const melody = [
      [392.0, 0.1],
      [523.25, 0.1],
      [659.25, 0.1],
      [783.99, 0.14],
      [659.25, 0.09],
      [1046.5, 0.34],
    ];
    let t = 0;
    for (const [f, d] of melody) {
      this.playTone(f, d, 'square', 0.07, t);
      this.playTone(f / 2, d, 'triangle', 0.05, t);
      t += d + 0.02;
    }
  }

  playPortal() {
    const notes = [330, 440, 554.37, 659.25, 880];
    notes.forEach((f, i) => {
      this.playTone(f, 0.11, 'triangle', 0.06, i * 0.06);
    });
  }

  playError() {
    this.playTone(260, 0.1, 'triangle', 0.06, 0);
    this.playTone(196, 0.16, 'triangle', 0.06, 0.1);
  }

  playBossIntro() {
    const notes = [
      [392.0, 0.12],
      [369.99, 0.12],
      [329.63, 0.14],
      [246.94, 0.28],
    ];
    let t = 0;
    for (const [f, d] of notes) {
      this.playTone(f, d, 'sawtooth', 0.065, t);
      this.playTone(f / 2, d, 'square', 0.045, t);
      t += d + 0.02;
    }
  }

  playVaultShatter() {
    const burst = [1046.5, 1318.5, 880, 1567.98, 1760, 2093];
    burst.forEach((f, i) => {
      this.playTone(f, 0.07, 'square', 0.055, i * 0.035);
    });
    this.playTone(523.25, 0.25, 'triangle', 0.07, 0.24);
    this.playTone(783.99, 0.3, 'triangle', 0.07, 0.32);
  }

  playSecretFound() {
    // Classic Zelda-style sparkling ascending discovery arpeggio
    const notes = [783.99, 739.99, 622.25, 440.0, 415.3, 659.25, 830.61, 1046.5];
    notes.forEach((f, i) => {
      const dur = i === notes.length - 1 ? 0.26 : 0.085;
      this.playTone(f, dur, 'square', 0.06, i * 0.08);
      this.playTone(f * 0.5, dur, 'triangle', 0.04, i * 0.08);
    });
  }

  playSwitchChime() {
    // Lush warm Switch-era major-9th harmonic shimmer
    const chord = [261.63, 329.63, 392.0, 493.88, 587.33, 783.99];
    chord.forEach((f, i) => {
      this.playTone(f, 0.42, 'triangle', 0.045, i * 0.055);
      this.playTone(f * 2, 0.28, 'sine', 0.022, i * 0.055 + 0.02);
    });
  }

  playGlitchDowngrade() {
    // 6-stage descending bit-crush power-down synced to Switch 3D -> 128 -> 64 -> 32 -> 16 -> 8-Bit!
    const hits = [
      [880, 0.0, 'sawtooth'],
      [659.25, 0.65, 'sawtooth'],
      [493.88, 1.20, 'sawtooth'],
      [370.0, 1.75, 'square'],
      [261.63, 2.30, 'square'],
      [130.81, 2.85, 'square'],
    ];
    for (const [f, delay, type] of hits) {
      this.playTone(f, 0.22, type, 0.065, delay);
      this.playTone(f * 0.503, 0.24, 'square', 0.045, delay + 0.04);
    }
  }

  playBitRestoreCharge() {
    // Rising luminous bit-pillar resonance chime (Eb Major pentatonic)
    const notes = [311.13, 392.0, 466.16, 622.25, 783.99];
    notes.forEach((f, i) => {
      const delay = i * 0.075;
      this.playTone(f, 0.28, 'triangle', 0.055, delay);
      this.playTone(f * 2, 0.2, 'sine', 0.025, delay + 0.02);
    });
  }

  playEraLaserSweep(durationSec = 2.15) {
    // Rising harmonic energy beam + airy filtered whoosh synced to the golden era-wipe laser
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const dur = Math.max(0.6, Number(durationSec) || 2.15);

    // 1. Sweeping harmonic beam (dual detuned triangle/sawtooth through rising lowpass)
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.setValueAtTime(3.2, now);
    filter.frequency.setValueAtTime(360, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + dur * 0.92);

    const beamGain = ctx.createGain();
    beamGain.gain.setValueAtTime(0.0001, now);
    beamGain.gain.linearRampToValueAtTime(0.055, now + 0.14);
    beamGain.gain.setValueAtTime(0.055, now + dur * 0.8);
    beamGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    filter.connect(beamGain);
    beamGain.connect(ctx.destination);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(155.56, now); // Eb3
    osc1.frequency.exponentialRampToValueAtTime(622.25, now + dur * 0.95); // Eb5
    osc1.connect(filter);
    osc1.start(now);
    osc1.stop(now + dur + 0.04);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.detune.setValueAtTime(7, now);
    osc2.frequency.setValueAtTime(233.08, now); // Bb3 (fifth above)
    osc2.frequency.exponentialRampToValueAtTime(932.33, now + dur * 0.95); // Bb5
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.32, now);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);
    osc2.start(now);
    osc2.stop(now + dur + 0.04);

    // 2. Soft filtered shimmer noise whoosh
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.setValueAtTime(2.2, now);
    band.frequency.setValueAtTime(700, now);
    band.frequency.exponentialRampToValueAtTime(4800, now + dur * 0.92);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.032, now + 0.2);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(band);
    band.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playEraCharacterPop(stage = 1) {
    // Crisp crystalline sparkle burst as the evolution laser transforms a character
    const notes = stage >= 2
      ? [783.99, 932.33, 1244.51] // G5, Bb5, Eb6
      : [622.25, 783.99, 932.33]; // Eb5, G5, Bb5
    notes.forEach((f, i) => {
      this.playTone(f, 0.14, 'triangle', 0.055, i * 0.04);
      this.playTone(f * 2, 0.1, 'sine', 0.026, i * 0.04 + 0.015);
    });
  }

  playEraUpgradeComplete(toEra = '16bit') {
    // Glorious era-scaled resolution chord when the wipe finishes
    const chordByEra = {
      '16bit': [311.13, 392.0, 466.16, 622.25],
      '32bit': [311.13, 392.0, 466.16, 587.33, 783.99],
      '64bit': [155.56, 311.13, 392.0, 466.16, 587.33, 698.46, 932.33],
    };
    const chord = chordByEra[toEra] || chordByEra['16bit'];
    chord.forEach((f, i) => {
      const delay = i * 0.045;
      this.playTone(f, 0.52, 'triangle', 0.048, delay);
      this.playTone(f * 2, 0.34, 'sine', 0.02, delay + 0.025);
    });
  }

  playNullGlitch() {
    // Crackling digital interference + menacing low tritone stab for Lord Null
    const bursts = [
      [520, 0.035, 'square', 0.045, 0.0],
      [185, 0.04, 'sawtooth', 0.05, 0.045],
      [690, 0.03, 'square', 0.04, 0.09],
      [220, 0.14, 'sawtooth', 0.055, 0.13],
      [155.56, 0.24, 'sawtooth', 0.06, 0.22],
      [110.0, 0.28, 'triangle', 0.055, 0.22],
    ];
    for (const [f, dur, type, vol, delay] of bursts) {
      this.playTone(f, dur, type, vol, delay);
    }
  }

  playPipCelebrate() {
    // Joyful sparkling cheer arpeggio for Pip's celebration beat
    const notes = [622.25, 783.99, 932.33, 1046.5, 1244.51];
    notes.forEach((f, i) => {
      const isLast = i === notes.length - 1;
      this.playTone(f, isLast ? 0.28 : 0.09, 'triangle', 0.06, i * 0.065);
      this.playTone(f * 2, isLast ? 0.22 : 0.06, 'sine', 0.024, i * 0.065 + 0.015);
    });
  }
}

export const audio = new RetroAudio();
