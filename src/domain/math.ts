/**
 * Shared pure numerical, key-indexing, and hashing utilities for MedBridge AI domain engines.
 * Eliminates duplicate rounding and composite key helpers across supply-chain modules.
 */

/**
 * Rounds a number to 1 decimal place.
 * @param value - Numeric input.
 * @returns Value rounded to tenths.
 * @complexity O(1)
 */
export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Rounds a number to 2 decimal places (used for currency and daily rates).
 * @param value - Numeric input.
 * @returns Value rounded to hundredths.
 * @complexity O(1)
 */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Rounds a number to 3 decimal places (used for effective burn precision).
 * @param value - Numeric input.
 * @returns Value rounded to thousandths.
 * @complexity O(1)
 */
export function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * Clamps a numeric value within an inclusive [min, max] interval.
 * @param value - Input value.
 * @param min - Lower bound.
 * @param max - Upper bound.
 * @returns Clamped value.
 * @complexity O(1)
 */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Constructs a deterministic Map lookup key for a facility-medicine inventory line.
 * @param facilityId - Facility identifier.
 * @param medicineId - Medicine identifier.
 * @returns Composite lookup key.
 * @complexity O(1)
 */
export function makePairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

/**
 * Constructs a deterministic Map lookup key for a directed inter-facility transport route.
 * @param fromFacilityId - Donor facility ID.
 * @param toFacilityId - Recipient facility ID.
 * @returns Directed route lookup key.
 * @complexity O(1)
 */
export function makeRouteKey(fromFacilityId: string, toFacilityId: string): string {
  return `${fromFacilityId}->${toFacilityId}`;
}

/**
 * Computes a fast, deterministic 32-bit FNV-1a hex hash for snapshot state caching.
 * @param input - Serialized state payload.
 * @returns Hexadecimal hash digest.
 * @complexity O(N) where N is input string length.
 */
export function computeQuickHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
