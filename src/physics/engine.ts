/**
 * RK4 6-DoF Equations of Motion Engine
 *
 * Coordinate Frames:
 * - Body Frame (FRD): X=Forward, Y=Right, Z=Down (aircraft-fixed)
 * - Navigation Frame (NED): North, East, Down (local tangent plane)
 * - WGS84: Latitude, Longitude, Altitude (geodetic)
 *
 * Quaternion Convention (gl-matrix compatible):
 * - q = [x, y, z, w] representing Body -> NED rotation.
 *
 * Integration: RK4 with fixed timestep dt = 1/120 s
 */

import { vec3, quat, mat3 } from 'gl-matrix';
import type { AircraftConfig } from './aircraft/b787.ts';
import { getAtmosphere } from './atmosphere.ts';

// ============================================================================
// Types
// ============================================================================

export interface AircraftState {
  // Position (WGS84)
  lat: number;      // radians
  lon: number;      // radians
  alt: number;      // meters MSL

  // Velocity (Body FRD)
  u: number;        // m/s (forward)
  v: number;        // m/s (right)
  w: number;        // m/s (down)

  // Orientation (Quaternion: Body -> NED) [x, y, z, w]
  q: quat;

  // Angular velocity (Body FRD)
  p: number;        // rad/s (roll rate)
  q_: number;       // rad/s (pitch rate)
  r: number;        // rad/s (yaw rate)

  // Engine
  rpm: number;           // N1 % (0-100)
  throttle: number;      // 0-1
  enginesRunning: boolean;
  thrust: number;        // Total thrust (N)
  fuelFlow: number;      // Total fuel flow (kg/s)

  // Control inputs (normalized)
  elevator: number; // -1 (push down) to +1 (pull up)
  aileron: number;  // -1 (left) to +1 (right)
  rudder: number;   // -1 (left) to +1 (right)
  flaps: number;    // 0-1 (maps to 0, 1, 2, 3 detents)
  spoiler: number;  // 0-1
  gearDown: boolean;
  brakes: boolean;
  trim: number;     // -1 to 1 (elevator trim)

  // Terrain reference
  groundAltM: number; // Ground elevation below aircraft (m MSL)

  // Derived (cached)
  Vtas: number;     // True airspeed (m/s)
  alpha: number;    // Angle of attack (rad)
  beta: number;     // Sideslip angle (rad)
  mach: number;     // Mach number
  rho: number;      // Air density (kg/m³)
  sos: number;      // Speed of sound (m/s)
  qbar: number;     // Dynamic pressure (Pa)

  // Euler angles (radians) - derived from quaternion
  phi: number;      // Roll (rad)
  theta: number;    // Pitch (rad)
  psi: number;      // Yaw/Heading (rad)
  
  // Derived for display
  pitchDeg: number;   // Pitch in degrees
  rollDeg: number;    // Roll in degrees
  headingDeg: number; // Heading in degrees (0-360)
  trackDeg: number;   // Ground track in degrees

  // Radio altitude (height of radio altimeter antenna above ground, meters)
  // For 787, antenna is on lower fuselage ~1.5m below CG when gear down
  radioAltM: number;
}

export interface ForcesMoments {
  Fx: number;
  Fy: number;
  Fz: number;
  L: number;
  M: number;
  N: number;
}

export interface EngineState {
  rpm: number;
  thrust: number;
  fuelFlow: number;
}

export type DerivativeFunction = (state: AircraftState, config: AircraftConfig, dt: number) => AircraftState;

// ============================================================================
// Constants
// ============================================================================

export const PHYSICS_DT = 1 / 120;  // 8.333 ms fixed timestep
export const GRAVITY = 9.80665;     // m/s²
export const EARTH_RADIUS = 6371000; // m
export const EARTH_ROTATION_RATE = 7.2921150e-5; // rad/s

function createInertiaMatrix(config: AircraftConfig): mat3 {
  const I = mat3.create();
  const { Ixx, Iyy, Izz, Ixz, Ixy = 0, Iyz = 0 } = config.mass.inertia;
  mat3.set(I,
    Ixx, Ixy, Ixz,
    Ixy, Iyy, Iyz,
    Ixz, Iyz, Izz
  );
  return I;
}

let INERTIA_INV: mat3 | null = null;
let INERTIA_INV_CONFIG: AircraftConfig | null = null;
function getInertiaInverse(config: AircraftConfig): mat3 {
  if (!INERTIA_INV || INERTIA_INV_CONFIG !== config) {
    INERTIA_INV = mat3.create();
    mat3.invert(INERTIA_INV, createInertiaMatrix(config));
    INERTIA_INV_CONFIG = config;
  }
  return INERTIA_INV;
}

