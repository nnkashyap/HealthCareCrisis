import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario.ts';
import { createRegionalNetworkDataset } from '../../src/data/regionalNetwork.ts';
import { computeIntelligenceSnapshot, DEFAULT_SIMULATION_PARAMS } from '../../src/domain/engine.ts';
import {
  clamp,
  computeQuickHash,
  makePairKey,
  makeRouteKey,
  round1,
  round2,
  round3,
} from '../../src/domain/math.ts';
import { computeMatchScore } from '../../src/domain/redistributionScoring.ts';

test('math utility functions round, clamp, key, and hash deterministically', () => {
  assert.equal(round1(3.46), 3.5);
  assert.equal(round2(12.345), 12.35);
  assert.equal(round3(1.2346), 1.235);
  assert.equal(clamp(150, 0, 100), 100);
  assert.equal(clamp(-5, 0, 100), 0);
  assert.equal(clamp(42, 0, 100), 42);
  assert.equal(makePairKey('fac-a', 'med-x'), 'fac-a::med-x');
  assert.equal(makeRouteKey('fac-b', 'fac-a'), 'fac-b->fac-a');
  assert.equal(computeQuickHash('medbridge'), computeQuickHash('medbridge'));
  assert.notEqual(computeQuickHash('medbridge-a'), computeQuickHash('medbridge-b'));
});

test('computeMatchScore ranks urgent, waste-saving, proximate transfers higher than low-urgency distant ones', () => {
  const high = computeMatchScore({
    recipientDos: 1.5,
    leadTime: 5,
    expiryUnitsSaved: 20,
    transferQty: 20,
    transitDays: 1,
    distanceKm: 12,
    donorDosAfter: 35,
    donorSafetyDays: 14,
  });

  const low = computeMatchScore({
    recipientDos: 12,
    leadTime: 5,
    expiryUnitsSaved: 0,
    transferQty: 20,
    transitDays: 4,
    distanceKm: 180,
    donorDosAfter: 15,
    donorSafetyDays: 14,
  });

  assert.ok(high.total > low.total);
  assert.ok(high.total <= 100 && low.total >= 0);
  assert.equal(high.wasteSaved, 100);
  assert.equal(low.wasteSaved, 35);
});

test('What-If simulation demand multiplier, lead-time delay, and cold-chain outage deterministically alter intelligence snapshot', () => {
  const dataset = createReferenceScenarioDataset();
  const baseline = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
    simulation: DEFAULT_SIMULATION_PARAMS,
  });

  const demandSurge = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
    simulation: {
      active: true,
      label: 'Double Demand Surge',
      targetFacilityId: 'fac-a',
      targetMedicineId: 'med-x',
      demandMultiplier: 2.0,
      supplierLeadTimeDeltaDays: 0,
      disableColdChainFacilityId: null,
    },
  });

  const baseFacA = baseline.forecasts.find(
    (f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x'
  );
  const surgeFacA = demandSurge.forecasts.find(
    (f) => f.facilityId === 'fac-a' && f.medicineId === 'med-x'
  );

  assert.ok(baseFacA && surgeFacA);
  assert.equal(surgeFacA.effectiveDailyBurn, round2(baseFacA.effectiveDailyBurn * 2));
  assert.ok(surgeFacA.daysOfStock < baseFacA.daysOfStock);
  assert.notEqual(baseline.stateHash, demandSurge.stateHash);

  const leadDelay = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
    simulation: {
      active: true,
      label: 'Supplier Delay +7d',
      targetFacilityId: 'ALL',
      targetMedicineId: 'ALL',
      demandMultiplier: 1.0,
      supplierLeadTimeDeltaDays: 7,
      disableColdChainFacilityId: null,
    },
  });

  const basePlan = baseline.procurementPlan.find(
    (p) => p.facilityId === 'fac-a' && p.medicineId === 'med-x'
  );
  const delayPlan = leadDelay.procurementPlan.find(
    (p) => p.facilityId === 'fac-a' && p.medicineId === 'med-x'
  );
  assert.ok(basePlan && delayPlan);
  assert.equal(delayPlan.supplierLeadTimeDays, basePlan.supplierLeadTimeDays + 7);
  assert.ok(delayPlan.reorderPoint > basePlan.reorderPoint);

  const coldOutage = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
    simulation: {
      active: true,
      label: 'Cold-Chain Outage Facility A',
      targetFacilityId: 'ALL',
      targetMedicineId: 'ALL',
      demandMultiplier: 1.0,
      supplierLeadTimeDeltaDays: 0,
      disableColdChainFacilityId: 'fac-a',
    },
  });

  const facAOutage = coldOutage.facilities.find((f) => f.id === 'fac-a');
  assert.equal(facAOutage?.hasColdChainStorage, false);
  const coldChainToFacA = coldOutage.transferProposals.filter(
    (t) => t.toFacilityId === 'fac-a' && t.requiresColdChain
  );
  assert.equal(coldChainToFacA.length, 0);
});

test('Regional Network (6 facilities x 12 medicines) computes full telemetry and scopes PHARMACIST views cleanly', () => {
  const dataset = createRegionalNetworkDataset();
  const coordinatorSnap = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  assert.equal(coordinatorSnap.facilities.length, 6);
  assert.equal(coordinatorSnap.medicines.length, 12);
  assert.equal(coordinatorSnap.forecasts.length, 72);
  assert.ok(coordinatorSnap.transferProposals.length >= 2);
  assert.ok(coordinatorSnap.priorityQueue.length > 0);
  assert.ok(
    coordinatorSnap.priorityQueue.every(
      (item, idx) => item.rank === idx + 1 && item.causalTelemetry.citations.length > 0
    )
  );

  const targetFacId = dataset.facilities[0]?.id ?? 'phc-north';
  const pharmacistSnap = computeIntelligenceSnapshot({
    dataset,
    role: 'PHARMACIST',
    scopedFacilityId: targetFacId,
  });

  assert.equal(pharmacistSnap.scopedFacilityId, targetFacId);
  assert.equal(pharmacistSnap.forecasts.length, 12);
  assert.ok(pharmacistSnap.forecasts.every((f) => f.facilityId === targetFacId));
  assert.ok(pharmacistSnap.expiryWatchlist.every((e) => e.facilityId === targetFacId));
  assert.ok(pharmacistSnap.procurementPlan.every((p) => p.facilityId === targetFacId));
});
