import {
  SERVICE_LEVEL_Z_SCORE,
  TARGET_REPLENISHMENT_CYCLE_DAYS,
} from './constants.ts';
import type {
  Medicine,
  PendingPurchaseOrder,
  ProcurementRecommendation,
  StockoutForecast,
  TransferProposal,
} from './types.ts';

function makePairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

/**
 * Generates intelligent procurement plans that incorporate demand volatility,
 * supplier lead times, expiring stock deductions, and planned/approved internal transfers.
 *
 * Formulas:
 *   SafetyStock = Z * sigma_d * sqrt(LeadTime)  (Z = 1.65 for 95% essential medicine service level)
 *   ROP = (D_w * LeadTime) + SafetyStock
 *   I_effective = I_usable + I_incomingTransfers + I_pendingPOs - I_outgoingTransfers - I_expiringBeforeUse
 *
 * Complexity: O(F * M + T + P) using Map aggregations.
 */
export function computeProcurementPlan(params: {
  forecasts: readonly StockoutForecast[];
  medicines: readonly Medicine[];
  plannedTransfers: readonly TransferProposal[];
  pendingPos: readonly PendingPurchaseOrder[];
}): ProcurementRecommendation[] {
  const { forecasts, medicines, plannedTransfers, pendingPos } = params;

  const medicineMap = new Map<string, Medicine>();
  for (const m of medicines) medicineMap.set(m.id, m);

  const incomingMap = new Map<string, number>();
  const outgoingMap = new Map<string, number>();

  for (const t of plannedTransfers) {
    if (t.status === 'REJECTED') continue;
    // Approved transfers have already updated batch quantities, so only PROPOSED transfers
    // represent pending in-flight stock adjustments for net-effective forecasting.
    if (t.status !== 'PROPOSED') continue;

    const inKey = makePairKey(t.toFacilityId, t.medicineId);
    incomingMap.set(inKey, (incomingMap.get(inKey) ?? 0) + t.quantity);

    const outKey = makePairKey(t.fromFacilityId, t.medicineId);
    outgoingMap.set(outKey, (outgoingMap.get(outKey) ?? 0) + t.quantity);
  }

  const pendingPoMap = new Map<string, number>();
  for (const po of pendingPos) {
    const key = makePairKey(po.facilityId, po.medicineId);
    pendingPoMap.set(key, (pendingPoMap.get(key) ?? 0) + po.quantity);
  }

  const recommendations: ProcurementRecommendation[] = [];

  for (const fc of forecasts) {
    const medicine = medicineMap.get(fc.medicineId);
    if (!medicine) continue;

    const key = makePairKey(fc.facilityId, fc.medicineId);
    const incomingTransferUnits = incomingMap.get(key) ?? 0;
    const outgoingTransferUnits = outgoingMap.get(key) ?? 0;
    const pendingPoUnits = pendingPoMap.get(key) ?? 0;

    // Outgoing transfers first consume expiring units, reducing net waste deduction
    const expiringBeforeUseUnits = Math.max(
      0,
      round1(fc.atRiskExpiryUnits - outgoingTransferUnits)
    );

    const leadTime = fc.supplierLeadTimeDays;
    const statisticalSafetyStock = Math.ceil(
      SERVICE_LEVEL_Z_SCORE * fc.dailyDemandStdDev * Math.sqrt(Math.max(1, leadTime))
    );
    const safetyStockUnits = Math.max(
      statisticalSafetyStock,
      Math.ceil(fc.effectiveDailyBurn * 3)
    );

    const reorderPoint = Math.ceil(fc.effectiveDailyBurn * leadTime + safetyStockUnits);
    const targetCycleStock = Math.ceil(
      fc.effectiveDailyBurn * TARGET_REPLENISHMENT_CYCLE_DAYS + safetyStockUnits
    );

    const netEffectiveStock = round1(
      fc.usableStock +
        incomingTransferUnits +
        pendingPoUnits -
        outgoingTransferUnits -
        expiringBeforeUseUnits
    );

    const effectiveStockWithoutRedistribution = round1(
      fc.usableStock + pendingPoUnits - fc.atRiskExpiryUnits
    );

    const needsReorder = netEffectiveStock <= reorderPoint && fc.effectiveDailyBurn > 0;
    const needsReorderWithoutRedistribution =
      effectiveStockWithoutRedistribution <= reorderPoint && fc.effectiveDailyBurn > 0;

    const recommendedOrderQty = needsReorder
      ? Math.max(0, Math.ceil(targetCycleStock - netEffectiveStock))
      : 0;

    const orderQtyWithoutRedistribution = needsReorderWithoutRedistribution
      ? Math.max(0, Math.ceil(targetCycleStock - effectiveStockWithoutRedistribution))
      : 0;

    const estimatedOrderCostUsd = round2(recommendedOrderQty * medicine.unitCostUsd);
    const costWithoutRedistributionUsd = round2(
      orderQtyWithoutRedistribution * medicine.unitCostUsd
    );
    const savingsFromRedistributionUsd = round2(
      Math.max(0, costWithoutRedistributionUsd - estimatedOrderCostUsd)
    );

    let urgency: 'IMMEDIATE' | 'SCHEDULED' | 'NONE' = 'NONE';
    if (needsReorder) {
      urgency = netEffectiveStock <= fc.effectiveDailyBurn * leadTime ? 'IMMEDIATE' : 'SCHEDULED';
    }

    recommendations.push({
      facilityId: fc.facilityId,
      facilityName: fc.facilityName,
      medicineId: fc.medicineId,
      medicineName: fc.medicineName,
      usableStock: fc.usableStock,
      incomingTransferUnits,
      outgoingTransferUnits,
      pendingPoUnits,
      expiringBeforeUseUnits,
      netEffectiveStock,
      safetyStockUnits,
      reorderPoint,
      supplierLeadTimeDays: leadTime,
      recommendedOrderQty,
      orderQtyWithoutRedistribution,
      unitCostUsd: medicine.unitCostUsd,
      estimatedOrderCostUsd,
      costWithoutRedistributionUsd,
      savingsFromRedistributionUsd,
      needsReorder,
      urgency,
    });
  }

  recommendations.sort((a, b) => {
    const rank = { IMMEDIATE: 0, SCHEDULED: 1, NONE: 2 };
    if (rank[a.urgency] !== rank[b.urgency]) return rank[a.urgency] - rank[b.urgency];
    return b.savingsFromRedistributionUsd - a.savingsFromRedistributionUsd;
  });

  return recommendations;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
