/**
 * Recordings packed one after another in /media/hits.wav: [start, length] in seconds. All CC0 from OpenGameArt:
 * shouts from "Male Grunt/Yelling sounds" by HaelDB, the rest from "75 CC0 breaking / falling / hit sfx" by rubberduck.
 */
const RECORDINGS = {
  shout: [[0, 0.908], [0.958, 1.107], [2.115, 1.487], [3.652, 1.237], [4.939, 1.596], [6.585, 0.92], [7.555, 1.177], [8.782, 1.307], [10.139, 1.021], [11.21, 0.599]],
  thud: [[11.859, 0.469], [12.378, 0.2]],
  metal: [[12.627, 0.19], [12.866, 0.17], [13.086, 0.569], [13.705, 0.688]],
  glass: [[14.443, 0.609], [15.101, 0.629], [15.78, 0.718]],
  crunch: [[16.548, 0.389], [16.987, 0.728]],
} as const;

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
      void this.loadRecordings();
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

  private jet: { roar: GainNode; low: BiquadFilterNode; whine: OscillatorNode; whineGain: GainNode } | null = null;

  /** Two jet engines: a roar that opens up with the lever, and the whine of the turbines above it. */
  updateJet(lever: number, speedKmh: number, active: boolean): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!active || !this.sfxEnabled) {
      this.jet?.roar.gain.setTargetAtTime(0, now, 0.12);
      this.jet?.whineGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    if (!this.jet) {
      if (!this.hitBus() || !this.noise) return;
      const source = ctx.createBufferSource();
      source.buffer = this.noise;
      source.loop = true;
      const low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      const roar = ctx.createGain();
      roar.gain.value = 0;
      source.connect(low).connect(roar).connect(ctx.destination);
      source.start();
      const whine = ctx.createOscillator();
      whine.type = 'triangle';
      const whineGain = ctx.createGain();
      whineGain.gain.value = 0;
      whine.connect(whineGain).connect(ctx.destination);
      whine.start();
      this.jet = { roar, low, whine, whineGain };
    }
    const rush = Math.min(1, speedKmh / 800);
    this.jet.low.frequency.setTargetAtTime(170 + lever * 620 + rush * 500, now, 0.15);
    this.jet.roar.gain.setTargetAtTime(0.045 + lever * 0.15 + rush * 0.035, now, 0.12);
    this.jet.whine.frequency.setTargetAtTime(620 + lever * 1250, now, 0.3);
    this.jet.whineGain.gain.setTargetAtTime(0.006 + lever * 0.006, now, 0.2);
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

  private hits: DynamicsCompressorNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastShout = -1;
  private recordings: AudioBuffer | null = null;
  private readonly lastTake: Partial<Record<keyof typeof RECORDINGS, number>> = {};

  /** Fetched after the first tap, so it never holds up the loading screen. */
  private async loadRecordings(): Promise<void> {
    try {
      const response = await fetch('/media/hits.wav');
      if (response.ok) this.recordings = await this.ctx!.decodeAudioData(await response.arrayBuffer());
    } catch {
      // Offline or unsupported: crashes keep their synthesized thump
    }
  }

  /** Plays one of the recordings of a kind, never the same one twice running, at a slightly different pitch each time. */
  private play(kind: keyof typeof RECORDINGS, out: AudioNode, at: number, volume: number, pitch = 1): void {
    if (!this.recordings) return;
    const takes = RECORDINGS[kind];
    const last = this.lastTake[kind];
    let take = Math.floor(Math.random() * (last === undefined ? takes.length : takes.length - 1));
    if (last !== undefined && take >= last) take++;
    this.lastTake[kind] = take;
    const source = this.ctx!.createBufferSource();
    source.buffer = this.recordings;
    source.playbackRate.value = pitch * (0.94 + Math.random() * 0.14);
    const gain = this.ctx!.createGain();
    gain.gain.value = volume;
    source.connect(gain).connect(out);
    source.start(at, takes[take][0], takes[take][1]);
  }

  /** Everything that bangs goes through one limiter, so a pile-up stays loud without distorting. */
  private hitBus(): AudioNode | null {
    if (!this.sfxEnabled) return null;
    this.unlock();
    const { ctx } = this;
    if (!ctx) return null;
    if (!this.hits) {
      this.hits = ctx.createDynamicsCompressor();
      this.hits.threshold.value = -5;
      this.hits.ratio.value = 5;
      this.hits.attack.value = 0.012;
      this.hits.release.value = 0.12;
      const level = ctx.createGain();
      level.gain.value = 1;
      this.hits.connect(level).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.hits;
  }

  /** A tone sliding from one pitch to another while it dies away. */
  private tone(out: AudioNode, at: number, type: OscillatorType, from: number, to: number, volume: number, seconds: number): void {
    const osc = this.ctx!.createOscillator();
    const gain = this.ctx!.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + seconds);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    osc.connect(gain).connect(out);
    osc.start(at);
    osc.stop(at + seconds + 0.02);
  }

  /** A burst of noise through a filter that sweeps from one frequency to another. */
  private burst(out: AudioNode, at: number, type: BiquadFilterType, from: number, to: number, volume: number, seconds: number, rise = 0.003): void {
    const source = this.ctx!.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const filter = this.ctx!.createBiquadFilter();
    filter.type = type;
    filter.Q.value = type === 'bandpass' ? 1.4 : 0.7;
    filter.frequency.setValueAtTime(from, at);
    filter.frequency.exponentialRampToValueAtTime(to, at + seconds);
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(volume, at + rise);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
    source.connect(filter).connect(gain).connect(out);
    source.start(at, Math.random() * 0.5);
    source.stop(at + seconds + 0.02);
  }

  /** `mass` in tonnes when the car ran into another vehicle: that one rings, breaks glass and complains. */
  playCrash(intensity = 1, mass?: number): void {
    const out = this.hitBus();
    if (!out) return;
    const now = this.ctx!.currentTime;
    const force = Math.min(1, 0.3 + intensity * 0.42);
    this.tone(out, now, 'sine', 125, 38, 0.55 * force, 0.3);
    this.burst(out, now, 'lowpass', 2600, 240, 0.5 * force, 0.28);
    this.play('crunch', out, now, 0.7 * force);
    if (mass === undefined) return;

    // A heavier vehicle rings lower
    const pitch = 1.08 / (1 + Math.min(9, mass) * 0.035);
    this.play('metal', out, now, 0.9 * force, pitch);
    this.play('metal', out, now + 0.09, 0.55 * force, pitch * 0.85);
    if (intensity > 0.6 && mass > 0.3) this.play('glass', out, now + 0.06, 0.55 * force);
    // And then the driver has something to say about it
    const reply = now + 0.55 + Math.random() * 0.25;
    if (mass < 0.3) {
      for (let i = 0; i < 5; i++) this.tone(out, reply + i * 0.085, 'sine', 2150, 2120, 0.09, 0.2);
    } else {
      const note = mass > 4 ? 205 : mass < 1 ? 460 : 345;
      for (const start of [0, 0.2]) for (const ratio of [1, 1.26]) {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'square';
        osc.frequency.value = note * ratio;
        const length = start ? 0.42 : 0.12;
        gain.gain.setValueAtTime(0.0001, reply + start);
        gain.gain.linearRampToValueAtTime(0.024, reply + start + 0.012);
        gain.gain.setValueAtTime(0.024, reply + start + length);
        gain.gain.linearRampToValueAtTime(0.0001, reply + start + length + 0.04);
        osc.connect(gain).connect(out);
        osc.start(reply + start);
        osc.stop(reply + start + length + 0.05);
      }
    }
  }

  /** A thump on the bonnet, a shout, and the air rushing past. */
  playPersonHit(speed: number): void {
    const out = this.hitBus();
    if (!out) return;
    const now = this.ctx!.currentTime;
    const force = Math.min(1, 0.45 + speed / 28);
    this.tone(out, now, 'sine', 190, 48, 0.6 * force, 0.2);
    this.burst(out, now, 'lowpass', 1500, 180, 0.5 * force, 0.13);
    this.play('thud', out, now, 0.8 * force);
    const air = Math.min(1.35, 0.45 + speed * 0.045);
    this.burst(out, now + 0.05, 'bandpass', 420, 1700, 0.16 * force, air, air * 0.5);
    if (now - this.lastShout < 0.22) return;
    this.lastShout = now;
    this.play('shout', out, now + 0.06, 0.5);
  }

  /** Something by the road gives way. */
  playSmash(what: 'post' | 'tree' | 'stall', force: number): void {
    const out = this.hitBus();
    if (!out) return;
    const now = this.ctx!.currentTime;
    const loud = Math.min(1, 0.45 + force * 0.5);
    if (what === 'post') {
      this.play('metal', out, now, 0.8 * loud, 1.35);
      this.play('metal', out, now + 0.75, 0.6 * loud, 0.9); // and comes down
      this.play('glass', out, now + 0.8, 0.5 * loud);
    } else if (what === 'tree') {
      this.burst(out, now, 'bandpass', 900, 260, 0.8 * loud, 0.16);
      this.burst(out, now + 0.1, 'highpass', 2600, 5200, 0.22 * loud, 1.1, 0.2); // leaves
      this.play('thud', out, now, 0.7 * loud, 0.7);
    } else {
      this.burst(out, now, 'bandpass', 1500, 380, 0.8 * loud, 0.2);
      this.play('crunch', out, now, 0.7 * loud, 1.2);
      this.play('glass', out, now + 0.05, 0.5 * loud);
      for (const wait of [0.3, 0.45, 0.66, 0.9]) this.play('thud', out, now + wait, 0.3 * loud, 1.5 + wait);
    }
  }

  playLanding(force: number): void {
    if (force < 1.5) return;
    const out = this.hitBus();
    if (!out) return;
    const now = this.ctx!.currentTime;
    const volume = Math.min(0.42, force * 0.045);
    this.tone(out, now, 'sine', 120, 45, volume, 0.15);
    this.burst(out, now, 'lowpass', 900, 150, volume, 0.12);
    this.play('thud', out, now, volume * 1.3, 0.85);
  }

  /** Two bursts of an impact wrench, then a chime. */
  playRepair(): void {
    if (!this.sfxEnabled || !this.ctx) return;
    this.playToneSequence([150, 170, 150, 170, 150, 170], 0.035, 0.07, 'sawtooth');
    window.setTimeout(() => this.playToneSequence([523.25, 783.99], 0.1, 0.08, 'triangle'), 320);
  }

  private wail: { low: OscillatorNode; sweep: OscillatorNode; gain: GainNode } | null = null;

  /** Siren of an ambulance; `level` falls with distance, 0 switches it off. */
  setSiren(level: number): void {
    if (!this.ctx || (!this.wail && level <= 0)) return;
    const { ctx } = this;
    if (!this.wail) {
      const low = ctx.createOscillator();
      const sweep = ctx.createOscillator();
      const depth = ctx.createGain();
      const soft = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      low.type = 'sawtooth';
      low.frequency.value = 960;
      sweep.type = 'triangle';
      sweep.frequency.value = 0.42;
      depth.gain.value = 360;
      soft.type = 'lowpass';
      soft.frequency.value = 2100;
      gain.gain.value = 0;
      sweep.connect(depth).connect(low.frequency);
      low.connect(soft).connect(gain).connect(ctx.destination);
      low.start();
      sweep.start();
      this.wail = { low, sweep, gain };
    }
    this.wail.gain.gain.setTargetAtTime(this.sfxEnabled ? level * 0.075 : 0, ctx.currentTime, 0.12);
    if (level > 0) return;
    this.wail.low.stop(ctx.currentTime + 0.8);
    this.wail.sweep.stop(ctx.currentTime + 0.8);
    this.wail = null;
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
