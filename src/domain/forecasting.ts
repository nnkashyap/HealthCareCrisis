import {
  CRITICAL_DOS_FLOOR_DAYS,
  DEFAULT_DEMAND_STD_RATIO,
  FORECAST_PROJECTION_DAYS,
  MAX_FINITE_DOS_DAYS,
  MAX_TREND_MULTIPLIER,
  MIN_TREND_MULTIPLIER,
  MS_PER_DAY,
  SURPLUS_DOS_THRESHOLD_DAYS,
  TREND_DEVIATION_THRESHOLD,
  WARNING_LEAD_BUFFER_DAYS,
  WEIGHT_BASELINE_30_DAYS,
  WEIGHT_MEDIUM_14_DAYS,
  WEIGHT_RECENT_7_DAYS,
} from './constants.ts';
import type {
  DailyConsumptionRecord,
  DepletionPoint,
  Facility,
  InventoryBatch,
  Medicine,
  RiskLevel,
  StockoutForecast,
} from './types.ts';

/**
 * Parses an ISO-8601 date string (YYYY-MM-DD) into UTC midnight milliseconds.
 */
export function parseIsoDateUtc(isoDate: string): number {
  const parts = isoDate.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = (parts[1] ?? 1) - 1;
  const day = parts[2] ?? 1;
  return Date.UTC(year, month, day);
}

/**
 * Adds a number of whole days to an ISO-8601 date string and returns YYYY-MM-DD.
 */
export function addDaysIso(isoDate: string, days: number): string {
  const utc = parseIsoDateUtc(isoDate) + Math.round(days) * MS_PER_DAY;
  return new Date(utc).toISOString().slice(0, 10);
}

/**
 * Computes signed whole days between referenceDate and targetDate.
 */
export function diffDaysIso(referenceDate: string, targetDate: string): number {
  const refMs = parseIsoDateUtc(referenceDate);
  const targetMs = parseIsoDateUtc(targetDate);
  return Math.round((targetMs - refMs) / MS_PER_DAY);
}

function mean(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i] ?? 0;
  }
  return sum / values.length;
}

function stdDev(values: readonly number[], avg: number): number {
  if (values.length < 2) return avg * DEFAULT_DEMAND_STD_RATIO;
  let varianceSum = 0;
  for (let i = 0; i < values.length; i += 1) {
    const diff = (values[i] ?? 0) - avg;
    varianceSum += diff * diff;
  }
  const computed = Math.sqrt(varianceSum / values.length);
  return computed > 0.001 ? computed : avg * DEFAULT_DEMAND_STD_RATIO;
}

/**
 * Computes Weighted Daily Consumption Rate (D_w) and Demand Trend Multiplier (T).
 *
 * Formula:
 *   D_w = 0.5 * avg(last 7d) + 0.3 * avg(last 14d) + 0.2 * avg(last 30d)
 *   T   = avg7 / avg30 when |avg7 - avg30| / avg30 > 0.15, else 1.0
 *
 * Complexity: O(L) where L is the length of dailyUnits (typically 30).
 */
export function computeBurnMetrics(
  dailyUnits: readonly number[],
  demandMultiplierOverride = 1
): {
  avg7Day: number;
  avg14Day: number;
  avg30Day: number;
  weightedDailyBurn: number;
  trendMultiplier: number;
  trendDeltaPct: number;
  effectiveDailyBurn: number;
  dailyDemandStdDev: number;
} {
  const sanitized = dailyUnits.map((u) => Math.max(0, Number.isFinite(u) ? u : 0));
  const scaled = sanitized.map((u) => u * demandMultiplierOverride);

  const last7 = scaled.slice(-7);
  const last14 = scaled.slice(-14);
  const last30 = scaled.slice(-30);

  const avg7Day = mean(last7);
  const avg14Day = mean(last14);
  const avg30Day = mean(last30);

  const weightedDailyBurn =
    WEIGHT_RECENT_7_DAYS * avg7Day +
    WEIGHT_MEDIUM_14_DAYS * avg14Day +
    WEIGHT_BASELINE_30_DAYS * avg30Day;

  let trendDeltaPct = 0;
  let trendMultiplier = 1.0;

  if (avg30Day > 0) {
    const ratioDiff = (avg7Day - avg30Day) / avg30Day;
    trendDeltaPct = Math.round(ratioDiff * 1000) / 10;
    if (Math.abs(ratioDiff) > TREND_DEVIATION_THRESHOLD) {
      const rawTrend = avg7Day / avg30Day;
      trendMultiplier = Math.min(
        MAX_TREND_MULTIPLIER,
        Math.max(MIN_TREND_MULTIPLIER, Math.round(rawTrend * 100) / 100)
      );
    }
  }

  const effectiveDailyBurn = weightedDailyBurn * trendMultiplier;
  const dailyDemandStdDev = stdDev(last30, avg30Day);

  return {
    avg7Day: round2(avg7Day),
    avg14Day: round2(avg14Day),
    avg30Day: round2(avg30Day),
    weightedDailyBurn: round2(weightedDailyBurn),
    trendMultiplier,
    trendDeltaPct,
    effectiveDailyBurn: round3(effectiveDailyBurn),
    dailyDemandStdDev: round2(dailyDemandStdDev),
  };
}

