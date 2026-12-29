/**
 * SI <-> Aviation Display Unit Conversions
 */

export const MPS_TO_KNOTS = 1.9438444924406;
export const METERS_TO_FEET = 3.2808398950131;
export const MPS_TO_FPM = 196.85039370079;
export const PA_TO_INHG = 0.000295299830714;
export const RAD_TO_DEG = 180 / Math.PI;
export const DEG_TO_RAD = Math.PI / 180;
export const KGPS_TO_PPH = 7936.64143866; // kg/s -> lb/hr

export function mpsToKnots(mps: number): number {
  return mps * MPS_TO_KNOTS;
}

export function knotsToMps(knots: number): number {
  return knots / MPS_TO_KNOTS;
}

export function metersToFeet(meters: number): number {
  return meters * METERS_TO_FEET;
}

export function feetToMeters(feet: number): number {
  return feet / METERS_TO_FEET;
}

export function mpsToFpm(mps: number): number {
  return mps * MPS_TO_FPM;
}

export function paToInhg(pa: number): number {
  return pa * PA_TO_INHG;
}

export function radToDeg(rad: number): number {
  return rad * RAD_TO_DEG;
}

export function degToRad(deg: number): number {
  return deg * DEG_TO_RAD;
}

export function kgpsToPph(kgPerSec: number): number {
  return kgPerSec * KGPS_TO_PPH;
}