// ============================================================================
// Math Utilities (gl-matrix [x, y, z, w] quaternion convention)
// ============================================================================

/** Convert quaternion (Body -> NED, [x, y, z, w]) to ZYX Euler angles (rad) */
export function quatToEuler(q: quat): { phi: number; theta: number; psi: number } {
  const x = q[0], y = q[1], z = q[2], w = q[3];

  // Roll (phi) - rotation about X
  const sinr_cosp = 2 * (w * x + y * z);
  const cosr_cosp = 1 - 2 * (x * x + y * y);
  const phi = Math.atan2(sinr_cosp, cosr_cosp);

  // Pitch (theta) - rotation about Y
  const sinp = 2 * (w * y - z * x);
  const theta = Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp);

  // Yaw (psi) - rotation about Z
  const siny_cosp = 2 * (w * z + x * y);
  const cosy_cosp = 1 - 2 * (y * y + z * z);
  const psi = Math.atan2(siny_cosp, cosy_cosp);

  return { phi, theta, psi };
}

/** Convert ZYX Euler angles (rad) to quaternion (Body -> NED, [x, y, z, w]) */
export function eulerToQuat(phi: number, theta: number, psi: number): quat {
  const cy = Math.cos(psi * 0.5);
  const sy = Math.sin(psi * 0.5);
  const cp = Math.cos(theta * 0.5);
  const sp = Math.sin(theta * 0.5);
  const cr = Math.cos(phi * 0.5);
  const sr = Math.sin(phi * 0.5);

  const q = quat.create();
  q[0] = sr * cp * cy - cr * sp * sy; // x
  q[1] = cr * sp * cy + sr * cp * sy; // y
  q[2] = cr * cp * sy - sr * sp * cy; // z
  q[3] = cr * cp * cy + sr * sp * sy; // w
  return quat.normalize(q, q);
}

/** Rotate vector from body (FRD) to NED frame */
export function bodyToNED(v: vec3, q: quat, out: vec3 = vec3.create()): vec3 {
  return vec3.transformQuat(out, v, q);
}

/** Rotate vector from NED to body (FRD) frame */
export function NEDToBody(v: vec3, q: quat, out: vec3 = vec3.create()): vec3 {
  const qConj = quat.conjugate(quat.create(), q);
  return vec3.transformQuat(out, v, qConj);
}

/** WGS84 to ECEF */
export function wgs84ToECEF(lat: number, lon: number, alt: number, out: vec3 = vec3.create()): vec3 {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;

  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);

  out[0] = (N + alt) * cosLat * cosLon;
  out[1] = (N + alt) * cosLat * sinLon;
  out[2] = (N * (1 - e2) + alt) * sinLat;

  return out;
}

/** ECEF to WGS84 (iterative) */
export function ecefToWGS84(ecef: vec3, out: { lat: number; lon: number; alt: number } = { lat: 0, lon: 0, alt: 0 }): { lat: number; lon: number; alt: number } {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;

  const x = ecef[0], y = ecef[1], z = ecef[2];
  const p = Math.sqrt(x * x + y * y);

  out.lon = Math.atan2(y, x);

  let lat = Math.atan2(z, p * (1 - e2));
  for (let i = 0; i < 5; i++) {
    const sinLat = Math.sin(lat);
    const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
    lat = Math.atan2(z + e2 * N * sinLat, p);
  }
  out.lat = lat;

  const sinLat = Math.sin(lat);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  out.alt = p / Math.cos(lat) - N;

  return out;
}

/** Compute NED frame origin from WGS84 position */
export function nedOriginFromWGS84(lat: number, lon: number, alt: number): vec3 {
  return wgs84ToECEF(lat, lon, alt);
}

/** Convert NED velocity to WGS84 rates */
export function nedVelToWGS84Rates(vNed: vec3, lat: number, alt: number): { dlat: number; dlon: number; dalt: number } {
  const a = 6378137.0;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;

  const sinLat = Math.sin(lat);
  const cosLat = Math.max(1e-6, Math.cos(lat));
  const denom = 1 - e2 * sinLat * sinLat;
  const N = a / Math.sqrt(denom);
  const M = a * (1 - e2) / Math.pow(denom, 1.5);

  const vn = vNed[0];
  const ve = vNed[1];
  const vd = vNed[2];

  return {
    dlat: vn / (M + alt),
    dlon: ve / ((N + alt) * cosLat),
    dalt: -vd,
  };
}

