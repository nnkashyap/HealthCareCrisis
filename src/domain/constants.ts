/**
 * Named algorithmic constants for MedBridge AI supply-chain intelligence engines.
 * Centralizes all thresholds, weighting coefficients, and planning horizons.
 */

export const DEFAULT_REFERENCE_DATE = '2026-12-07';

/** Weighted Moving Average weights (must sum to 1.0) */
export const WEIGHT_RECENT_7_DAYS = 0.5;
export const WEIGHT_MEDIUM_14_DAYS = 0.3;
export const WEIGHT_BASELINE_30_DAYS = 0.2;

/** Demand trend deviation threshold (15%) that triggers trend multiplier */
export const TREND_DEVIATION_THRESHOLD = 0.15;
export const MAX_TREND_MULTIPLIER = 2.0;
export const MIN_TREND_MULTIPLIER = 0.6;

/** Risk classification thresholds */
export const CRITICAL_DOS_FLOOR_DAYS = 5;
export const WARNING_LEAD_BUFFER_DAYS = 7;
export const SURPLUS_DOS_THRESHOLD_DAYS = 30;
export const MAX_FINITE_DOS_DAYS = 999;

/** FEFO expiry engine thresholds */
export const FEFO_PRIORITY_MIN_DAYS = 30;
export const FEFO_PRIORITY_MAX_DAYS = 60;
export const DEFAULT_MIN_SAFE_DISPENSING_DAYS = 7;

/** Redistribution matching constraints and scoring weights */
export const DEFAULT_SAFETY_STOCK_DAYS = 14;
export const TARGET_RECIPIENT_COVERAGE_DAYS = 20;
export const MIN_TRANSFER_UNITS = 1;
export const SCORE_WEIGHT_URGENCY = 0.4;
export const SCORE_WEIGHT_WASTE_SAVED = 0.3;
export const SCORE_WEIGHT_PROXIMITY = 0.2;
export const SCORE_WEIGHT_DONOR_BUFFER = 0.1;

/** Procurement planning parameters */
export const SERVICE_LEVEL_Z_SCORE = 1.65; // 95% service level for essential medicines
export const TARGET_REPLENISHMENT_CYCLE_DAYS = 30;
export const DEFAULT_DEMAND_STD_RATIO = 0.22;

/** Forecast projection horizon */
export const FORECAST_PROJECTION_DAYS = 14;
export const MS_PER_DAY = 86_400_000;

/** Security and API limits */
export const MAX_ASSISTANT_QUERY_LENGTH = 500;
export const MAX_DECISION_REASON_LENGTH = 300;
export const MAX_SIMULATION_MULTIPLIER = 4.0;
export const MIN_SIMULATION_MULTIPLIER = 0.25;
export const MAX_LEAD_TIME_DELTA_DAYS = 30;
