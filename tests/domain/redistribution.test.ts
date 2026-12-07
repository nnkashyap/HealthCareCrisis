import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario';
import { computeIntelligenceSnapshot } from '../../src/domain/engine';
import { generateRedistributionProposals } from '../../src/domain/redistribution';
import { DEFAULT_REFERENCE_DATE } from '../../src/domain/constants';
import { addDaysIso } from '../../src/domain/forecasting';

test('Reference Scenario (Facility A/B/C, Medicine X/Y/Z) generates exact constraint-verified proposals', () => {
  const dataset = createReferenceScenarioDataset();
  const snapshot = computeIntelligenceSnapshot({
    dataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  // Medicine X: B -> A, 20 units from Batch BX-402
  const medXProp = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-x' && p.fromFacilityId === 'fac-b' && p.toFacilityId === 'fac-a'
  );
  assert.ok(medXProp, 'Expected B -> A transfer proposal for Medicine X');
  assert.equal(medXProp.batchId, 'BX-402');
  assert.equal(medXProp.quantity, 20);
  assert.equal(medXProp.recipientDosBefore, 4.0);
  assert.equal(medXProp.recipientDosAfter, 20.0);
  assert.equal(medXProp.expiryUnitsSaved, 20);
  assert.deepEqual(medXProp.constraintsPassed, {
    donorSafetyStockPreserved: true,
    consumedBeforeExpiry: true,
    coldChainCompatible: true,
    arrivesBeforeStockout: true,
  });

  // Medicine Y (Cold-Chain): A -> B (15u) and A -> C (10u) from Batch AY-101
  const medYToB = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-y' && p.fromFacilityId === 'fac-a' && p.toFacilityId === 'fac-b'
  );
  const medYToC = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-y' && p.fromFacilityId === 'fac-a' && p.toFacilityId === 'fac-c'
  );
  assert.ok(medYToB, 'Expected A -> B cold-chain transfer for Medicine Y');
  assert.ok(medYToC, 'Expected A -> C cold-chain transfer for Medicine Y');
  assert.equal(medYToB.quantity, 15);
  assert.equal(medYToC.quantity, 10);
  assert.equal(medYToB.batchId, 'AY-101');
  assert.equal(medYToC.batchId, 'AY-101');
  assert.equal(medYToB.constraintsPassed.coldChainCompatible, true);
  assert.equal(medYToC.constraintsPassed.coldChainCompatible, true);

  // Medicine Z: C -> B and C -> A
  const medZToB = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-z' && p.fromFacilityId === 'fac-c' && p.toFacilityId === 'fac-b'
  );
  const medZToA = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-z' && p.fromFacilityId === 'fac-c' && p.toFacilityId === 'fac-a'
  );
  assert.ok(medZToB && medZToA, 'Expected C -> B and C -> A transfers for Medicine Z');
  assert.equal(medZToB.constraintsPassed.donorSafetyStockPreserved, true);
  assert.equal(medZToA.constraintsPassed.donorSafetyStockPreserved, true);
});

