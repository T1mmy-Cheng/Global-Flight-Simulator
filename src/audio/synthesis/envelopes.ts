/**
 * Envelope generators and parameter smoothing for audio synthesis
 */

export interface ADSRParams {
  attack: number;    // seconds
  decay: number;     // seconds
  sustain: number;   // 0-1
  release: number;   // seconds
}

/**
 * ADSR Envelope Generator
 */
export class ADSREnvelope {
  private state: 'idle' | 'attack' | 'decay' | 'sustain' | 'release' = 'idle';
  private value = 0;
  private sampleRate = 48000;
  private params: ADSRParams = { attack: 0.01, decay: 0.1, sustain: 0.7, release: 0.2 };
  private attackRate = 0;
  private decayRate = 0;
  private releaseRate = 0;

  constructor(sampleRate: number = 48000) {
    this.sampleRate = sampleRate;
    this.updateRates();
  }

  setParams(params: Partial<ADSRParams>): void {
    this.params = { ...this.params, ...params };
    this.updateRates();
  }

  setSampleRate(sr: number): void {
    this.sampleRate = sr;
    this.updateRates();
  }

  private updateRates(): void {
    this.attackRate = this.params.attack > 0 ? 1 / (this.params.attack * this.sampleRate) : 1;
    this.decayRate = this.params.decay > 0 ? (1 - this.params.sustain) / (this.params.decay * this.sampleRate) : 1;
    this.releaseRate = this.params.release > 0 ? 1 / (this.params.release * this.sampleRate) : 1;
  }

  noteOn(): void {
    this.state = 'attack';
    this.value = 0;
  }

  noteOff(): void {
    if (this.state !== 'idle') {
      this.state = 'release';
    }
  }

  process(): number {
    switch (this.state) {
      case 'attack':
        this.value += this.attackRate;
        if (this.value >= 1) {
          this.value = 1;
          this.state = this.params.decay > 0 ? 'decay' : 'sustain';
        }
        break;

      case 'decay':
        this.value -= this.decayRate;
        if (this.value <= this.params.sustain) {
          this.value = this.params.sustain;
          this.state = 'sustain';
        }
        break;

      case 'sustain':
        // Hold at sustain level
        break;

      case 'release':
        this.value -= this.releaseRate;
        if (this.value <= 0) {
          this.value = 0;
          this.state = 'idle';
        }
        break;

      case 'idle':
      default:
        this.value = 0;
        break;
    }
    return this.value;
  }

  getValue(): number {
    return this.value;
  }

  getState(): string {
    return this.state;
  }

  reset(): void {
    this.state = 'idle';
    this.value = 0;
  }

  isActive(): boolean {
    return this.state !== 'idle';
  }
}

/**
 * Exponential approach (for smooth parameter transitions)
 * Much faster than ADSR for continuous parameters
 */
export class SmoothedParameter {
  private value = 0;
  private target = 0;
  private tau = 0.1; // time constant in seconds
  private sampleRate = 48000;
  private coefficient = 0;

  constructor(initialValue: number = 0, tau: number = 0.1, sampleRate: number = 48000) {
    this.value = initialValue;
    this.target = initialValue;
    this.tau = tau;
    this.sampleRate = sampleRate;
    this.updateCoefficient();
  }

  setSampleRate(sr: number): void {
    this.sampleRate = sr;
    this.updateCoefficient();
  }

  setTau(tau: number): void {
    this.tau = Math.max(0.001, tau);
    this.updateCoefficient();
  }

  private updateCoefficient(): void {
    // Coefficient for exponential approach: exp(-1 / (tau * sr))
    this.coefficient = Math.exp(-1 / (this.tau * this.sampleRate));
  }

  setTarget(target: number): void {
    this.target = target;
  }

  setValue(value: number): void {
    this.value = value;
    this.target = value;
  }

  getValue(): number {
    return this.value;
  }

  getTarget(): number {
    return this.target;
  }

  /** Process one sample, returns current value */
  process(): number {
    this.value += (this.target - this.value) * (1 - this.coefficient);
    return this.value;
  }

  /** Process without returning (slightly faster) */
  tick(): void {
    this.value += (this.target - this.value) * (1 - this.coefficient);
  }

  /** Check if value is close to target */
  isSettled(threshold: number = 0.001): boolean {
    return Math.abs(this.value - this.target) < threshold;
  }

