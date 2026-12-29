import fs from 'node:fs';
import path from 'node:path';
import { parse } from 'csv-parse/sync';

const RAW_DIR = path.resolve('raw-data');
const OUT_FILE = path.resolve('public/data/airports-index.json');

const ALLOWED_TYPES = new Set(['large_airport', 'medium_airport']);
const PAVED_SURFACES = /^(ASP|CON|PEM|BIT|TAR)/i;
const MIN_RUNWAY_LENGTH_FT = 4000; // Suitable for jets/airliners

function loadCsv(filename) {
  const content = fs.readFileSync(path.join(RAW_DIR, filename), 'utf8');
  return parse(content, { columns: true, skip_empty_lines: true });
}

console.log('Reading OurAirports CSVs...');
const rawAirports = loadCsv('airports.csv');
const rawRunways = loadCsv('runways.csv');

const airports = {};

for (const row of rawAirports) {
  const icao = row.ident?.trim().toUpperCase();
  if (!icao || icao.length !== 4) continue;
  if (!ALLOWED_TYPES.has(row.type)) continue;

  airports[icao] = {
    icao,
    iata: row.iata_code || null,
    name: row.name,
    country: row.iso_country,
    lat: Number(row.latitude_deg),
    lon: Number(row.longitude_deg),
    elevFt: Number(row.elevation_ft) || 0,
    runways: [],
  };
}

let runwayCount = 0;

for (const rwy of rawRunways) {
  if (rwy.closed === '1') continue;
  const icao = rwy.airport_ident?.trim().toUpperCase();
  const airport = airports[icao];
  if (!airport) continue;

  const lengthFt = Number(rwy.length_ft) || 0;
  const widthFt = Number(rwy.width_ft) || 0;
  if (lengthFt < MIN_RUNWAY_LENGTH_FT) continue;
  if (!PAVED_SURFACES.test(rwy.surface || '')) continue;

  // Require valid threshold coordinates for accurate spawning & ILS alignment
  const leLat = Number(rwy.le_latitude_deg);
  const leLon = Number(rwy.le_longitude_deg);
  const heLat = Number(rwy.he_latitude_deg);
  const heLon = Number(rwy.he_longitude_deg);

  if (!leLat || !leLon || !heLat || !heLon) continue;

  airport.runways.push({
    lengthFt,
    widthFt,
    surface: rwy.surface,
    le: {
      ident: rwy.le_ident,
      lat: leLat,
      lon: leLon,
      elevFt: Number(rwy.le_elevation_ft) || airport.elevFt,
      headingDeg: Number(rwy.le_heading_degT) || 0,
    },
    he: {
      ident: rwy.he_ident,
      lat: heLat,
      lon: heLon,
      elevFt: Number(rwy.he_elevation_ft) || airport.elevFt,
      headingDeg: Number(rwy.he_heading_degT) || 0,
    },
  });

  runwayCount++;
}

// Prune airports that ended up with zero qualifying runways
for (const icao of Object.keys(airports)) {
  if (airports[icao].runways.length === 0) {
    delete airports[icao];
  }
}

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, JSON.stringify(airports));

console.log(
  `Done! Saved ${Object.keys(airports).length} airports and ${runwayCount} runways to ${OUT_FILE}`
);
