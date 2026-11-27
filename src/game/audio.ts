// Procedural 3D Spatial Horror Audio Engine (Web Audio API — zero external asset 404s)

export class HorrorAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private sprayGain: GainNode | null = null;
  private windNode: AudioBufferSourceNode | null = null;
  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private volume = 0.7;
  private lastFootstepTime = 0;
  private lastHeartbeatTime = 0;
  private lastLowWaterTime = 0;
  private lastWhisperTime = 0;
  private initialized = false;

  public unlock(): void {
    if (this.initialized) {
      if (this.ctx?.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : this.volume;
    master.connect(ctx.destination);
    this.masterGain = master;

    const ambient = ctx.createGain();
    ambient.gain.value = 0.35;
    ambient.connect(master);
    this.ambientGain = ambient;

    // Create 2-second pink-ish noise buffer
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }
    this.noiseBuffer = buffer;

    // Continuous howling wind through trees
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 320;
    windFilter.Q.value = 1.6;
    const windLfo = ctx.createOscillator();
    windLfo.frequency.value = 0.14;
    const windLfoGain = ctx.createGain();
    windLfoGain.gain.value = 160;
    windLfo.connect(windLfoGain);
    windLfoGain.connect(windFilter.frequency);
    const windVol = ctx.createGain();
    windVol.gain.value = 0.55;
    wind.connect(windFilter);
    windFilter.connect(windVol);
    windVol.connect(ambient);
    wind.start();
    windLfo.start();
    this.windNode = wind;

    // Eerie sub-bass horror drone
    const d1 = ctx.createOscillator();
    d1.type = 'sawtooth';
    d1.frequency.value = 46;
    const d2 = ctx.createOscillator();
    d2.type = 'triangle';
    d2.frequency.value = 48.5;
    const droneFilter = ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 135;
    const droneVol = ctx.createGain();
    droneVol.gain.value = 0.16;
    d1.connect(droneFilter);
    d2.connect(droneFilter);
    droneFilter.connect(droneVol);
    droneVol.connect(ambient);
    d1.start();
    d2.start();
    this.droneOsc1 = d1;
    this.droneOsc2 = d2;

    // Continuous water spray hiss channel (gated by gain)
    const spraySrc = ctx.createBufferSource();
    spraySrc.buffer = buffer;
    spraySrc.loop = true;
    const sprayFilter = ctx.createBiquadFilter();
    sprayFilter.type = 'highpass';
    sprayFilter.frequency.value = 1600;
    const sGain = ctx.createGain();
    sGain.gain.value = 0;
    spraySrc.connect(sprayFilter);
    sprayFilter.connect(sGain);
    sGain.connect(master);
    spraySrc.start();
    this.sprayGain = sGain;

    this.initialized = true;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.04);
    }
  }

  public setSpraying(active: boolean): void {
    if (!this.ctx || !this.sprayGain) return;
    this.sprayGain.gain.setTargetAtTime(active ? 0.32 : 0, this.ctx.currentTime, 0.03);
  }

  public updateListener(x: number, y: number, z: number, yaw: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    if (listener.positionX) {
      const t = this.ctx.currentTime;
      listener.positionX.setValueAtTime(x, t);
      listener.positionY.setValueAtTime(y, t);
      listener.positionZ.setValueAtTime(z, t);
      listener.forwardX.setValueAtTime(fx, t);
      listener.forwardY.setValueAtTime(0, t);
      listener.forwardZ.setValueAtTime(fz, t);
      listener.upX.setValueAtTime(0, t);
      listener.upY.setValueAtTime(1, t);
      listener.upZ.setValueAtTime(0, t);
    }
  }

  public playFootstep(sprinting: boolean): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = performance.now();
    const interval = sprinting ? 290 : 450;
    if (now - this.lastFootstepTime < interval) return;
    this.lastFootstepTime = now;

    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + Math.random() * 180;
    filter.Q.value = 2.0;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.18 : 0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(t, Math.random() * 0.8, 0.13);
  }

  public updateProximityHeartbeat(nearestGhostDist: number): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (nearestGhostDist > 20) return;

    const now = performance.now();
    const tNorm = Math.max(0, Math.min(1, 1 - (nearestGhostDist - 2) / 18));
    const interval = 950 - tNorm * 580;
    if (now - this.lastHeartbeatTime < interval) return;
    this.lastHeartbeatTime = now;

    const t = this.ctx.currentTime;
    const beat = (delay: number, gainAmt: number) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(64, t + delay);
      osc.frequency.exponentialRampToValueAtTime(32, t + delay + 0.14);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + delay);
      g.gain.linearRampToValueAtTime(gainAmt, t + delay + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + delay + 0.18);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + delay);
      osc.stop(t + delay + 0.2);
    };
    const vol = 0.12 + tNorm * 0.38;
    beat(0, vol);
    beat(0.18, vol * 0.68);
  }

  public playLowWaterWarning(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = performance.now();
    if (now - this.lastLowWaterTime < 2600) return;
    this.lastLowWaterTime = now;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620, t);
    osc.frequency.setValueAtTime(480, t + 0.1);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.25);
  }

  public playSpatialGhostSound(x: number, y: number, z: number, kind: 'whisper' | 'chase' | 'retreat' | 'forest'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = performance.now();
    if (kind === 'whisper' && now - this.lastWhisperTime < 3500) return;
    if (kind === 'whisper') this.lastWhisperTime = now;

    const t = this.ctx.currentTime;
    const panner = this.ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 65;
    panner.rolloffFactor = 1.1;
    panner.positionX.setValueAtTime(x, t);
    panner.positionY.setValueAtTime(y + 1.2, t);
    panner.positionZ.setValueAtTime(z, t);
    panner.connect(this.masterGain);

    if (kind === 'whisper' || kind === 'forest') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(kind === 'whisper' ? 1400 : 520, t);
      filter.frequency.linearRampToValueAtTime(kind === 'whisper' ? 2300 : 280, t + 0.8);
      filter.Q.value = 6.5;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.28, t + 0.2);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.1);
      src.connect(filter);
      filter.connect(g);
      g.connect(panner);
      src.start(t, 0, 1.15);
    } else if (kind === 'chase') {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(980, t + 0.25);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.7);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.72);
      osc.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 0.75);
    } else {
      // retreat hiss
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(760, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.55);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.58);
      osc.connect(g);
      g.connect(panner);
      osc.start(t);
      osc.stop(t + 0.6);
    }
  }

  public playJumpscare(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const t = this.ctx.currentTime;
    const freqs = [185, 277, 392, 622];
    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.6, t + 0.18);
      osc.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.9);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.25, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t);
      osc.stop(t + 0.98);
    }
    const burst = this.ctx.createBufferSource();
    burst.buffer = this.noiseBuffer;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.8);
    burst.connect(g);
    g.connect(this.masterGain);
    burst.start(t, 0, 0.85);
  }

  public playReviveChime(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t + i * 0.08);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t + i * 0.08);
      g.gain.linearRampToValueAtTime(0.22, t + i * 0.08 + 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.55);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(t + i * 0.08);
      osc.stop(t + i * 0.08 + 0.6);
    });
  }

  public playPickup(kind: 'water' | 'key' | 'generator' | 'victory'): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = kind === 'generator' ? 'sawtooth' : 'triangle';
    if (kind === 'water') {
      osc.frequency.setValueAtTime(420, t);
      osc.frequency.exponentialRampToValueAtTime(760, t + 0.2);
    } else if (kind === 'key') {
      osc.frequency.setValueAtTime(880, t);
      osc.frequency.setValueAtTime(1174, t + 0.09);
    } else if (kind === 'generator') {
      osc.frequency.setValueAtTime(90, t);
      osc.frequency.exponentialRampToValueAtTime(220, t + 0.45);
    } else {
      osc.frequency.setValueAtTime(523, t);
      osc.frequency.setValueAtTime(659, t + 0.12);
      osc.frequency.setValueAtTime(784, t + 0.24);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t);
    osc.stop(t + 0.52);
  }

  public dispose(): void {
    this.setSpraying(false);
    try {
      this.windNode?.stop();
      this.droneOsc1?.stop();
      this.droneOsc2?.stop();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.ctx = null;
    this.initialized = false;
  }
}
