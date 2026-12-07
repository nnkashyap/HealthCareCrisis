import test from 'node:test';
import assert from 'node:assert/strict';
import { createReferenceScenarioDataset } from '../../src/data/referenceScenario';
import {
  classifyRiskLevel,
  computeBurnMetrics,
  computeStockoutForecast,
} from '../../src/domain/forecasting';
import { DEFAULT_REFERENCE_DATE, MAX_FINITE_DOS_DAYS } from '../../src/domain/constants';

test('computes exact 4.0d CRITICAL DoS for Facility A Medicine X in reference scenario', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities.find((f) => f.id === 'fac-a');
  const medX = dataset.medicines.find((m) => m.id === 'med-x');
  assert.ok(facA && medX);

  const forecast = computeStockoutForecast({
    facility: facA,
    medicine: medX,
    batches: dataset.batches.filter((b) => b.facilityId === 'fac-a' && b.medicineId === 'med-x'),
    consumptionRecord: dataset.consumption.find(
      (c) => c.facilityId === 'fac-a' && c.medicineId === 'med-x'
    ),
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(forecast.usableStock, 5);
  assert.equal(forecast.effectiveDailyBurn, 1.25);
  assert.equal(forecast.daysOfStock, 4.0);
  assert.equal(forecast.riskLevel, 'CRITICAL');
  assert.equal(forecast.projectedStockoutDate, '2026-12-11');
});

test('applies Demand Trend Multiplier when 7-day average surges >15% above 30-day baseline', () => {
  // 23 days at 2/day, then 7 days at 4/day
  const series = [...Array(23).fill(2), ...Array(7).fill(4)];
  const burn = computeBurnMetrics(series);

  assert.equal(burn.avg7Day, 4);
  assert.ok(burn.trendDeltaPct > 15, `expected trendDeltaPct > 15, got ${burn.trendDeltaPct}`);
  assert.ok(
    burn.trendMultiplier > 1.0,
    `expected trendMultiplier > 1, got ${burn.trendMultiplier}`
  );
  assert.ok(burn.effectiveDailyBurn > burn.weightedDailyBurn);
});

test('handles zero consumption and zero stock without divide-by-zero or Infinity', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities[0]!;
  const medX = dataset.medicines[0]!;

  const zeroDemand = computeStockoutForecast({
    facility: facA,
    medicine: medX,
    batches: [
      {
        batchId: 'ZERO-D',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 25,
        expiryDate: '2027-06-01',
        receivedDate: '2026-11-01',
      },
    ],
    consumptionRecord: { facilityId: facA.id, medicineId: medX.id, dailyUnits: Array(30).fill(0) },
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(zeroDemand.daysOfStock, MAX_FINITE_DOS_DAYS);
  assert.equal(Number.isFinite(zeroDemand.daysOfStock), true);
  assert.equal(zeroDemand.projectedStockoutDate, null);

  const zeroStock = computeStockoutForecast({
    facility: facA,
    medicine: medX,
    batches: [],
    consumptionRecord: { facilityId: facA.id, medicineId: medX.id, dailyUnits: Array(30).fill(2) },
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(zeroStock.usableStock, 0);
  assert.equal(zeroStock.daysOfStock, 0);
  assert.equal(zeroStock.riskLevel, 'CRITICAL');
});

test('excludes already-expired and quarantined batches from usable stock', () => {
  const dataset = createReferenceScenarioDataset();
  const facA = dataset.facilities[0]!;
  const medX = dataset.medicines[0]!;

  const forecast = computeStockoutForecast({
    facility: facA,
    medicine: medX,
    batches: [
      {
        batchId: 'EXP-1',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 50,
        expiryDate: '2026-12-05', // expired 2 days before referenceDate
        receivedDate: '2026-01-01',
      },
      {
        batchId: 'QUAR-1',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 30,
        expiryDate: '2027-05-01',
        receivedDate: '2026-11-01',
        quarantined: true,
      },
      {
        batchId: 'GOOD-1',
        facilityId: facA.id,
        medicineId: medX.id,
        quantity: 10,
        expiryDate: '2027-03-01',
        receivedDate: '2026-11-01',
      },
    ],
    consumptionRecord: { facilityId: facA.id, medicineId: medX.id, dailyUnits: Array(30).fill(2) },
    referenceDate: DEFAULT_REFERENCE_DATE,
  });

  assert.equal(forecast.usableStock, 10);
  assert.equal(forecast.expiredStock, 80);
  assert.equal(forecast.daysOfStock, 5.0);
  assert.equal(classifyRiskLevel(5.0, 5, false), 'CRITICAL');
});