// ============================================================================
// Math Helpers
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function mat3Mulvec(out: vec3, m: mat3, v: vec3): vec3 {
  const x = v[0], y = v[1], z = v[2];
  out[0] = m[0] * x + m[3] * y + m[6] * z;
  out[1] = m[1] * x + m[4] * y + m[7] * z;
  out[2] = m[2] * x + m[5] * y + m[8] * z;
  return out;
}

// ============================================================================
// Aerodynamics
// ============================================================================

function computeAeroForces(state: AircraftState, config: AircraftConfig): ForcesMoments {
  const { aero, geometry } = config;
  const { rho, Vtas, alpha, beta } = state;
  const qbar = 0.5 * rho * Vtas * Vtas;
  const S = geometry.wingAreaM2;
  const b = geometry.wingSpanM;
  const c = geometry.meanChordM;

  // Guard nondimensional rate denominator at low speed to avoid 0/0 = NaN
  const safeV = Math.max(Vtas, 1.0);

  // Pilot control conventions:
  // +elevator (pull back) -> trailing edge up -> negative aerodynamic delta_e -> nose up (+M)
  // +aileron (right) -> roll right (+L)
  // +rudder (right pedal) -> trailing edge right -> negative aero delta_r -> yaw right (+N)
  const delta_e = -clamp(state.elevator, -1, 1) * config.limits.maxElevatorRad;
  const delta_a = clamp(state.aileron, -1, 1) * config.limits.maxAileronRad;
  const delta_r = -clamp(state.rudder, -1, 1) * config.limits.maxRudderRad;

  // Flap handling: 4 detents (0, 5, 15, 30 deg)
  const flapDetent = Math.min(3, Math.round(clamp(state.flaps, 0, 1) * 3));
  const flapAngles = [0, 5, 15, 30];
  const delta_f = flapAngles[flapDetent] * Math.PI / 180;

  const delta_s = clamp(state.spoiler, 0, 1) * (Math.PI / 3);
  const delta_trim = -clamp(state.trim, -1, 1) * 0.1745;

  // Stall modeling
  const alpha_stall = aero.alpha_stall;
  let CL_alpha_eff = aero.CLa;
  let CL0_eff = aero.CL0;

  if (alpha > alpha_stall) {
    CL_alpha_eff = aero.CLa * 0.15;
    CL0_eff = aero.CL0 + aero.CLa * alpha_stall - CL_alpha_eff * alpha_stall;
  }

  // Lift coefficient
  const CL = CL0_eff
    + CL_alpha_eff * alpha
    + aero.CLq * (state.q_ * c / (2 * safeV))
    + aero.CL_flap * Math.sin(delta_f)
    + aero.CLde * delta_e;

  // Drag coefficient
  const CD = aero.CD0
    + aero.K * CL * CL
    + aero.CD_flap * Math.sin(delta_f)
    + (state.gearDown ? aero.CD_gear : 0)
    + aero.CD_spoiler * delta_s;

  // Side force coefficient
  const CY = aero.CYb * beta + aero.CYdr * delta_r;

  // Roll moment coefficient
  const Cl = aero.Clb * beta
    + aero.Clp * (state.p * b / (2 * safeV))
    + aero.Clr * (state.r * b / (2 * safeV))
    + aero.Clda * delta_a
    + aero.Cldr * delta_r;

  // Pitch moment coefficient
  const Cm = aero.Cm0
    + aero.Cma * alpha
    + aero.Cmq * (state.q_ * c / (2 * safeV))
    + aero.Cmde * (delta_e + delta_trim)
    + aero.Cm_flap * Math.sin(delta_f);

  // Yaw moment coefficient
  const Cn = aero.Cnb * beta
    + aero.Cnp * (state.p * b / (2 * safeV))
    + aero.Cnr * (state.r * b / (2 * safeV))
    + aero.Cnda * delta_a
    + aero.Cndr * delta_r;

  const Lift = qbar * S * CL;
  const Drag = qbar * S * CD;
  const Side = qbar * S * CY;

  const cosA = Math.cos(alpha);
  const sinA = Math.sin(alpha);

  // Transform stability axes (Lift = -Z_stab, Drag = -X_stab) to Body FRD (+X Forward, +Z Down)
  const Fx_aero = -Drag * cosA + Lift * sinA;
  const Fz_aero = -Drag * sinA - Lift * cosA;
  const Fy_aero = Side;

  const L = qbar * S * b * Cl;
  const M = qbar * S * c * Cm;
  const N = qbar * S * b * Cn;

  return { Fx: Fx_aero, Fy: Fy_aero, Fz: Fz_aero, L, M, N };
}

// ============================================================================
// Propulsion
// ============================================================================

