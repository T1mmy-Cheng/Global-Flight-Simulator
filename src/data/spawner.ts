/**
 * Airport Runway Spawner
 * 
 * Loads runway data from CSV and provides spawning functionality
 * for placing aircraft on any runway threshold aligned with heading.
 */

import type { AircraftState } from '../physics/engine.ts';
import { eulerToQuat } from '../physics/engine.ts';
import { getAtmosphere } from '../physics/atmosphere.ts';
import { VHHH_AIRPORT, VHHH_RWY_07R_25L } from '../globe/airports/vhhh.ts';

// ============================================================================
// Types
// ============================================================================

export interface RunwayThreshold {
  ident: string;           // e.g., "07R", "25L"
  latitude: number;        // degrees
  longitude: number;       // degrees
  elevation: number;       // feet MSL
  heading: number;         // degrees true
  displacedThreshold: number; // feet
}

export interface Runway {
  id: number;
  airportId: number;
  airportIdent: string;
  length: number;          // feet
  width: number;           // feet
  surface: string;
  lighted: boolean;
  closed: boolean;
  le: RunwayThreshold;     // Low end
  he: RunwayThreshold;     // High end
}

export interface Airport {
  id: number;
  icao: string;
  name: string;
  latitude: number;        // degrees
  longitude: number;       // degrees
  elevation: number;       // feet MSL
  iataCode?: string;       // Optional IATA code
  runways: Runway[];
}

export interface SpawnOptions {
  icao?: string;           // Airport ICAO (default: VHHH)
  runway?: string;         // Runway ident (default: 07R)
  end?: 'le' | 'he';       // Threshold end (default: le)
  offsetMeters?: number;   // Distance from threshold (negative = before threshold)
  headingOffset?: number;  // Additional heading offset (degrees)
  flapsSetting?: number;   // Flap setting index (0-3)
  throttle?: number;       // Throttle setting (0-1)
  gearHeightM?: number;    // CG height above runway when gear down
  enginesRunning?: boolean;
  brakes?: boolean;
}

/**
 * Default spawn options for VHHH 07R
 */
export const DEFAULT_SPAWN_OPTIONS: SpawnOptions = {
  icao: 'VHHH',
  runway: '07R',
  end: 'le',
  offsetMeters: 60,        // On runway centerline past threshold
  headingOffset: 0,
  flapsSetting: 1,         // Flaps 5
  throttle: 0,             // Idle
  gearHeightM: 4.2,
  enginesRunning: true,
  brakes: true,
};

// ============================================================================
// CSV Parsing
// ============================================================================

interface RawRunway {
  id: string;
  airport_ref: string;
  airport_ident: string;
  length_ft: string;
  width_ft: string;
  surface: string;
  lighted: string;
  closed: string;
  le_ident: string;
  le_latitude_deg: string;
  le_longitude_deg: string;
  le_elevation_ft: string;
  le_heading_degT: string;
  le_displaced_threshold_ft: string;
  he_ident: string;
  he_latitude_deg: string;
  he_longitude_deg: string;
  he_elevation_ft: string;
  he_heading_degT: string;
  he_displaced_threshold_ft: string;
}

interface RawAirport {
  id: string;
  ident: string;
  type: string;
  name: string;
  latitude_deg: string;
  longitude_deg: string;
  elevation_ft: string;
  continent: string;
  iso_country: string;
  iso_region: string;
  municipality: string;
  scheduled_service: string;
  gps_code: string;
  iata_code: string;
  local_code: string;
  home_link: string;
  wikipedia_link: string;
  keywords: string;
}

let runwayCache: Map<string, Runway[]> | null = null;
let airportCache: Map<string, Airport> | null = null;

/**
 * Parse runways CSV and build lookup map by airport ICAO
 */
