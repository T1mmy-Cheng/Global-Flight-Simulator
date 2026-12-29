/**
 * B787WavAudioEngine - Reliable Web Audio API engine for Boeing 787-9 (GEnX-1B)
 * Uses physics-synthesized .wav layers from /models/b787-9/audio/ with real-time
 * pitch scaling, crossfading, cockpit low-pass filtering, and startup one-shot.
 */

export interface B787WavTelemetry {
  n1: number;            // 0..1+
  n2: number;            // 0..1+
  airspeedKnots: number; // knots
  throttle: number;      // 0..1
  isCockpitView: boolean;
  isPaused: boolean;
  enginesRunning: boolean;
}

interface LoopLayer {
  buffer: AudioBuffer;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const AUDIO_BASE_URL = '/models/b787-9/audio';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export class B787WavAudioEngine {
  readonly context: AudioContext;
  private masterGain: GainNode;
  private cockpitFilter: BiquadFilterNode;
  private bassBoost: BiquadFilterNode;
  private compressor: DynamicsCompressorNode;

  private idleLayer: LoopLayer | null = null;
  private cruiseLayer: LoopLayer | null = null;
  private takeoffLayer: LoopLayer | null = null;
  private windLayer: LoopLayer | null = null;
  private startupBuffer: AudioBuffer | null = null;
  private startupSource: AudioBufferSourceNode | null = null;
  private startupGain: GainNode | null = null;
  private startupStartTime: number | null = null;

  private prevEnginesRunning = false;
  private disposed = false;

  constructor(audioContext: AudioContext, masterVolume = 0.24) {
    this.context = audioContext;

    this.cockpitFilter = audioContext.createBiquadFilter();
    this.cockpitFilter.type = 'lowpass';
    this.cockpitFilter.frequency.setValueAtTime(18000, audioContext.currentTime);
    this.cockpitFilter.Q.setValueAtTime(0.7, audioContext.currentTime);

    // Sub-bass warmth boost (lowshelf @ 110 Hz, +8 dB)
    this.bassBoost = audioContext.createBiquadFilter();
    this.bassBoost.type = 'lowshelf';
    this.bassBoost.frequency.setValueAtTime(110, audioContext.currentTime);
    this.bassBoost.gain.setValueAtTime(8, audioContext.currentTime);

    // Dynamics compressor to keep sub-bass full and punchy without distorting
    this.compressor = audioContext.createDynamicsCompressor();
    this.compressor.threshold.setValueAtTime(-16, audioContext.currentTime);
    this.compressor.knee.setValueAtTime(12, audioContext.currentTime);
    this.compressor.ratio.setValueAtTime(4, audioContext.currentTime);
    this.compressor.attack.setValueAtTime(0.005, audioContext.currentTime);
    this.compressor.release.setValueAtTime(0.15, audioContext.currentTime);

    this.masterGain = audioContext.createGain();
    this.masterGain.gain.setValueAtTime(masterVolume, audioContext.currentTime);

    this.cockpitFilter.connect(this.bassBoost);
    this.bassBoost.connect(this.compressor);
    this.compressor.connect(this.masterGain);
    this.masterGain.connect(audioContext.destination);
  }

  async initialize(): Promise<void> {
    const [idleBuf, cruiseBuf, takeoffBuf, windBuf, startupBuf] = await Promise.all([
      this.loadWav(`${AUDIO_BASE_URL}/b787-core-idle.wav`),
      this.loadWav(`${AUDIO_BASE_URL}/b787-fan-cruise.wav`),
      this.loadWav(`${AUDIO_BASE_URL}/b787-takeoff-roar.wav`),
      this.loadWav(`${AUDIO_BASE_URL}/b787-wind.wav`),
      this.loadWav(`${AUDIO_BASE_URL}/b787-startup.wav`),
    ]);

    if (this.disposed) return;

    this.idleLayer = this.createLoopLayer(idleBuf);
    this.cruiseLayer = this.createLoopLayer(cruiseBuf);
    this.takeoffLayer = this.createLoopLayer(takeoffBuf);
    this.windLayer = this.createLoopLayer(windBuf);
    this.startupBuffer = startupBuf;
  }

  private async loadWav(url: string): Promise<AudioBuffer> {
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return this.context.decodeAudioData(arrayBuffer);
  }

  private createLoopLayer(buffer: AudioBuffer): LoopLayer {
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const gain = this.context.createGain();
    gain.gain.setValueAtTime(0, this.context.currentTime);

    source.connect(gain);
    gain.connect(this.cockpitFilter);
    source.start();

    return { buffer, source, gain };
  }

  private stopStartup(fadeSec = 0.3): void {
    const now = this.context.currentTime;
    if (this.startupGain && this.startupSource) {
      try {
        this.startupGain.gain.cancelScheduledValues(now);
        this.startupGain.gain.setTargetAtTime(0, now, fadeSec * 0.25);
        this.startupSource.stop(now + fadeSec);
      } catch {
        // ignore if already stopped
      }
    }
    this.startupSource = null;
    this.startupGain = null;
    this.startupStartTime = null;
  }

  private triggerStartup(): void {
    if (!this.startupBuffer || this.disposed) return;
    this.stopStartup(0.1);

    const now = this.context.currentTime;
    const src = this.context.createBufferSource();
    src.buffer = this.startupBuffer;
    const g = this.context.createGain();
    g.gain.setValueAtTime(0.55, now);
    src.connect(g);
    g.connect(this.cockpitFilter);
    src.start(now);

    this.startupSource = src;
    this.startupGain = g;
    this.startupStartTime = now;
    src.onended = () => {
      if (this.startupSource === src) {
        this.startupSource = null;
        this.startupGain = null;
        this.startupStartTime = null;
      }
    };
  }

  update(t: B787WavTelemetry): void {
    if (this.disposed) return;

    const now = this.context.currentTime;
    const tau = 0.06;

    if (t.enginesRunning && !this.prevEnginesRunning) {
      this.triggerStartup();
    } else if (!t.enginesRunning && this.prevEnginesRunning) {
      this.stopStartup(0.4);
    }
    this.prevEnginesRunning = t.enginesRunning;

    // Cockpit acoustic low-pass insulation (950 Hz inside cockpit, open outside)
    const targetCutoff = t.isCockpitView ? 950 : 18000;
    const targetQ = t.isCockpitView ? 1.5 : 0.7;
    this.cockpitFilter.frequency.setTargetAtTime(targetCutoff, now, tau);
    this.cockpitFilter.Q.setTargetAtTime(targetQ, now, tau);

    if (t.isPaused) {
      this.idleLayer?.gain.gain.setTargetAtTime(0, now, tau);
      this.cruiseLayer?.gain.gain.setTargetAtTime(0, now, tau);
      this.takeoffLayer?.gain.gain.setTargetAtTime(0, now, tau);
      this.windLayer?.gain.gain.setTargetAtTime(0, now, tau);
      if (this.startupGain) {
        this.startupGain.gain.setTargetAtTime(0, now, tau);
      }
      return;
    }

    if (this.startupGain && this.startupStartTime !== null) {
      this.startupGain.gain.setTargetAtTime(0.55, now, tau);
    }

    const n1 = clamp(t.n1, 0, 1.15);

    // During 25s startup, crossfade idle layer in from 21s to 25s to match b787-startup.wav
    let startupIdleBlend = 1;
    if (this.startupStartTime !== null) {
      const elapsed = now - this.startupStartTime;
      if (elapsed < 21.0) {
        startupIdleBlend = 0;
      } else if (elapsed < 25.0) {
        startupIdleBlend = clamp((elapsed - 21.0) / 4.0, 0, 1);
      }
    }

    // 1. Core Idle layer (audible from 2% to 65% N1, centered at 22% idle)
    if (this.idleLayer) {
      const idleFadeIn = clamp((n1 - 0.02) / 0.14, 0, 1);
      const idleFadeOut = 1 - clamp((n1 - 0.32) / 0.38, 0, 1);
      const idleGain = idleFadeIn * idleFadeOut * 0.55 * startupIdleBlend;
      const idleRate = clamp(0.82 + n1 * 0.82, 0.75, 1.35);
      this.idleLayer.gain.gain.setTargetAtTime(idleGain, now, tau);
      this.idleLayer.source.playbackRate.setTargetAtTime(idleRate, now, tau);
    }

    // 2. Cruise / Fan BPF layer (20% to 92% N1)
    if (this.cruiseLayer) {
      const cruiseIn = clamp((n1 - 0.18) / 0.25, 0, 1);
      const cruiseOut = 1 - clamp((n1 - 0.65) / 0.30, 0, 1);
      const cruiseGain = cruiseIn * cruiseOut * (0.35 + n1 * 0.35);
      const cruiseRate = clamp(0.62 + n1 * 0.72, 0.60, 1.40);
      this.cruiseLayer.gain.gain.setTargetAtTime(cruiseGain, now, tau);
      this.cruiseLayer.source.playbackRate.setTargetAtTime(cruiseRate, now, tau);
    }

    // 3. Takeoff / Exhaust Roar layer (50% to 100%+ N1)
    if (this.takeoffLayer) {
      const takeoffIn = clamp((n1 - 0.48) / 0.38, 0, 1);
      const takeoffGain = Math.pow(takeoffIn, 1.2) * 0.75;
      const takeoffRate = clamp(0.75 + n1 * 0.32, 0.75, 1.25);
      this.takeoffLayer.gain.gain.setTargetAtTime(takeoffGain, now, tau);
      this.takeoffLayer.source.playbackRate.setTargetAtTime(takeoffRate, now, tau);
    }

    // 4. Airframe Wind layer (scales with airspeed above 15 kt)
    if (this.windLayer) {
      const speedNorm = clamp((t.airspeedKnots - 15) / 435, 0, 1);
      const windGain = Math.pow(speedNorm, 1.7) * 0.32;
      const windRate = clamp(0.7 + speedNorm * 0.85, 0.7, 1.6);
      this.windLayer.gain.gain.setTargetAtTime(windGain, now, tau);
      this.windLayer.source.playbackRate.setTargetAtTime(windRate, now, tau);
    }
  }

  setMasterVolume(volume: number): void {
    this.masterGain.gain.setTargetAtTime(clamp(volume, 0, 2), this.context.currentTime, 0.05);
  }

  destroy(): void {
    this.disposed = true;
    this.stopStartup(0.05);
    for (const layer of [this.idleLayer, this.cruiseLayer, this.takeoffLayer, this.windLayer]) {
      if (layer) {
        try {
          layer.source.stop();
          layer.source.disconnect();
          layer.gain.disconnect();
        } catch {
          // ignore already-stopped sources
        }
      }
    }
    this.cockpitFilter.disconnect();
    this.bassBoost.disconnect();
    this.compressor.disconnect();
    this.masterGain.disconnect();
  }
}
