/**
 * Fast, responsive Web Audio microphone intensity analyzer and Mario-style synth SFX.
 */

export class MicController {
  constructor() {
    this.audioCtx = null;
    this.analyser = null;
    this.source = null;
    this.silentGain = null;
    this.stream = null;
    this.timeData = null;
    this.byteData = null;

    this.isReady = false;
    this.sensitivity = 2.0;
    this.noiseFloor = 0.007;
    this.activationThreshold = 0.09;

    this.smoothedIntensity = 0;
    this.peakIntensity = 0;
    this._calibratingFrames = 0;
    this._calibrationSamples = [];
    this._ambientWindow = [];
  }

  /**
   * Requests microphone permission and immediately activates the analyser graph.
   */
  async enable() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error(
        'Microphone access requires a modern browser over HTTPS (or localhost).'
      );
    }

    const hasLiveTrack =
      this.stream &&
      this.stream.getAudioTracks().some((t) => t.readyState === 'live');

    if (this.isReady && this.audioCtx && hasLiveTrack) {
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => { });
      }
      return;
    }

    this.dispose();

    // Create/resume interactive low-latency AudioContext synchronously inside user click
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx({ latencyHint: 'interactive' });
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => { });
    }

    let stream;
    try {
      // Enable echoCancellation so laptop speaker SFX doesn't loop back into mic,
      // while disabling autoGainControl so loud vs quiet voice intensity stays accurate.
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });
    } catch (err) {
      if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        audioCtx.close().catch(() => { });
        throw err;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      } catch (fallbackErr) {
        audioCtx.close().catch(() => { });
        throw fallbackErr;
      }
    }

    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => { });
    }

    const analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256; // ~5ms window for ultra-fast reaction
    analyser.smoothingTimeConstant = 0; // Zero internal analyser lag

    const source = audioCtx.createMediaStreamSource(stream);
    // Keep audio graph actively pulled in Chromium via zero-gain sink
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0;

    source.connect(analyser);
    analyser.connect(silentGain);
    silentGain.connect(audioCtx.destination);

    this.stream = stream;
    this.audioCtx = audioCtx;
    this.analyser = analyser;
    this.source = source;
    this.silentGain = silentGain;
    this.timeData = new Float32Array(analyser.fftSize);
    this.byteData = new Uint8Array(analyser.fftSize);
    this._ambientWindow = [];
    this.isReady = true;
  }

  /**
   * Manual calibration when user clicks the mic calibration button.
   */
  startCalibration() {
    this._calibratingFrames = 20;
    this._calibrationSamples = [];
  }

  get isCalibrating() {
    return this._calibratingFrames > 0;
  }

  setSensitivity(value) {
    this.sensitivity = Math.max(0.4, Math.min(5.0, Number(value) || 2.0));
  }

  _readEnergy() {
    if (typeof this.analyser.getFloatTimeDomainData === 'function') {
      this.analyser.getFloatTimeDomainData(this.timeData);
      let sumSquares = 0;
      let peak = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const s = this.timeData[i];
        const abs = s < 0 ? -s : s;
        if (abs > peak) peak = abs;
        sumSquares += s * s;
      }
      const rms = Math.sqrt(sumSquares / this.timeData.length);
      // Blend instantaneous peak with RMS so sharp claps/consonants trigger with zero delay
      return Math.max(rms, peak * 0.45);
    }

    this.analyser.getByteTimeDomainData(this.byteData);
    let sumSquares = 0;
    let peak = 0;
    for (let i = 0; i < this.byteData.length; i++) {
      const s = (this.byteData[i] - 128) / 128;
      const abs = s < 0 ? -s : s;
      if (abs > peak) peak = abs;
      sumSquares += s * s;
    }
    const rms = Math.sqrt(sumSquares / this.byteData.length);
    return Math.max(rms, peak * 0.45);
  }

  /**
   * Computes normalized microphone loudness in [0, 1].
   */
  sample() {
    if (!this.isReady || !this.analyser) {
      this.smoothedIntensity = 0;
      return 0;
    }

    if (this.audioCtx && this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => { });
    }

    const energy = this._readEnergy();

    if (this._calibratingFrames > 0) {
      this._calibrationSamples.push(energy);
      this._calibratingFrames -= 1;
      if (this._calibratingFrames === 0) {
        const sorted = [...this._calibrationSamples].sort((a, b) => a - b);
        const idx = Math.floor(sorted.length * 0.4);
        const measured = sorted[idx] ?? 0.007;
        this.noiseFloor = Math.max(0.002, Math.min(0.055, measured));
      }
      return this.smoothedIntensity;
    }

    // Track quietest rolling baseline over ~1.5s so fan hum is ignored without hiding speech
    this._ambientWindow.push(energy);
    if (this._ambientWindow.length > 90) {
      this._ambientWindow.shift();
    }
    if (this._ambientWindow.length >= 30) {
      let minEnergy = this._ambientWindow[0];
      for (let i = 1; i < this._ambientWindow.length; i++) {
        if (this._ambientWindow[i] < minEnergy) minEnergy = this._ambientWindow[i];
      }
      this.noiseFloor = this.noiseFloor * 0.96 + Math.min(0.055, minEnergy) * 0.04;
    }

    const gate = this.noiseFloor * 1.3 + 0.0018;
    const aboveGate = Math.max(0, energy - gate);
    const scaled = aboveGate * 10.5 * this.sensitivity;
    const rawIntensity = Math.min(1, Math.pow(scaled, 0.7));

    // Instant attack on rising sound so jump fires on the exact frame sound starts; smooth release for hangtime
    if (rawIntensity >= this.smoothedIntensity) {
      this.smoothedIntensity = rawIntensity;
    } else {
      this.smoothedIntensity += (rawIntensity - this.smoothedIntensity) * 0.28;
    }

    if (this.smoothedIntensity < 0.01) {
      this.smoothedIntensity = 0;
    }
    if (this.smoothedIntensity > this.peakIntensity) {
      this.peakIntensity = this.smoothedIntensity;
    }

    return this.smoothedIntensity;
  }

  resetPeak() {
    this.peakIntensity = 0;
  }

  dispose() {
    if (this.source) {
      try { this.source.disconnect(); } catch { }
      this.source = null;
    }
    if (this.analyser) {
      try { this.analyser.disconnect(); } catch { }
      this.analyser = null;
    }
    if (this.silentGain) {
      try { this.silentGain.disconnect(); } catch { }
      this.silentGain = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => { });
      this.audioCtx = null;
    }
    this.isReady = false;
  }
}

