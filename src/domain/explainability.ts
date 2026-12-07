import type {
  BatchExpiryAssessment,
  PriorityActionItem,
  ProcurementRecommendation,
  StockoutForecast,
  TransferProposal,
} from './types.ts';

/**
 * Generates a ranked Action Priority Queue with deterministic causal telemetry
 * so operators can inspect exact mathematical reasoning for every decision.
 */
export function buildPriorityActionQueue(params: {
  forecasts: readonly StockoutForecast[];
  expiryWatchlist: readonly BatchExpiryAssessment[];
  transferProposals: readonly TransferProposal[];
  procurementPlan: readonly ProcurementRecommendation[];
}): PriorityActionItem[] {
  const { forecasts, expiryWatchlist, transferProposals, procurementPlan } = params;
  const items: PriorityActionItem[] = [];

  // 1. Top redistribution transfers mitigating critical stockouts & expiry waste
  for (const prop of transferProposals.slice(0, 4)) {
    items.push({
      id: `action-transfer-${prop.id}`,
      rank: 0,
      type: 'TRANSFER',
      severity: prop.recipientDosBefore <= 5 ? 'CRITICAL' : 'WARNING',
      title: `Transfer ${prop.quantity}u ${prop.medicineName}: ${prop.fromFacilityName} -> ${prop.toFacilityName}`,
      summary: `Match Score ${prop.matchScore}/100 · Raises recipient DoS from ${prop.recipientDosBefore}d to ${prop.recipientDosAfter}d${prop.expiryUnitsSaved > 0 ? ` · Saves ${prop.expiryUnitsSaved}u from expiry` : ''}.`,
      facilityId: prop.toFacilityId,
      medicineId: prop.medicineId,
      relatedTransferId: prop.id,
      causalTelemetry: {
        headline: `Constraint-Verified Redistribution (Match Score ${prop.matchScore}/100)`,
        factors: [
          prop.explanation,
          `Constraint Check: Donor Safety Stock (${prop.donorDosAfter}d after), Consumed Before Expiry (Batch ${prop.batchId} exp ${prop.batchDaysUntilExpiry}d), Cold-Chain (${prop.requiresColdChain ? 'Verified' : 'Ambient'}), Transit (${prop.estimatedTransitDays}d).`,
          `Financial Impact: Avoids $${prop.estimatedCostSavedUsd.toLocaleString()} in emergency procurement${prop.expiryUnitsSaved > 0 ? ` and prevents ${prop.expiryUnitsSaved} units from expiring unused` : ''}.`,
        ],
        citations: prop.citations,
        expectedImpact: `${prop.toFacilityName} coverage increases from ${prop.recipientDosBefore}d to ${prop.recipientDosAfter}d; ${prop.expiryUnitsSaved} expiring units salvaged.`,
      },
    });
  }

  // 2. Uncovered critical stockouts (no active transfer proposal covering them)
  const coveredRecipientKeys = new Set(
    transferProposals.map((t) => `${t.toFacilityId}::${t.medicineId}`)
  );
  for (const fc of forecasts) {
    if (fc.riskLevel !== 'CRITICAL') continue;
    if (coveredRecipientKeys.has(`${fc.facilityId}::${fc.medicineId}`)) continue;

    items.push({
      id: `action-stockout-${fc.facilityId}-${fc.medicineId}`,
      rank: 0,
      type: 'STOCKOUT',
      severity: 'CRITICAL',
      title: `Critical Stockout Risk: ${fc.medicineName} at ${fc.facilityName}`,
      summary: `${fc.usableStock} units left (${fc.daysOfStock}d DoS at ${fc.effectiveDailyBurn}/day) · No eligible donor corridor available.`,
      facilityId: fc.facilityId,
      medicineId: fc.medicineId,
      causalTelemetry: {
        headline: `Unmitigated Stockout Projection (${fc.daysOfStock}d DoS)`,
        factors: [
          `Usable inventory is ${fc.usableStock} units with a weighted burn rate of ${fc.weightedDailyBurn}/day and trend multiplier ${fc.trendMultiplier}x (${fc.trendDeltaPct >= 0 ? '+' : ''}${fc.trendDeltaPct}% 7d vs 30d).`,
          `Projected zero-stockout date is ${fc.projectedStockoutDate ?? 'Immediate'}, which is inside the ${fc.supplierLeadTimeDays}-day supplier replenishment lead time.`,
          `No neighboring facility met all 4 safety, shelf-life, and cold-chain constraints. Expedite supplier procurement immediately.`,
        ],
        citations: [
          `${fc.facilityName} / ${fc.medicineName} (${fc.usableStock}u usable)`,
          `Supplier Lead Time: ${fc.supplierLeadTimeDays}d`,
        ],
        expectedImpact: `Requires expedited purchase order to prevent clinical service disruption before ${fc.projectedStockoutDate ?? 'today'}.`,
      },
    });
  }

  // 3. Quarantine / urgent expiry batches
  for (const batch of expiryWatchlist) {
    if (batch.recommendedAction !== 'QUARANTINE_RETURN') continue;
    items.push({
      id: `action-expiry-${batch.batchId}`,
      rank: 0,
      type: 'EXPIRY',
      severity: 'WARNING',
      title: `Quarantine Batch ${batch.batchId} (${batch.medicineName}) at ${batch.facilityName}`,
      summary: `${batch.quantity} units expire in ${batch.daysUntilExpiry}d ($${batch.atRiskValueUsd.toLocaleString()} value) · Below safe dispensing window.`,
      facilityId: batch.facilityId,
      medicineId: batch.medicineId,
      causalTelemetry: {
        headline: `FEFO Safe Dispensing Window Alert — Batch ${batch.batchId}`,
        factors: [
          batch.actionReason,
          `Batch contains ${batch.quantity} units valued at $${batch.atRiskValueUsd.toLocaleString()} (expiry ${batch.expiryDate}).`,
        ],
        citations: [`${batch.facilityName} / Batch ${batch.batchId} (exp ${batch.expiryDate})`],
        expectedImpact:
          'Prevents unsafe dispensing of near-expired stock and initiates supplier credit return.',
      },
    });
  }

  // 4. Immediate procurement orders still needed after redistribution
  for (const proc of procurementPlan) {
    if (proc.urgency !== 'IMMEDIATE') continue;
    items.push({
      id: `action-proc-${proc.facilityId}-${proc.medicineId}`,
      rank: 0,
      type: 'PROCUREMENT',
      severity: 'WARNING',
      title: `Place Purchase Order: ${proc.recommendedOrderQty}u ${proc.medicineName} for ${proc.facilityName}`,
      summary: `Net effective stock (${proc.netEffectiveStock}u) is below ROP (${proc.reorderPoint}u) · Lead time ${proc.supplierLeadTimeDays}d.`,
      facilityId: proc.facilityId,
      medicineId: proc.medicineId,
      causalTelemetry: {
        headline: `Net-of-Transfer Reorder Point Trigger`,
        factors: [
          `Net Effective Stock is ${proc.netEffectiveStock} units (Usable ${proc.usableStock}u + Incoming ${proc.incomingTransferUnits}u + Pending PO ${proc.pendingPoUnits}u - Outgoing ${proc.outgoingTransferUnits}u - Expiring ${proc.expiringBeforeUseUnits}u).`,
          `Reorder Point is ${proc.reorderPoint} units (Lead-time demand + ${proc.safetyStockUnits}u 95%-service-level safety stock).`,
          proc.savingsFromRedistributionUsd > 0
            ? `Internal redistribution already saved $${proc.savingsFromRedistributionUsd.toLocaleString()} on this order.`
            : `Order covers a full 30-day replenishment cycle at $${proc.estimatedOrderCostUsd.toLocaleString()}.`,
        ],
        citations: [
          `${proc.facilityName} / ${proc.medicineName}`,
          `ROP ${proc.reorderPoint}u · Safety Stock ${proc.safetyStockUnits}u`,
        ],
        expectedImpact: `Restores 30-day inventory coverage before supplier lead time (${proc.supplierLeadTimeDays}d) elapses.`,
      },
    });
  }

  // Rank top 6 actions by severity then type
  const severityWeight = { CRITICAL: 0, WARNING: 1, INFO: 2 };
  const typeWeight = { TRANSFER: 0, STOCKOUT: 1, EXPIRY: 2, PROCUREMENT: 3 };

  items.sort((a, b) => {
    if (severityWeight[a.severity] !== severityWeight[b.severity]) {
      return severityWeight[a.severity] - severityWeight[b.severity];
    }
    return typeWeight[a.type] - typeWeight[b.type];
  });

  return items.slice(0, 6).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));
}
