/**
 * Hong Kong International Airport (VHHH) Runway 07R / 25L Static Data
 * Exact coordinates verified from raw-data/runways.csv (id: 236411).
 */

import type { Airport, Runway, RunwayThreshold } from '../../data/spawner.ts';

export const VHHH_07R_THRESHOLD: RunwayThreshold = {
  ident: '07R',
  latitude: 22.2962,
  longitude: 113.898003,
  elevation: 28,
  heading: 71,
  displacedThreshold: 525,
};

export const VHHH_25L_THRESHOLD: RunwayThreshold = {
  ident: '25L',
  latitude: 22.307431,
  longitude: 113.932819,
  elevation: 27,
  heading: 251,
  displacedThreshold: 0,
};

export const VHHH_RWY_07R_25L: Runway = {
  id: 236411,
  airportId: 26535,
  airportIdent: 'VHHH',
  length: 12467,
  width: 197,
  surface: 'ASP',
  lighted: true,
  closed: false,
  le: VHHH_07R_THRESHOLD,
  he: VHHH_25L_THRESHOLD,
};

export const VHHH_AIRPORT: Airport = {
  id: 26535,
  icao: 'VHHH',
  name: 'Hong Kong International Airport',
  latitude: 22.31184,
  longitude: 113.914862,
  elevation: 28,
  iataCode: 'HKG',
  runways: [VHHH_RWY_07R_25L],
};

/**
 * Get spawn position for Runway 07R threshold
 * @param offsetMeters Distance from threshold (negative = before threshold on approach)
 * @returns { lat, lon, alt, heading }
 */
export function getRwy07RSpawn(offsetMeters: number = -100): {
  latitudeDeg: number;
  longitudeDeg: number;
  altitudeMeters: number;
  headingDeg: number;
} {
  const le = VHHH_07R_THRESHOLD;
  
  // Simple offset along heading (good enough for 100m)
  const R = 6371000;
  const lat1 = le.latitude * Math.PI / 180;
  const lon1 = le.longitude * Math.PI / 180;
  const bearing = le.heading * Math.PI / 180;
  const d = offsetMeters / R;
  
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) +
    Math.cos(lat1) * Math.sin(d) * Math.cos(bearing)
  );
  
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
  );
  
  return {
    latitudeDeg: lat2 * 180 / Math.PI,
    longitudeDeg: lon2 * 180 / Math.PI,
    altitudeMeters: le.elevation * 0.3048,
    headingDeg: le.heading,
  };
}

/** Default spawn: 100m before 07R threshold, aligned */
export const DEFAULT_SPAWN_07R = getRwy07RSpawn(-100);