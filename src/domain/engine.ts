import { simulateFefoExpiry } from './expiryEngine.ts';
import { buildPriorityActionQueue } from './explainability.ts';
import { computeStockoutForecast } from './forecasting.ts';
import { computeProcurementPlan } from './procurement.ts';
import { generateRedistributionProposals } from './redistribution.ts';
import type {
  AuditEntry,
  BatchExpiryAssessment,
  DatasetBundle,
  ExecutiveKpis,
  Facility,
  IntelligenceSnapshot,
  InventoryBatch,
  StockoutForecast,
  TransferProposal,
  UserRole,
  WhatIfSimulationParams,
} from './types.ts';

export const DEFAULT_SIMULATION_PARAMS: WhatIfSimulationParams = {
  active: false,
  label: 'Baseline Operations',
  targetFacilityId: 'ALL',
  targetMedicineId: 'ALL',
  demandMultiplier: 1.0,
  supplierLeadTimeDeltaDays: 0,
  disableColdChainFacilityId: null,
};

function makePairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

/**
 * Computes a complete, deterministic supply intelligence snapshot in a single
 * Map-indexed pass across all 4 mathematical modules.
 *
 * Complexity: O(B log B + L + M * F_short * F_surplus)
 */
export function computeIntelligenceSnapshot(params: {
  dataset: DatasetBundle;
  role: UserRole;
  scopedFacilityId: string | null;
  simulation?: WhatIfSimulationParams;
  completedTransfers?: readonly TransferProposal[];
  rejectedProposalIds?: ReadonlySet<string>;
  auditTrail?: readonly AuditEntry[];
}): IntelligenceSnapshot {
  const {
    dataset,
    role,
    scopedFacilityId,
    simulation = DEFAULT_SIMULATION_PARAMS,
    completedTransfers = [],
    rejectedProposalIds = new Set<string>(),
    auditTrail = [],
  } = params;

  // Apply What-If cold-chain outage overlay if active
  const effectiveFacilities: Facility[] = dataset.facilities.map((f) =>
    simulation.active && simulation.disableColdChainFacilityId === f.id
      ? { ...f, hasColdChainStorage: false }
      : f
  );

  // Pre-index batches and consumption records into O(1) Maps
  const batchesByPair = new Map<string, InventoryBatch[]>();
  for (const batch of dataset.batches) {
    const key = makePairKey(batch.facilityId, batch.medicineId);
    const list = batchesByPair.get(key) ?? [];
    list.push(batch);
    batchesByPair.set(key, list);
  }

  const consumptionByPair = new Map<string, (typeof dataset.consumption)[number]>();
  for (const rec of dataset.consumption) {
    consumptionByPair.set(makePairKey(rec.facilityId, rec.medicineId), rec);
  }

  // Pass 1: Initial stockout forecasts (before expiry risk feedback)
  const initialForecastMap = new Map<string, StockoutForecast>();
  for (const facility of effectiveFacilities) {
    for (const medicine of dataset.medicines) {
      const key = makePairKey(facility.id, medicine.id);
      const appliesDemand =
        simulation.active &&
        (simulation.targetFacilityId === 'ALL' || simulation.targetFacilityId === facility.id) &&
        (simulation.targetMedicineId === 'ALL' || simulation.targetMedicineId === medicine.id);

      const appliesLeadTime =
        simulation.active &&
        (simulation.targetMedicineId === 'ALL' || simulation.targetMedicineId === medicine.id);

      const fc = computeStockoutForecast({
        facility,
        medicine,
        batches: batchesByPair.get(key) ?? [],
        consumptionRecord: consumptionByPair.get(key),
        referenceDate: dataset.referenceDate,
        demandMultiplier: appliesDemand ? simulation.demandMultiplier : 1.0,
        leadTimeDeltaDays: appliesLeadTime ? simulation.supplierLeadTimeDeltaDays : 0,
      });
      initialForecastMap.set(key, fc);
    }
  }

  // Identify most urgent shortage facility per medicine to guide FEFO redistribution recommendations
  const shortageFacilityByMedicine = new Map<string, { facilityId: string; facilityName: string }>();
  for (const medicine of dataset.medicines) {
    let bestShortage: StockoutForecast | null = null;
    for (const facility of effectiveFacilities) {
      const fc = initialForecastMap.get(makePairKey(facility.id, medicine.id));
      if (!fc) continue;
      if (fc.riskLevel === 'CRITICAL' || fc.riskLevel === 'WARNING') {
        if (!bestShortage || fc.daysOfStock < bestShortage.daysOfStock) {
          bestShortage = fc;
        }
      }
    }
    if (bestShortage) {
      shortageFacilityByMedicine.set(medicine.id, {
        facilityId: bestShortage.facilityId,
        facilityName: bestShortage.facilityName,
      });
    }
  }

  // Pass 2: FEFO Expiry Simulation across every facility-medicine pair
  const expiryWatchlist: BatchExpiryAssessment[] = [];
  const atRiskByPair = new Map<string, number>();

  for (const facility of effectiveFacilities) {
    for (const medicine of dataset.medicines) {
      const key = makePairKey(facility.id, medicine.id);
      const fc = initialForecastMap.get(key);
      if (!fc) continue;

      const nearbyShortage = shortageFacilityByMedicine.get(medicine.id);
      const candidateName =
        nearbyShortage && nearbyShortage.facilityId !== facility.id
          ? nearbyShortage.facilityName
          : null;

      const assessments = simulateFefoExpiry({
        facility,
        medicine,
        batches: batchesByPair.get(key) ?? [],
        effectiveDailyBurn: fc.effectiveDailyBurn,
        referenceDate: dataset.referenceDate,
        nearbyShortageFacilityName: candidateName,
      });

      let pairAtRisk = 0;
      for (const a of assessments) {
        pairAtRisk += a.atRiskExpiryUnits;
        expiryWatchlist.push(a);
      }
      atRiskByPair.set(key, pairAtRisk);
    }
  }

  // Sort expiry watchlist by urgency: quarantine -> redistribute -> fefo -> monitor, then daysUntilExpiry ASC
  const actionRank = {
    QUARANTINE_RETURN: 0,
    REDISTRIBUTE_IMMEDIATELY: 1,
    PRIORITIZE_FEFO: 2,
    MONITOR: 3,
  };
  expiryWatchlist.sort((a, b) => {
    if (actionRank[a.recommendedAction] !== actionRank[b.recommendedAction]) {
      return actionRank[a.recommendedAction] - actionRank[b.recommendedAction];
    }
    return a.daysUntilExpiry - b.daysUntilExpiry;
  });

  // Pass 3: Finalize forecasts with exact FEFO at-risk expiry totals
  const forecasts: StockoutForecast[] = [];
  for (const facility of effectiveFacilities) {
    for (const medicine of dataset.medicines) {
      const key = makePairKey(facility.id, medicine.id);
      const appliesDemand =
        simulation.active &&
        (simulation.targetFacilityId === 'ALL' || simulation.targetFacilityId === facility.id) &&
        (simulation.targetMedicineId === 'ALL' || simulation.targetMedicineId === medicine.id);
      const appliesLeadTime =
        simulation.active &&
        (simulation.targetMedicineId === 'ALL' || simulation.targetMedicineId === medicine.id);

      forecasts.push(
        computeStockoutForecast({
          facility,
          medicine,
          batches: batchesByPair.get(key) ?? [],
          consumptionRecord: consumptionByPair.get(key),
          referenceDate: dataset.referenceDate,
          demandMultiplier: appliesDemand ? simulation.demandMultiplier : 1.0,
          leadTimeDeltaDays: appliesLeadTime ? simulation.supplierLeadTimeDeltaDays : 0,
          atRiskExpiryUnits: atRiskByPair.get(key) ?? 0,
        })
      );
    }
  }

  // Pass 4: Constraint-Verified Redistribution Engine
  const transferProposals = generateRedistributionProposals({
    facilities: effectiveFacilities,
    medicines: dataset.medicines,
    batches: dataset.batches,
    forecasts,
    expiryAssessments: expiryWatchlist,
    routes: dataset.routes,
    referenceDate: dataset.referenceDate,
    rejectedProposalIds,
  });

  // Pass 5: Intelligent Procurement Planning
  const procurementPlan = computeProcurementPlan({
    forecasts,
    medicines: dataset.medicines,
    plannedTransfers: [...transferProposals, ...completedTransfers],
    pendingPos: dataset.pendingPos,
  });

  // Pass 6: Deterministic Priority Action Queue
  const priorityQueue = buildPriorityActionQueue({
    forecasts,
    expiryWatchlist,
    transferProposals,
    procurementPlan,
  });

  // Role-based view scoping for Pharmacist persona
  const activeFacilityId =
    role === 'PHARMACIST' ? scopedFacilityId ?? effectiveFacilities[0]?.id ?? null : null;

  const scopedForecasts = activeFacilityId
    ? forecasts.filter((f) => f.facilityId === activeFacilityId)
    : forecasts;
  const scopedExpiry = activeFacilityId
    ? expiryWatchlist.filter((e) => e.facilityId === activeFacilityId)
    : expiryWatchlist;
  const scopedProposals = activeFacilityId
    ? transferProposals.filter(
        (t) => t.toFacilityId === activeFacilityId || t.fromFacilityId === activeFacilityId
      )
    : transferProposals;
  const scopedCompleted = activeFacilityId
    ? completedTransfers.filter(
        (t) => t.toFacilityId === activeFacilityId || t.fromFacilityId === activeFacilityId
      )
    : [...completedTransfers];
  const scopedProcurement = activeFacilityId
    ? procurementPlan.filter((p) => p.facilityId === activeFacilityId)
    : procurementPlan;
  const scopedPriority = activeFacilityId
    ? priorityQueue.filter((p) => p.facilityId === activeFacilityId)
    : priorityQueue;

  // Compute Executive KPIs (reflecting active persona scope)
  const criticalSet = new Set<string>();
  let predictedStockoutsUnder7d = 0;
  for (const fc of scopedForecasts) {
    if (fc.daysOfStock <= 7) {
      predictedStockoutsUnder7d += 1;
      criticalSet.add(fc.facilityId);
    }
  }

  const unitsAtExpiryRisk = round1(
    scopedExpiry.reduce((acc, item) => acc + item.atRiskExpiryUnits, 0)
  );

  const unitsSavedProposed = scopedProposals.reduce((acc, t) => acc + t.expiryUnitsSaved, 0);
  const unitsSavedApproved = scopedCompleted
    .filter((t) => t.status === 'APPROVED')
    .reduce((acc, t) => acc + t.expiryUnitsSaved, 0);
  const unitsSavedFromExpiry = round1(unitsSavedProposed + unitsSavedApproved);

  const savingsFromPlannedProcurement = scopedProcurement.reduce(
    (acc, p) => acc + p.savingsFromRedistributionUsd,
    0
  );
  const savingsFromApprovedTransfers = scopedCompleted
    .filter((t) => t.status === 'APPROVED')
    .reduce((acc, t) => acc + t.estimatedCostSavedUsd, 0);

  const estimatedProcurementSavingsUsd = round2(
    savingsFromPlannedProcurement + savingsFromApprovedTransfers
  );
  const totalRecommendedProcurementUsd = round2(
    scopedProcurement.reduce((acc, p) => acc + p.estimatedOrderCostUsd, 0)
  );

  const kpis: ExecutiveKpis = {
    predictedStockoutsUnder7d,
    criticalFacilitiesCount: criticalSet.size,
    unitsAtExpiryRisk,
    unitsSavedFromExpiry,
    pendingTransferProposals: scopedProposals.length,
    approvedTransfersCount: scopedCompleted.filter((t) => t.status === 'APPROVED').length,
    estimatedProcurementSavingsUsd,
    totalRecommendedProcurementUsd,
  };

  // Build deterministic state hash for caching
  const stateHash = computeQuickHash(
    JSON.stringify({
      d: dataset.id,
      r: role,
      f: activeFacilityId,
      s: simulation,
      b: dataset.batches.map((x) => `${x.batchId}:${x.quantity}`),
      c: completedTransfers.length,
      rej: rejectedProposalIds.size,
    })
  );

  return {
    datasetId: dataset.id,
    datasetName: dataset.name,
    referenceDate: dataset.referenceDate,
    role,
    scopedFacilityId: activeFacilityId,
    simulation,
    kpis,
    facilities: effectiveFacilities,
    medicines: dataset.medicines,
    forecasts: scopedForecasts,
    expiryWatchlist: scopedExpiry,
    transferProposals: scopedProposals,
    completedTransfers: scopedCompleted,
    procurementPlan: scopedProcurement,
    priorityQueue: scopedPriority,
    auditTrail: [...auditTrail],
    stateHash,
  };
}

function computeQuickHash(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
