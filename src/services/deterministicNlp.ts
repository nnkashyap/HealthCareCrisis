import type { IntelligenceSnapshot } from '../domain/types.ts';

/**
 * Serializes a compact, token-efficient telemetry snapshot for server-side LLM grounding.
 * @param snapshot - Computed supply intelligence snapshot.
 * @param activePage - Currently viewed dashboard route.
 * @returns Compact JSON string containing verified telemetry only.
 */
export function buildCompactTelemetryContext(
  snapshot: IntelligenceSnapshot,
  activePage: string
): string {
  const criticalForecasts = snapshot.forecasts
    .filter((f) => f.riskLevel === 'CRITICAL' || f.riskLevel === 'WARNING')
    .slice(0, 10)
    .map((f) => ({
      facility: f.facilityName,
      medicine: f.medicineName,
      usableStock: f.usableStock,
      dailyBurn: f.effectiveDailyBurn,
      trendPct: f.trendDeltaPct,
      dos: f.daysOfStock,
      stockoutDate: f.projectedStockoutDate,
      risk: f.riskLevel,
    }));

  const expiryAlerts = snapshot.expiryWatchlist
    .filter((e) => e.atRiskExpiryUnits > 0 || e.recommendedAction === 'QUARANTINE_RETURN')
    .slice(0, 8)
    .map((e) => ({
      batchId: e.batchId,
      facility: e.facilityName,
      medicine: e.medicineName,
      qty: e.quantity,
      daysLeft: e.daysUntilExpiry,
      atRiskUnits: e.atRiskExpiryUnits,
      action: e.recommendedAction,
    }));

  const proposals = snapshot.transferProposals.slice(0, 8).map((p) => ({
    id: p.id,
    from: p.fromFacilityName,
    to: p.toFacilityName,
    medicine: p.medicineName,
    batchId: p.batchId,
    qty: p.quantity,
    transitDays: p.estimatedTransitDays,
    matchScore: p.matchScore,
    dosBefore: p.recipientDosBefore,
    dosAfter: p.recipientDosAfter,
    expirySaved: p.expiryUnitsSaved,
    costSavedUsd: p.estimatedCostSavedUsd,
  }));

  const reorders = snapshot.procurementPlan
    .filter((p) => p.needsReorder)
    .slice(0, 8)
    .map((p) => ({
      facility: p.facilityName,
      medicine: p.medicineName,
      netEffective: p.netEffectiveStock,
      rop: p.reorderPoint,
      orderQty: p.recommendedOrderQty,
      savingsUsd: p.savingsFromRedistributionUsd,
    }));

  return JSON.stringify({
    activePage,
    simulation: snapshot.simulation.active ? snapshot.simulation : 'Baseline',
    kpis: snapshot.kpis,
    atRiskStockouts: criticalForecasts,
    expiryRisks: expiryAlerts,
    pendingTransfers: proposals,
    reorders,
  });
}

function resolveEntities(
  snapshot: IntelligenceSnapshot,
  queryLower: string,
  selectedFacilityId?: string | null,
  selectedMedicineId?: string | null
) {
  const matchedFacility =
    snapshot.facilities.find(
      (f) =>
        queryLower.includes(f.shortName.toLowerCase()) ||
        queryLower.includes(f.name.toLowerCase()) ||
        queryLower.includes(f.id.toLowerCase())
    ) ??
    (selectedFacilityId ? snapshot.facilities.find((f) => f.id === selectedFacilityId) : undefined);

  const matchedMedicine =
    snapshot.medicines.find(
      (m) =>
        queryLower.includes(m.name.toLowerCase()) ||
        queryLower.includes(m.name.split('(')[0]?.trim().toLowerCase() ?? '___') ||
        queryLower.includes(m.genericName.toLowerCase()) ||
        queryLower.includes(m.id.toLowerCase())
    ) ??
    (selectedMedicineId ? snapshot.medicines.find((m) => m.id === selectedMedicineId) : undefined);

  return { matchedFacility, matchedMedicine };
}

function answerSurgeQuery(
  snapshot: IntelligenceSnapshot,
  facilityId?: string,
  medicineId?: string
): { answer: string; citations: string[] } | null {
  const targetFc =
    (facilityId && medicineId
      ? snapshot.forecasts.find((f) => f.facilityId === facilityId && f.medicineId === medicineId)
      : facilityId
        ? snapshot.forecasts
            .filter((f) => f.facilityId === facilityId)
            .sort((a, b) => a.daysOfStock - b.daysOfStock)[0]
        : snapshot.forecasts.slice().sort((a, b) => a.daysOfStock - b.daysOfStock)[0]) ?? null;

  if (!targetFc) return null;

  const doubledBurn = Math.round(targetFc.effectiveDailyBurn * 2 * 100) / 100;
  const doubledDos =
    doubledBurn > 0 ? Math.round((targetFc.usableStock / doubledBurn) * 10) / 10 : 0;

  return {
    answer: `If demand doubles at ${targetFc.facilityName} for ${targetFc.medicineName}, daily burn rises from ${targetFc.effectiveDailyBurn}/day to ${doubledBurn}/day and Days of Stock drops from ${targetFc.daysOfStock}d to ${doubledDos}d. You can test the full network cascading effect interactively using the What-If Simulator drawer in the top bar.`,
    citations: [
      `Source: ${targetFc.facilityName} / ${targetFc.medicineName} (${targetFc.usableStock}u usable)`,
      `Baseline Burn: ${targetFc.effectiveDailyBurn}/day -> 2x Burn: ${doubledBurn}/day`,
    ],
  };
}