test('blocks cold-chain transfers when recipient lacks cold-chain storage or route lacks cold-chain', () => {
  const dataset = createReferenceScenarioDataset();
  // Remove cold-chain from Facility B
  const modifiedDataset = {
    ...dataset,
    facilities: dataset.facilities.map((f) =>
      f.id === 'fac-b' ? { ...f, hasColdChainStorage: false } : f
    ),
  };

  const snapshot = computeIntelligenceSnapshot({
    dataset: modifiedDataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  const blocked = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-y' && p.toFacilityId === 'fac-b'
  );
  assert.equal(
    blocked,
    undefined,
    'Cold-chain transfer to non-cold-chain facility must be blocked'
  );
});

test('never drains donor below donor safety stock threshold', () => {
  const dataset = createReferenceScenarioDataset();
  // Restrict Facility B Medicine X stock to 25 units (burn 1.5/d -> 14d safety = 21u -> max donatable = 4u)
  const tightDataset = {
    ...dataset,
    batches: dataset.batches.map((b) =>
      b.batchId === 'BX-402'
        ? { ...b, quantity: 25 }
        : b.batchId === 'BX-409'
          ? { ...b, quantity: 0 }
          : b
    ),
  };

  const snapshot = computeIntelligenceSnapshot({
    dataset: tightDataset,
    role: 'COORDINATOR',
    scopedFacilityId: null,
  });

  const prop = snapshot.transferProposals.find(
    (p) => p.medicineId === 'med-x' && p.fromFacilityId === 'fac-b' && p.toFacilityId === 'fac-a'
  );
  assert.ok(prop);
  assert.ok(prop.quantity <= 4, `Donor safety stock violated: transferred ${prop.quantity} > 4`);
  assert.ok(prop.donorDosAfter >= 14, `Donor DoS fell to ${prop.donorDosAfter} < 14`);
});

test('blocks transfer if transit time exceeds batch remaining shelf life', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities.find((f) => f.id === 'fac-a')!;
  const facB = dataset.facilities.find((f) => f.id === 'fac-b')!;
  const medX = dataset.medicines.find((m) => m.id === 'med-x')!;

  const proposals = generateRedistributionProposals({
    facilities: [facA, facB],
    medicines: [medX],
    batches: [
      {
        batchId: 'AX-LOW',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 2,
        expiryDate: addDaysIso(DEFAULT_REFERENCE_DATE, 90),
        receivedDate: addDaysIso(DEFAULT_REFERENCE_DATE, -10),
      },
      {
        batchId: 'BX-SHORT',
        facilityId: facB.id,
        medicineId: medX.id,
        quantity: 80,
        expiryDate: addDaysIso(DEFAULT_REFERENCE_DATE, 8), // only 8 days left
        receivedDate: addDaysIso(DEFAULT_REFERENCE_DATE, -100),
      },
    ],
    forecasts: [
      {
        facilityId: facA.id,
        facilityName: facA.name,
        medicineId: medX.id,
        medicineName: medX.name,
        usableStock: 2,
        expiredStock: 0,
        avg7Day: 1,
        avg14Day: 1,
        avg30Day: 1,
        weightedDailyBurn: 1,
        trendMultiplier: 1,
        trendDeltaPct: 0,
        effectiveDailyBurn: 1,
        dailyDemandStdDev: 0.2,
        daysOfStock: 2,
        projectedStockoutDate: addDaysIso(DEFAULT_REFERENCE_DATE, 2),
        riskLevel: 'CRITICAL',
        supplierLeadTimeDays: 5,
        safetyStockUnits: 14,
        hasExpiryRisk: false,
        atRiskExpiryUnits: 0,
        historical30d: [],
        depletionCurve: [],
      },
      {
        facilityId: facB.id,
        facilityName: facB.name,
        medicineId: medX.id,
        medicineName: medX.name,
        usableStock: 80,
        expiredStock: 0,
        avg7Day: 1,
        avg14Day: 1,
        avg30Day: 1,
        weightedDailyBurn: 1,
        trendMultiplier: 1,
        trendDeltaPct: 0,
        effectiveDailyBurn: 1,
        dailyDemandStdDev: 0.2,
        daysOfStock: 80,
        projectedStockoutDate: null,
        riskLevel: 'SURPLUS',
        supplierLeadTimeDays: 5,
        safetyStockUnits: 14,
        hasExpiryRisk: true,
        atRiskExpiryUnits: 72,
        historical30d: [],
        depletionCurve: [],
      },
    ],
    expiryAssessments: [],
    routes: [
      {
        fromFacilityId: facB.id,
        toFacilityId: facA.id,
        distanceKm: 350,
        transitDays: 5, // leaves only 3d shelf life (< 7d minSafeDispensingDays)
        supportsColdChain: true,
      },
    ],
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(proposals.length, 0);
});
