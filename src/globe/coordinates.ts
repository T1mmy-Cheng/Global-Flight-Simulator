/**
 * Coordinate Frame Conversions
 * 
 * WGS84 (lat/lon/alt) ↔ ECEF (Earth-Centered Earth-Fixed) ↔ NED (North-East-Down)
 * Uses Cesium's native math for consistency with rendering.
 */

import {
  Cartesian3,
  Cartographic,
  Ellipsoid,
  Transforms,
  Matrix4,
  Quaternion,
  HeadingPitchRoll,
} from 'cesium';

const WGS84 = Ellipsoid.WGS84;

// ============================================================================
// WGS84 ↔ ECEF
// ============================================================================

/** Convert WGS84 (degrees) to ECEF Cartesian3 */
export function wgs84ToEcef(
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  return WGS84.cartographicToCartesian(
    Cartographic.fromDegrees(longitudeDeg, latitudeDeg, heightMeters),
    result
  );
}

/** Convert ECEF to WGS84 (returns Cartographic in radians) */
export function ecefToWgs84(cartesian: Cartesian3, result: Cartographic = new Cartographic()): Cartographic {
  return WGS84.cartesianToCartographic(cartesian, result);
}

/** Convert ECEF to WGS84 degrees + meters */
export function ecefToWgs84Degrees(cartesian: Cartesian3): {
  longitudeDeg: number;
  latitudeDeg: number;
  heightMeters: number;
} {
  const carto = WGS84.cartesianToCartographic(cartesian);
  return {
    longitudeDeg: carto.longitude * 180 / Math.PI,
    latitudeDeg: carto.latitude * 180 / Math.PI,
    heightMeters: carto.height,
  };
}

// ============================================================================
// ECEF ↔ NED (Local Tangent Plane at aircraft position)
// ============================================================================

/**
 * Create ECEF → NED transformation matrix at given WGS84 position.
 * NED axes: X=North, Y=East, Z=Down
 */
export function createEcefToNedMatrix(
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number
): Matrix4 {
  const origin = wgs84ToEcef(longitudeDeg, latitudeDeg, heightMeters);
  return Transforms.northEastDownToFixedFrame(origin);
}

/**
 * Create NED → ECEF transformation matrix (inverse of above)
 */
export function createNedToEcefMatrix(
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number
): Matrix4 {
  const nedToFixed = createEcefToNedMatrix(longitudeDeg, latitudeDeg, heightMeters);
  return Matrix4.inverse(nedToFixed, new Matrix4());
}

/** Transform vector from NED to ECEF */
export function nedToEcef(
  nedVec: Cartesian3,
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  const matrix = createNedToEcefMatrix(longitudeDeg, latitudeDeg, heightMeters);
  return Matrix4.multiplyByPointAsVector(matrix, nedVec, result);
}

/** Transform vector from ECEF to NED */
export function ecefToNed(
  ecefVec: Cartesian3,
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  const matrix = createEcefToNedMatrix(longitudeDeg, latitudeDeg, heightMeters);
  return Matrix4.multiplyByPointAsVector(matrix, ecefVec, result);
}

// ============================================================================
// Body (FRD) ↔ NED via Quaternion
// ============================================================================

/**
 * Convert FRD (Forward-Right-Down) body frame to NED using quaternion.
 * q rotates NED → Body. So Body → NED uses conjugate.
 */
export function bodyToNed(
  bodyVec: Cartesian3,
  qNedToBody: Quaternion,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  const conj = Quaternion.conjugate(qNedToBody, new Quaternion());
  const temp = Quaternion.multiply(conj, new Quaternion(0, bodyVec.x, bodyVec.y, bodyVec.z), new Quaternion());
  const rotated = Quaternion.multiply(temp, qNedToBody, new Quaternion());
  result.x = rotated.x;
  result.y = rotated.y;
  result.z = rotated.z;
  return result;
}

/** Convert NED to FRD body frame */
export function nedToBody(
  nedVec: Cartesian3,
  qNedToBody: Quaternion,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  const temp = Quaternion.multiply(qNedToBody, new Quaternion(0, nedVec.x, nedVec.y, nedVec.z), new Quaternion());
  const conj = Quaternion.conjugate(qNedToBody, new Quaternion());
  const rotated = Quaternion.multiply(temp, conj, new Quaternion());
  result.x = rotated.x;
  result.y = rotated.y;
  result.z = rotated.z;
  return result;
}

