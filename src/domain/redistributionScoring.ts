import {
  SCORE_WEIGHT_DONOR_BUFFER,
  SCORE_WEIGHT_PROXIMITY,
  SCORE_WEIGHT_URGENCY,
  SCORE_WEIGHT_WASTE_SAVED,
} from './constants.ts';
import { clamp } from './math.ts';
import type { StockoutForecast } from './types.ts';

export interface MatchScoreInput {
  recipientDos: number;
  leadTime: number;
  expiryUnitsSaved: number;
  transferQty: number;
  transitDays: number;
  distanceKm: number;
  donorDosAfter: number;
  donorSafetyDays: number;
}

export interface MatchScoreBreakdown {
  total: number;
  urgency: number;
  wasteSaved: number;
  proximity: number;
  donorBuffer: number;
}

/**
 * Computes the weighted multi-factor redistribution Match Score (0–100).
 *
 * Formula:
 *   Score = 0.40 * Urgency + 0.30 * WasteSaved + 0.20 * Proximity + 0.10 * DonorBuffer
 *
 * @param params - Quantitative donor, recipient, expiry, and transit inputs.
 * @returns Composite total score and per-factor breakdown.
 * @complexity O(1)
 */
export function computeMatchScore(params: MatchScoreInput): MatchScoreBreakdown {
  const {
    recipientDos,
    leadTime,
    expiryUnitsSaved,
    transferQty,
    transitDays,
    distanceKm,
    donorDosAfter,
    donorSafetyDays,
  } = params;

  const urgency = Math.round(clamp(100 - (recipientDos / Math.max(1, leadTime + 7)) * 75, 25, 100));
  const wasteSaved =
    expiryUnitsSaved > 0
      ? Math.round(clamp(55 + (expiryUnitsSaved / Math.max(1, transferQty)) * 45, 55, 100))
      : 35;
  const proximity = Math.round(clamp(100 - transitDays * 14 - distanceKm * 0.2, 20, 100));
  const donorBuffer = Math.round(
    clamp(((donorDosAfter - donorSafetyDays) / 25) * 60 + 40, 40, 100)
  );

  const total = Math.round(
    SCORE_WEIGHT_URGENCY * urgency +
      SCORE_WEIGHT_WASTE_SAVED * wasteSaved +
      SCORE_WEIGHT_PROXIMITY * proximity +
      SCORE_WEIGHT_DONOR_BUFFER * donorBuffer
  );

  return { total, urgency, wasteSaved, proximity, donorBuffer };
}

export interface TransferExplanationInput {
  donorName: string;
  recipientName: string;
  medicineName: string;
  batchId: string;
  batchDaysUntilExpiry: number;
  transferQty: number;
  transitDays: number;
  recipientForecast: StockoutForecast;
  recipientDosAfter: number;
  donorForecast: StockoutForecast;
  donorStockAfter: number;
  expiryUnitsSaved: number;
  requiresColdChain: boolean;
  urgentExpress: boolean;
}

/**
 * Constructs a deterministic, human-readable causal explanation for a transfer proposal.
 *
 * @param params - Verified inventory, batch expiry, and route facts.
 * @returns Plain-language causal telemetry explanation grounded strictly in computed values.
 * @complexity O(1)
 */
export function buildTransferExplanation(params: TransferExplanationInput): string {
  const {
    donorName,
    recipientName,
    medicineName,
    batchId,
    batchDaysUntilExpiry,
    transferQty,
    transitDays,
    recipientForecast,
    recipientDosAfter,
    donorForecast,
    donorStockAfter,
    expiryUnitsSaved,
    requiresColdChain,
    urgentExpress,
  } = params;

  const trendNote =
    recipientForecast.trendDeltaPct > 15
      ? ` (demand up +${recipientForecast.trendDeltaPct}% over last 7d)`
      : '';
  const expiryNote =
    expiryUnitsSaved > 0
      ? ` Salvages ${expiryUnitsSaved} at-risk units from Batch ${batchId} (expires in ${batchDaysUntilExpiry}d) that would expire unused at ${donorName}'s ${donorForecast.effectiveDailyBurn}/day burn rate.`
      : ` Drawn via FEFO from Batch ${batchId} (expires in ${batchDaysUntilExpiry}d).`;
  const coldNote = requiresColdChain ? ' Verified cold-chain transit corridor.' : '';
  const expressNote = urgentExpress
    ? ' Flagged as Urgent Express because transit meets or exceeds remaining stockout window.'
    : ` ${transitDays}-day transit arrives well ahead of projected stockout.`;

  return `${recipientName} holds ${recipientForecast.usableStock} units of ${medicineName} (${recipientForecast.daysOfStock}d DoS at ${recipientForecast.effectiveDailyBurn}/day${trendNote}). Transferring ${transferQty} units from ${donorName} raises coverage to ${recipientDosAfter} days while ${donorName} retains ${donorStockAfter} units safely above its buffer.${expiryNote}${coldNote}${expressNote}`;
}
