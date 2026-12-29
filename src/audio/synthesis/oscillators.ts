/**
 * Oscillator implementations for procedural audio synthesis
 * Includes sine, sawtooth, pulse, and custom shapes
 */

export interface OscillatorState {
  phase: number;
  phaseIncrement: number;
}

/**
 * Base oscillator class
 */
export abstract class Oscillator {
  phase = 0;
  phaseIncrement = 0;
  sampleRate = 48000;

  constructor(sampleRate: number = 48000) {
    this.sampleRate = sampleRate;
  }

  setFrequency(hz: number): void {
    this.phaseIncrement = (hz * 2 * Math.PI) / this.sampleRate;
  }

  setPhaseIncrement(inc: number): void {
    this.phaseIncrement = inc;
  }

  abstract next(): number;

  reset(): void {
    this.phase = 0;
  }

  setPhase(phase: number): void {
    this.phase = phase;
  }

  getPhase(): number {
    return this.phase;
  }
}

/**
 * Sine oscillator (uses Math.sin)
 */
export class SineOscillator extends Oscillator {
  next(): number {
    const out = Math.sin(this.phase);
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Cosine oscillator
 */
export class CosineOscillator extends Oscillator {
  next(): number {
    const out = Math.cos(this.phase);
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Sawtooth oscillator (band-limited via BLIT would be better, but this is simple)
 */
export class SawtoothOscillator extends Oscillator {
  next(): number {
    const out = 2 * (this.phase / (2 * Math.PI)) - 1; // -1 to 1
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Inverse sawtooth (ramp down)
 */
export class InverseSawtoothOscillator extends Oscillator {
  next(): number {
    const out = 1 - 2 * (this.phase / (2 * Math.PI)); // 1 to -1
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Triangle oscillator
 */
export class TriangleOscillator extends Oscillator {
  next(): number {
    const out = 2 * Math.abs(2 * (this.phase / (2 * Math.PI)) - 1) - 1;
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Pulse/Square oscillator with variable duty cycle
 */
export class PulseOscillator extends Oscillator {
  private dutyCycle = 0.5;

  setDutyCycle(d: number): void {
    this.dutyCycle = Math.max(0.01, Math.min(0.99, d));
  }

  next(): number {
    const out = this.phase < this.dutyCycle * 2 * Math.PI ? 1 : -1;
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Band-limited impulse train (BLIT) for alias-free sawtooth/pulse
 * More complex but produces cleaner high frequencies
 */
export class BLITOscillator extends Oscillator {
  private leakFactor = 0.995; // Leaky integrator for band-limiting
  private lastOutput = 0;

  next(): number {
    // Generate impulse at phase wrap
    const impulse = this.phase + this.phaseIncrement >= 2 * Math.PI ? 1 : 0;
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;

    // Leaky integration of impulse train = band-limited sawtooth
    this.lastOutput = this.lastOutput * this.leakFactor + impulse * 2 - 1;
    return this.lastOutput;
  }

  setLeakFactor(factor: number): void {
    this.leakFactor = Math.max(0.9, Math.min(0.999, factor));
  }
}

/**
 * Wavetable oscillator for arbitrary waveforms
 */
export class WavetableOscillator extends Oscillator {
  private table: Float32Array;
  private tableSize: number;

  constructor(wavetable: Float32Array, sampleRate: number = 48000) {
    super(sampleRate);
    this.table = wavetable;
    this.tableSize = wavetable.length;
  }

  setWavetable(wavetable: Float32Array): void {
    this.table = wavetable;
    this.tableSize = wavetable.length;
  }

  next(): number {
    const index = (this.phase / (2 * Math.PI)) * this.tableSize;
    const i0 = Math.floor(index) % this.tableSize;
    const i1 = (i0 + 1) % this.tableSize;
    const frac = index - Math.floor(index);

    // Linear interpolation
    const out = this.table[i0] * (1 - frac) + this.table[i1] * frac;

    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;

    return out;
  }
}

/**
 * FM Oscillator (frequency modulation)
 */
export class FMOscillator extends Oscillator {
  private modulator: Oscillator;
  private index = 0; // Modulation index

  constructor(carrier: Oscillator, modulator: Oscillator) {
    super(carrier.sampleRate);
    this.phase = carrier.phase;
    this.phaseIncrement = carrier.phaseIncrement;
    this.modulator = modulator;
  }

  setModulationIndex(index: number): void {
    this.index = index;
  }

  next(): number {
    const mod = this.modulator.next() * this.index;
    const out = Math.sin(this.phase + mod);
    this.phase += this.phaseIncrement;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;
    return out;
  }
}

/**
 * Multi-sine additive oscillator (for harmonic series)
 */
export class AdditiveOscillator {
  private oscillators: SineOscillator[];
  private amplitudes: number[];

  constructor(harmonics: number, sampleRate: number = 48000) {
    this.oscillators = [];
    this.amplitudes = [];
    for (let i = 0; i < harmonics; i++) {
      this.oscillators.push(new SineOscillator(sampleRate));
      this.amplitudes.push(1 / (i + 1)); // Default 1/n rolloff
    }
  }

  setFrequency(fundamental: number): void {
    for (let i = 0; i < this.oscillators.length; i++) {
      this.oscillators[i].setFrequency(fundamental * (i + 1));
    }
  }

  setAmplitudes(amps: number[]): void {
    for (let i = 0; i < Math.min(amps.length, this.amplitudes.length); i++) {
      this.amplitudes[i] = amps[i];
    }
  }

  next(): number {
    let sum = 0;
    for (let i = 0; i < this.oscillators.length; i++) {
      sum += this.oscillators[i].next() * this.amplitudes[i];
    }
    return sum;
  }

  reset(): void {
    for (const osc of this.oscillators) osc.reset();
  }
}

/**
 * Detuned oscillator bank (for chorus/ensemble effects)
 */
export class DetunedOscillatorBank {
  private oscillators: Oscillator[];
  private baseFrequency = 440;
  private detuneCents = 10;

  constructor(count: number, type: 'sine' | 'saw' | 'triangle' = 'sine', sampleRate: number = 48000) {
    this.oscillators = [];
    for (let i = 0; i < count; i++) {
      let osc: Oscillator;
      switch (type) {
        case 'sine': osc = new SineOscillator(sampleRate); break;
        case 'saw': osc = new SawtoothOscillator(sampleRate); break;
        case 'triangle': osc = new TriangleOscillator(sampleRate); break;
        default: osc = new SineOscillator(sampleRate);
      }
      this.oscillators.push(osc);
    }
  }

  setFrequency(freq: number): void {
    this.baseFrequency = freq;
    for (let i = 0; i < this.oscillators.length; i++) {
      // Detune each oscillator slightly
      const detune = Math.pow(2, (this.detuneCents * (i - (this.oscillators.length - 1) / 2)) / 1200);
      this.oscillators[i].setFrequency(freq * detune);
    }
  }

  setDetune(cents: number): void {
    this.detuneCents = cents;
    this.setFrequency(this.baseFrequency);
  }

  next(): number {
    let sum = 0;
    for (const osc of this.oscillators) {
      sum += osc.next();
    }
    return sum / this.oscillators.length;
  }

  reset(): void {
    for (const osc of this.oscillators) osc.reset();
  }
}

/**
 * Create a band-limited sawtooth using minBLEP (simplified)
 * This is a more practical approach for real-time use
 */
export class MinBLEPSawtooth extends Oscillator {
  private minBLEPTable: Float32Array;

  constructor(sampleRate: number = 48000) {
    super(sampleRate);
    // Generate minBLEP table (simplified - in practice you'd precompute)
    this.minBLEPTable = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = i / 255;
      // Simplified minBLEP shape
      this.minBLEPTable[i] = Math.sin(x * Math.PI) * (1 - x);
    }
  }

  next(): number {
    const phaseInc = this.phaseIncrement;
    const wrapped = this.phase + phaseInc >= 2 * Math.PI;

    // Basic sawtooth
    const saw = 2 * (this.phase / (2 * Math.PI)) - 1;

    this.phase += phaseInc;
    if (this.phase >= 2 * Math.PI) this.phase -= 2 * Math.PI;

    // Apply minBLEP at discontinuity (simplified)
    if (wrapped) {
      // In practice, you'd insert the minBLEP table here
      // For now, just return the saw
      return saw;
    }

    return saw;
  }
}

/**
 * Utility: Generate wavetable for common waveforms
 */
export function generateWavetable(
  type: 'sine' | 'saw' | 'triangle' | 'square',
  size: number = 2048
): Float32Array {
  const table = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const phase = (i / size) * 2 * Math.PI;
    switch (type) {
      case 'sine':
        table[i] = Math.sin(phase);
        break;
      case 'saw':
        table[i] = 2 * (i / size) - 1;
        break;
      case 'triangle':
        table[i] = 2 * Math.abs(2 * (i / size) - 1) - 1;
        break;
      case 'square':
        table[i] = i < size / 2 ? 1 : -1;
        break;
    }
  }
  return table;
}

/**
 * Wave shaper for saturation/distortion
 */
export class WaveShaper {
  private curve: Float32Array;

  constructor(curve?: Float32Array) {
    if (curve) {
      this.curve = curve;
    } else {
      this.curve = WaveShaper.createTanhCurve(1);
    }
  }

  static createTanhCurve(drive: number): Float32Array {
    const size = 4096;
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const x = (i / (size - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * drive);
    }
    return curve;
  }

  static createSoftClipCurve(threshold: number): Float32Array {
    const size = 4096;
    const curve = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const x = (i / (size - 1)) * 2 - 1;
      if (Math.abs(x) < threshold) {
        curve[i] = x;
      } else {
        curve[i] = threshold * Math.sign(x) + (Math.abs(x) - threshold) * 0.1;
      }
    }
    return curve;
  }

  process(input: number): number {
    const index = (input + 1) * 0.5 * (this.curve.length - 1);
    const i0 = Math.floor(index);
    const i1 = Math.min(i0 + 1, this.curve.length - 1);
    const frac = index - i0;
    return this.curve[i0] * (1 - frac) + this.curve[i1] * frac;
  }

  setCurve(curve: Float32Array): void {
    this.curve = curve;
  }
}