export function computePropulsionState(state: AircraftState, config: AircraftConfig): EngineState {
  const { propulsion } = config;
  const { rho, mach, rpm, enginesRunning } = state;

  if (!enginesRunning && rpm < 5) {
    return { rpm, thrust: 0, fuelFlow: 0 };
  }

  const rho0 = 1.225;
  const thrustLapse = Math.pow(Math.max(0.05, rho / rho0), 0.7);
  const machEffect = Math.max(0.3, 1 - 0.45 * mach);
  const effectiveN1 = clamp(rpm / 100, 0, 1);
  // Real turbofan thrust is approximately nonlinear with corrected fan
  // speed. N1 20-100% spans the useful operating range rather than treating
  // 22% idle as a discontinuity.
  const thrustRatio = effectiveN1 < 0.22
    ? effectiveN1 * (0.055 / 0.22)
    : 0.055 + 0.945 * Math.pow((effectiveN1 - 0.22) / 0.78, 1.18);
  const thrustPerEngine = propulsion.maxStaticThrustPerEngineN * thrustLapse * machEffect * thrustRatio;
  const totalThrust = thrustPerEngine * propulsion.engineCount;

  const fuelFlow = enginesRunning
    ? propulsion.fuelBurnKgPerSecAtMax * propulsion.engineCount * thrustRatio * thrustLapse
    : 0;

  return { rpm, thrust: totalThrust, fuelFlow };
}

// ============================================================================
// Gravity in Body Frame
// ============================================================================

function computeGravity(state: AircraftState, mass: number): vec3 {
  const g_ned = vec3.fromValues(0, 0, mass * GRAVITY);
  return NEDToBody(g_ned, state.q, vec3.create());
}

// ============================================================================
// Coriolis (Earth rotation)
// ============================================================================

function computeEarthRotationEffects(state: AircraftState, mass: number): { force: vec3; moment: vec3 } {
  const omega_e = EARTH_ROTATION_RATE;
  const sinLat = Math.sin(state.lat);
  const cosLat = Math.cos(state.lat);
  const omega_ned = vec3.fromValues(
    omega_e * cosLat,
    0,
    -omega_e * sinLat
  );

  const omega_body = NEDToBody(omega_ned, state.q, vec3.create());
  const v_body = vec3.fromValues(state.u, state.v, state.w);

  const coriolis = vec3.create();
  vec3.cross(coriolis, omega_body, v_body);
  vec3.scale(coriolis, coriolis, -2 * mass);

  return { force: coriolis, moment: vec3.create() };
}

// ============================================================================
// Ground / Runway Reaction Forces & Moments
// ============================================================================

function computeGroundForces(
  state: AircraftState,
  config: AircraftConfig,
  mass: number
): { force: vec3; moment: vec3 } {
  const force = vec3.create();
  const moment = vec3.create();

  const gearHeight = state.gearDown ? (config.geometry.gearHeightM ?? 4.2) : 1.5;
  const contactAlt = state.groundAltM + gearHeight;
  const penetration = contactAlt - state.alt;

  if (penetration <= 0) {
    return { force, moment };
  }

  const v_body = vec3.fromValues(state.u, state.v, state.w);
  const v_ned = bodyToNED(v_body, state.q, vec3.create());

  // Spring-damper normal force upward (-Z in NED)
  const stiffness = mass * 45;
  const damping = 2 * Math.sqrt(stiffness * mass) * 0.85;
  const normalUp = Math.max(0, stiffness * penetration + damping * v_ned[2]);

  const normalNed = vec3.fromValues(0, 0, -normalUp);
  const normalBody = NEDToBody(normalNed, state.q, vec3.create());
  vec3.add(force, force, normalBody);

  // Longitudinal wheel braking / rolling resistance (Body X)
  const muLong = state.brakes ? 0.55 : 0.015;
  if (state.brakes && Math.abs(state.u) < 1.2) {
    force[0] += -mass * 10 * state.u;
  } else {
    force[0] += -Math.tanh(state.u * 2.0) * muLong * normalUp;
  }

  // Lateral tire friction (Body Y) to track straight down runway
  force[1] += -Math.tanh(state.v * 2.0) * 0.85 * normalUp;

  // Ground support should stabilize only near the runway attitude.  Unbounded
  // Euler-angle leveling moments can look like an "auto head-up" controller
  // when the aircraft is airborne or temporarily inverted.
  const { phi, theta } = quatToEuler(state.q);
  const { Ixx, Iyy, Izz } = config.mass.inertia;

  const cgHeight = state.alt - state.groundAltM;
  const nearGround = cgHeight < gearHeight + 3;
  const modestBank = Math.abs(phi) < (35 * Math.PI / 180);
  if (nearGround && modestBank) {
    moment[0] += -Ixx * (12 * phi + 6 * state.p);
  } else {
    moment[0] += -Ixx * 0.8 * state.p;
  }

  // Pitch support: prevent nose from dipping below 0 deg, allow rotation up to ~14 deg
  if (nearGround && modestBank) {
    if (theta < 0) {
      moment[1] += Iyy * (-18 * theta - 7 * state.q_);
    } else if (theta > 0.24) {
      moment[1] += Iyy * (-18 * (theta - 0.24) - 7 * state.q_);
    } else {
      moment[1] += -Iyy * 2.5 * state.q_;
    }
  } else {
    moment[1] += -Iyy * 0.8 * state.q_;
  }

  // Nosewheel steering on runway
  if (Math.abs(state.u) > 0.5) {
    moment[2] += state.rudder * normalUp * 0.14 * Math.tanh(state.u / 4);
    moment[2] += -Izz * 0.6 * state.r;
  }

  return { force, moment };
}

