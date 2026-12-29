/**
 * Aircraft Audio Engine - Enhanced AudioWorkletProcessor
 * Physics-based procedural synthesis matching GEnX-1B spectral signature
 * Reference: StartcombX.wav spectral analysis
 */

// Type declarations for AudioWorklet environment
interface AudioWorkletGlobalScope extends Window {
  sampleRate: number;
  registerProcessor: (name: string, processor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor) => void;
  AudioWorkletProcessor: new (options: AudioWorkletNodeOptions) => AudioWorkletProcessor;
  AudioParamDescriptor: AudioParamDescriptor;
}

interface AudioParamDescriptor {
  name: string;
  defaultValue?: number;
  minValue?: number;
  maxValue?: number;
  automationRate?: 'a-rate' | 'k-rate';
}

interface AudioWorkletProcessor {
  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean;
  parameterChanged?(name: string, index: number, newValue: number): void;
}

const audioWorkletGlobal = globalThis as unknown as AudioWorkletGlobalScope;

/**
 * Shared telemetry buffer for lock-free communication
 */
class TelemetryBuffer {
  private buffer: SharedArrayBuffer;
  private view: Float32Array;
  private intView: Int32Array;

  constructor(existingBuffer?: SharedArrayBuffer) {
    if (existingBuffer) {
      this.buffer = existingBuffer;
      this.view = new Float32Array(this.buffer);
      this.intView = new Int32Array(this.buffer);
    } else {
      this.buffer = new SharedArrayBuffer(128 * 4);
      this.view = new Float32Array(this.buffer);
      this.intView = new Int32Array(this.buffer);
    }
    this.clear();
  }

  getBuffer(): SharedArrayBuffer { return this.buffer; }

  clear(): void {
    this.view.fill(0);
    this.intView.fill(0);
  }

  // Telemetry indices (Float32)
  private static readonly IDX_N1 = 0;
  private static readonly IDX_N2 = 1;
  private static readonly IDX_AIRSPEED = 2;
  private static readonly IDX_FLAPS_POS = 3;
  private static readonly IDX_GEAR_POS = 4;
  private static readonly IDX_THROTTLE = 5;
  private static readonly IDX_ALTITUDE = 6;
  private static readonly IDX_MACH = 7;


  // Flag indices (Int32)
  private static readonly FLAG_FLAPS_MOVING = 0;
  private static readonly FLAG_GEAR_MOVING = 1;
  private static readonly FLAG_COCKPIT_VIEW = 2;
  private static readonly FLAG_IS_PAUSED = 10;

  writeTelemetry(t: {
    n1: number; n2: number; airspeedKnots: number;
    flapsPosition: number; flapsMoving: boolean;
    gearPosition: number; gearMoving: boolean;
    isCockpitView: boolean; throttle: number;
    altitudeFt: number; mach: number;
  }): void {
    this.view[TelemetryBuffer.IDX_N1] = t.n1;
    this.view[TelemetryBuffer.IDX_N2] = t.n2;
    this.view[TelemetryBuffer.IDX_AIRSPEED] = t.airspeedKnots;
    this.view[TelemetryBuffer.IDX_FLAPS_POS] = t.flapsPosition;
    this.view[TelemetryBuffer.IDX_GEAR_POS] = t.gearPosition;
    this.view[TelemetryBuffer.IDX_THROTTLE] = t.throttle;
    this.view[TelemetryBuffer.IDX_ALTITUDE] = t.altitudeFt;
    this.view[TelemetryBuffer.IDX_MACH] = t.mach;

    this.intView[TelemetryBuffer.FLAG_FLAPS_MOVING] = t.flapsMoving ? 1 : 0;
    this.intView[TelemetryBuffer.FLAG_GEAR_MOVING] = t.gearMoving ? 1 : 0;
    this.intView[TelemetryBuffer.FLAG_COCKPIT_VIEW] = t.isCockpitView ? 1 : 0;
  }

