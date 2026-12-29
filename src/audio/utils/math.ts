/**
 * Math utilities for audio DSP
 */

/**
 * Linear interpolation
 */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Smoothstep interpolation (cubic)
 */
export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Smootherstep interpolation (quintic)
 */
export function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Exponential approach (for parameter smoothing)
 * Returns the factor to multiply current value by to approach target in dt seconds
 */
export function expApproach(current: number, target: number, tau: number, dt: number): number {
  if (tau <= 0) return target;
  const factor = Math.exp(-dt / tau);
  return current * factor + target * (1 - factor);
}

/**
 * Convert Hz to radians per sample
 */
export function hzToRadPerSample(hz: number, sampleRate: number): number {
  return (hz * 2 * Math.PI) / sampleRate;
}

/**
 * Convert radians per sample to Hz
 */
export function radPerSampleToHz(rad: number, sampleRate: number): number {
  return (rad * sampleRate) / (2 * Math.PI);
}

/**
 * Clamp value between min and max
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Map value from one range to another
 */
export function mapRange(value: number, inMin: number, inMax: number, outMin: number, outMax: number): number {
  return outMin + (outMax - outMin) * ((value - inMin) / (inMax - inMin));
}

/**
 * Generate a random float between min and max
 */
export function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/**
 * Generate a random value with Gaussian distribution (Box-Muller)
 */
export function randomGaussian(mean: number = 0, stdDev: number = 1): number {
  const u1 = Math.random();
  const u2 = Math.random();
  const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return z0 * stdDev + mean;
}

/**
 * Smooth a value towards target with critical damping
 * Returns new value and new velocity
 */
export function springDamper(
  current: number,
  target: number,
  velocity: number,
  stiffness: number,
  damping: number,
  dt: number
): { value: number; velocity: number } {
  const f = -stiffness * (current - target) - damping * velocity;
  const newVelocity = velocity + f * dt;
  const newValue = current + newVelocity * dt;
  return { value: newValue, velocity: newVelocity };
}

/**
 * Convert MIDI note to frequency
 */
export function midiToHz(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Convert frequency to MIDI note
 */
export function hzToMidi(hz: number): number {
  return 69 + 12 * Math.log2(hz / 440);
}

/**
 * Wrap phase to [0, 2π)
 */
export function wrapPhase(phase: number): number {
  return phase - Math.floor(phase / (2 * Math.PI)) * 2 * Math.PI;
}

/**
 * Polynomial smoothstep (configurable order)
 */
export function polySmoothstep(x: number, order: number = 3): number {
  x = clamp(x, 0, 1);
  if (order === 1) return x;
  if (order === 2) return x * x * (3 - 2 * x);
  if (order === 3) return x * x * x * (x * (x * 6 - 15) + 10);
  // General case using Bernstein polynomials
  let result = 0;
  for (let k = 0; k <= order; k++) {
    const binom = binomialCoeff(2 * order, k);
    result += binom * Math.pow(x, k) * Math.pow(1 - x, 2 * order - k);
  }
  return result;
}

function binomialCoeff(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  k = Math.min(k, n - k);
  let result = 1;
  for (let i = 1; i <= k; i++) {
    result = result * (n - i + 1) / i;
  }
  return result;
}