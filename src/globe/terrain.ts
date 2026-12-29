/**
 * Terrain Height Queries
 * 
 * Samples terrain elevation at given WGS84 positions using Cesium's
 * sampleTerrainMostDetailed for accurate ground height.
 */

import { sampleTerrainMostDetailed, Cartographic, EllipsoidTerrainProvider, Viewer } from 'cesium';

// ============================================================================
// Types
// ============================================================================

export interface TerrainSampleResult {
  longitudeDeg: number;
  latitudeDeg: number;
  heightMeters: number;
  heightAboveMsl: number;
}

const terrainCache = new Map<string, number>();

function cacheKey(lon: number, lat: number): string {
  return `${Math.round(lon * 100000)},${Math.round(lat * 100000)}`;
}

// ============================================================================
// Public API
// ============================================================================

export async function getTerrainHeight(
  viewer: Viewer,
  longitudeDeg: number,
  latitudeDeg: number
): Promise<number | null> {
  if (viewer.terrainProvider instanceof EllipsoidTerrainProvider) {
    return 0;
  }

  const key = cacheKey(longitudeDeg, latitudeDeg);
  if (terrainCache.has(key)) {
    return terrainCache.get(key)!;
  }

  const positions = [Cartographic.fromDegrees(longitudeDeg, latitudeDeg)];

  try {
    const updated = await sampleTerrainMostDetailed(viewer.terrainProvider, positions);
    const height = updated[0].height ?? 0;
    terrainCache.set(key, height);
    return height;
  } catch (e) {
    console.warn('Terrain sampling failed:', e);
    return null;
  }
}

export async function getTerrainHeights(
  viewer: Viewer,
  positions: Array<{ longitudeDeg: number; latitudeDeg: number }>
): Promise<TerrainSampleResult[]> {
  const cartographics = positions.map(p => 
    Cartographic.fromDegrees(p.longitudeDeg, p.latitudeDeg)
  );
  
  const toSample: Cartographic[] = [];
  const results: TerrainSampleResult[] = [];
  
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i];
    const key = cacheKey(pos.longitudeDeg, pos.latitudeDeg);
    const cached = terrainCache.get(key);
    
    if (cached !== undefined) {
      results[i] = {
        longitudeDeg: pos.longitudeDeg,
        latitudeDeg: pos.latitudeDeg,
        heightMeters: cached,
        heightAboveMsl: cached,
      };
    } else {
      toSample.push(cartographics[i]);
      results[i] = null as any;
    }
  }
  
  if (toSample.length > 0) {
    try {
      const updated = await sampleTerrainMostDetailed(viewer.terrainProvider, toSample);
      
      let idx = 0;
      for (let i = 0; i < results.length; i++) {
        if (results[i] === null) {
          const height = updated[idx].height;
          const mslHeight = height;
          terrainCache.set(cacheKey(positions[i].longitudeDeg, positions[i].latitudeDeg), mslHeight);
          
          results[i] = {
            longitudeDeg: positions[i].longitudeDeg,
            latitudeDeg: positions[i].latitudeDeg,
            heightMeters: mslHeight,
            heightAboveMsl: mslHeight,
          };
          idx++;
        }
      }
    } catch (e) {
      console.warn('Batch terrain sampling failed:', e);
      for (let i = 0; i < results.length; i++) {
        if (results[i] === null) {
          results[i] = {
            longitudeDeg: positions[i].longitudeDeg,
            latitudeDeg: positions[i].latitudeDeg,
            heightMeters: NaN,
            heightAboveMsl: NaN,
          };
        }
      }
    }
  }
  
  return results;
}

export async function getTerrainAtAircraft(
  viewer: Viewer,
  longitudeDeg: number,
  latitudeDeg: number,
  offsets: Array<{ dx: number; dy: number }> = [
    { dx: 0, dy: 0 },
    { dx: -8, dy: -6 },
    { dx: -8, dy: 6 },
    { dx: 18, dy: 0 },
  ]
): Promise<{ center: number; gears: number[] }> {
  const positions = offsets.map(({ dx, dy }) => {
    const R = 6371000;
    const lat1 = latitudeDeg * Math.PI / 180;
    const lon1 = longitudeDeg * Math.PI / 180;
    const bearing = Math.atan2(dy, dx);
    const d = Math.sqrt(dx * dx + dy * dy) / R;
    
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(d) +
      Math.cos(lat1) * Math.sin(d) * Math.cos(bearing)
    );
    const lon2 = lon1 + Math.atan2(
      Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
      Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
    );
    
    return { longitudeDeg: lon2 * 180 / Math.PI, latitudeDeg: lat2 * 180 / Math.PI };
  });
  
  const results = await getTerrainHeights(viewer, positions);
  
  return {
    center: results[0]?.heightAboveMsl ?? NaN,
    gears: results.slice(1).map(r => r?.heightAboveMsl ?? NaN),
  };
}

export function clearTerrainCache(): void {
  terrainCache.clear();
}

export async function preloadTerrainAround(
  viewer: Viewer,
  longitudeDeg: number,
  latitudeDeg: number,
  radiusMeters: number = 5000,
  gridSpacingMeters: number = 500
): Promise<void> {
  const positions: Array<{ longitudeDeg: number; latitudeDeg: number }> = [];
  const steps = Math.ceil(radiusMeters / gridSpacingMeters);
  
  for (let i = -steps; i <= steps; i++) {
    for (let j = -steps; j <= steps; j++) {
      const dx = i * gridSpacingMeters;
      const dy = j * gridSpacingMeters;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= radiusMeters) {
        const R = 6371000;
        const lat1 = latitudeDeg * Math.PI / 180;
        const lon1 = longitudeDeg * Math.PI / 180;
        const bearing = Math.atan2(dy, dx);
        const d = dist / R;
        
        const lat2 = Math.asin(
          Math.sin(lat1) * Math.cos(d) +
          Math.cos(lat1) * Math.sin(d) * Math.cos(bearing)
        );
        const lon2 = lon1 + Math.atan2(
          Math.sin(bearing) * Math.sin(d) * Math.cos(lat1),
          Math.cos(d) - Math.sin(lat1) * Math.sin(lat2)
        );
        
        positions.push({
          longitudeDeg: lon2 * 180 / Math.PI,
          latitudeDeg: lat2 * 180 / Math.PI,
        });
      }
    }
  }
  
  await getTerrainHeights(viewer, positions);
}