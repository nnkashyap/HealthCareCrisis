import { DEFAULT_REFERENCE_DATE } from '../domain/constants.ts';
import { addDaysIso } from '../domain/forecasting.ts';
import type { DatasetBundle, DailyConsumptionRecord, RouteEdge } from '../domain/types.ts';

function constantSeries(dailyRate: number, days = 30): number[] {
  return Array.from({ length: days }, () => dailyRate);
}

/**
 * Dataset 1: Hackathon Reference Scenario (Exact Facility A/B/C & Medicine X/Y/Z Verification).
 * Directly encodes the PRD reference stock levels, burn rates, and FEFO expiry batches.
 */
export function createReferenceScenarioDataset(): DatasetBundle {
  const ref = DEFAULT_REFERENCE_DATE;

  const facilities = [
    {
      id: 'fac-a',
      name: 'Facility A — Metro PHC Alpha',
      shortName: 'Facility A',
      type: 'PHC' as const,
      coordinates: { lat: 17.442, lng: 78.391 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
    {
      id: 'fac-b',
      name: 'Facility B — District Hospital Beta',
      shortName: 'Facility B',
      type: 'DISTRICT_HOSPITAL' as const,
      coordinates: { lat: 17.385, lng: 78.486 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
    {
      id: 'fac-c',
      name: 'Facility C — Sub-District Hospital Gamma',
      shortName: 'Facility C',
      type: 'SUB_DISTRICT' as const,
      coordinates: { lat: 17.498, lng: 78.512 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
  ];

  const medicines = [
    {
      id: 'med-x',
      name: 'Medicine X (Amoxicillin 500mg)',
      genericName: 'Amoxicillin Trihydrate',
      category: 'Essential Antibiotic',
      unit: 'packs',
      unitCostUsd: 14,
      requiresColdChain: false,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'med-y',
      name: 'Medicine Y (Insulin Glargine)',
      genericName: 'Insulin Glargine 100 IU/mL',
      category: 'Endocrine · Cold-Chain',
      unit: 'vials',
      unitCostUsd: 32,
      requiresColdChain: true,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'med-z',
      name: 'Medicine Z (Paracetamol IV)',
      genericName: 'Acetaminophen 10mg/mL IV',
      category: 'IV Analgesic',
      unit: 'vials',
      unitCostUsd: 11,
      requiresColdChain: false,
      supplierLeadTimeDays: 6,
      minSafeDispensingDays: 7,
    },
  ];

  const batches = [
    // Medicine X: Facility A = 5u (4.0d CRITICAL), B = 100u (B1: 60u exp 25d, B2: 40u exp 180d -> 22.5u expiry risk), C = 20u (20.0d HEALTHY)
    {
      batchId: 'AX-101',
      facilityId: 'fac-a',
      medicineId: 'med-x',
      quantity: 5,
      expiryDate: addDaysIso(ref, 95),
      receivedDate: addDaysIso(ref, -45),
    },
    {
      batchId: 'BX-402',
      facilityId: 'fac-b',
      medicineId: 'med-x',
      quantity: 60,
      expiryDate: addDaysIso(ref, 25),
      receivedDate: addDaysIso(ref, -150),
    },
    {
      batchId: 'BX-409',
      facilityId: 'fac-b',
      medicineId: 'med-x',
      quantity: 40,
      expiryDate: addDaysIso(ref, 180),
      receivedDate: addDaysIso(ref, -15),
    },
    {
      batchId: 'CX-201',
      facilityId: 'fac-c',
      medicineId: 'med-x',
      quantity: 20,
      expiryDate: addDaysIso(ref, 120),
      receivedDate: addDaysIso(ref, -30),
    },

    // Medicine Y (Cold-Chain): A = 80u (A1: 45u exp 20d -> 15u expiry risk, A2: 35u exp 150d), B = 10u (4.0d CRITICAL), C = 15u (6.0d WARNING)
    {
      batchId: 'AY-101',
      facilityId: 'fac-a',
      medicineId: 'med-y',
      quantity: 45,
      expiryDate: addDaysIso(ref, 20),
      receivedDate: addDaysIso(ref, -90),
    },
    {
      batchId: 'AY-102',
      facilityId: 'fac-a',
      medicineId: 'med-y',
      quantity: 35,
      expiryDate: addDaysIso(ref, 150),
      receivedDate: addDaysIso(ref, -10),
    },
    {
      batchId: 'BY-201',
      facilityId: 'fac-b',
      medicineId: 'med-y',
      quantity: 10,
      expiryDate: addDaysIso(ref, 85),
      receivedDate: addDaysIso(ref, -25),
    },
    {
      batchId: 'CY-301',
      facilityId: 'fac-c',
      medicineId: 'med-y',
      quantity: 15,
      expiryDate: addDaysIso(ref, 95),
      receivedDate: addDaysIso(ref, -20),
    },

    // Medicine Z: A = 20u (10.0d WARNING), B = 15u (5.0d CRITICAL), C = 120u (C1: 70u exp 30d -> 10u expiry risk, C2: 50u exp 180d)
    {
      batchId: 'AZ-101',
      facilityId: 'fac-a',
      medicineId: 'med-z',
      quantity: 20,
      expiryDate: addDaysIso(ref, 110),
      receivedDate: addDaysIso(ref, -30),
    },
    {
      batchId: 'BZ-201',
      facilityId: 'fac-b',
      medicineId: 'med-z',
      quantity: 15,
      expiryDate: addDaysIso(ref, 105),
      receivedDate: addDaysIso(ref, -35),
    },
    {
      batchId: 'CZ-301',
      facilityId: 'fac-c',
      medicineId: 'med-z',
      quantity: 70,
      expiryDate: addDaysIso(ref, 30),
      receivedDate: addDaysIso(ref, -120),
    },
    {
      batchId: 'CZ-302',
      facilityId: 'fac-c',
      medicineId: 'med-z',
      quantity: 50,
      expiryDate: addDaysIso(ref, 180),
      receivedDate: addDaysIso(ref, -12),
    },
  ];

  const consumption: DailyConsumptionRecord[] = [
    // Medicine X
    { facilityId: 'fac-a', medicineId: 'med-x', dailyUnits: constantSeries(1.25) },
    { facilityId: 'fac-b', medicineId: 'med-x', dailyUnits: constantSeries(1.5) },
    { facilityId: 'fac-c', medicineId: 'med-x', dailyUnits: constantSeries(1.0) },
    // Medicine Y
    { facilityId: 'fac-a', medicineId: 'med-y', dailyUnits: constantSeries(1.5) },
    { facilityId: 'fac-b', medicineId: 'med-y', dailyUnits: constantSeries(2.5) },
    { facilityId: 'fac-c', medicineId: 'med-y', dailyUnits: constantSeries(2.5) },
    // Medicine Z
    { facilityId: 'fac-a', medicineId: 'med-z', dailyUnits: constantSeries(2.0) },
    { facilityId: 'fac-b', medicineId: 'med-z', dailyUnits: constantSeries(3.0) },
    { facilityId: 'fac-c', medicineId: 'med-z', dailyUnits: constantSeries(2.0) },
  ];

  const routes: RouteEdge[] = [
    {
      fromFacilityId: 'fac-a',
      toFacilityId: 'fac-b',
      distanceKm: 28,
      transitDays: 1,
      supportsColdChain: true,
    },
    {
      fromFacilityId: 'fac-b',
      toFacilityId: 'fac-a',
      distanceKm: 28,
      transitDays: 1,
      supportsColdChain: true,
    },
    {
      fromFacilityId: 'fac-a',
      toFacilityId: 'fac-c',
      distanceKm: 34,
      transitDays: 1,
      supportsColdChain: true,
    },
    {
      fromFacilityId: 'fac-c',
      toFacilityId: 'fac-a',
      distanceKm: 34,
      transitDays: 1,
      supportsColdChain: true,
    },
    {
      fromFacilityId: 'fac-b',
      toFacilityId: 'fac-c',
      distanceKm: 24,
      transitDays: 1,
      supportsColdChain: true,
    },
    {
      fromFacilityId: 'fac-c',
      toFacilityId: 'fac-b',
      distanceKm: 24,
      transitDays: 1,
      supportsColdChain: true,
    },
  ];

  return {
    id: 'reference',
    name: 'Reference Scenario (A/B/C)',
    description:
      '3-facility verification scenario across Medicines X, Y, and Z with exact FEFO expiry and cold-chain matching.',
    referenceDate: ref,
    facilities,
    medicines,
    batches,
    consumption,
    routes,
    pendingPos: [],
  };
}
