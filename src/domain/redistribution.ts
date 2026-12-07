import {
  DEFAULT_SAFETY_STOCK_DAYS,
  MIN_TRANSFER_UNITS,
  SCORE_WEIGHT_DONOR_BUFFER,
  SCORE_WEIGHT_PROXIMITY,
  SCORE_WEIGHT_URGENCY,
  SCORE_WEIGHT_WASTE_SAVED,
  TARGET_RECIPIENT_COVERAGE_DAYS,
} from './constants.ts';
import { diffDaysIso } from './forecasting.ts';
import type {
  BatchExpiryAssessment,
  Facility,
  InventoryBatch,
  Medicine,
  RouteEdge,
  StockoutForecast,
  TransferConstraints,
  TransferProposal,
} from './types.ts';

export interface RedistributionInput {
  facilities: readonly Facility[];
  medicines: readonly Medicine[];
  batches: readonly InventoryBatch[];
  forecasts: readonly StockoutForecast[];
  expiryAssessments: readonly BatchExpiryAssessment[];
  routes: readonly RouteEdge[];
  referenceDate: string;
  rejectedProposalIds?: ReadonlySet<string>;
}

interface DonorPool {
  facility: Facility;
  forecast: StockoutForecast;
  remainingUsableStock: number;
  safetyStockUnits: number;
  batches: {
    batch: InventoryBatch;
    daysUntilExpiry: number;
    remainingQty: number;
    atRiskUnitsRemaining: number;
  }[];
}

function makePairKey(facilityId: string, medicineId: string): string {
  return `${facilityId}::${medicineId}`;
}

function makeRouteKey(fromId: string, toId: string): string {
  return `${fromId}->${toId}`;
}

/**
 * Generates constraint-verified inter-facility redistribution proposals.
 *
 * Enforces 4 real-world constraints:
 *  1. Donor Safety Stock Preserved (DoS_after >= SafetyDays)
 *  2. Consumed Before Expiry at Recipient (E_b - transit >= time to consume)
 *  3. Cold-Chain Compatibility (route + recipient storage support C_M)
 *  4. Transit Time Beats Stockout (or explicitly flagged as Urgent Express)
 *
 * Complexity: O(M * F_short * F_surplus) with Map-indexed O(1) lookups and early pruning.
 */
