import {
  DEFAULT_MIN_SAFE_DISPENSING_DAYS,
  FEFO_PRIORITY_MAX_DAYS,
  FEFO_PRIORITY_MIN_DAYS,
} from './constants.ts';
import { diffDaysIso } from './forecasting.ts';
import type {
  BatchExpiryAssessment,
  ExpiryAction,
  Facility,
  InventoryBatch,
  Medicine,
} from './types.ts';

/**
 * Simulates First-Expired, First-Out (FEFO) consumption across active batches
 * of a single medicine at a single facility.
 *
 * Formula per batch b sorted by expiryDate ASC:
 *   ProjectedConsumed_b = min(q_b, max(0, (E_b - DaysConsumedByPriorBatches) * D_w))
 *   AtRiskExpiryUnits_b = q_b - ProjectedConsumed_b
 *
 * Complexity: O(B log B) where B is the number of batches for the facility-medicine pair.
 */
export function simulateFefoExpiry(params: {
  facility: Facility;
  medicine: Medicine;
  batches: readonly InventoryBatch[];
  effectiveDailyBurn: number;
  referenceDate: string;
  nearbyShortageFacilityName?: string | null;
}): BatchExpiryAssessment[] {
  const {
    facility,
    medicine,
    batches,
    effectiveDailyBurn,
    referenceDate,
    nearbyShortageFacilityName = null,
  } = params;

  const minSafeDays = medicine.minSafeDispensingDays || DEFAULT_MIN_SAFE_DISPENSING_DAYS;

  const activeBatches = batches
    .filter((b) => b.quantity > 0)
    .slice()
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

  const assessments: BatchExpiryAssessment[] = [];
  let daysConsumedByPriorBatches = 0;

  for (let i = 0; i < activeBatches.length; i += 1) {
    const batch = activeBatches[i];
    if (!batch) continue;

    const daysUntilExpiry = diffDaysIso(referenceDate, batch.expiryDate);

    // Expired or quarantined batches cannot be dispensed
    if (daysUntilExpiry <= 0 || batch.quarantined) {
      assessments.push({
        batchId: batch.batchId,
        facilityId: facility.id,
        facilityName: facility.name,
        medicineId: medicine.id,
        medicineName: medicine.name,
        unitCostUsd: medicine.unitCostUsd,
        quantity: batch.quantity,
        expiryDate: batch.expiryDate,
        daysUntilExpiry,
        projectedConsumedUnits: 0,
        atRiskExpiryUnits: batch.quantity,
        atRiskValueUsd: round2(batch.quantity * medicine.unitCostUsd),
        recommendedAction: 'QUARANTINE_RETURN',
        actionReason:
          daysUntilExpiry <= 0
            ? 'Batch is already expired and excluded from usable inventory.'
            : 'Batch is quarantined and awaiting pharmacy disposition.',
        candidateRecipientFacilityName: null,
      });
      continue;
    }

    // Within minimum safe dispensing window (< 7 days)
    if (daysUntilExpiry < minSafeDays) {
      assessments.push({
        batchId: batch.batchId,
        facilityId: facility.id,
        facilityName: facility.name,
        medicineId: medicine.id,
        medicineName: medicine.name,
        unitCostUsd: medicine.unitCostUsd,
        quantity: batch.quantity,
        expiryDate: batch.expiryDate,
        daysUntilExpiry,
        projectedConsumedUnits: 0,
        atRiskExpiryUnits: batch.quantity,
        atRiskValueUsd: round2(batch.quantity * medicine.unitCostUsd),
        recommendedAction: 'QUARANTINE_RETURN',
        actionReason: `Remaining shelf life (${daysUntilExpiry}d) is below minimum safe dispensing window (${minSafeDays}d). Flag for supplier return or quarantine.`,
        candidateRecipientFacilityName: null,
      });
      continue;
    }

    const availableWindowDays = Math.max(0, daysUntilExpiry - daysConsumedByPriorBatches);
    const maxConsumable = availableWindowDays * Math.max(0, effectiveDailyBurn);
    const projectedConsumedUnits = round1(Math.min(batch.quantity, maxConsumable));
    const atRiskExpiryUnits = round1(Math.max(0, batch.quantity - projectedConsumedUnits));

    if (effectiveDailyBurn > 0) {
      daysConsumedByPriorBatches += projectedConsumedUnits / effectiveDailyBurn;
    }

    const { action, reason } = determineExpiryAction({
      atRiskExpiryUnits,
      daysUntilExpiry,
      nearbyShortageFacilityName,
      effectiveDailyBurn,
    });

    assessments.push({
      batchId: batch.batchId,
      facilityId: facility.id,
      facilityName: facility.name,
      medicineId: medicine.id,
      medicineName: medicine.name,
      unitCostUsd: medicine.unitCostUsd,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate,
      daysUntilExpiry,
      projectedConsumedUnits,
      atRiskExpiryUnits,
      atRiskValueUsd: round2(atRiskExpiryUnits * medicine.unitCostUsd),
      recommendedAction: action,
      actionReason: reason,
      candidateRecipientFacilityName:
        action === 'REDISTRIBUTE_IMMEDIATELY' ? nearbyShortageFacilityName : null,
    });
  }

  return assessments;
}

function determineExpiryAction(params: {
  atRiskExpiryUnits: number;
  daysUntilExpiry: number;
  nearbyShortageFacilityName: string | null;
  effectiveDailyBurn: number;
}): { action: ExpiryAction; reason: string } {
  const { atRiskExpiryUnits, daysUntilExpiry, nearbyShortageFacilityName, effectiveDailyBurn } =
    params;

  if (atRiskExpiryUnits > 0 && nearbyShortageFacilityName) {
    return {
      action: 'REDISTRIBUTE_IMMEDIATELY',
      reason: `${atRiskExpiryUnits} units will expire unused at ${round2(effectiveDailyBurn)}/day burn rate; ${nearbyShortageFacilityName} has active demand to absorb stock before expiry.`,
    };
  }

  if (atRiskExpiryUnits > 0) {
    return {
      action: 'PRIORITIZE_FEFO',
      reason: `${atRiskExpiryUnits} units exceed local consumption before expiry in ${daysUntilExpiry}d. Move to front of dispensing queue and notify district supply hub.`,
    };
  }

  if (daysUntilExpiry >= FEFO_PRIORITY_MIN_DAYS && daysUntilExpiry <= FEFO_PRIORITY_MAX_DAYS) {
    return {
      action: 'PRIORITIZE_FEFO',
      reason: `Batch expires in ${daysUntilExpiry}d; local demand can absorb it if prioritized via FEFO dispensing.`,
    };
  }

  if (daysUntilExpiry < FEFO_PRIORITY_MIN_DAYS) {
    return {
      action: 'PRIORITIZE_FEFO',
      reason: `Batch expires in ${daysUntilExpiry}d; ensure strict FEFO dispensing ahead of longer-dated stock.`,
    };
  }

  return {
    action: 'MONITOR',
    reason: `Healthy shelf life (${daysUntilExpiry}d remaining); fully consumable before expiry.`,
  };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