/**
 * Create quaternion from NED to Body (FRD) given Euler angles.
 * Angles in radians: roll (phi), pitch (theta), yaw (psi)
 * Rotation order: Z (yaw) → Y (pitch) → X (roll)
 */
export function eulerToQuatNedToBody(
  roll: number,
  pitch: number,
  yaw: number,
  result: Quaternion = new Quaternion()
): Quaternion {
  const hpr = new HeadingPitchRoll(yaw, pitch, roll);
  return Quaternion.fromHeadingPitchRoll(hpr, result);
}

/**
 * Extract Euler angles (roll, pitch, yaw in radians) from NED→Body quaternion
 */
export function quatToEulerNedToBody(
  q: Quaternion
): { roll: number; pitch: number; yaw: number } {
  const w = q.w, x = q.x, y = q.y, z = q.z;
  
  const sinr_cosp = 2 * (w * x + y * z);
  const cosr_cosp = 1 - 2 * (x * x + y * y);
  const roll = Math.atan2(sinr_cosp, cosr_cosp);
  
  const sinp = 2 * (w * y - z * x);
  const pitch = Math.abs(sinp) >= 1 ? Math.sign(sinp) * Math.PI / 2 : Math.asin(sinp);
  
  const siny_cosp = 2 * (w * z + x * y);
  const cosy_cosp = 1 - 2 * (y * y + z * z);
  const yaw = Math.atan2(siny_cosp, cosy_cosp);
  
  return { roll, pitch, yaw };
}

/**
 * Create Cesium-compatible orientation quaternion for Entity
 * Given NED→Body quaternion, return quaternion for ECEF frame
 */
export function nedBodyQuatToEcef(
  qNedToBody: Quaternion,
  longitudeDeg: number,
  latitudeDeg: number,
  heightMeters: number,
  result: Quaternion = new Quaternion()
): Quaternion {
  const origin = wgs84ToEcef(longitudeDeg, latitudeDeg, heightMeters);
  const localToFixed = Transforms.northEastDownToFixedFrame(origin);
  const localRot = Matrix4.getRotation(localToFixed, new Matrix4());
  const qLocalToFixed = Quaternion.fromRotationMatrix(localRot, new Quaternion());
  
  const qEcefToNed = Quaternion.conjugate(qLocalToFixed, new Quaternion());
  return Quaternion.multiply(qNedToBody, qEcefToNed, result);
}

// ============================================================================
// Velocity Conversions
// ============================================================================

/** Convert NED velocity to WGS84 rates (rad/s, m/s) */
export function nedVelToWgs84Rates(
  velNed: Cartesian3,
  latitudeRad: number,
  _heightMeters: number
): { dLon: number; dLat: number; dAlt: number } {
  const a = WGS84.maximumRadius;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;
  
  const sinLat = Math.sin(latitudeRad);
  const cosLat = Math.cos(latitudeRad);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const M = a * (1 - e2) / Math.pow(1 - e2 * sinLat * sinLat, 1.5);
  
  const vn = velNed.x;
  const ve = velNed.y;
  const vd = velNed.z;
  
  return {
    dLon: ve / (N * cosLat),
    dLat: vn / M,
    dAlt: -vd,
  };
}

/** Convert WGS84 rates to NED velocity */
export function wgs84RatesToNedVel(
  dLon: number,
  dLat: number,
  dAlt: number,
  latitudeRad: number,
  _heightMeters: number,
  result: Cartesian3 = new Cartesian3()
): Cartesian3 {
  const a = WGS84.maximumRadius;
  const f = 1 / 298.257223563;
  const e2 = 2 * f - f * f;
  
  const sinLat = Math.sin(latitudeRad);
  const cosLat = Math.cos(latitudeRad);
  const N = a / Math.sqrt(1 - e2 * sinLat * sinLat);
  const M = a * (1 - e2) / Math.pow(1 - e2 * sinLat * sinLat, 1.5);
  
  const vn = dLat * M;
  const ve = dLon * N * cosLat;
  const vd = -dAlt;
  
  result.x = vn;
  result.y = ve;
  result.z = vd;
  return result;
}