export function generateRedistributionProposals(
  input: RedistributionInput
): TransferProposal[] {
  const {
    facilities,
    medicines,
    batches,
    forecasts,
    expiryAssessments,
    routes,
    referenceDate,
    rejectedProposalIds = new Set<string>(),
  } = input;

  const facilityMap = new Map<string, Facility>();
  for (const f of facilities) facilityMap.set(f.id, f);

  const forecastMap = new Map<string, StockoutForecast>();
  for (const fc of forecasts) {
    forecastMap.set(makePairKey(fc.facilityId, fc.medicineId), fc);
  }

  const expiryMap = new Map<string, BatchExpiryAssessment>();
  for (const ex of expiryAssessments) {
    expiryMap.set(ex.batchId, ex);
  }

  const routeMap = new Map<string, RouteEdge>();
  for (const r of routes) {
    routeMap.set(makeRouteKey(r.fromFacilityId, r.toFacilityId), r);
  }

  const batchesByPair = new Map<string, InventoryBatch[]>();
  for (const b of batches) {
    if (b.quantity <= 0 || b.quarantined) continue;
    const key = makePairKey(b.facilityId, b.medicineId);
    const list = batchesByPair.get(key) ?? [];
    list.push(b);
    batchesByPair.set(key, list);
  }

  const proposals: TransferProposal[] = [];

  for (const medicine of medicines) {
    const recipients: { facility: Facility; forecast: StockoutForecast }[] = [];
    const donors: DonorPool[] = [];

    for (const facility of facilities) {
      const fc = forecastMap.get(makePairKey(facility.id, medicine.id));
      if (!fc) continue;

      if (fc.riskLevel === 'CRITICAL' || fc.riskLevel === 'WARNING') {
        recipients.push({ facility, forecast: fc });
      } else {
        const safetyDays = facility.safetyStockDays || DEFAULT_SAFETY_STOCK_DAYS;
        const safetyStockUnits = Math.ceil(fc.effectiveDailyBurn * safetyDays);
        const donatableSurplus = fc.usableStock - safetyStockUnits;

        if (donatableSurplus >= MIN_TRANSFER_UNITS) {
          const pairBatches = (batchesByPair.get(makePairKey(facility.id, medicine.id)) ?? [])
            .map((batch) => {
              const daysUntilExpiry = diffDaysIso(referenceDate, batch.expiryDate);
              const ex = expiryMap.get(batch.batchId);
              return {
                batch,
                daysUntilExpiry,
                remainingQty: batch.quantity,
                atRiskUnitsRemaining: ex?.atRiskExpiryUnits ?? 0,
              };
            })
            .filter((item) => item.daysUntilExpiry >= medicine.minSafeDispensingDays)
            // FEFO-first: prefer batches with at-risk expiry units, then earliest expiryDate
            .sort((a, b) => {
              if (a.atRiskUnitsRemaining > 0 && b.atRiskUnitsRemaining <= 0) return -1;
              if (b.atRiskUnitsRemaining > 0 && a.atRiskUnitsRemaining <= 0) return 1;
              return a.daysUntilExpiry - b.daysUntilExpiry;
            });

          if (pairBatches.length > 0) {
            donors.push({
              facility,
              forecast: fc,
              remainingUsableStock: fc.usableStock,
              safetyStockUnits,
              batches: pairBatches,
            });
          }
        }
      }
    }

    // Sort recipients by highest urgency (lowest DoS first)
    recipients.sort((a, b) => a.forecast.daysOfStock - b.forecast.daysOfStock);

    // Cold-chain clinic refrigeration targets a tighter 10-day cycle; ambient targets 20 days
    const targetCoverageDays = medicine.requiresColdChain
      ? 10
      : TARGET_RECIPIENT_COVERAGE_DAYS;

    for (const recipient of recipients) {
      const recipientBurn = recipient.forecast.effectiveDailyBurn;
      if (recipientBurn <= 0) continue;

      const targetUnits = Math.ceil(targetCoverageDays * recipientBurn);
      let remainingDeficit = Math.max(0, targetUnits - recipient.forecast.usableStock);
      if (remainingDeficit < MIN_TRANSFER_UNITS) continue;

      // Score all feasible donor candidates for this recipient
      const candidates = evaluateDonorCandidates({
        donors,
        recipient,
        medicine,
        routeMap,
        remainingDeficit,
        referenceDate,
        rejectedProposalIds,
      });

      if (candidates.length === 0) continue;

      // Pick highest match-score donor (typically 1 clean transfer per shortage)
      candidates.sort((a, b) => b.proposal.matchScore - a.proposal.matchScore);
      const best = candidates[0];
      if (!best) continue;

      // Commit simulated allocation against donor pool so subsequent recipients cannot double-book stock
      best.donor.remainingUsableStock -= best.proposal.quantity;
      best.batchEntry.remainingQty -= best.proposal.quantity;
      best.batchEntry.atRiskUnitsRemaining = Math.max(
        0,
        round1(best.batchEntry.atRiskUnitsRemaining - best.proposal.expiryUnitsSaved)
      );

      proposals.push(best.proposal);
    }
  }

  proposals.sort((a, b) => b.matchScore - a.matchScore);
  return proposals;
}

interface EvaluatedCandidate {
  donor: DonorPool;
  batchEntry: DonorPool['batches'][number];
  proposal: TransferProposal;
}