async function loadRunways(): Promise<Map<string, Runway[]>> {
  if (runwayCache) return runwayCache;

  const map = new Map<string, Runway[]>();
  map.set('VHHH', [VHHH_RWY_07R_25L]);

  try {
    const jsonResp = await fetch('/data/airports-index.json');
    if (jsonResp.ok) {
      const index = (await jsonResp.json()) as Record<string, {
        icao: string;
        runways: Array<{
          lengthFt: number;
          widthFt: number;
          surface: string;
          le: { ident: string; lat: number; lon: number; elevFt: number; headingDeg: number };
          he: { ident: string; lat: number; lon: number; elevFt: number; headingDeg: number };
        }>;
      }>;
      let idCounter = 1;
      for (const [icao, airport] of Object.entries(index)) {
        const list: Runway[] = airport.runways.map((r) => ({
          id: idCounter++,
          airportId: 0,
          airportIdent: icao,
          length: r.lengthFt,
          width: r.widthFt,
          surface: r.surface,
          lighted: true,
          closed: false,
          le: {
            ident: r.le.ident,
            latitude: r.le.lat,
            longitude: r.le.lon,
            elevation: r.le.elevFt,
            heading: r.le.headingDeg,
            displacedThreshold: 0,
          },
          he: {
            ident: r.he.ident,
            latitude: r.he.lat,
            longitude: r.he.lon,
            elevation: r.he.elevFt,
            heading: r.he.headingDeg,
            displacedThreshold: 0,
          },
        }));
        if (list.length > 0) map.set(icao, list);
      }
      runwayCache = map;
      return map;
    }
  } catch {
    // Fall through to static/CSV fallback
  }

  try {
    const response = await fetch('/raw-data/runways.csv');
    if (!response.ok) {
      runwayCache = map;
      return map;
    }
    const text = await response.text();
    const lines = text.trim().split('\n');

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = parseCSVLine(line);
      const raw: RawRunway = {
        id: fields[0] ?? '',
        airport_ref: fields[1] ?? '',
        airport_ident: fields[2] ?? '',
        length_ft: fields[3] ?? '',
        width_ft: fields[4] ?? '',
        surface: fields[5] ?? '',
        lighted: fields[6] ?? '',
        closed: fields[7] ?? '',
        le_ident: fields[8] ?? '',
        le_latitude_deg: fields[9] ?? '',
        le_longitude_deg: fields[10] ?? '',
        le_elevation_ft: fields[11] ?? '',
        le_heading_degT: fields[12] ?? '',
        le_displaced_threshold_ft: fields[13] ?? '',
        he_ident: fields[14] ?? '',
        he_latitude_deg: fields[15] ?? '',
        he_longitude_deg: fields[16] ?? '',
        he_elevation_ft: fields[17] ?? '',
        he_heading_degT: fields[18] ?? '',
        he_displaced_threshold_ft: fields[19] ?? '',
      };

      const icao = raw.airport_ident;
      if (!icao) continue;

      const le = parseThreshold(raw, 'le');
      const he = parseThreshold(raw, 'he');
      if (!le || !he) continue;

      const runway: Runway = {
        id: parseInt(raw.id) || 0,
        airportId: parseInt(raw.airport_ref) || 0,
        airportIdent: icao,
        length: parseFloat(raw.length_ft) || 0,
        width: parseFloat(raw.width_ft) || 0,
        surface: raw.surface,
        lighted: raw.lighted === '1',
        closed: raw.closed === '1',
        le,
        he,
      };

      if (!map.has(icao)) map.set(icao, []);
      map.get(icao)!.push(runway);
    }
  } catch {
    // Keep VHHH static fallback
  }

  runwayCache = map;
  return map;
}

function parseThreshold(raw: RawRunway, prefix: 'le' | 'he'): RunwayThreshold | null {
  const ident = raw[`${prefix}_ident`];
  const lat = parseFloat(raw[`${prefix}_latitude_deg`]);
  const lon = parseFloat(raw[`${prefix}_longitude_deg`]);
  const elev = parseFloat(raw[`${prefix}_elevation_ft`]);
  const heading = parseFloat(raw[`${prefix}_heading_degT`]);
  const displaced = parseFloat(raw[`${prefix}_displaced_threshold_ft`]) || 0;
  
  if (!ident || isNaN(lat) || isNaN(lon) || isNaN(heading)) return null;
  
  return {
    ident,
    latitude: lat,
    longitude: lon,
    elevation: isNaN(elev) ? 0 : elev,
    heading,
    displacedThreshold: isNaN(displaced) ? 0 : displaced,
  };
}

function parseCSVLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  
  result.push(current);
  return result;
}

