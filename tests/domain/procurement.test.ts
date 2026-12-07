import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario';
import { computeIntelligenceSnapshot } from '../../src/domain/engine';
import { computeProcurementPlan } from '../../src/domain/procurement';

test('computes Reorder Point, Net Effective Stock, and Redistribution Savings accurately', () => {
  const dataset = createReferenceScenarioDataset();
  const snapshot = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  // Facility A Medicine X has usableStock=5, incomingTransfer=20 -> netEffectiveStock=25
  const facAMedX = snapshot.procurementPlan.find(
    (p) => p.facilityId === 'fac-a' && p.medicineId === 'med-x'
  );
  assert.ok(facAMedX);
  assert.equal(facAMedX.usableStock, 5);
  assert.equal(facAMedX.incomingTransferUnits, 20);
  assert.equal(facAMedX.netEffectiveStock, 25);
  assert.equal(
    facAMedX.needsReorder,
    false,
    'Incoming 20u transfer eliminates immediate reorder need'
  );
  assert.ok(
    facAMedX.savingsFromRedistributionUsd > 0,
    'Must report procurement savings achieved by internal redistribution'
  );
  assert.ok(
    facAMedX.costWithoutRedistributionUsd > facAMedX.estimatedOrderCostUsd,
    'Cost without redistribution must exceed net cost with redistribution'
  );
});

test('triggers procurement recommendation when net effective stock drops at or below ROP', () => {
  const dataset = createReferenceScenarioDataset();
  const snapshot = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  // Re-evaluate procurement with ZERO planned transfers to verify reorder trigger
  const planWithoutTransfers = computeProcurementPlan({
    forecasts: snapshot.forecasts,
    medicines: dataset.medicines,
    plannedTransfers: [],
    pendingPos: [],
  });

  const facAMedX = planWithoutTransfers.find(
    (p) => p.facilityId === 'fac-a' && p.medicineId === 'med-x'
  );
  assert.ok(facAMedX);
  assert.equal(facAMedX.needsReorder, true);
  assert.equal(facAMedX.urgency, 'IMMEDIATE');
  assert.ok(facAMedX.recommendedOrderQty > 0);
  assert.equal(facAMedX.savingsFromRedistributionUsd, 0);
});