/**
 * Classifies Days of Stock Remaining into operational risk tiers.
 *
 * - CRITICAL: DoS <= max(leadTime, 5)
 * - WARNING:  leadTime < DoS <= leadTime + 7
 * - SURPLUS:  DoS > 30 (or has excess units projected to expire unused)
 * - HEALTHY:  otherwise
 */
export function classifyRiskLevel(
  daysOfStock: number,
  supplierLeadTimeDays: number,
  hasExpiryRisk: boolean
): RiskLevel {
  const criticalCutoff = Math.max(supplierLeadTimeDays, CRITICAL_DOS_FLOOR_DAYS);
  if (daysOfStock <= criticalCutoff) {
    return 'CRITICAL';
  }
  if (daysOfStock <= supplierLeadTimeDays + WARNING_LEAD_BUFFER_DAYS) {
    return 'WARNING';
  }
  if (daysOfStock > SURPLUS_DOS_THRESHOLD_DAYS || hasExpiryRisk) {
    return 'SURPLUS';
  }
  return 'HEALTHY';
}

/**
 * Computes predictive stockout forecast for a single facility and medicine pair.
 * Filters out expired and quarantined batches before computing usable inventory.
 *
 * Complexity: O(B + L) where B is batches for this pair and L is consumption logs.
 */
export function computeStockoutForecast(params: {
  facility: Facility;
  medicine: Medicine;
  batches: readonly InventoryBatch[];
  consumptionRecord: DailyConsumptionRecord | undefined;
  referenceDate: string;
  demandMultiplier?: number;
  leadTimeDeltaDays?: number;
  atRiskExpiryUnits?: number;
}): StockoutForecast {
  const {
    facility,
    medicine,
    batches,
    consumptionRecord,
    referenceDate,
    demandMultiplier = 1,
    leadTimeDeltaDays = 0,
    atRiskExpiryUnits = 0,
  } = params;

  let usableStock = 0;
  let expiredStock = 0;

  for (let i = 0; i < batches.length; i += 1) {
    const batch = batches[i];
    if (!batch || batch.quantity <= 0) continue;
    const daysLeft = diffDaysIso(referenceDate, batch.expiryDate);
    if (daysLeft <= 0 || batch.quarantined) {
      expiredStock += batch.quantity;
    } else {
      usableStock += batch.quantity;
    }
  }

  const dailyUnits = consumptionRecord?.dailyUnits ?? [];
  const burn = computeBurnMetrics(dailyUnits, demandMultiplier);

  const effectiveLeadTime = medicine.supplierLeadTimeDays + Math.max(0, leadTimeDeltaDays);
  const daysOfStock =
    burn.effectiveDailyBurn <= 0
      ? usableStock > 0
        ? MAX_FINITE_DOS_DAYS
        : 0
      : round1(usableStock / burn.effectiveDailyBurn);

  const projectedStockoutDate =
    burn.effectiveDailyBurn <= 0
      ? null
      : usableStock <= 0
        ? referenceDate
        : addDaysIso(referenceDate, Math.floor(daysOfStock));

  const safetyStockUnits = Math.ceil(burn.effectiveDailyBurn * facility.safetyStockDays);
  const hasExpiryRisk = atRiskExpiryUnits > 0;
  const riskLevel = classifyRiskLevel(daysOfStock, effectiveLeadTime, hasExpiryRisk);

  const historical30d = dailyUnits.slice(-30).map((units, idx, arr) => ({
    day: addDaysIso(referenceDate, -(arr.length - 1 - idx)),
    units: round2(units * demandMultiplier),
  }));

  const depletionCurve: DepletionPoint[] = [];
  for (let d = 0; d <= FORECAST_PROJECTION_DAYS; d += 1) {
    const remaining = Math.max(0, round1(usableStock - burn.effectiveDailyBurn * d));
    depletionCurve.push({
      dayOffset: d,
      date: addDaysIso(referenceDate, d),
      projectedStock: remaining,
      safetyStockLevel: safetyStockUnits,
    });
  }

  return {
    facilityId: facility.id,
    facilityName: facility.name,
    medicineId: medicine.id,
    medicineName: medicine.name,
    usableStock,
    expiredStock,
    avg7Day: burn.avg7Day,
    avg14Day: burn.avg14Day,
    avg30Day: burn.avg30Day,
    weightedDailyBurn: burn.weightedDailyBurn,
    trendMultiplier: burn.trendMultiplier,
    trendDeltaPct: burn.trendDeltaPct,
    effectiveDailyBurn: burn.effectiveDailyBurn,
    dailyDemandStdDev: burn.dailyDemandStdDev,
    daysOfStock,
    projectedStockoutDate,
    riskLevel,
    supplierLeadTimeDays: effectiveLeadTime,
    safetyStockUnits,
    hasExpiryRisk,
    atRiskExpiryUnits: round1(atRiskExpiryUnits),
    historical30d,
    depletionCurve,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