/**
 * Load airports CSV for metadata
 */
async function loadAirports(): Promise<Map<string, Airport>> {
  if (airportCache) return airportCache;

  const map = new Map<string, Airport>();
  map.set('VHHH', VHHH_AIRPORT);

  try {
    const response = await fetch('/raw-data/airports.csv');
    if (!response.ok) {
      airportCache = map;
      return map;
    }
    const text = await response.text();
    const lines = text.trim().split('\n');

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const fields = parseCSVLine(line);
      const raw: RawAirport = {
        id: fields[0] ?? '',
        ident: fields[1] ?? '',
        type: fields[2] ?? '',
        name: fields[3] ?? '',
        latitude_deg: fields[4] ?? '',
        longitude_deg: fields[5] ?? '',
        elevation_ft: fields[6] ?? '',
        continent: fields[7] ?? '',
        iso_country: fields[8] ?? '',
        iso_region: fields[9] ?? '',
        municipality: fields[10] ?? '',
        scheduled_service: fields[11] ?? '',
        gps_code: fields[12] ?? '',
        iata_code: fields[13] ?? '',
        local_code: fields[14] ?? '',
        home_link: fields[15] ?? '',
        wikipedia_link: fields[16] ?? '',
        keywords: fields[17] ?? '',
      };

      const icao = raw.gps_code || raw.ident;
      if (!icao) continue;

      const airport: Airport = {
        id: parseInt(raw.id) || 0,
        icao,
        name: raw.name,
        latitude: parseFloat(raw.latitude_deg) || 0,
        longitude: parseFloat(raw.longitude_deg) || 0,
        elevation: parseFloat(raw.elevation_ft) || 0,
        iataCode: raw.iata_code || undefined,
        runways: [],
      };

      map.set(icao, airport);
    }
  } catch {
    // Keep VHHH static fallback
  }

  airportCache = map;
  return map;
}

// ============================================================================
// Spawning Logic
// ============================================================================

/**
 * Find runway by ICAO and runway ident
 */
export async function findRunway(icao: string, runwayIdent: string): Promise<Runway | null> {
  const runways = await loadRunways();
  const airportRunways = runways.get(icao.toUpperCase());
  if (!airportRunways) return null;
  
  return airportRunways.find(r => 
    r.le.ident === runwayIdent || r.he.ident === runwayIdent
  ) ?? null;
}

/**
 * Get runway threshold by ident and end
 */
export async function getThreshold(icao: string, runwayIdent: string, end: 'le' | 'he'): Promise<RunwayThreshold | null> {
  const runway = await findRunway(icao, runwayIdent);
  if (!runway) return null;
  
  // Determine which end matches the runway ident
  if (runway.le.ident === runwayIdent) {
    return end === 'le' ? runway.le : runway.he;
  } else if (runway.he.ident === runwayIdent) {
    return end === 'he' ? runway.he : runway.le;
  }
  
  // If neither matches exactly, return requested end
  return end === 'le' ? runway.le : runway.he;
}

/**
 * Compute spawn position offset from threshold along runway centerline
 */
export function computeSpawnPosition(
  threshold: RunwayThreshold,
  offsetMeters: number,
  headingOffset: number = 0
): { lat: number; lon: number; alt: number; heading: number } {
  const R = 6371000; // Earth radius (m)
  
  // Convert to radians
  const lat1 = threshold.latitude * Math.PI / 180;
  const lon1 = threshold.longitude * Math.PI / 180;
  const bearing = (threshold.heading + headingOffset) * Math.PI / 180;
  
  // Distance in radians
  const d = offsetMeters / R;
  
  // Destination point formula
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(d) +
    Math.cos(lat1) * Math.sin(d) * Math.cos(bearing)
  );
  
  const lon2 = lon1 + Math.atan2(
    Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
    Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
  );
  
  // Altitude: threshold elevation (ft) + offset vertical component (negligible for small offsets)
  const altMeters = threshold.elevation * 0.3048;
  
  return {
    lat: lat2 * 180 / Math.PI,
    lon: lon2 * 180 / Math.PI,
    alt: altMeters,
    heading: (threshold.heading + headingOffset + 360) % 360,
  };
}