  readTelemetry(): {
    n1: number; n2: number; airspeedKnots: number;
    flapsPosition: number; flapsMoving: boolean;
    gearPosition: number; gearMoving: boolean;
    isCockpitView: boolean; throttle: number;
    altitudeFt: number; mach: number;
    isPaused: boolean;
  } {
    return {
      n1: this.view[TelemetryBuffer.IDX_N1],
      n2: this.view[TelemetryBuffer.IDX_N2],
      airspeedKnots: this.view[TelemetryBuffer.IDX_AIRSPEED],
      flapsPosition: this.view[TelemetryBuffer.IDX_FLAPS_POS],
      flapsMoving: this.intView[TelemetryBuffer.FLAG_FLAPS_MOVING] === 1,
      gearPosition: this.view[TelemetryBuffer.IDX_GEAR_POS],
      gearMoving: this.intView[TelemetryBuffer.FLAG_GEAR_MOVING] === 1,
      isCockpitView: this.intView[TelemetryBuffer.FLAG_COCKPIT_VIEW] === 1,
      throttle: this.view[TelemetryBuffer.IDX_THROTTLE],
      altitudeFt: this.view[TelemetryBuffer.IDX_ALTITUDE],
      mach: this.view[TelemetryBuffer.IDX_MACH],
      isPaused: this.intView[TelemetryBuffer.FLAG_IS_PAUSED] === 1,
    };
  }
}

/**
 * Fast PRNG for noise generation
 */
class FastRandom {
  private seed: number;
  constructor(seed: number) { this.seed = seed | 0; }
  next(): number {
    this.seed = (this.seed * 1664525 + 1013904223) | 0;
    return (this.seed / 2147483648) * 2 - 1;
  }
  nextFloat(): number {
    this.seed = (this.seed * 1664525 + 1013904223) | 0;
    return this.seed / 4294967296;
  }
}

/**
 * Pink noise generator (Paul Kellet filter)
 */
class PinkNoise {
  state = new Float32Array(7);
  next(rng: FastRandom): number {
    const white = rng.next();
    this.state[0] = 0.99886 * this.state[0] + white * 0.0555179;
    this.state[1] = 0.99332 * this.state[1] + white * 0.0750759;
    this.state[2] = 0.96900 * this.state[2] + white * 0.1538520;
    this.state[3] = 0.86650 * this.state[3] + white * 0.3104856;
    this.state[4] = 0.55000 * this.state[4] + white * 0.5329522;
    this.state[5] = -0.7616 * this.state[5] - white * 0.0168980;
    const sum = this.state[0] + this.state[1] + this.state[2] + this.state[3] + this.state[4] + this.state[5] + this.state[6];
    this.state[6] = white * 0.115926;
    return sum * 0.11;
  }
}

/**
 * Biquad filter (Direct Form II)
 */
class Biquad {
  b0 = 1; b1 = 0; b2 = 0; a1 = 0; a2 = 0;
  x1 = 0; x2 = 0; y1 = 0; y2 = 0;

  setLP(freq: number, q: number, sr: number): void {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = (1 - cosW0) * 0.5;
    const b1 = 1 - cosW0;
    const b2 = (1 - cosW0) * 0.5;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0; this.a2 = (1 - alpha) / a0;
  }

  setHP(freq: number, q: number, sr: number): void {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = (1 + cosW0) * 0.5;
    const b1 = -(1 + cosW0);
    const b2 = (1 + cosW0) * 0.5;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0; this.a2 = (1 - alpha) / a0;
  }

  setBP(freq: number, q: number, sr: number): void {
    const w0 = 2 * Math.PI * freq / sr;
    const cosW0 = Math.cos(w0);
    const sinW0 = Math.sin(w0);
    const alpha = sinW0 / (2 * q);
    const b0 = alpha;
    const b1 = 0;
    const b2 = -alpha;
    const a0 = 1 + alpha;
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = -2 * cosW0 / a0; this.a2 = (1 - alpha) / a0;
  }