  reset(value?: number): void {
    if (value !== undefined) {
      this.value = value;
      this.target = value;
    } else {
      this.target = this.value;
    }
  }
}

/**
 * Multi-parameter smoother for telemetry
 */
export class TelemetrySmoother {
  private smoothers: Map<string, SmoothedParameter> = new Map();
  private sampleRate = 48000;

  constructor(sampleRate: number = 48000) {
    this.sampleRate = sampleRate;
  }

  setSampleRate(sr: number): void {
    this.sampleRate = sr;
    for (const smoother of this.smoothers.values()) {
      smoother.setSampleRate(sr);
    }
  }

  addParameter(name: string, initialValue: number, tau: number): void {
    this.smoothers.set(name, new SmoothedParameter(initialValue, tau, this.sampleRate));
  }

  setTarget(name: string, target: number): void {
    const smoother = this.smoothers.get(name);
    if (smoother) smoother.setTarget(target);
  }

  setTau(name: string, tau: number): void {
    const smoother = this.smoothers.get(name);
    if (smoother) smoother.setTau(tau);
  }

  process(): Record<string, number> {
    const result: Record<string, number> = {};
    for (const [name, smoother] of this.smoothers) {
      result[name] = smoother.process();
    }
    return result;
  }

  getValue(name: string): number {
    return this.smoothers.get(name)?.getValue() ?? 0;
  }

  getAllValues(): Record<string, number> {
    const result: Record<string, number> = {};
    for (const [name, smoother] of this.smoothers) {
      result[name] = smoother.getValue();
    }
    return result;
  }

  resetAll(): void {
    for (const smoother of this.smoothers.values()) {
      smoother.reset();
    }
  }
}

/**
 * One-pole lowpass filter for smoothing (very efficient)
 */
export class OnePoleLowpass {
  private y = 0;
  private coefficient = 0;

  constructor(frequency: number = 100, sampleRate: number = 48000) {
    this.setFrequency(frequency, sampleRate);
  }

  setFrequency(freq: number, sampleRate: number = 48000): void {
    // a = exp(-2*pi*fc/fs)
    this.coefficient = Math.exp(-2 * Math.PI * freq / sampleRate);
  }

  setCoefficient(coeff: number): void {
    this.coefficient = Math.max(0, Math.min(1, coeff));
  }

  process(input: number): number {
    this.y = input + this.coefficient * (this.y - input);
    return this.y;
  }

  processBlock(input: Float32Array, output: Float32Array): void {
    for (let i = 0; i < input.length; i++) {
      this.y = input[i] + this.coefficient * (this.y - input[i]);
      output[i] = this.y;
    }
  }

  getValue(): number {
    return this.y;
  }

  reset(value: number = 0): void {
    this.y = value;
  }
}

/**
 * One-pole highpass filter
 */
export class OnePoleHighpass {
  private x1 = 0;
  private y = 0;
  private coefficient = 0;

  constructor(frequency: number = 100, sampleRate: number = 48000) {
    this.setFrequency(frequency, sampleRate);
  }

  setFrequency(freq: number, sampleRate: number = 48000): void {
    this.coefficient = Math.exp(-2 * Math.PI * freq / sampleRate);
  }

  process(input: number): number {
    this.y = this.coefficient * (this.y + input - this.x1);
    this.x1 = input;
    return this.y;
  }

  reset(): void {
    this.x1 = 0;
    this.y = 0;
  }
}

/**
 * Exponential ramp for parameter automation
 */
export class ExpRamp {
  private value = 0;
  private target = 0;
  private rate = 0; // per sample
  private ascending = true;

  constructor(initialValue: number = 0) {
    this.value = initialValue;
    this.target = initialValue;
  }

  setTarget(target: number, timeSeconds: number, sampleRate: number): void {
    this.target = target;
    if (timeSeconds <= 0) {
      this.value = target;
      return;
    }
    const totalSamples = timeSeconds * sampleRate;
    this.rate = Math.abs(target - this.value) / totalSamples;
    this.ascending = target > this.value;
  }

  setValue(value: number): void {
    this.value = value;
    this.target = value;
  }

  process(): number {
    if (this.ascending) {
      this.value = Math.min(this.target, this.value + this.rate);
    } else {
      this.value = Math.max(this.target, this.value - this.rate);
    }
    return this.value;
  }

  isComplete(): boolean {
    return this.ascending ? this.value >= this.target : this.value <= this.target;
  }

  getValue(): number {
    return this.value;
  }
}