/**
 * Create aircraft state for spawning on runway
 */
export async function createSpawnState(
  options: SpawnOptions = DEFAULT_SPAWN_OPTIONS
): Promise<{ state: AircraftState; spawnInfo: { lat: number; lon: number; alt: number; heading: number } }> {
  const icao: string = options.icao ?? DEFAULT_SPAWN_OPTIONS.icao ?? 'VHHH';
  const runway: string = options.runway ?? DEFAULT_SPAWN_OPTIONS.runway ?? '07R';
  const end: 'le' | 'he' = options.end ?? DEFAULT_SPAWN_OPTIONS.end ?? 'le';
  const offsetMeters: number = options.offsetMeters ?? DEFAULT_SPAWN_OPTIONS.offsetMeters ?? 60;
  const headingOffset: number = options.headingOffset ?? DEFAULT_SPAWN_OPTIONS.headingOffset ?? 0;
  const flapsSetting: number = options.flapsSetting ?? DEFAULT_SPAWN_OPTIONS.flapsSetting ?? 1;
  const throttle: number = options.throttle ?? DEFAULT_SPAWN_OPTIONS.throttle ?? 0;
  const gearHeightM: number = options.gearHeightM ?? DEFAULT_SPAWN_OPTIONS.gearHeightM ?? 4.2;
  const enginesRunning: boolean = options.enginesRunning ?? DEFAULT_SPAWN_OPTIONS.enginesRunning ?? true;
  const brakes: boolean = options.brakes ?? DEFAULT_SPAWN_OPTIONS.brakes ?? true;

  const threshold = await getThreshold(icao, runway, end);
  if (!threshold) {
    throw new Error(`Runway ${runway} not found at ${icao}`);
  }

  const spawnPos = computeSpawnPosition(threshold, offsetMeters, headingOffset);
  const aircraftAltM = spawnPos.alt + gearHeightM;
  const { density: rho, sos } = getAtmosphere(aircraftAltM);

  const psi = spawnPos.heading * Math.PI / 180;
  const q = eulerToQuat(0, 0, psi);

  const state: AircraftState = {
    lat: spawnPos.lat * Math.PI / 180,
    lon: spawnPos.lon * Math.PI / 180,
    alt: aircraftAltM,
    u: 0,
    v: 0,
    w: 0,
    q,
    p: 0,
    q_: 0,
    r: 0,
    rpm: enginesRunning ? 22 + (100 - 22) * throttle : 0,
    throttle,
    enginesRunning,
    thrust: 0,
    fuelFlow: 0,
    elevator: 0,
    aileron: 0,
    rudder: 0,
    flaps: flapsSetting / 3,
    spoiler: 0,
    gearDown: true,
    brakes,
    trim: 0,
    groundAltM: spawnPos.alt,
    Vtas: 0,
    alpha: 0,
    beta: 0,
    mach: 0,
    rho,
    sos,
    qbar: 0,
    phi: 0,
    theta: 0,
    psi: psi,
    pitchDeg: 0,
    rollDeg: 0,
    headingDeg: spawnPos.heading,
    trackDeg: spawnPos.heading,
    radioAltM: gearHeightM, // On ground, radio altitude ≈ gear height (antenna above runway)
  };

  return { state, spawnInfo: spawnPos };
}

/**
 * List available runways for an airport
 */
export async function listRunways(icao: string): Promise<Runway[]> {
  const runways = await loadRunways();
  return runways.get(icao.toUpperCase()) ?? [];
}

/**
 * Get airport info
 */
export async function getAirport(icao: string): Promise<Airport | null> {
  const airports = await loadAirports();
  return airports.get(icao.toUpperCase()) ?? null;
}

/**
 * Search airports by name or ICAO
 */
export async function searchAirports(query: string): Promise<Airport[]> {
  const airports = await loadAirports();
  const lower = query.toLowerCase();
  return Array.from(airports.values()).filter(a => 
    a.icao.toLowerCase().includes(lower) ||
    a.name.toLowerCase().includes(lower) ||
    a.iataCode?.toLowerCase().includes(lower)
  );
}

// Math Helpers: eulerToQuat imported from ../physics/engine.ts (gl-matrix [x, y, z, w])