  process(input: number): number {
    const out = this.b0 * input + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = input;
    this.y2 = this.y1; this.y1 = out;
    return out;
  }

  reset(): void { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
}

/**
 * One-pole lowpass for smoothing
 */
class OnePole {
  y = 0;
  coeff = 0.99;
  setFreq(freq: number, sr: number) { this.coeff = Math.exp(-2 * Math.PI * freq / sr); }
  process(input: number): number { return this.y = input + this.coeff * (this.y - input); }
  setValue(v: number) { this.y = v; }
}

/**
 * Physics constants for GEnX-1B
 */
const GENX_CONSTANTS = {
  FAN_BLADES: 18,
  FAN_DIAMETER: 2.84, // meters
  FAN_TIP_SPEED_MACH: 1.3, // at max RPM
  FAN_MAX_RPM: 2500, // GEnX fan max RPM
  CORE_MAX_RPM: 10000, // HP spool max RPM
  BLADE_PASSING_BASE_HZ: 18 * 2500 / 60, // ~750 Hz at 100% N1
  TURBINE_STAGES: 3,
  EXHAUST_VELOCITY_MAX: 450, // m/s at max thrust
};

const SR = 48000; // AudioWorklet sample rate (global)

/**
 * Enhanced GEnX-1B Audio Processor
 */
class AircraftAudioProcessor implements AudioWorkletProcessor {
  private sampleRate = SR;
  private telemetryBuffer: TelemetryBuffer;
  private rng: FastRandom;
  private pinkNoise: PinkNoise;

  // Filters - Physics-based frequencies from reference spectrum
  private cockpitLPF: Biquad;
  private engineCoreLPF: Biquad;      // Core rumble: 60-120 Hz
  private fanBPF: Biquad;              // Blade passing: ~290 Hz at recorded N1
  private turbineLPF: Biquad;          // Turbine whine: 2.6-3 kHz
  private exhaustBPF: Biquad;          // Exhaust rush: 2-5 kHz
  private windLPF: Biquad;             // Wind noise
  private dragBPF: Biquad;             // Gear/flap drag
  private actuatorBPF: Biquad;         // Flaps actuator
  private gearDoorBPF: Biquad;         // Gear doors
  private gearHydraulicBPF: Biquad;    // Gear hydraulic

  // Smoothers - Time constants matched to physics
  private n1Smoother: OnePole;         // Fan spool: ~15 Hz (67ms time constant)
  private n2Smoother: OnePole;         // Core spool: ~12 Hz (83ms)
  private airspeedSmoother: OnePole;   // Wind response: ~5 Hz
  private flapsPosSmoother: OnePole;   // Flaps: ~8 Hz
  private gearPosSmoother: OnePole;    // Gear: ~6 Hz
  private masterGainSmoother: OnePole;

  // Oscillator phases - 18 fan blades + 3 turbine stages
  private fanPhases: Float32Array;
  private turbinePhases: Float32Array;
  private actuatorPhase = 0;
  private gearHydraulicPhase = 0;

  // Pink noise states per layer
  private pinkStates: { [key: string]: Float32Array } = {};

  // Transition detection state
  private prevFlapsMoving = false;
  private prevGearMoving = false;
  private prevGearPos = 1;
  private flapsThudTimer = 0;
  private gearClunkTimer = 0;
  private gearDoorTriggered = false;

  // Transient filters (lazily initialized)
  private flapsThudLpf: Biquad | null = null;
  private gearClunkBPF: Biquad | null = null;
  private gearClunkLPF: Biquad | null = null;

  static get parameterDescriptors(): AudioParamDescriptor[] {
    return [
      { name: 'masterGain', defaultValue: 0.5, minValue: 0, maxValue: 2 },
      { name: 'cockpitLPFFreq', defaultValue: 950, minValue: 200, maxValue: 5000 },
      { name: 'cockpitLPFQ', defaultValue: 1.5, minValue: 0.5, maxValue: 10 },
    ];
  }

