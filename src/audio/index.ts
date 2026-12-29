/**
 * Audio Module - Main Exports
 */

// Main engine
export { AircraftAudioEngine, createAircraftAudioEngine, createTelemetry } from './AircraftAudioEngine.js';
export type { Telemetry, AudioEngineConfig, AircraftAudioEngineOptions } from './AudioWorklet/register.js';

// Menu music manager
export { MenuMusicManager, menuMusicManager } from './MenuMusicManager.js';

// Utilities (math.ts exports all except dbToGain/gainToDb which are in params.ts)
export * from './utils/math.js';
export * from './utils/params.js';

// Synthesis primitives
export * from './synthesis/noise.js';
export * from './synthesis/filters.js';
export * from './synthesis/oscillators.js';
export * from './synthesis/envelopes.js';

// Test harness (only in development)
export { initTestHarness } from './test/AudioTestHarness.js';