function answerFacilityMedicineQuery(
  snapshot: IntelligenceSnapshot,
  facilityId: string,
  medicineId: string
): { answer: string; citations: string[] } | null {
  const fc = snapshot.forecasts.find(
    (f) => f.facilityId === facilityId && f.medicineId === medicineId
  );
  if (!fc) return null;

  const incoming = snapshot.transferProposals.find(
    (t) => t.toFacilityId === fc.facilityId && t.medicineId === fc.medicineId
  );
  const outgoing = snapshot.transferProposals.find(
    (t) => t.fromFacilityId === fc.facilityId && t.medicineId === fc.medicineId
  );
  const batches = snapshot.expiryWatchlist.filter(
    (b) => b.facilityId === fc.facilityId && b.medicineId === fc.medicineId
  );

  const parts: string[] = [
    `${fc.facilityName} currently holds ${fc.usableStock} usable units of ${fc.medicineName} with an effective burn rate of ${fc.effectiveDailyBurn}/day (${fc.trendDeltaPct !== 0 ? `${fc.trendDeltaPct > 0 ? '+' : ''}${fc.trendDeltaPct}% 7d trend, ` : ''}${fc.daysOfStock} days of stock — ${fc.riskLevel}).`,
  ];

  if (fc.projectedStockoutDate && (fc.riskLevel === 'CRITICAL' || fc.riskLevel === 'WARNING')) {
    parts.push(
      `Projected zero-stockout date is ${fc.projectedStockoutDate}, compared to a ${fc.supplierLeadTimeDays}-day supplier lead time.`
    );
  }

  if (incoming) {
    parts.push(
      `Recommended mitigation: approve Transfer Proposal (${incoming.quantity}u from ${incoming.fromFacilityName} Batch ${incoming.batchId}, ${incoming.estimatedTransitDays}d transit, Match Score ${incoming.matchScore}/100), raising DoS from ${incoming.recipientDosBefore}d to ${incoming.recipientDosAfter}d and saving ${incoming.expiryUnitsSaved}u from expiry.`
    );
  } else if (outgoing) {
    parts.push(
      `Surplus disposition: ${fc.facilityName} is proposed to donate ${outgoing.quantity}u from Batch ${outgoing.batchId} to ${outgoing.toFacilityName} while retaining ${outgoing.donorDosAfter}d DoS safely above its buffer.`
    );
  }

  const citations = [
    `Source: ${fc.facilityName} / ${fc.medicineName} (${fc.usableStock}u, ${fc.daysOfStock}d DoS)`,
  ];
  if (incoming) {
    citations.push(
      `Source: ${incoming.fromFacilityName} / Batch ${incoming.batchId} (exp ${incoming.batchDaysUntilExpiry}d)`
    );
  }
  if (batches[0]) {
    citations.push(
      `Batch ${batches[0].batchId}: ${batches[0].quantity}u (exp ${batches[0].expiryDate})`
    );
  }

  return { answer: parts.join(' '), citations };
}

function answerExpiryQuery(snapshot: IntelligenceSnapshot): {
  answer: string;
  citations: string[];
} {
  const atRiskBatches = snapshot.expiryWatchlist
    .filter((b) => b.atRiskExpiryUnits > 0 || b.recommendedAction === 'QUARANTINE_RETURN')
    .slice(0, 3);

  if (atRiskBatches.length === 0) {
    return {
      answer: `No active batches currently have projected unused expiry waste in your ${snapshot.role === 'PHARMACIST' ? 'facility' : 'network'} view. Continue standard FEFO dispensing.`,
      citations: [`Dataset: ${snapshot.datasetName}`],
    };
  }

  const lines = atRiskBatches.map(
    (b) =>
      `• Batch ${b.batchId} (${b.medicineName} at ${b.facilityName}): ${b.atRiskExpiryUnits}u at risk ($${b.atRiskValueUsd.toLocaleString()}), expires in ${b.daysUntilExpiry}d -> ${b.recommendedAction.replace(/_/g, ' ')}.`
  );
  return {
    answer: `Detected ${snapshot.kpis.unitsAtExpiryRisk} total units at expiry risk (${snapshot.kpis.unitsSavedFromExpiry}u salvageable via proposed/approved transfers):\n${lines.join('\n')}`,
    citations: atRiskBatches.map((b) => `Source: ${b.facilityName} / Batch ${b.batchId}`),
  };
}

