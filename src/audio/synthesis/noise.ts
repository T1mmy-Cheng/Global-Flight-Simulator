/**
 * Noise generators for procedural audio synthesis
 * All generators are stateless functions suitable for AudioWorklet
 */

/**
 * Linear Congruential Generator for fast pseudo-random numbers
 * Returns values in [-1, 1]
 */
export class FastRandom {
  private seed: number;

  constructor(seed: number = Date.now()) {
    this.seed = seed | 0;
  }

  /** Get next random float in [-1, 1] */
  next(): number {
    // LCG constants (from Numerical Recipes)
    this.seed = (this.seed * 1664525 + 1013904223) | 0;
    // Convert to float in [-1, 1]
    return (this.seed / 2147483648) * 2 - 1;
  }

  /** Get next random float in [0, 1] */
  nextFloat(): number {
    this.seed = (this.seed * 1664525 + 1013904223) | 0;
    return this.seed / 4294967296;
  }

  /** Set seed */
  setSeed(seed: number): void {
    this.seed = seed | 0;
  }
}

/**
 * White noise generator
 */
export function whiteNoise(random: FastRandom): number {
  return random.next();
}

/**
 * Pink noise generator using Paul Kellet's approximation
 * Coefficients for 3dB/octave rolloff
 */
export function pinkNoise(random: FastRandom, state: number[]): number {
  const white = random.next();
  state[0] = 0.99886 * state[0] + white * 0.0555179;
  state[1] = 0.99332 * state[1] + white * 0.0750759;
  state[2] = 0.96900 * state[2] + white * 0.1538520;
  state[3] = 0.86650 * state[3] + white * 0.3104856;
  state[4] = 0.55000 * state[4] + white * 0.5329522;
  state[5] = -0.7616 * state[5] - white * 0.0168980;
  const sum = state[0] + state[1] + state[2] + state[3] + state[4] + state[5] + state[6];
  state[6] = white * 0.115926;
  return sum * 0.11; // Normalize to roughly [-1, 1]
}

/**
 * Initialize pink noise state array
 */
export function createPinkNoiseState(): number[] {
  return [0, 0, 0, 0, 0, 0, 0];
}

/**
 * Brownian (red) noise - 6dB/octave rolloff
 * Simple integration of white noise
 */
export function brownNoise(random: FastRandom, lastValue: number, leak: number = 0.999): number {
  const white = random.next();
  return lastValue * leak + white * 0.02;
}

/**
 * Blue noise - +3dB/octave (high frequency emphasis)
 * Difference of white noise
 */
export function blueNoise(random: FastRandom, lastValue: number): number {
  const white = random.next();
  const diff = white - lastValue;
  return diff;
}

/**
 * Violet noise - +6dB/octave
 */
export function violetNoise(random: FastRandom, lastValue: number, lastLastValue: number): number {
  const white = random.next();
  return white - 2 * lastValue + lastLastValue;
}

/**
 * Band-limited noise using filtered white noise
 * For more controllable spectral content
 */
export function bandNoise(
  _random: FastRandom,
  _state: number[],
  _centerFreq: number,
  _bandwidth: number,
  _sampleRate: number
): number {
  // Simple resonant bandpass using two biquads
  // This is a placeholder - real implementation would use proper filter
  return 0;
}

/**
 * Turbulence noise - modulated pink noise for wind/gusts
 * Adds low-frequency amplitude modulation
 */
export function turbulenceNoise(
  random: FastRandom,
  pinkState: number[],
  modPhase: number,
  modRate: number,
  dt: number
): { noise: number; phase: number } {
  const pink = pinkNoise(random, pinkState);
  modPhase += modRate * dt;
  const mod = 0.7 + 0.3 * Math.sin(modPhase); // 0.4 to 1.0
  return { noise: pink * mod, phase: modPhase };
}

/**
 * Create initial noise states for a voice
 */
export interface NoiseStates {
  pink: number[];
  brown: number;
  blue: number;
  violet1: number;
  violet2: number;
}

export function createNoiseStates(): NoiseStates {
  return {
    pink: createPinkNoiseState(),
    brown: 0,
    blue: 0,
    violet1: 0,
    violet2: 0,
  };
}

/**
 * Velocity noise for doppler/turbulence effects
 * Generates smooth random velocity variations
 */
export class VelocityNoise {
  private value: number = 0;
  private target: number = 0;
  private rate: number;

  constructor(rate: number = 0.5) {
    this.rate = rate;
  }

  update(dt: number): number {
    // Occasionally pick new target
    if (Math.random() < this.rate * dt) {
      this.target = (Math.random() - 0.5) * 2;
    }
    // Smooth towards target
    this.value += (this.target - this.value) * Math.min(1, dt * 2);
    return this.value;
  }

  setRate(rate: number): void {
    this.rate = rate;
  }
}