/**
 * ISA 1976 Atmosphere Model
 * 
 * Provides standard atmospheric properties vs geometric altitude.
 * Based on ICAO Doc 7488 / ISO 2533.
 */

export interface AtmosphereState {
  temperature: number;  // Kelvin
  pressure: number;     // Pascal
  density: number;      // kg/m³
  sos: number;          // Speed of sound (m/s)
  viscosity: number;    // Dynamic viscosity (Pa·s)
  kinematicViscosity: number; // m²/s
}

export const ISA = {
  // Sea level conditions
  T0: 288.15,           // K (15°C)
  P0: 101325.0,         // Pa (1013.25 hPa)
  rho0: 1.225,          // kg/m³
  sos0: 340.294,        // m/s
  mu0: 1.7894e-5,       // Pa·s
  
  // Gas properties
  R: 287.058,           // J/(kg·K) - specific gas constant for dry air
  gamma: 1.4,           // Ratio of specific heats (cp/cv)
  g: 9.80665,           // m/s² - standard gravity
  M: 0.0289644,         // kg/mol - molar mass of dry air
  
  // Lapse rates
  L_tropo: -0.0065,     // K/m - troposphere lapse rate
  L_strato: 0.0,        // K/m - stratosphere (isothermal)
  L_meso: 0.001,        // K/m - mesosphere (positive)
  
  // Layer boundaries (geometric altitude)
  h_tropo: 11000,       // m - tropopause
  h_strato: 20000,      // m - stratopause
  h_meso: 32000,        // m - mesopause
  
  // Sutherland's law constants for viscosity
  T_sutherland: 110.4,  // K
  mu_sutherland: 1.458e-6, // kg/(m·s·K^0.5)
};

/**
 * Compute standard atmosphere properties at given geometric altitude
 * Valid from 0 to ~80km
 */
export function getAtmosphere(altitude: number): AtmosphereState {
  // Clamp to reasonable range
  const h = Math.max(0, Math.min(80000, altitude));
  
  let T: number;  // Temperature (K)
  let P: number;  // Pressure (Pa)
  
  if (h <= ISA.h_tropo) {
    // Troposphere: 0 - 11 km
    T = ISA.T0 + ISA.L_tropo * h;
    const exponent = -ISA.g / (ISA.R * ISA.L_tropo);
    P = ISA.P0 * Math.pow(T / ISA.T0, exponent);
  } else if (h <= ISA.h_strato) {
    // Lower Stratosphere: 11 - 20 km (isothermal)
    const T_tropo = ISA.T0 + ISA.L_tropo * ISA.h_tropo;
    T = T_tropo;
    const P_tropo = ISA.P0 * Math.pow(T_tropo / ISA.T0, -ISA.g / (ISA.R * ISA.L_tropo));
    P = P_tropo * Math.exp(-ISA.g * (h - ISA.h_tropo) / (ISA.R * T));
  } else if (h <= ISA.h_meso) {
    // Upper Stratosphere: 20 - 32 km (positive lapse rate)
    const T_tropo = ISA.T0 + ISA.L_tropo * ISA.h_tropo;
    const P_tropo = ISA.P0 * Math.pow(T_tropo / ISA.T0, -ISA.g / (ISA.R * ISA.L_tropo));
    const P_strato = P_tropo * Math.exp(-ISA.g * (ISA.h_strato - ISA.h_tropo) / (ISA.R * T_tropo));
    
    T = T_tropo + ISA.L_meso * (h - ISA.h_strato);
    const exponent = -ISA.g / (ISA.R * ISA.L_meso);
    P = P_strato * Math.pow(T / T_tropo, exponent);
  } else {
    // Mesosphere: 32 - 80 km (simplified)
    const T_tropo = ISA.T0 + ISA.L_tropo * ISA.h_tropo;
    const P_tropo = ISA.P0 * Math.pow(T_tropo / ISA.T0, -ISA.g / (ISA.R * ISA.L_tropo));
    const P_strato = P_tropo * Math.exp(-ISA.g * (ISA.h_strato - ISA.h_tropo) / (ISA.R * T_tropo));
    const T_meso = T_tropo + ISA.L_meso * (ISA.h_meso - ISA.h_strato);
    const P_meso = P_strato * Math.pow(T_meso / T_tropo, -ISA.g / (ISA.R * ISA.L_meso));
    
    T = T_meso + ISA.L_meso * (h - ISA.h_meso);
    const exponent = -ISA.g / (ISA.R * ISA.L_meso);
    P = P_meso * Math.pow(T / T_meso, exponent);
  }
  
  // Density from ideal gas law
  const rho = P / (ISA.R * T);
  
  // Speed of sound
  const sos = Math.sqrt(ISA.gamma * ISA.R * T);
  
  // Dynamic viscosity (Sutherland's formula)
  const mu = ISA.mu_sutherland * Math.pow(T, 1.5) / (T + ISA.T_sutherland);
  
  // Kinematic viscosity
  const nu = mu / rho;
  
  return {
    temperature: T,
    pressure: P,
    density: rho,
    sos,
    viscosity: mu,
    kinematicViscosity: nu,
  };
}