// ============================================================================
// State Derivatives (6-DoF Equations of Motion)
// ============================================================================

function computeDerivatives(state: AircraftState, config: AircraftConfig): AircraftState {
  const mass = config.mass.emptyKg + config.mass.defaultFuelKg * 0.5;
  const I_inv = getInertiaInverse(config);

  const aero = computeAeroForces(state, config);
  const engine = computePropulsionState(state, config);
  const gravity = computeGravity(state, mass);
  const ground = computeGroundForces(state, config, mass);
  const earth = computeEarthRotationEffects(state, mass);

  // Total forces in body frame (FRD)
  const Fx = aero.Fx + engine.thrust + gravity[0] + ground.force[0] + earth.force[0];
  const Fy = aero.Fy + gravity[1] + ground.force[1] + earth.force[1];
  const Fz = aero.Fz + gravity[2] + ground.force[2] + earth.force[2];

  // Total moments in body frame
  const L = aero.L + ground.moment[0] + earth.moment[0];
  const M = aero.M + ground.moment[1] + earth.moment[1];
  const N = aero.N + ground.moment[2] + earth.moment[2];

  // Linear acceleration: dv/dt = F/m - (omega x v)
  const omega = vec3.fromValues(state.p, state.q_, state.r);
  const v = vec3.fromValues(state.u, state.v, state.w);
  const omega_cross_v = vec3.create();
  vec3.cross(omega_cross_v, omega, v);

  const du = Fx / mass - omega_cross_v[0];
  const dv = Fy / mass - omega_cross_v[1];
  const dw = Fz / mass - omega_cross_v[2];

  // Angular acceleration: dω/dt = I⁻¹ * (M - ω × (I × ω))
  const I_omega = vec3.create();
  mat3Mulvec(I_omega, createInertiaMatrix(config), omega);
  const omega_cross_Iomega = vec3.create();
  vec3.cross(omega_cross_Iomega, omega, I_omega);

  const momentVec = vec3.fromValues(L, M, N);
  vec3.sub(momentVec, momentVec, omega_cross_Iomega);
  const domega = vec3.create();
  mat3Mulvec(domega, I_inv, momentVec);
  domega[0] = clamp(domega[0], -20, 20);
  domega[1] = clamp(domega[1], -20, 20);
  domega[2] = clamp(domega[2], -20, 20);

  // Quaternion derivative: dq/dt = 0.5 * q ⊗ [p, q_, r, 0] (gl-matrix [x, y, z, w])
  const omega_quat = quat.fromValues(state.p, state.q_, state.r, 0);
  const dq = quat.create();
  quat.multiply(dq, state.q, omega_quat);
  quat.scale(dq, dq, 0.5);

  // Position derivatives (NED velocity -> WGS84 rates)
  const v_ned = bodyToNED(v, state.q, vec3.create());
  const posRates = nedVelToWGS84Rates(v_ned, state.lat, state.alt);

  // Engine RPM derivative
  const idleN1 = 22;
  const targetRPM = state.enginesRunning
    ? idleN1 + (100 - idleN1) * state.throttle
    : 0;
  const startupN1 = state.rpm < idleN1;
  const spoolConstant = startupN1
    ? config.propulsion.spoolTimeConstantSec * 1.35
    : config.propulsion.spoolTimeConstantSec * (targetRPM > state.rpm ? 0.72 : 1.0);
  const drpm = (targetRPM - state.rpm) / spoolConstant;

  const deriv = { ...state };
  deriv.u = du;
  deriv.v = dv;
  deriv.w = dw;
  deriv.p = domega[0];
  deriv.q_ = domega[1];
  deriv.r = domega[2];
  deriv.q = dq;
  deriv.lat = posRates.dlat;
  deriv.lon = posRates.dlon;
  deriv.alt = posRates.dalt;
  deriv.rpm = drpm;

  // Inputs / cached scalars have zero derivative
  deriv.elevator = 0;
  deriv.aileron = 0;
  deriv.rudder = 0;
  deriv.flaps = 0;
  deriv.spoiler = 0;
  deriv.gearDown = state.gearDown;
  deriv.brakes = state.brakes;
  deriv.enginesRunning = state.enginesRunning;
  deriv.trim = 0;
  deriv.throttle = 0;
  deriv.groundAltM = 0;

  return deriv;
}