  constructor(options: AudioWorkletNodeOptions) {
    // @ts-ignore - sampleRate is global in AudioWorkletGlobalScope
    this.sampleRate = sampleRate || 48000;

    const sab = options.processorOptions?.telemetryBuffer as SharedArrayBuffer | undefined;
    this.telemetryBuffer = new TelemetryBuffer(sab);

    this.rng = new FastRandom(Date.now() + Math.random() * 10000);
    this.pinkNoise = new PinkNoise();

    // Initialize filters with physics-based parameters
    this.cockpitLPF = new Biquad();
    this.engineCoreLPF = new Biquad();
    this.fanBPF = new Biquad();
    this.turbineLPF = new Biquad();
    this.exhaustBPF = new Biquad();
    this.windLPF = new Biquad();
    this.dragBPF = new Biquad();
    this.actuatorBPF = new Biquad();
    this.gearDoorBPF = new Biquad();
    this.gearHydraulicBPF = new Biquad();

    // Initialize smoothers with physics-based time constants
    this.n1Smoother = new OnePole(); this.n1Smoother.setFreq(15, this.sampleRate);
    this.n2Smoother = new OnePole(); this.n2Smoother.setFreq(12, this.sampleRate);
    this.airspeedSmoother = new OnePole(); this.airspeedSmoother.setFreq(5, this.sampleRate);
    this.flapsPosSmoother = new OnePole(); this.flapsPosSmoother.setFreq(8, this.sampleRate);
    this.gearPosSmoother = new OnePole(); this.gearPosSmoother.setFreq(6, this.sampleRate);
    this.masterGainSmoother = new OnePole(); this.masterGainSmoother.setFreq(30, this.sampleRate);

    // Oscillator phases - 18 fan blades with slight detune
    this.fanPhases = new Float32Array(18);
    for (let i = 0; i < 18; i++) {
      // Detune ±1% for natural blade variation
      this.fanPhases[i] = Math.random() * 2 * Math.PI;
    }

    // 3 turbine stages
    this.turbinePhases = new Float32Array(3);
    for (let i = 0; i < 3; i++) {
      this.turbinePhases[i] = Math.random() * 2 * Math.PI;
    }

    // Initialize pink noise states
    const layers = ['core', 'fan', 'turbine', 'exhaust', 'wind', 'drag', 'actuator', 'gearDoor', 'gearHydraulic'];
    for (const layer of layers) {
      this.pinkStates[layer] = new Float32Array(7);
    }

    this.updateFilters(950, 1.5);
  }

  private updateFilters(cockpitFreq: number, cockpitQ: number): void {
    this.cockpitLPF.setLP(cockpitFreq, cockpitQ, this.sampleRate);
    // Core rumble: 60-120 Hz (very strong in reference)
    this.engineCoreLPF.setLP(120, 2.5, this.sampleRate);
    // Fan blade passing: reference shows ~290 Hz at recorded N1
    this.fanBPF.setBP(290, 3, this.sampleRate);
    // Turbine whine: reference shows 2.6-3 kHz
    this.turbineLPF.setLP(3500, 1.5, this.sampleRate);
    // Exhaust: broadband 2-5 kHz
    this.exhaustBPF.setBP(2500, 1.5, this.sampleRate);
    this.windLPF.setLP(500, 1, this.sampleRate);
    this.dragBPF.setBP(250, 2, this.sampleRate);
    this.actuatorBPF.setBP(260, 3, this.sampleRate);
    this.gearDoorBPF.setBP(4000, 2, this.sampleRate);
    this.gearHydraulicBPF.setBP(500, 2, this.sampleRate);
  }

  parameterChanged(_name: string, _index: number, _newValue: number): void {}