/**
 * Compute pressure altitude from pressure (inverse of getAtmosphere)
 * Used for altimeter calculations
 */
export function pressureAltitude(pressure: number): number {
  // Standard atmosphere pressure altitude
  if (pressure <= 0) return 80000;
  
  const { T0, P0, L_tropo, g, R, h_tropo } = ISA;
  
  if (pressure >= P0 * Math.pow((T0 + L_tropo * h_tropo) / T0, -g / (R * L_tropo))) {
    // In troposphere
    const exponent = R * L_tropo / g;
    return (T0 * (Math.pow(pressure / P0, exponent) - 1)) / L_tropo;
  } else {
    // In stratosphere (isothermal)
    const T_tropo = T0 + L_tropo * h_tropo;
    const P_tropo = P0 * Math.pow(T_tropo / T0, -g / (R * L_tropo));
    return h_tropo - (R * T_tropo / g) * Math.log(pressure / P_tropo);
  }
}

/**
 * Compute density altitude from density
 */
export function densityAltitude(density: number): number {
  if (density <= 0) return 80000;
  return pressureAltitude(density * ISA.R * ISA.T0);
}

/**
 * Convert indicated airspeed (IAS) to true airspeed (TAS)
 * IAS is based on sea-level density
 */
export function iasToTas(ias: number, density: number): number {
  return ias * Math.sqrt(ISA.rho0 / density);
}

/**
 * Convert true airspeed (TAS) to indicated airspeed (IAS)
 */
export function tasToIas(tas: number, density: number): number {
  return tas * Math.sqrt(density / ISA.rho0);
}

/**
 * Convert calibrated airspeed (CAS) to true airspeed (TAS)
 * CAS ≈ IAS for subsonic speeds (compressibility correction ignored)
 */
export function casToTas(cas: number, density: number): number {
  return iasToTas(cas, density);
}

/**
 * Compute Mach number from TAS
 */
export function tasToMach(tas: number, sos: number): number {
  return sos > 0 ? tas / sos : 0;
}

/**
 * Compute equivalent airspeed (EAS) from TAS
 * EAS = TAS * sqrt(rho/rho0) = CAS * sqrt(1 + M^2/4 + M^4/40 + ...) (compressible)
 */
export function tasToEas(tas: number, density: number, mach: number): number {
  // Incompressible approximation
  const eas_incomp = tas * Math.sqrt(density / ISA.rho0);
  
  // Compressibility correction (for M < 0.8)
  if (mach < 0.8) {
    const correction = 1 + 0.25 * mach * mach + 0.025 * Math.pow(mach, 4);
    return eas_incomp / Math.sqrt(correction);
  }
  return eas_incomp;
}

/**
 * ISA temperature deviation (for performance calculations)
 * Returns delta_T = T_actual - T_ISA at altitude
 */
export function temperatureDeviation(actualTemp: number, altitude: number): number {
  const isa = getAtmosphere(altitude);
  return actualTemp - isa.temperature;
}

/**
 * Density ratio (sigma) = rho / rho0
 */
export function densityRatio(altitude: number): number {
  return getAtmosphere(altitude).density / ISA.rho0;
}

/**
 * Pressure ratio (delta) = P / P0
 */
export function pressureRatio(altitude: number): number {
  return getAtmosphere(altitude).pressure / ISA.P0;
}

/**
 * Temperature ratio (theta) = T / T0
 */
export function temperatureRatio(altitude: number): number {
  return getAtmosphere(altitude).temperature / ISA.T0;
}

/**
 * Speed of sound ratio = sos / sos0
 */
export function sosRatio(altitude: number): number {
  return getAtmosphere(altitude).sos / ISA.sos0;
}

/**
 * Viscosity ratio = mu / mu0
 */
export function viscosityRatio(altitude: number): number {
  return getAtmosphere(altitude).viscosity / ISA.mu0;
}

// Re-export as ISA_ATMOSPHERE for compatibility
export const ISA_ATMOSPHERE = ISA;