// ============================================================================
// RK4 Integration
// ============================================================================

function addStateScaled(base: AircraftState, deriv: AircraftState, scale: number, out: AircraftState): AircraftState {
  out.lat = base.lat + deriv.lat * scale;
  out.lon = base.lon + deriv.lon * scale;
  out.alt = base.alt + deriv.alt * scale;
  out.u = base.u + deriv.u * scale;
  out.v = base.v + deriv.v * scale;
  out.w = base.w + deriv.w * scale;
  out.p = base.p + deriv.p * scale;
  out.q_ = base.q_ + deriv.q_ * scale;
  out.r = base.r + deriv.r * scale;
  out.rpm = clamp(base.rpm + deriv.rpm * scale, 0, 100);

  const dq_scaled = quat.create();
  quat.scale(dq_scaled, deriv.q, scale);
  quat.add(out.q, base.q, dq_scaled);
  quat.normalize(out.q, out.q);

  out.elevator = base.elevator;
  out.aileron = base.aileron;
  out.rudder = base.rudder;
  out.flaps = base.flaps;
  out.spoiler = base.spoiler;
  out.gearDown = base.gearDown;
  out.brakes = base.brakes;
  out.enginesRunning = base.enginesRunning;
  out.trim = base.trim;
  out.throttle = base.throttle;
  out.groundAltM = base.groundAltM;

  return out;
}

function updateDerived(s: AircraftState, config: AircraftConfig): AircraftState {
  const Vtas = Math.sqrt(s.u * s.u + s.v * s.v + s.w * s.w);
  const alpha = Vtas > 1.0
    ? clamp(Math.atan2(s.w, Math.max(0.5, s.u)), -35 * Math.PI / 180, 35 * Math.PI / 180)
    : 0;
  const beta = Vtas > 1.0 ? Math.asin(clamp(s.v / Vtas, -1, 1)) : 0;
  const { density: rho, sos } = getAtmosphere(s.alt);
  const mach = sos > 0 ? Vtas / sos : 0;
  const qbar = 0.5 * rho * Vtas * Vtas;
  const engine = computePropulsionState(s, config);
  
  // Euler angles from quaternion
  const { phi, theta, psi } = quatToEuler(s.q);
  
  // Heading in degrees (0-360)
  const headingDeg = (psi * 180 / Math.PI + 360) % 360;
  const pitchDeg = theta * 180 / Math.PI;
  const rollDeg = phi * 180 / Math.PI;
  // Ground track = heading + wind correction (simplified)
  const trackDeg = headingDeg;

  // Radio altitude: height of radio altimeter antenna above ground
  // Antenna position in body frame (FRD): approximately 12m aft of CG, 1.8m below CG
  // When gear is down and on ground, antenna is ~1.5m above runway
  const cgAboveGround = s.alt - s.groundAltM;
  
  // Antenna offset from CG in body frame (meters)
  const antennaX = -12.0; // 12m aft of CG
  const antennaZ = 1.8;   // 1.8m below CG (positive down in FRD)
  
  // Transform antenna offset to NED frame to get vertical component
  const cosPitch = Math.cos(theta);
  const sinPitch = Math.sin(theta);
  const cosRoll = Math.cos(phi);
  
  // Vertical component of antenna offset in NED (down positive)
  // Body Z (down) component in NED: cos(pitch)*cos(roll)
  // Body X (forward) component in NED: -sin(pitch)
  const antennaVerticalOffset = antennaZ * cosPitch * cosRoll - antennaX * sinPitch;
  
  // Radio altitude = CG height above ground - antenna vertical offset below CG
  const radioAltM = Math.max(0, cgAboveGround - antennaVerticalOffset);

  return {
    ...s,
    Vtas,
    alpha,
    beta,
    mach,
    rho,
    sos,
    qbar,
    thrust: engine.thrust,
    fuelFlow: engine.fuelFlow,
    phi,
    theta,
    psi,
    pitchDeg,
    rollDeg,
    headingDeg,
    trackDeg,
    radioAltM,
  };
}

