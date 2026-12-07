import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario';
import { simulateFefoExpiry } from '../../src/domain/expiryEngine';
import { DEFAULT_REFERENCE_DATE } from '../../src/domain/constants';
import { addDaysIso } from '../../src/domain/forecasting';

test('FEFO engine detects exact 22.5 at-risk units on Facility B Batch BX-402 (Medicine X)', () => {
  const dataset = createReferenceScenarioDataset();
  const facB = dataset.facilities.find((f) => f.id === 'fac-b')!;
  const medX = dataset.medicines.find((m) => m.id === 'med-x')!;
  const batches = dataset.batches.filter(
    (b) => b.facilityId === 'fac-b' && b.medicineId === 'med-x'
  );

  const results = simulateFefoExpiry({
    facility: facB,
    medicine: medX,
    batches,
    effectiveDailyBurn: 1.5,
    referenceDate: DEFAULT_REFERENCE_DATE,
    nearbyShortageFacilityName: 'Facility A — Metro PHC Alpha',
  });

  const b1 = results.find((r) => r.batchId === 'BX-402');
  const b2 = results.find((r) => r.batchId === 'BX-409');
  assert.ok(b1 && b2);

  assert.equal(b1.daysUntilExpiry, 25);
  assert.equal(b1.projectedConsumedUnits, 37.5);
  assert.equal(b1.atRiskExpiryUnits, 22.5);
  assert.equal(b1.recommendedAction, 'REDISTRIBUTE_IMMEDIATELY');

  // Batch B2 expires in 180d and easily gets consumed after B1
  assert.equal(b2.atRiskExpiryUnits, 0);
  assert.equal(b2.recommendedAction, 'MONITOR');
});

test('FEFO engine detects exact 15.0 at-risk units on Facility A Batch AY-101 (Medicine Y)', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities.find((f) => f.id === 'fac-a')!;
  const medY = dataset.medicines.find((m) => m.id === 'med-y')!;
  const batches = dataset.batches.filter(
    (b) => b.facilityId === 'fac-a' && b.medicineId === 'med-y'
  );

  const results = simulateFefoExpiry({
    facility: facA,
    medicine: medY,
    batches,
    effectiveDailyBurn: 1.5,
    referenceDate: DEFAULT_REFERENCE_DATE,
    nearbyShortageFacilityName: 'Facility B — District Hospital Beta',
  });

  const a1 = results.find((r) => r.batchId === 'AY-101');
  assert.ok(a1);
  assert.equal(a1.projectedConsumedUnits, 30);
  assert.equal(a1.atRiskExpiryUnits, 15);
  assert.equal(a1.recommendedAction, 'REDISTRIBUTE_IMMEDIATELY');
});

test('FEFO engine quarantines batches with remaining shelf life below safe dispensing window (<7d)', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities[0]!;
  const medX = dataset.medicines[0]!;

  const results = simulateFefoExpiry({
    facility: facA,
    medicine: medX,
    batches: [
      {
        batchId: 'SHORT-5D',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 12,
        expiryDate: addDaysIso(DEFAULT_REFERENCE_DATE, 5),
        receivedDate: addDaysIso(DEFAULT_REFERENCE_DATE, -120),
      },
    ],
    effectiveDailyBurn: 4.0,
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(results.length, 1);
  assert.equal(results[0]?.recommendedAction, 'QUARANTINE_RETURN');
  assert.equal(results[0]?.atRiskExpiryUnits, 12);
});
