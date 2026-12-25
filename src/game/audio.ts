export class AudioEngine {
  private ctx: AudioContext | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineHarmonicOsc: OscillatorNode | null = null;
  private engineHarmonicGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private rainBuffer: AudioBuffer | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private rainDesired = false;
  private musicTimer: number | null = null;
  private musicStep = 0;
  private musicEnabled = true;
  private sfxEnabled = true;
  private hidden = false;

  /** Silences everything while the page is out of sight. */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    if (!this.ctx) return;
    if (hidden) void this.ctx.suspend();
    else void this.ctx.resume().then(() => this.syncRainState());
  }

  unlock(): void {
    if (this.hidden) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.setupEngineNodes();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().then(() => {
        this.syncRainState();
      });
    } else {
      this.syncRainState();
    }
    if (this.musicEnabled && this.musicTimer === null) {
      this.startMusicLoop();
    }
  }

  private setupEngineNodes(): void {
    if (!this.ctx) return;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 55;

    this.engineHarmonicOsc = this.ctx.createOscillator();
    this.engineHarmonicOsc.type = 'triangle';
    this.engineHarmonicOsc.frequency.value = 110;

    this.engineHarmonicGain = this.ctx.createGain();
    this.engineHarmonicGain.gain.value = 0;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 180;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter);
    this.engineHarmonicOsc.connect(this.engineHarmonicGain);
    this.engineHarmonicGain.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    this.engineHarmonicOsc.start();
  }

  setSettings(music: boolean, sfx: boolean): void {
    this.musicEnabled = music;
    this.sfxEnabled = sfx;
    if (!sfx && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    if (music && this.ctx && this.musicTimer === null) {
      this.startMusicLoop();
    } else if (!music && this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    this.syncRainState();
  }

  /**
   * Enables or disables subtle ambient rain noise, gated by sfxEnabled and an active AudioContext.
   */
  setRainActive(active: boolean): void {
    this.rainDesired = active;
    this.syncRainState();
  }

  private syncRainState(): void {
    const shouldPlay =
      this.rainDesired && this.sfxEnabled && this.ctx !== null && this.ctx.state === 'running';
    if (shouldPlay && !this.rainSource) {
      this.startRain();
    } else if (!shouldPlay && this.rainSource) {
      this.stopRain();
    }
  }

  private createRainBuffer(ctx: AudioContext): AudioBuffer {
    const durationSec = 2.5;
    const len = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Paul Kellet pink-noise approximation for warm, gentle rainfall ambience
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
      b6 = white * 0.115926;
    }

    // Smooth crossfade at loop seam to prevent clicks
    const fadeSamples = Math.min(2048, Math.floor(len * 0.05));
    for (let i = 0; i < fadeSamples; i++) {
      const t = i / fadeSamples;
      const tailIdx = len - fadeSamples + i;
      data[i] = data[i] * t + data[tailIdx] * (1 - t);
    }

    return buffer;
  }

  private startRain(): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.rainSource) return;
    if (!this.rainBuffer) {
      this.rainBuffer = this.createRainBuffer(this.ctx);
    }

    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.rainBuffer;
    src.loop = true;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 260;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1450;
    lp.Q.value = 0.6;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.4);

    src.connect(hp);
    hp.connect(lp);
    lp.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);

    this.rainSource = src;
    this.rainGain = gain;
  }

  private stopRain(): void {
    if (!this.rainSource) return;
    const src = this.rainSource;
    const gain = this.rainGain;
    this.rainSource = null;
    this.rainGain = null;

    if (this.ctx && gain) {
      const now = this.ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
      try {
        src.stop(now + 0.25);
      } catch {
        // Ignore if source already stopped
      }
    } else {
      try {
        src.stop();
      } catch {
        // Ignore if source already stopped
      }
    }
  }

  updateEngine(speedKmh: number, active: boolean, vehicleKind: string): void {
    if (!this.ctx || !this.engineOsc || !this.engineFilter || !this.engineGain) return;
    const now = this.ctx.currentTime;
    if (!active || !this.sfxEnabled) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      if (this.engineHarmonicGain) {
        this.engineHarmonicGain.gain.setTargetAtTime(0, now, 0.08);
      }
      return;
    }

    const clampedSpeed = Math.max(0, speedKmh);
    const isSupercar = vehicleKind === 'supercar';

    if (isSupercar) {
      const ratio = Math.min(1, clampedSpeed / 145);
      const freq = 72 + ratio * 150;
      const cutoff = 240 + ratio * 880;
      const vol = 0.024 + ratio * 0.028;

      this.engineOsc.frequency.setTargetAtTime(freq, now, 0.05);
      if (this.engineHarmonicOsc && this.engineHarmonicGain) {
        this.engineHarmonicOsc.frequency.setTargetAtTime(freq * 2, now, 0.05);
        this.engineHarmonicGain.gain.setTargetAtTime(0.32 + ratio * 0.3, now, 0.05);
      }
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.05);
      this.engineGain.gain.setTargetAtTime(vol, now, 0.05);
      return;
    }

    const baseFreq =
      vehicleKind === 'bike' ? 78 : vehicleKind === 'cng' ? 68 : vehicleKind === 'ambulance' ? 52 : 55;
    const ratio = Math.min(1, clampedSpeed / 110);
    const freq = baseFreq + ratio * 95;
    const cutoff = 160 + ratio * 520;
    const vol = 0.025 + ratio * 0.03;

    this.engineOsc.frequency.setTargetAtTime(freq, now, 0.06);
    if (this.engineHarmonicGain) {
      this.engineHarmonicGain.gain.setTargetAtTime(0, now, 0.05);
    }
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.06);
    this.engineGain.gain.setTargetAtTime(vol, now, 0.06);
  }

  playHorn(): void {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    for (const freq of [390, 495]) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.09, now + 0.02);
      gain.gain.setValueAtTime(0.09, now + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.3);
    }
  }

  playCrash(intensity = 1): void {
    if (!this.sfxEnabled) return;
    this.unlock();
    if (!this.ctx) return;

    const now = this.ctx.currentTime;
    const vol = Math.min(0.22, 0.07 + intensity * 0.08);
    const bufSize = Math.floor(this.ctx.sampleRate * 0.22);
    const buffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
  }

  /** Two bursts of an impact wrench, then a chime. */
  playRepair(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playToneSequence([150, 170, 150, 170, 150, 170], 0.035, 0.07, 'sawtooth');
    window.setTimeout(() => this.playToneSequence([523.25, 783.99], 0.1, 0.08, 'triangle'), 320);
  }

  private fire: { source: AudioBufferSourceNode; gain: GainNode } | null = null;

  /** Crackle of a burning car; 0 puts it out. */
  setFire(level: number): void {
    if (!this.ctx || (!this.fire && level === 0)) return;
    if (!this.fire) {
      const length = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      let rumble = 0;
      let snap = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        rumble = rumble * 0.985 + white * 0.015;
        snap = Math.random() < 0.0006 ? 0.5 + Math.random() * 0.5 : snap * 0.992;
        data[i] = rumble * 1.6 + snap * white * 0.7;
      }
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      source.connect(gain).connect(this.ctx.destination);
      source.start();
      this.fire = { source, gain };
    }
    this.fire.gain.gain.setTargetAtTime(this.sfxEnabled ? level * 0.16 : 0, this.ctx.currentTime, 0.15);
    if (level > 0) return;
    this.fire.source.stop(this.ctx.currentTime + 1);
    this.fire = null;
  }

  playCoin(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playToneSequence([587.33, 880], 0.08, 0.08, 'sine');
  }

  playSuccess(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playToneSequence([523.25, 659.25, 783.99, 1046.5], 0.11, 0.09, 'triangle');
  }

  playFail(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playToneSequence([349.23, 293.66, 220], 0.16, 0.09, 'sawtooth');
  }

  private playToneSequence(
    notes: number[],
    stepSec: number,
    volume: number,
    type: OscillatorType,
  ): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    notes.forEach((freq, idx) => {
      const t0 = now + idx * stepSec;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.001, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + stepSec * 1.4);
      osc.connect(gain);
      gain.connect(this.ctx!.destination);
      osc.start(t0);
      osc.stop(t0 + stepSec * 1.5);
    });
  }

  private startMusicLoop(): void {
    if (this.musicTimer !== null) return;
    const progression = [
      [220, 277.18, 329.63], // A major-ish warm chord
      [196, 246.94, 293.66], // G
      [174.61, 220, 261.63], // F
      [164.81, 207.65, 246.94], // E
    ];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const chord = progression[this.musicStep % progression.length];
      const note = chord[(this.musicStep >> 1) % chord.length];
      this.musicStep++;

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.15);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.9);
    }, 650);
  }
}
