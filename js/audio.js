/**
 * LumaMap — Live Audio Engine, BPM/Beat Detector, Rave Synth Demo & Visual Recommender
 * Supports:
 * 1. MacBook Microphone / DJ Line-In / BlackHole virtual audio
 * 2. Local MP3/WAV Audio File Playback
 * 3. Built-in Zero-Dependency Rave Beat Synthesizer (4 genres) for instant testing
 */

export const DEMO_TRACKS = {
  techno: {
    name: 'Warehouse Acid Techno',
    bpm: 138,
    pattern: 'techno',
    description: 'Driving 4x4 kick, acid 303 bassline, crisp hats'
  },
  dnb: {
    name: 'Liquid / Neuro DnB',
    bpm: 172,
    pattern: 'dnb',
    description: 'High-tempo breakbeat, heavy sub hits, fast energy'
  },
  house: {
    name: 'Melodic Deep House',
    bpm: 124,
    pattern: 'house',
    description: 'Warm rolling bass, lush chords, steady groove'
  },
  dubstep: {
    name: 'Halftime Bass / Dubstep',
    bpm: 146,
    pattern: 'dubstep',
    description: 'Huge halftime drops, heavy sub wobbles, snare cracks'
  }
};

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.analyser = null;
    this.freqData = null;
    this.timeData = null;

    this.mode = 'idle'; // 'idle' | 'synth' | 'mic' | 'file'
    this.synthGenre = 'techno';
    this.synthTimer = null;
    this.synthStep = 0;
    this.synthGain = null;
    this.synthMuted = false;

    this.micStream = null;
    this.micSource = null;
    this.fileElement = null;
    this.fileSource = null;

    // Live analysis metrics
    this.bass = 0;
    this.mid = 0;
    this.high = 0;
    this.energy = 0;
    this.beatPulse = 0;
    this.dropFlash = 0;
    this.bpm = 132;
    this.beatCount = 0;

    // Beat / BPM tracker
    this.bassHistory = new Float32Array(45);
    this.histPtr = 0;
    this.lastBeatTime = 0;
    this.beatIntervals = [];
    this.energySmoothed = 0;
    this.bassSmoothed = 0;
    this.highSmoothed = 0;

    // Recommendation engine state
    this.recommendation = {
      visualId: 'neon_edges',
      paletteId: 'cyber_ice',
      vibe: 'Ready — Start Audio or Demo Beat',
      reason: 'Waiting for live music signal'
    };
    this.lastRecUpdate = 0;
  }

  _ensureContext() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.72;
      this.freqData = new Uint8Array(this.analyser.frequencyBinCount);
      this.timeData = new Uint8Array(this.analyser.frequencyBinCount);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  stopAll() {
    if (this.synthTimer) {
      clearInterval(this.synthTimer);
      this.synthTimer = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach(t => t.stop());
      this.micStream = null;
    }
    if (this.micSource) {
      try { this.micSource.disconnect(); } catch {}
      this.micSource = null;
    }
    if (this.fileElement) {
      this.fileElement.pause();
    }
    this.mode = 'idle';
  }

  async startMic(deviceId = null) {
    this.stopAll();
    this._ensureContext();
    const constraints = {
      audio: deviceId
        ? { deviceId: { exact: deviceId }, echoCancellation: false, noiseSuppression: false, autoGainControl: false }
        : { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    };
    this.micStream = await navigator.mediaDevices.getUserMedia(constraints);
    this.micSource = this.ctx.createMediaStreamSource(this.micStream);
    this.micSource.connect(this.analyser);
    this.mode = 'mic';
  }

  startFile(file) {
    this.stopAll();
    this._ensureContext();
    if (!this.fileElement) {
      this.fileElement = new Audio();
      this.fileElement.crossOrigin = 'anonymous';
      this.fileElement.loop = true;
      this.fileSource = this.ctx.createMediaElementSource(this.fileElement);
      this.fileSource.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    this.fileElement.src = URL.createObjectURL(file);
    this.fileElement.play();
    this.mode = 'file';
  }

  startSynth(genre = 'techno') {
    this.stopAll();
    this._ensureContext();
    this.synthGenre = genre;
    const track = DEMO_TRACKS[genre] || DEMO_TRACKS.techno;
    this.bpm = track.bpm;
    this.synthStep = 0;

    if (!this.synthGain) {
      this.synthGain = this.ctx.createGain();
      this.synthGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
    }
    this.synthGain.gain.value = this.synthMuted ? 0.0001 : 0.45;

    const stepMs = (60000 / track.bpm) / 4; // 16th notes
    this.mode = 'synth';
    this._triggerSynthStep();
    this.synthTimer = setInterval(() => this._triggerSynthStep(), stepMs);
  }

  setSynthMuted(muted) {
    this.synthMuted = muted;
    if (this.synthGain && this.ctx) {
      // Keep analyser active by routing through a silent gain only to speakers if needed,
      // here we keep very low speaker output or toggle destination cleanly
      this.synthGain.gain.setTargetAtTime(muted ? 0.001 : 0.45, this.ctx.currentTime, 0.02);
    }
  }

  _triggerSynthStep() {
    if (!this.ctx || !this.synthGain) return;
    const now = this.ctx.currentTime;
    const step = this.synthStep % 16;
    const bar = Math.floor(this.synthStep / 16) % 8;
    const g = this.synthGenre;

    // Kick patterns
    const kickSteps =
      g === 'techno' ? [0, 4, 8, 12] :
      g === 'house' ? [0, 4, 8, 12] :
      g === 'dnb' ? [0, 10] :
      [0, 6]; // dubstep

    if (kickSteps.includes(step)) {
      this._playKick(now, g === 'dubstep' ? 1.15 : 0.95);
    }

    // Snare / Clap
    const snareSteps =
      g === 'dnb' ? [4, 12] :
      g === 'dubstep' ? [8] :
      [4, 12];
    if (snareSteps.includes(step)) {
      this._playSnare(now, g === 'dubstep' ? 0.75 : 0.42);
    }

    // Hi-hats
    if (g === 'techno' && (step % 2 === 0 || step === 15)) {
      this._playHat(now, step % 4 === 2 ? 0.24 : 0.11);
    } else if (g === 'dnb' && step % 2 === 0) {
      this._playHat(now, 0.18);
    } else if (g === 'house' && step % 4 === 2) {
      this._playHat(now, 0.16);
    }

    // Bass / Acid / Lead synth
    if (g === 'techno') {
      const notes = [55, 55, 65.4, 55, 73.4, 55, 82.4, 65.4];
      if (step % 2 === 0) {
        this._playAcid(now, notes[(step / 2 + bar) % notes.length], 0.11, 900 + (bar % 4) * 550);
      }
    } else if (g === 'house') {
      if (step === 0 || step === 6 || step === 10) {
        const chords = [110, 130.8, 146.8, 164.8];
        this._playPad(now, chords[bar % chords.length], 0.32);
      }
    } else if (g === 'dnb') {
      if (step === 0 || step === 10) {
        this._playAcid(now, step === 0 ? 48.99 : 55, 0.22, 650);
      }
    } else if (g === 'dubstep') {
      if (step === 0 || step === 4 || step === 12) {
        this._playAcid(now, bar % 2 === 0 ? 41.2 : 46.25, 0.28, 1400);
      }
    }

    this.synthStep++;
  }

  _playKick(t, gainAmt = 0.9) {
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.11);
    g.gain.setValueAtTime(gainAmt, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    osc.connect(g);
    g.connect(this.synthGain);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  _playSnare(t, gainAmt = 0.45) {
    const bufferSize = this.ctx.sampleRate * 0.14;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1800, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.synthGain);
    noise.start(t);
  }

  _playHat(t, gainAmt = 0.14) {
    const bufferSize = this.ctx.sampleRate * 0.045;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(7000, t);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainAmt, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    noise.connect(filter);
    filter.connect(g);
    g.connect(this.synthGain);
    noise.start(t);
  }

  _playAcid(t, freq, dur, cutoff) {
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(freq, t);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 8;
    filter.frequency.setValueAtTime(cutoff, t);
    filter.frequency.exponentialRampToValueAtTime(180, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.synthGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  _playPad(t, freq, dur) {
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(this.synthGain);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  /**
   * Call once per animation frame to update FFT bands, beat detection, BPM, and visual recommendation.
   */
  update(nowMs) {
    if (!this.analyser || this.mode === 'idle') {
      // Gentle idle breathing so visuals stay subtly alive even before audio starts
      const t = nowMs * 0.001;
      this.bass = 0.12 + Math.sin(t * 2.2) * 0.05;
      this.mid = 0.14 + Math.cos(t * 1.7) * 0.05;
      this.high = 0.08 + Math.sin(t * 3.1) * 0.04;
      this.energy = 0.12;
      this.beatPulse *= 0.9;
      this.dropFlash *= 0.9;
      return this.getSnapshot();
    }

    this.analyser.getByteFrequencyData(this.freqData);

    // Band averages (44.1kHz / 1024 -> ~43Hz per bin)
    // Bass: bins 1..6 (~43Hz - 260Hz)
    // Mid:  bins 7..46 (~300Hz - 2kHz)
    // High: bins 47..180 (~2kHz - 7.7kHz)
    let bSum = 0, mSum = 0, hSum = 0;
    for (let i = 1; i <= 6; i++) bSum += this.freqData[i];
    for (let i = 7; i <= 46; i++) mSum += this.freqData[i];
    for (let i = 47; i <= 180; i++) hSum += this.freqData[i];

    this.bass = Math.min(1, (bSum / (6 * 255)) * 1.15);
    this.mid = Math.min(1, (mSum / (40 * 255)) * 1.35);
    this.high = Math.min(1, (hSum / (134 * 255)) * 1.8);
    this.energy = this.bass * 0.5 + this.mid * 0.32 + this.high * 0.18;

    // Track rolling bass average for adaptive beat onset detection
    let avgBass = 0;
    for (let i = 0; i < this.bassHistory.length; i++) avgBass += this.bassHistory[i];
    avgBass /= this.bassHistory.length;

    this.bassHistory[this.histPtr] = this.bass;
    this.histPtr = (this.histPtr + 1) % this.bassHistory.length;

    const sinceBeat = nowMs - this.lastBeatTime;
    const isBeat = this.bass > Math.max(0.24, avgBass * 1.32) && sinceBeat > 240;

    if (isBeat) {
      this.beatPulse = 1.0;
      this.beatCount++;
      if (this.bass > 0.72 && this.bass > avgBass * 1.55) {
        this.dropFlash = 1.0;
      }
      if (this.lastBeatTime > 0 && sinceBeat < 1100 && this.mode !== 'synth') {
        this.beatIntervals.push(sinceBeat);
        if (this.beatIntervals.length > 10) this.beatIntervals.shift();
        const meanMs = this.beatIntervals.reduce((a, b) => a + b, 0) / this.beatIntervals.length;
        const estBpm = Math.round(60000 / meanMs);
        if (estBpm >= 80 && estBpm <= 190) {
          this.bpm = Math.round(this.bpm * 0.7 + estBpm * 0.3);
        }
      }
      this.lastBeatTime = nowMs;
    } else {
      this.beatPulse *= 0.86;
      this.dropFlash *= 0.88;
    }

    // Smooth long-term features for stable visual recommendations (don't flicker)
    this.energySmoothed = this.energySmoothed * 0.96 + this.energy * 0.04;
    this.bassSmoothed = this.bassSmoothed * 0.96 + this.bass * 0.04;
    this.highSmoothed = this.highSmoothed * 0.96 + this.high * 0.04;

    if (nowMs - this.lastRecUpdate > 1500) {
      this.lastRecUpdate = nowMs;
      this._computeRecommendation();
    }

    return this.getSnapshot();
  }

  _computeRecommendation() {
    const bpm = this.bpm;
    const bass = this.bassSmoothed;
    const high = this.highSmoothed;
    const energy = this.energySmoothed;

    if (energy < 0.09) {
      this.recommendation = {
        visualId: 'liquid_aurora',
        paletteId: 'cyber_ice',
        vibe: 'Ambient / Breakdown',
        reason: 'Low energy detected — flowing edge glow keeps space breathing'
      };
    } else if (bpm >= 158) {
      this.recommendation = {
        visualId: 'strobe_matrix',
        paletteId: 'acid_lime',
        vibe: `High-Tempo DnB (${bpm} BPM)`,
        reason: 'Fast breakbeat tempo pairs best with crisp architectural strobes'
      };
    } else if (bass > 0.48 && bpm >= 134 && bpm <= 156) {
      this.recommendation = {
        visualId: 'bass_panels',
        paletteId: 'thermal_red',
        vibe: `Peak-Time Bass / Techno (${bpm} BPM)`,
        reason: 'Heavy sub-bass punch drives per-surface zone shockwaves'
      };
    } else if (high > 0.28 && bpm >= 128) {
      this.recommendation = {
        visualId: 'laser_sheets',
        paletteId: 'uv_cyan',
        vibe: `Crisp Driving Set (${bpm} BPM)`,
        reason: 'Bright hi-hat/synth transients match razor-sharp beam sweeps'
      };
    } else if (bpm >= 118 && bpm < 130) {
      this.recommendation = {
        visualId: 'hyper_tunnel',
        paletteId: 'solar_amber',
        vibe: `Deep / Melodic Groove (${bpm} BPM)`,
        reason: 'Steady groove suits hypnotic depth tunnel & warm edge lines'
      };
    } else {
      this.recommendation = {
        visualId: 'neon_edges',
        paletteId: 'cyber_ice',
        vibe: `Active Floor (${bpm} BPM)`,
        reason: 'Clean geometry-hugging neon tracers lock tightly to the room'
      };
    }
  }

  getSnapshot() {
    return {
      mode: this.mode,
      bass: this.bass,
      mid: this.mid,
      high: this.high,
      energy: this.energy,
      beatPulse: this.beatPulse,
      dropFlash: this.dropFlash,
      bpm: this.bpm,
      beatCount: this.beatCount,
      freqData: this.freqData,
      recommendation: this.recommendation
    };
  }
}