export function rk4Step(state: AircraftState, config: AircraftConfig, dt: number): AircraftState {
  const s0 = updateDerived(state, config);
  const k1 = computeDerivatives(s0, config);

  const s1Raw = { ...state, q: quat.clone(state.q) };
  addStateScaled(state, k1, dt * 0.5, s1Raw);
  const s1 = updateDerived(s1Raw, config);
  const k2 = computeDerivatives(s1, config);

  const s2Raw = { ...state, q: quat.clone(state.q) };
  addStateScaled(state, k2, dt * 0.5, s2Raw);
  const s2 = updateDerived(s2Raw, config);
  const k3 = computeDerivatives(s2, config);

  const s3Raw = { ...state, q: quat.clone(state.q) };
  addStateScaled(state, k3, dt, s3Raw);
  const s3 = updateDerived(s3Raw, config);
  const k4 = computeDerivatives(s3, config);

  const combined = { ...state, q: quat.clone(state.q) };
  const dt6 = dt / 6;

  combined.lat = state.lat + dt6 * (k1.lat + 2 * k2.lat + 2 * k3.lat + k4.lat);
  combined.lon = state.lon + dt6 * (k1.lon + 2 * k2.lon + 2 * k3.lon + k4.lon);
  combined.alt = state.alt + dt6 * (k1.alt + 2 * k2.alt + 2 * k3.alt + k4.alt);
  combined.u = state.u + dt6 * (k1.u + 2 * k2.u + 2 * k3.u + k4.u);
  combined.v = state.v + dt6 * (k1.v + 2 * k2.v + 2 * k3.v + k4.v);
  combined.w = state.w + dt6 * (k1.w + 2 * k2.w + 2 * k3.w + k4.w);
  combined.p = state.p + dt6 * (k1.p + 2 * k2.p + 2 * k3.p + k4.p);
  combined.q_ = state.q_ + dt6 * (k1.q_ + 2 * k2.q_ + 2 * k3.q_ + k4.q_);
  combined.r = state.r + dt6 * (k1.r + 2 * k2.r + 2 * k3.r + k4.r);
  combined.rpm = clamp(state.rpm + dt6 * (k1.rpm + 2 * k2.rpm + 2 * k3.rpm + k4.rpm), 0, 100);

  const k1q = quat.scale(quat.create(), k1.q, dt6);
  const k2q = quat.scale(quat.create(), k2.q, 2 * dt6);
  const k3q = quat.scale(quat.create(), k3.q, 2 * dt6);
  const k4q = quat.scale(quat.create(), k4.q, dt6);

  const qsum = quat.create();
  quat.add(qsum, k1q, k2q);
  quat.add(qsum, qsum, k3q);
  quat.add(qsum, qsum, k4q);

  quat.add(combined.q, state.q, qsum);
  quat.normalize(combined.q, combined.q);

  const combinedValues = [combined.lat, combined.lon, combined.alt, combined.u, combined.v, combined.w,
    combined.p, combined.q_, combined.r, combined.rpm];
  if (combinedValues.some((value) => !Number.isFinite(value))
    || ![combined.q[0], combined.q[1], combined.q[2], combined.q[3]].every((value) => Number.isFinite(value))) {
    return updateDerived({
      ...state,
      p: clamp(state.p, -2, 2),
      q_: clamp(state.q_, -2, 2),
      r: clamp(state.r, -2, 2),
      q: quat.normalize(quat.clone(state.q), quat.clone(state.q)),
    }, config);
  }

  // Keep aircraft on or above terrain surface when gear is resting
  // Use combined state's gearDown (which may have changed during step)
  const gearHeight = combined.gearDown ? (config.geometry.gearHeightM ?? 4.2) : 1.5;
  const minAlt = combined.groundAltM + gearHeight - 0.15; // Reduced fudge factor for tighter ground contact
  if (combined.alt < minAlt) {
    combined.alt = minAlt;
  }

  return updateDerived(combined, config);
}

// ============================================================================
// Physics Engine Class
// ============================================================================

export class PhysicsEngine {
  config: AircraftConfig;
  state: AircraftState;
  dt: number;
  time: number;

  constructor(config: AircraftConfig, dt: number = PHYSICS_DT) {
    this.config = config;
    this.dt = dt;
    this.time = 0;
    this.state = this.createInitialState();
  }