  process(_inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    const output = outputs[0];
    const channelCount = output.length;
    const blockSize = output[0].length;

    const telemetry = this.telemetryBuffer.readTelemetry();

    // Smooth telemetry with physics-based time constants
    const n1 = this.n1Smoother.process(telemetry.n1);
    const n2 = this.n2Smoother.process(telemetry.n2);
    const airspeed = this.airspeedSmoother.process(telemetry.airspeedKnots);
    const flapsPos = this.flapsPosSmoother.process(telemetry.flapsPosition);
    const gearPos = this.gearPosSmoother.process(telemetry.gearPosition);

    const masterGain = parameters.masterGain?.[0] ?? 0.5;

    const cockpitFreq = parameters.cockpitLPFFreq?.[0] ?? 950;
    const cockpitQ = parameters.cockpitLPFQ?.[0] ?? 1.5;
    this.cockpitLPF.setLP(cockpitFreq, cockpitQ, this.sampleRate);

    // Detect transitions for transient synthesis
    const flapsMoving = telemetry.flapsMoving;
    const gearMoving = telemetry.gearMoving;
    const flapsTransition = this.prevFlapsMoving && !flapsMoving;
    const gearTransition = this.prevGearMoving && !gearMoving;
    const gearDoorsClosing = this.prevGearPos > 0.05 && gearPos <= 0.05 && !gearMoving;
    const gearDoorsOpening = this.prevGearPos <= 0.05 && gearPos > 0.05 && !gearMoving;
    const gearUplock = this.prevGearPos > 0.01 && gearPos <= 0.01 && !gearMoving;
    const gearDownlock = this.prevGearPos < 0.99 && gearPos >= 0.99 && !gearMoving;

    this.prevFlapsMoving = flapsMoving;
    this.prevGearMoving = gearMoving;
    this.prevGearPos = gearPos;

    if (flapsTransition) this.flapsThudTimer = 0;
    if (gearTransition || gearUplock || gearDownlock) this.gearClunkTimer = 0;
    if (gearDoorsClosing || gearDoorsOpening) this.gearDoorTriggered = true;
    else this.gearDoorTriggered = false;

    // Generate audio for each sample
    for (let i = 0; i < blockSize; i++) {
      if (telemetry.isPaused) {
        for (let ch = 0; ch < channelCount; ch++) output[ch][i] = 0;
        continue;
      }

      let sample = 0;

      // ============================================================
      // ENGINE CORE RUMBLE (60-120 Hz) - Very strong in reference
      // ============================================================
      if (n2 > 0.01) {
        // Core frequency: 60 Hz at idle to 120 Hz at max N2
        // Strong harmonics up to 5th order per reference spectrum
        const coreFundamental = 60 + n2 * 60; // 60-120 Hz
        this.engineCoreLPF.setLP(coreFundamental * 2, 2.5, this.sampleRate);
        
        // Multi-layer pink noise for richer texture
        const pink1 = this.getPinkNoise('core1');
        const pink2 = this.getPinkNoise('core2');
        const core = this.engineCoreLPF.process(pink1 * 0.7 + pink2 * 0.3) * Math.pow(n2, 1.5) * 0.18;
        
        // Add 2nd/3rd harmonic content from reference spectrum
        const harmonic2 = Math.sin(2 * Math.PI * coreFundamental * 2 * i / this.sampleRate) * 0.05 * n2;
        const harmonic3 = Math.sin(2 * Math.PI * coreFundamental * 3 * i / this.sampleRate) * 0.03 * n2;
        
        sample += core + harmonic2 + harmonic3;
      }

      // ============================================================
      // FAN BLADE PASSING (18 blades) - Reference: ~290 Hz peak
      // ============================================================
      if (n1 > 0.15) {
        // Physics: BPF = N1_fan * 18 blades / 60
        // GEnX fan max RPM ~2500, so BPF_max = 18 * 2500 / 60 = 750 Hz
        // Reference recording shows ~290 Hz => N1_fan ~ 38%
        const fanRPM = n1 * GENX_CONSTANTS.FAN_MAX_RPM;
        const bladePassFreq = fanRPM * GENX_CONSTANTS.FAN_BLADES / 60; // 18 * RPM / 60
        
        // Dynamic BPF tracking blade passing frequency
        this.fanBPF.setBP(Math.min(bladePassFreq * 1.5, this.sampleRate * 0.45), 3, this.sampleRate);
        
        // Fade in above 30% N1 (smooth onset per reference)
        const fadeIn = Math.max(0, (n1 - 0.3) / 0.4); // 0.3 to 0.7
        
        if (fadeIn > 0) {
          let fanSum = 0;
          for (let b = 0; b < 18; b++) {
            // Slight detune per blade (±0.8%) for natural variation
            const detune = 1 + (b - 8.5) * 0.0008;
            const phaseInc = (bladePassFreq * detune * 2 * Math.PI) / this.sampleRate;
            this.fanPhases[b] += phaseInc;
            if (this.fanPhases[b] >= 2 * Math.PI) this.fanPhases[b] -= 2 * Math.PI;

            // Pulse wave with duty cycle matching blade geometry
            // Blade passing creates sharp pulses, not pure sine
            const pulseWidth = 0.15; // Narrow pulse for sharp blade passing
            const pulse = this.fanPhases[b] < pulseWidth * 2 * Math.PI ? 1 : -0.15;
            fanSum += pulse * detune * Math.pow(fadeIn, 1.2);
          }
          fanSum /= 18;

          // Mild saturation (tanh) matching reference distortion
          fanSum = Math.tanh(fanSum * 2.5) * 0.4;
          
          // BPF + harmonic series for richness
          this.fanBPF.setBP(Math.min(bladePassFreq * 2, this.sampleRate * 0.45), 3, this.sampleRate);
          const fanOut = this.fanBPF.process(fanSum) * Math.pow(n1, 1.1) * 0.28;
          
          // Add 2x/3x harmonics for richness (reference shows harmonics)
          const harmonic2 = Math.sin(2 * Math.PI * bladePassFreq * 2 * i / this.sampleRate) * 0.08 * n1 * fadeIn;
          const harmonic3 = Math.sin(2 * Math.PI * bladePassFreq * 3 * i / this.sampleRate) * 0.05 * n1 * fadeIn;
          
          sample += fanOut + harmonic2 + harmonic3;
        }
      }

      // ============================================================
      // TURBINE WHINE - Reference: 2.6-3 kHz with harmonics
      // ============================================================
      if (n2 > 0.08) {
        // Physics: HP turbine stages create whine at harmonics of HP spool speed
        // HP spool ~10000 RPM max => 167 Hz fundamental
        // But whine is at much higher frequencies due to blade counts
        // Reference: 2.6-3 kHz strong, with harmonics up to 8 kHz
        
        const baseTurbineFreq = 1800 + n2 * 1800; // 1.8-3.6 kHz
        
        this.turbineLPF.setLP(4000, 1.5, this.sampleRate);
        
        let turbineSum = 0;
        for (let t = 0; t < 3; t++) {
          // 3 turbine stages with slight detune
          const freq = baseTurbineFreq * (1 + t * 0.02) * (1 + n2 * 0.25);
          const phaseInc = (freq * 2 * Math.PI) / this.sampleRate;
          this.turbinePhases[t] += phaseInc;
          if (this.turbinePhases[t] >= 2 * Math.PI) this.turbinePhases[t] -= 2 * Math.PI;
          
          // Add slight amplitude modulation for realism
          const am = 1 + 0.1 * Math.sin(i * 0.003 + t);
          turbineSum += Math.sin(this.turbinePhases[t]) * am;
        }
        
        const turbine = this.turbineLPF.process(turbineSum / 3) * Math.pow(n2, 1.8) * 0.1;
        
        // Add strong 2nd/3rd harmonics per reference
        const h2 = Math.sin(2 * Math.PI * (1800 + n2 * 1800) * 2 * i / this.sampleRate) * 0.06 * Math.pow(n2, 2);
        const h3 = Math.sin(2 * Math.PI * (1800 + n2 * 1800) * 3 * i / this.sampleRate) * 0.04 * Math.pow(n2, 2);
        
        sample += turbine + h2 + h3;
      }

      // ============================================================
      // JET EXHAUST RUSH - Reference: 2-5 kHz broadband
      // ============================================================
      if (n1 > 0.03) {
        const pink = this.getPinkNoise('exhaust');
        // Exhaust frequency content shifts with N1
        const exhaustCenter = 1500 + n1 * 3000; // 1.5-4.5 kHz
        const exhaustBW = 800 + n1 * 1200; // Q changes with velocity
        this.exhaustBPF.setBP(Math.min(exhaustCenter, this.sampleRate * 0.4), exhaustCenter / exhaustBW, this.sampleRate);
        
        // Exponential gain curve matching reference
        const exhaustGain = Math.exp(n1 * 2.5 - 2.5) * 0.18;
        const exhaust = this.exhaustBPF.process(pink) * exhaustGain;
        
        // Add high-frequency detail
        const detail = this.getPinkNoise('exhaustDetail') * 0.03 * n1;
        
        sample += exhaust + detail;
      }

      // ============================================================
      // AIRFRAME WIND - Physics-based scaling
      // ============================================================
      if (airspeed > 5) {
        const pink = this.getPinkNoise('wind');
        // Wind spectrum shifts up with airspeed^2
        const speedRatio = Math.min(1, airspeed / 500);
        const windFreq = 150 + speedRatio * speedRatio * 3000; // 150 Hz to 3.15 kHz
        this.windLPF.setLP(Math.min(windFreq, this.sampleRate * 0.4), 1, this.sampleRate);
        
        const windGain = Math.pow(speedRatio, 1.8) * 0.15;
        const wind = this.windLPF.process(pink) * windGain;
        
        // Turbulence modulation from gear/flaps
        const turbAmount = (gearPos + flapsPos) * 0.5;
        if (turbAmount > 0.01) {
          const turb = this.getPinkNoise('turb') * 0.02 * turbAmount * speedRatio;
          sample += turb;
        }
        
        sample += wind;
      }

      // ============================================================
      // GEAR/FLAP DRAG
      // ============================================================
      const dragPos = (gearPos + flapsPos) * 0.5;
      if (dragPos > 0.01 && airspeed > 10) {
        const pink = this.getPinkNoise('drag');
        this.dragBPF.setBP(250, 2, this.sampleRate);
        const dragGain = dragPos * Math.pow(airspeed / 500, 2) * 0.1;
        const turb = 1 + 0.2 * Math.sin(i * 0.01);
        const drag = this.dragBPF.process(pink) * dragGain * turb;
        sample += drag;
      }

      // ============================================================
      // FLAPS ACTUATOR - Motor hum + detent thuds
      // ============================================================
      if (flapsMoving) {
        // Motor hum at 260 Hz with 12 Hz LFO
        this.actuatorPhase += (260 * 2 * Math.PI) / this.sampleRate;
        if (this.actuatorPhase >= 2 * Math.PI) this.actuatorPhase -= 2 * Math.PI;
        
        const motor = Math.sin(this.actuatorPhase);
        const am = 0.85 + 0.15 * Math.sin(i * 0.005);
        this.actuatorBPF.setBP(260, 3, this.sampleRate);
        const motorOut = this.actuatorBPF.process(motor * am * 0.12);
        sample += motorOut;
      }

      // Flaps thud on transition (50ms decaying 140 Hz + noise click)
      if (this.flapsThudTimer < 0.05) {
        this.flapsThudTimer += 1 / this.sampleRate;
        const progress = this.flapsThudTimer / 0.05;
        const envelope = Math.exp(-progress * 10);
        
        // 140 Hz decaying sine
        const thudSine = Math.sin(2 * Math.PI * 140 * this.flapsThudTimer) * envelope;
        // Noise click
        const thudClick = this.getPinkNoise('flapsThud') * envelope * 0.5;
        // LowPass
        this.flapsThudLpf = this.flapsThudLpf || new Biquad();
        this.flapsThudLpf.setLP(500, 0.707, this.sampleRate);
        const thud = this.flapsThudLpf.process((thudSine + thudClick) * 0.18);
        sample += thud;
      }

      // ============================================================
      // LANDING GEAR SEQUENCE
      // ============================================================
      if (gearMoving) {
        const cyclePos = gearPos; // 0 to 1
        
        // Gear doors (0-0.05 and 0.95-1.0)
        if (cyclePos < 0.05 || cyclePos > 0.95) {
          const doorIntensity = cyclePos < 0.05 ? cyclePos / 0.05 : (1 - cyclePos) / 0.05;
          const pink = this.getPinkNoise('gearDoor');
          this.gearDoorBPF.setBP(4000, 2, this.sampleRate);
          const doorHiss = this.gearDoorBPF.process(pink) * doorIntensity * 0.08;
          sample += doorHiss;
        }

        // Hydraulic transit (0.05 - 0.95)
        if (cyclePos >= 0.05 && cyclePos <= 0.95) {
          // Hydraulic whine pitch varies with load
          const loadFactor = 1 - gearPos * 0.3;
          const hydFreq = 400 + 250 * loadFactor;
          const phaseInc = (hydFreq * 2 * Math.PI) / this.sampleRate;
          this.gearHydraulicPhase += phaseInc;
          if (this.gearHydraulicPhase >= 2 * Math.PI) this.gearHydraulicPhase -= 2 * Math.PI;

          const pink = this.getPinkNoise('gearHydraulic');
          this.gearHydraulicBPF.setBP(hydFreq, 2, this.sampleRate);
          const hydraulic = this.gearHydraulicBPF.process(
            Math.sin(this.gearHydraulicPhase) * 0.08 + pink * 0.04
          );
          sample += hydraulic;
        }
      }

      // Gear door transient (crossing 0.05 threshold)
      if (this.gearDoorTriggered) {
        const pink = this.getPinkNoise('gearDoor');
        this.gearDoorBPF.setBP(4000, 2, this.sampleRate);
        const door = this.gearDoorBPF.process(pink) * 0.15;
        sample += door;
      }

      // Gear uplock/downlock clunk (40ms: 95 Hz sine + filtered noise)
      if (this.gearClunkTimer < 0.04) {
        this.gearClunkTimer += 1 / this.sampleRate;
        const progress = this.gearClunkTimer / 0.04;
        const envelope = Math.exp(-progress * 12);
        
        const clunkSine = Math.sin(2 * Math.PI * 95 * this.gearClunkTimer) * envelope;
        const clunkNoise = this.getPinkNoise('gearClunk') * envelope * 0.4;
        
        this.gearClunkBPF = this.gearClunkBPF || new Biquad();
        this.gearClunkBPF.setBP(95, 3, this.sampleRate);
        this.gearClunkLPF = this.gearClunkLPF || new Biquad();
        this.gearClunkLPF.setLP(800, 0.707, this.sampleRate);
        
        const clunk = this.gearClunkLPF.process(this.gearClunkBPF.process(clunkSine + clunkNoise) * 0.25);
        sample += clunk;
      }

      // ============================================================
      // COCKPIT LOWPASS (950 Hz per reference)
      // ============================================================
      if (telemetry.isCockpitView) {
        sample = this.cockpitLPF.process(sample);
      }

      // Master gain
      sample *= masterGain;

      // Write to all output channels
      for (let ch = 0; ch < channelCount; ch++) {
        output[ch][i] = sample;
      }
    }

    return true;
  }

  private getPinkNoise(layer: string): number {
    const state = this.pinkStates[layer];
    if (!state) {
      this.pinkStates[layer] = new Float32Array(7);
    }
    return this.pinkNoise.next(this.rng);
  }
}

// Register the processor
(audioWorkletGlobal.registerProcessor)('aircraft-audio-processor', AircraftAudioProcessor);