/**
 * Physics Module - Main Exports
 *
 * Headless 6-DoF flight physics engine with RK4 integration.
 * No rendering dependencies - pure TypeScript + gl-matrix.
 */

// Configuration
export * from './aircraft/b787.ts';

// Atmosphere
export {
  getAtmosphere,
  pressureAltitude,
  densityAltitude,
  iasToTas,
  tasToIas,
  casToTas,
  tasToMach,
  tasToEas,
  temperatureDeviation,
  densityRatio,
  pressureRatio,
  temperatureRatio,
  sosRatio,
  viscosityRatio,
} from './atmosphere.ts';
export type { AtmosphereState } from './atmosphere.ts';

// Core Engine
export * from './engine.ts';