/**
 * Lightweight Web Audio synthesizer for Mario-style SFX.
 * Reuses MicController's AudioContext when available to avoid duplicate hardware streams.
 */
export class SfxPlayer {
  constructor(micController) {
    this.enabled = true;
    this.mic = micController;
    this._fallbackCtx = null;
  }

  _ensureCtx() {
    if (!this.enabled) return null;
    if (this.mic && this.mic.audioCtx) {
      if (this.mic.audioCtx.state === 'suspended') {
        this.mic.audioCtx.resume().catch(() => { });
      }
      return this.mic.audioCtx;
    }
    if (!this._fallbackCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this._fallbackCtx = new AudioCtx();
    }
    if (this._fallbackCtx.state === 'suspended') {
      this._fallbackCtx.resume().catch(() => { });
    }
    return this._fallbackCtx;
  }

  _tone({ freq, endFreq, duration = 0.12, type = 'square', gain = 0.04, delay = 0 }) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playJump(intensity = 0.5) {
    const base = 240 + intensity * 160;
    this._tone({ freq: base, endFreq: base * 2.1, duration: 0.14, type: 'square', gain: 0.032 });
  }

  playCoin(combo = 1) {
    const shift = Math.min(7, combo - 1) * 40;
    this._tone({ freq: 988 + shift, duration: 0.07, type: 'square', gain: 0.035 });
    this._tone({ freq: 1319 + shift, duration: 0.16, type: 'square', gain: 0.035, delay: 0.065 });
  }

  playBlockBonk() {
    this._tone({ freq: 220, endFreq: 330, duration: 0.09, type: 'triangle', gain: 0.05 });
  }

  playBounce() {
    this._tone({ freq: 240, endFreq: 720, duration: 0.2, type: 'triangle', gain: 0.055 });
  }

  playStomp() {
    this._tone({ freq: 380, endFreq: 130, duration: 0.09, type: 'square', gain: 0.04 });
    this._tone({ freq: 540, endFreq: 780, duration: 0.11, type: 'triangle', gain: 0.045, delay: 0.045 });
  }

  playPowerup() {
    this._tone({ freq: 440, duration: 0.08, type: 'triangle', gain: 0.05 });
    this._tone({ freq: 554, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0.07 });
    this._tone({ freq: 659, duration: 0.08, type: 'triangle', gain: 0.05, delay: 0.14 });
    this._tone({ freq: 880, duration: 0.16, type: 'triangle', gain: 0.055, delay: 0.21 });
  }

  playShieldBreak() {
    this._tone({ freq: 420, endFreq: 140, duration: 0.22, type: 'sawtooth', gain: 0.04 });
  }

  playFlagpole() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      this._tone({ freq: f, duration: 0.12, type: 'triangle', gain: 0.05, delay: idx * 0.08 });
    });
  }

  playGameOver() {
    this._tone({ freq: 392, endFreq: 349, duration: 0.15, type: 'triangle', gain: 0.05 });
    this._tone({ freq: 330, endFreq: 262, duration: 0.18, type: 'triangle', gain: 0.05, delay: 0.15 });
    this._tone({ freq: 247, endFreq: 146, duration: 0.34, type: 'triangle', gain: 0.05, delay: 0.32 });
  }
}
