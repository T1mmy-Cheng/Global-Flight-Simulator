/**
 * GEnX-1B Engine Configuration for Boeing 787-9
 * Physics parameters calibrated from StartcombX.wav spectral analysis
 */

export interface EngineConfig {
  // Identification
  engineModel: string;
  aircraft: string;
  
  // Fan geometry
  fanBlades: number;
  fanDiameter: number;        // meters
  fanMaxRPM: number;          // max fan speed
  fanTipSpeedMach: number;    // tip speed at max RPM
  
  // Core geometry
  coreMaxRPM: number;         // HP spool max RPM
  turbineStages: number;
  
  // Acoustic signatures (from StartcombX.wav analysis)
  coreRumbleFreq: { idle: number; max: number };      // Hz
  fanBPFMax: number;          // Blade passing frequency at 100% N1
  turbineWhineBand: { min: number; max: number };     // Hz
  exhaustBand: { min: number; max: number };          // Hz
  
  // Spectral peaks (dB relative)
  corePeakHz: number;
  fanBPFPeakHz: number;
  turbinePeakBand: [number, number];
  
  // Cockpit insulation
  cockpitLPFFreq: number;
  cockpitLPFQ: number;
  
  // Master volume
  masterGain: number;
}

/**
 * GEnX-1B Configuration for Boeing 787-9
 * Calibrated from StartcombX.wav spectral analysis
 */
export const GENX_1B_B787_9: EngineConfig = {
  engineModel: 'GEnX-1B',
  aircraft: 'Boeing 787-9',
  
  // Fan geometry
  fanBlades: 18,
  fanDiameter: 2.84,
  fanMaxRPM: 2500,
  fanTipSpeedMach: 1.3,
  
  // Core geometry
  coreMaxRPM: 10000,
  turbineStages: 3,
  
  // Acoustic signatures (from StartcombX.wav spectral analysis)
  coreRumbleFreq: { idle: 60, max: 120 },           // 60-120 Hz, very strong
  fanBPFMax: 750,                                    // 18 blades * 2500 RPM / 60 = 750 Hz
  turbineWhineBand: { min: 1800, max: 4000 },       // 1.8-4 kHz
  exhaustBand: { min: 1500, max: 5000 },            // 1.5-5 kHz
  
  // Spectral peaks from reference
  corePeakHz: 86,                                    // Strongest peak at 86 Hz
  fanBPFPeakHz: 290,                                 // Recorded at ~38% N1
  turbinePeakBand: [2600, 3000],                    // Strongest 2.6-3 kHz
  
  // Cockpit insulation (from reference)
  cockpitLPFFreq: 950,
  cockpitLPFQ: 1.5,
  
  // Master volume (calibrated)
  masterGain: 0.35,
};

/**
 * Physics constants for procedural synthesis
 */
export const GENX_PHYSICS = {
  // Blade passing frequency calculation
  getBladePassFreq: (n1: number) => n1 * GENX_1B_B787_9.fanBPFMax,
  
  // Core fundamental frequency
  getCoreFreq: (n2: number) => 60 + n2 * 60,  // 60-120 Hz
  
  // Turbine whine base frequency
  getTurbineFreq: (n2: number) => 1800 + n2 * 1800,
  
  // Exhaust center frequency
  getExhaustFreq: (n1: number) => 1500 + n1 * 3000,
  
  // Wind spectrum scaling
  getWindFreq: (airspeed: number) => 150 + Math.min(1, airspeed / 500) ** 2 * 3000,
  
  // Master gain curves
  coreGain: (n2: number) => Math.pow(n2, 1.5) * 0.18,
  fanGain: (n1: number) => Math.pow(n1, 1.1) * 0.28,
  turbineGain: (n2: number) => Math.pow(n2, 1.8) * 0.10,
  exhaustGain: (n1: number) => Math.exp(n1 * 2.5 - 2.5) * 0.18,
  windGain: (airspeed: number) => Math.pow(Math.min(1, airspeed / 500), 1.8) * 0.15,
  dragGain: (gearPos: number, flapsPos: number, airspeed: number) => 
    (gearPos + flapsPos) * 0.5 * Math.pow(airspeed / 500, 2) * 0.1,
  exhaustBW: (n1: number) => 800 + n1 * 1200,
};

/**
 * Layer enable flags
 */
export const LAYER_DEFAULTS = {
  engineCore: true,
  engineFan: true,
  engineTurbine: true,
  engineExhaust: true,
  airframeWind: true,
  gearFlapDrag: true,
  flapsActuator: true,
  landingGear: true,
};