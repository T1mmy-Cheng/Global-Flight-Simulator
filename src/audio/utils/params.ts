/**
 * Telemetry types and default parameters for the aircraft audio engine
 */

/**
 * Normalized telemetry parameters from the flight simulator
 * All values are 0.0-1.0 unless otherwise noted
 */
export interface Telemetry {
  /** Engine fan speed (N1): 0.0 = off, ~0.20 = idle, ~0.95 = TOGA */
  n1: number;
  /** Core turbine speed (N2): 0.0-1.0 */
  n2: number;
  /** True airspeed in knots: 0-500 */
  airspeedKnots: number;
  /** Flap extension: 0.0 = retracted, 1.0 = full */
  flapsPosition: number;
  /** Whether flaps are currently moving */
  flapsMoving: boolean;
  /** Landing gear position: 0.0 = up/locked, 1.0 = down/locked */
  gearPosition: number;
  /** Whether gear is currently moving */
  gearMoving: boolean;
  /** True if camera is in cockpit view (applies LPF) */
  isCockpitView: boolean;
  /** Engine thrust lever position: 0.0-1.0 */
  throttle: number;
  /** Current altitude in feet (for atmospheric effects) */
  altitudeFt: number;
  /** Mach number (for compressibility effects) */
  mach: number;
}

/**
 * Default telemetry (cold & dark)
 */
export const DEFAULT_TELEMETRY: Telemetry = {
  n1: 0,
  n2: 0,
  airspeedKnots: 0,
  flapsPosition: 0,
  flapsMoving: false,
  gearPosition: 1, // On ground, gear down
  gearMoving: false,
  isCockpitView: false,
  throttle: 0,
  altitudeFt: 0,
  mach: 0,
};

/**
 * Telemetry smoothing time constants (seconds)
 */
export const TELEMETRY_SMOOTHING = {
  n1: 0.08,           // Engine spool response
  n2: 0.1,            // Core spool slightly slower
  airspeedKnots: 0.3, // Wind noise responds moderately fast
  flapsPosition: 0.15,
  flapsMoving: 0.05,  // Binary, but smooth transitions
  gearPosition: 0.2,  // Gear cycles are slow
  gearMoving: 0.05,
  throttle: 0.1,
  altitudeFt: 1.0,    // Very slow
  mach: 0.2,
};

/**
 * Audio engine configuration
 */
export interface AudioEngineConfig {
  /** Master output gain (linear) */
  masterGain: number;
  /** Cockpit low-pass filter frequency when in cockpit view */
  cockpitLPFFrequency: number;
  /** Cockpit LPF Q factor */
  cockpitLPFQ: number;
  /** Enable/disable individual layers for debugging */
  layersEnabled: {
    engineCore: boolean;
    engineFan: boolean;
    engineTurbine: boolean;
    engineExhaust: boolean;
    airframeWind: boolean;
    gearFlapDrag: boolean;
    flapsActuator: boolean;
    landingGear: boolean;
  };
  /** Global reverb send amount (0-1) */
  reverbSend: number;
  /** Distance attenuation model for exterior view */
  distanceAttenuation: boolean;
}

/**
 * Default audio engine configuration
 */
export const DEFAULT_AUDIO_CONFIG: AudioEngineConfig = {
  masterGain: dbToGain(-6), // -6dB default
  cockpitLPFFrequency: 1000,
  cockpitLPFQ: 1.5,
  layersEnabled: {
    engineCore: true,
    engineFan: true,
    engineTurbine: true,
    engineExhaust: true,
    airframeWind: true,
    gearFlapDrag: true,
    flapsActuator: true,
    landingGear: true,
  },
  reverbSend: 0.15,
  distanceAttenuation: true,
};

/**
 * Engine-specific constants for GEnX-1B
 */
export const GENX_CONSTANTS = {
  /** Max fan RPM (N1 100%) */
  MAX_FAN_RPM: 2500,
  /** Number of fan blades */
  FAN_BLADES: 18,
  /** Max core RPM (N2 100%) */
  MAX_CORE_RPM: 12000,
  /** Fan blade-pass frequency at 100% N1 */
  MAX_FAN_BP_HZ: (2500 / 60) * 18, // ~750 Hz
  /** Core turbine stages */
  TURBINE_STAGES: 3,
  /** Bypass ratio */
  BYPASS_RATIO: 10,
  /** Idle N1 */
  IDLE_N1: 0.22,
  /** Idle N2 */
  IDLE_N2: 0.55,
  /** Takeoff N1 */
  TOGA_N1: 0.98,
  /** Takeoff N2 */
  TOGA_N2: 0.99,
};

/**
 * Flap detent positions (Boeing 787)
 */
export const FLAP_DETENTS = [0.0, 0.167, 0.5, 1.0]; // 0, 5, 15, 30 degrees normalized

/**
 * Gear cycle timing (normalized 0-1)
 */
export const GEAR_CYCLE = {
  DOOR_OPEN_START: 0.0,
  DOOR_OPEN_END: 0.05,
  TRANSIT_START: 0.05,
  TRANSIT_END: 0.95,
  DOOR_CLOSE_START: 0.95,
  DOOR_CLOSE_END: 1.0,
  UPLOCK_POSITION: 0.0,
  DOWNLOCK_POSITION: 1.0,
};

/**
 * Convert dB to linear gain
 */
export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

/**
 * Convert linear gain to dB
 */
export function gainToDb(gain: number): number {
  return 20 * Math.log10(Math.max(1e-10, gain));
}