/**
 * Slew rate limiter (limits rate of change)
 */
export class SlewLimiter {
  private value = 0;
  private maxRisePerSample = 0;
  private maxFallPerSample = 0;

  constructor(maxRisePerSecond: number, maxFallPerSecond: number, sampleRate: number) {
    this.maxRisePerSample = maxRisePerSecond / sampleRate;
    this.maxFallPerSample = maxFallPerSecond / sampleRate;
  }

  setRates(risePerSecond: number, fallPerSecond: number, sampleRate: number): void {
    this.maxRisePerSample = risePerSecond / sampleRate;
    this.maxFallPerSample = fallPerSecond / sampleRate;
  }

  process(input: number): number {
    const diff = input - this.value;
    if (diff > 0) {
      this.value += Math.min(diff, this.maxRisePerSample);
    } else {
      this.value -= Math.min(-diff, this.maxFallPerSample);
    }
    return this.value;
  }

  setValue(value: number): void {
    this.value = value;
  }

  getValue(): number {
    return this.value;
  }
}

/**
 * Trigger with debounce for event detection
 */
export class Trigger {
  private lastValue = false;
  private debounceTime = 0;
  private debounceRemaining = 0;

  constructor(debounceMs: number = 10, sampleRate: number = 48000) {
    this.setDebounce(debounceMs, sampleRate);
  }

  setDebounce(ms: number, sampleRate: number = 48000): void {
    this.debounceTime = ms / 1000 * sampleRate;
  }

  process(input: boolean): { triggered: boolean; released: boolean } {
    const triggered = input && !this.lastValue && this.debounceRemaining <= 0;
    const released = !input && this.lastValue && this.debounceRemaining <= 0;

    if (triggered || released) {
      this.debounceRemaining = this.debounceTime;
    } else if (this.debounceRemaining > 0) {
      this.debounceRemaining--;
    }

    this.lastValue = input;

    return { triggered, released };
  }

  reset(): void {
    this.lastValue = false;
    this.debounceRemaining = 0;
  }
}

/**
 * Randomized LFO for modulation
 */
export class RandomLFO {
  private value = 0;
  private target = 0;
  private rate = 1; // Hz
  private sampleRate = 48000;
  private samplesUntilNext = 0;
  private depth = 1;
  private offset = 0;

  constructor(rateHz: number = 1, depth: number = 1, offset: number = 0, sampleRate: number = 48000) {
    this.rate = rateHz;
    this.depth = depth;
    this.offset = offset;
    this.sampleRate = sampleRate;
    this.samplesUntilNext = sampleRate / rateHz;
  }

  setRate(hz: number): void {
    this.rate = hz;
    this.samplesUntilNext = this.sampleRate / hz;
  }

  setDepth(depth: number): void {
    this.depth = depth;
  }

  setOffset(offset: number): void {
    this.offset = offset;
  }

  setSampleRate(sr: number): void {
    this.sampleRate = sr;
    this.samplesUntilNext = sr / this.rate;
  }

  process(): number {
    this.samplesUntilNext--;
    if (this.samplesUntilNext <= 0) {
      this.target = (Math.random() * 2 - 1) * this.depth + this.offset;
      this.samplesUntilNext = this.sampleRate / this.rate;
    }

    // Smooth towards target
    this.value += (this.target - this.value) * 0.1;
    return this.value;
  }

  getValue(): number {
    return this.value;
  }
}

/**
 * Peak follower / envelope follower
 */
export class PeakFollower {
  private value = 0;
  private attackCoeff = 0.99;
  private releaseCoeff = 0.999;

  constructor(attackMs: number = 1, releaseMs: number = 100, _sampleRate: number = 48000) {
    this.setTimes(attackMs, releaseMs, _sampleRate);
  }

  setTimes(attackMs: number, releaseMs: number, _sampleRate: number = 48000): void {
    this.attackCoeff = Math.exp(-1000 / (attackMs * _sampleRate));
    this.releaseCoeff = Math.exp(-1000 / (releaseMs * _sampleRate));
  }

  process(input: number): number {
    const absInput = Math.abs(input);
    if (absInput > this.value) {
      this.value = this.attackCoeff * this.value + (1 - this.attackCoeff) * absInput;
    } else {
      this.value = this.releaseCoeff * this.value + (1 - this.releaseCoeff) * absInput;
    }
    return this.value;
  }

  getValue(): number {
    return this.value;
  }

  reset(): void {
    this.value = 0;
  }
}