  createInitialState(): AircraftState {
    const groundAltM = 0;
    const gearHeight = this.config.geometry.gearHeightM ?? 4.2;
    const alt = groundAltM + gearHeight;
    const { density: rho, sos } = getAtmosphere(alt);

    return {
      lat: 0,
      lon: 0,
      alt,
      u: 0,
      v: 0,
      w: 0,
      q: eulerToQuat(0, 0, 0),
      p: 0,
      q_: 0,
      r: 0,
      rpm: 0,
      throttle: 0,
      enginesRunning: false,
      thrust: 0,
      fuelFlow: 0,
      elevator: 0,
      aileron: 0,
      rudder: 0,
      flaps: 1 / 3,
      spoiler: 0,
      gearDown: true,
      brakes: true,
      trim: 0,
      groundAltM,
      Vtas: 0,
      alpha: 0,
      beta: 0,
      mach: 0,
      rho,
      sos,
      qbar: 0,
      phi: 0,
      theta: 0,
      psi: 0,
      pitchDeg: 0,
      rollDeg: 0,
      headingDeg: 0,
      trackDeg: 0,
      radioAltM: gearHeight, // Initial radio altitude = gear height when on ground
    };
  }

  /** Set initial position on runway (alt is ground/runway MSL; adds gear height) */
  setPosition(lat: number, lon: number, groundAltM: number, headingDeg: number): void {
    const gearHeight = this.state.gearDown ? (this.config.geometry.gearHeightM ?? 4.2) : 1.5;
    this.state.lat = lat * Math.PI / 180;
    this.state.lon = lon * Math.PI / 180;
    this.state.groundAltM = groundAltM;
    this.state.alt = groundAltM + gearHeight;
    this.state.u = 0;
    this.state.v = 0;
    this.state.w = 0;
    this.state.p = 0;
    this.state.q_ = 0;
    this.state.r = 0;
    const psi = headingDeg * Math.PI / 180;
    this.state.q = eulerToQuat(0, 0, psi);
    this.state = updateDerived(this.state, this.config);
  }

  /** Replace entire state (e.g., from spawner) */
  setState(nextState: AircraftState): void {
    this.state = updateDerived({ ...nextState, q: quat.clone(nextState.q) }, this.config);
  }

  /** Update ground altitude below aircraft (from Cesium terrain sampler) */
  setGroundAltitude(groundAltM: number): void {
    this.state.groundAltM = groundAltM;
  }

  /** Set control inputs */
  setControls(controls: Partial<AircraftState>): void {
    if (controls.elevator !== undefined) this.state.elevator = clamp(controls.elevator, -1, 1);
    if (controls.aileron !== undefined) this.state.aileron = clamp(controls.aileron, -1, 1);
    if (controls.rudder !== undefined) this.state.rudder = clamp(controls.rudder, -1, 1);
    if (controls.flaps !== undefined) this.state.flaps = clamp(controls.flaps, 0, 1);
    if (controls.spoiler !== undefined) this.state.spoiler = clamp(controls.spoiler, 0, 1);
    if (controls.gearDown !== undefined) this.state.gearDown = controls.gearDown;
    if (controls.brakes !== undefined) this.state.brakes = controls.brakes;
    if (controls.enginesRunning !== undefined) this.state.enginesRunning = controls.enginesRunning;
    if (controls.trim !== undefined) this.state.trim = clamp(controls.trim, -1, 1);
    if (controls.throttle !== undefined) this.state.throttle = clamp(controls.throttle, 0, 1);
  }

  /** Step physics by one fixed timestep */
  step(): AircraftState {
    this.state = rk4Step(this.state, this.config, this.dt);
    this.time += this.dt;
    return this.state;
  }

  /** Step physics by multiple substeps */
  stepMultiple(steps: number): AircraftState {
    for (let i = 0; i < steps; i++) {
      this.step();
    }
    return this.state;
  }

  /** Get current state (copy) */
  getState(): AircraftState {
    return { ...this.state, q: quat.clone(this.state.q) };
  }

  /** Get state in NED frame for rendering */
  getNEDState(): { pos: vec3; vel: vec3; quat: quat; euler: { phi: number; theta: number; psi: number } } {
    const pos = wgs84ToECEF(this.state.lat, this.state.lon, this.state.alt);
    const vel_body = vec3.fromValues(this.state.u, this.state.v, this.state.w);
    const vel_ned = bodyToNED(vel_body, this.state.q);
    const euler = quatToEuler(this.state.q);
    return { pos, vel: vel_ned, quat: quat.clone(this.state.q), euler };
  }

  /** Reset to initial condition */
  reset(): void {
    this.state = this.createInitialState();
    this.time = 0;
  }
}

export function createPhysicsEngine(config: AircraftConfig, dt?: number): PhysicsEngine {
  return new PhysicsEngine(config, dt);
}