function evaluateDonorCandidates(params: {
  donors: readonly DonorPool[];
  recipient: { facility: Facility; forecast: StockoutForecast };
  medicine: Medicine;
  routeMap: ReadonlyMap<string, RouteEdge>;
  remainingDeficit: number;
  referenceDate: string;
  rejectedProposalIds: ReadonlySet<string>;
}): EvaluatedCandidate[] {
  const {
    donors,
    recipient,
    medicine,
    routeMap,
    remainingDeficit,
    referenceDate,
    rejectedProposalIds,
  } = params;

  const results: EvaluatedCandidate[] = [];
  const recipientBurn = recipient.forecast.effectiveDailyBurn;

  for (const donor of donors) {
    if (donor.facility.id === recipient.facility.id) continue;

    // Early prune: donor safety stock headroom
    const donorHeadroom = Math.floor(donor.remainingUsableStock - donor.safetyStockUnits);
    if (donorHeadroom < MIN_TRANSFER_UNITS) continue;

    // Route & cold-chain check
    const route = routeMap.get(makeRouteKey(donor.facility.id, recipient.facility.id));
    if (!route) continue;

    const coldChainCompatible =
      !medicine.requiresColdChain ||
      (route.supportsColdChain &&
        donor.facility.hasColdChainStorage &&
        recipient.facility.hasColdChainStorage);

    // Early prune on cold-chain incompatibility (hard constraint)
    if (!coldChainCompatible) continue;

    // Pick best eligible FEFO batch from this donor
    for (const batchEntry of donor.batches) {
      if (batchEntry.remainingQty < MIN_TRANSFER_UNITS) continue;

      const proposalId = `prop-${medicine.id}-${donor.facility.id}-${recipient.facility.id}-${batchEntry.batch.batchId}`;
      if (rejectedProposalIds.has(proposalId)) continue;

      // Shelf-life remaining on arrival
      const shelfLifeOnArrival = batchEntry.daysUntilExpiry - route.transitDays;
      if (shelfLifeOnArrival < medicine.minSafeDispensingDays) continue;

      // Max units recipient can consume before batch expires (accounting for existing stock first)
      const recipientExistingDays = recipient.forecast.daysOfStock;
      const availableConsumptionDays = Math.max(
        0,
        shelfLifeOnArrival - Math.max(0, recipientExistingDays - route.transitDays)
      );
      const maxConsumableBeforeExpiry = Math.floor(availableConsumptionDays * recipientBurn);

      if (maxConsumableBeforeExpiry < MIN_TRANSFER_UNITS) continue;

      const transferQty = Math.min(
        remainingDeficit,
        donorHeadroom,
        batchEntry.remainingQty,
        maxConsumableBeforeExpiry
      );

      if (transferQty < MIN_TRANSFER_UNITS) continue;

      const donorStockAfter = donor.remainingUsableStock - transferQty;
      const donorDosAfter =
        donor.forecast.effectiveDailyBurn > 0
          ? round1(donorStockAfter / donor.forecast.effectiveDailyBurn)
          : 999;

      const donorSafetyStockPreserved = donorDosAfter >= donor.facility.safetyStockDays;
      if (!donorSafetyStockPreserved) continue;

      const recipientStockAfter = recipient.forecast.usableStock + transferQty;
      const recipientDosAfter = round1(recipientStockAfter / recipientBurn);
      const timeToConsumeTransfer = transferQty / recipientBurn;
      const consumedBeforeExpiry =
        shelfLifeOnArrival >=
        Math.max(0, recipientExistingDays - route.transitDays) + timeToConsumeTransfer - 0.05;

      if (!consumedBeforeExpiry) continue;

      const arrivesBeforeStockout = route.transitDays < recipient.forecast.daysOfStock;
      const urgentExpress = !arrivesBeforeStockout;

      const expiryUnitsSaved = round1(
        Math.min(transferQty, Math.max(0, batchEntry.atRiskUnitsRemaining))
      );

      const constraintsPassed: TransferConstraints = {
        donorSafetyStockPreserved,
        consumedBeforeExpiry,
        coldChainCompatible,
        arrivesBeforeStockout,
      };

      const scoreBreakdown = computeMatchScore({
        recipientDos: recipient.forecast.daysOfStock,
        leadTime: recipient.forecast.supplierLeadTimeDays,
        expiryUnitsSaved,
        transferQty,
        transitDays: route.transitDays,
        distanceKm: route.distanceKm,
        donorDosAfter,
        donorSafetyDays: donor.facility.safetyStockDays,
      });

      const estimatedCostSavedUsd = round2(transferQty * medicine.unitCostUsd);
      const explanation = buildTransferExplanation({
        donorName: donor.facility.name,
        recipientName: recipient.facility.name,
        medicineName: medicine.name,
        batchId: batchEntry.batch.batchId,
        batchDaysUntilExpiry: batchEntry.daysUntilExpiry,
        transferQty,
        transitDays: route.transitDays,
        recipientForecast: recipient.forecast,
        recipientDosAfter,
        donorForecast: donor.forecast,
        donorStockAfter,
        expiryUnitsSaved,
        requiresColdChain: medicine.requiresColdChain,
        urgentExpress,
      });

      const citations = [
        `${recipient.facility.shortName} (${recipient.forecast.usableStock}u, ${recipient.forecast.daysOfStock}d DoS)`,
        `${donor.facility.shortName} / Batch ${batchEntry.batch.batchId} (exp ${batchEntry.daysUntilExpiry}d)`,
        `Route ${donor.facility.shortName} -> ${recipient.facility.shortName} (${route.transitDays}d, ${route.distanceKm} km)`,
      ];

      results.push({
        donor,
        batchEntry,
        proposal: {
          id: proposalId,
          medicineId: medicine.id,
          medicineName: medicine.name,
          fromFacilityId: donor.facility.id,
          fromFacilityName: donor.facility.name,
          toFacilityId: recipient.facility.id,
          toFacilityName: recipient.facility.name,
          batchId: batchEntry.batch.batchId,
          batchExpiryDate: batchEntry.batch.expiryDate,
          batchDaysUntilExpiry: batchEntry.daysUntilExpiry,
          quantity: transferQty,
          unitCostUsd: medicine.unitCostUsd,
          distanceKm: route.distanceKm,
          estimatedTransitDays: route.transitDays,
          requiresColdChain: medicine.requiresColdChain,
          urgentExpress,
          matchScore: scoreBreakdown.total,
          scoreBreakdown: {
            urgency: scoreBreakdown.urgency,
            wasteSaved: scoreBreakdown.wasteSaved,
            proximity: scoreBreakdown.proximity,
            donorBuffer: scoreBreakdown.donorBuffer,
          },
          constraintsPassed,
          recipientDosBefore: recipient.forecast.daysOfStock,
          recipientDosAfter,
          donorDosAfter,
          expiryUnitsSaved,
          estimatedCostSavedUsd,
          explanation,
          citations,
          status: 'PROPOSED',
          timestamp: `${referenceDate}T08:00:00Z`,
        },
      });
      break;
    }
  }

  return results;
}

function computeMatchScore(params: {
  recipientDos: number;
  leadTime: number;
  expiryUnitsSaved: number;
  transferQty: number;
  transitDays: number;
  distanceKm: number;
  donorDosAfter: number;
  donorSafetyDays: number;
}): {
  total: number;
  urgency: number;
  wasteSaved: number;
  proximity: number;
  donorBuffer: number;
} {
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

  const urgency = Math.round(
    clamp(100 - (recipientDos / Math.max(1, leadTime + 7)) * 75, 25, 100)
  );
  const wasteSaved =
    expiryUnitsSaved > 0
      ? Math.round(clamp(55 + (expiryUnitsSaved / Math.max(1, transferQty)) * 45, 55, 100))
      : 35;
  const proximity = Math.round(
    clamp(100 - transitDays * 14 - distanceKm * 0.2, 20, 100)
  );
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

function buildTransferExplanation(params: {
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
}): string {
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

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
