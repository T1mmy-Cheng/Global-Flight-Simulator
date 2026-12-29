/**
 * Aircraft Audio Engine - Main Entry Point
 * High-level API for the procedural aircraft audio synthesis
 */

export { AircraftAudioEngine, createAircraftAudioEngine, createTelemetry } from './AudioWorklet/register.js';
export type { Telemetry, AudioEngineConfig, AircraftAudioEngineOptions } from './AudioWorklet/register.js';

// Re-export utilities
export * from './utils/math.js';
export * from './utils/params.js';
export * from './synthesis/noise.js';
export * from './synthesis/filters.js';
export * from './synthesis/oscillators.js';
export * from './synthesis/envelopes.js';