function answerProcurementQuery(snapshot: IntelligenceSnapshot): {
  answer: string;
  citations: string[];
} {
  const reorders = snapshot.procurementPlan.filter((p) => p.needsReorder).slice(0, 3);
  const lines = reorders.map(
    (p) =>
      `• ${p.facilityName} — ${p.medicineName}: Order ${p.recommendedOrderQty}u ($${p.estimatedOrderCostUsd.toLocaleString()}); Net Effective Stock ${p.netEffectiveStock}u vs ROP ${p.reorderPoint}u.`
  );
  return {
    answer:
      reorders.length > 0
        ? `Internal redistribution saves an estimated $${snapshot.kpis.estimatedProcurementSavingsUsd.toLocaleString()} in avoided external spend. Remaining net purchase orders ($${snapshot.kpis.totalRecommendedProcurementUsd.toLocaleString()} total):\n${lines.join('\n')}`
        : `All facilities are above their net Reorder Points after planned redistributions, saving an estimated $${snapshot.kpis.estimatedProcurementSavingsUsd.toLocaleString()} in procurement spend.`,
    citations: [
      `Savings: $${snapshot.kpis.estimatedProcurementSavingsUsd.toLocaleString()}`,
      ...reorders.map((p) => `${p.facilityName} / ${p.medicineName} (ROP ${p.reorderPoint}u)`),
    ],
  };
}

/**
 * Deterministic structured NLP intent engine grounded 100% in live computed state.
 * @param params - Live intelligence snapshot, active UI context, and sanitized user query.
 * @returns Grounded answer text and verified data citations.
 */
export function buildDeterministicAnalysis(params: {
  snapshot: IntelligenceSnapshot;
  selectedFacilityId?: string | null;
  selectedMedicineId?: string | null;
  query: string;
}): { answer: string; citations: string[] } {
  const { snapshot, selectedFacilityId, selectedMedicineId, query } = params;
  const q = query.toLowerCase();
  const { matchedFacility, matchedMedicine } = resolveEntities(
    snapshot,
    q,
    selectedFacilityId,
    selectedMedicineId
  );

  if (
    q.includes('double') ||
    q.includes('surge') ||
    q.includes('what if') ||
    q.includes('what happens')
  ) {
    const surgeAnswer = answerSurgeQuery(snapshot, matchedFacility?.id, matchedMedicine?.id);
    if (surgeAnswer) return surgeAnswer;
  }

  if (matchedFacility && matchedMedicine) {
    const entityAnswer = answerFacilityMedicineQuery(
      snapshot,
      matchedFacility.id,
      matchedMedicine.id
    );
    if (entityAnswer) return entityAnswer;
  }

  if (q.includes('expir') || q.includes('waste') || q.includes('fefo') || q.includes('batch')) {
    return answerExpiryQuery(snapshot);
  }

  if (
    q.includes('procure') ||
    q.includes('order') ||
    q.includes('budget') ||
    q.includes('cost') ||
    q.includes('saving')
  ) {
    return answerProcurementQuery(snapshot);
  }

  const topProposals = snapshot.transferProposals.slice(0, 3);
  const criticalCount = snapshot.forecasts.filter((f) => f.riskLevel === 'CRITICAL').length;

  if (topProposals.length > 0) {
    const summaryLines = topProposals.map(
      (p, idx) =>
        `${idx + 1}. Transfer ${p.quantity}u ${p.medicineName} from ${p.fromFacilityName} (Batch ${p.batchId}) -> ${p.toFacilityName} (Score ${p.matchScore}/100, raises DoS ${p.recipientDosBefore}d -> ${p.recipientDosAfter}d, saves ${p.expiryUnitsSaved}u expiry).`
    );
    const roleNote =
      snapshot.role === 'PHARMACIST'
        ? ' As Facility Pharmacist, you can inspect these proposals or request emergency transfers; Coordinator approval is required to dispatch.'
        : ' You can review and approve these directly in the Redistribution Hub.';

    return {
      answer: `Operational Briefing (${snapshot.datasetName}): ${criticalCount} critical stockout alerts (<7d: ${snapshot.kpis.predictedStockoutsUnder7d}) and ${snapshot.kpis.pendingTransferProposals} constraint-verified transfer proposals ready:\n${summaryLines.join('\n')}\n${roleNote}`,
      citations: topProposals.map(
        (p) => `Source: ${p.fromFacilityName} / Batch ${p.batchId} -> ${p.toFacilityName}`
      ),
    };
  }

  return {
    answer: `All high-priority stockout transfers in ${snapshot.datasetName} have been resolved (${snapshot.kpis.approvedTransfersCount} approved transfers, $${snapshot.kpis.estimatedProcurementSavingsUsd.toLocaleString()} saved). Currently monitoring ${snapshot.forecasts.length} facility-medicine inventory lines.`,
    citations: [
      `Dataset: ${snapshot.datasetName} · ${snapshot.kpis.approvedTransfersCount} Approved`,
    ],
  };
}
