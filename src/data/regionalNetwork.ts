import { DEFAULT_REFERENCE_DATE } from '../domain/constants.ts';
import { addDaysIso } from '../domain/forecasting.ts';
import type {
  DailyConsumptionRecord,
  DatasetBundle,
  Facility,
  InventoryBatch,
  Medicine,
  PendingPurchaseOrder,
  RouteEdge,
} from '../domain/types.ts';

function makeTrendSeries(base: number, last7Multiplier = 1.0, jitterSeed = 1): number[] {
  return Array.from({ length: 30 }, (_, idx) => {
    const wave = Math.sin((idx + jitterSeed * 3) * 0.7) * 0.08 * base;
    const isRecent = idx >= 23;
    const val = Math.max(0.5, (base + wave) * (isRecent ? last7Multiplier : 1.0));
    return Math.round(val * 10) / 10;
  });
}

/**
 * Dataset 2: Regional Healthcare Network (6 Facilities x 12 WHO Essential Medicines).
 * Includes emerging 7-day surges, near-expiry surplus batches, a quarantine alert batch,
 * and one rural PHC lacking cold-chain storage to exercise cold-chain safety enforcement.
 */
export function createRegionalNetworkDataset(): DatasetBundle {
  const ref = DEFAULT_REFERENCE_DATE;

  const facilities: Facility[] = [
    {
      id: 'dh-central',
      name: 'Central District General Hospital',
      shortName: 'Central DGH',
      type: 'DISTRICT_HOSPITAL',
      coordinates: { lat: 17.385, lng: 78.487 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
    {
      id: 'sdh-east',
      name: 'East Sub-District Hospital',
      shortName: 'East SDH',
      type: 'SUB_DISTRICT',
      coordinates: { lat: 17.412, lng: 78.598 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
    {
      id: 'sdh-west',
      name: 'West Sub-District Hospital',
      shortName: 'West SDH',
      type: 'SUB_DISTRICT',
      coordinates: { lat: 17.448, lng: 78.315 },
      hasColdChainStorage: true,
      safetyStockDays: 14,
    },
    {
      id: 'phc-north',
      name: 'Rural PHC North',
      shortName: 'PHC North',
      type: 'PHC',
      coordinates: { lat: 17.565, lng: 78.472 },
      hasColdChainStorage: true,
      safetyStockDays: 12,
    },
    {
      id: 'phc-south',
      name: 'Valley PHC South',
      shortName: 'PHC South',
      type: 'PHC',
      coordinates: { lat: 17.248, lng: 78.442 },
      hasColdChainStorage: false, // Ambient-only rural clinic
      safetyStockDays: 12,
    },
    {
      id: 'phc-river',
      name: 'Riverside Community Clinic',
      shortName: 'Riverside PHC',
      type: 'PHC',
      coordinates: { lat: 17.345, lng: 78.634 },
      hasColdChainStorage: true,
      safetyStockDays: 10,
    },
  ];

  const medicines: Medicine[] = [
    {
      id: 'amox-500',
      name: 'Amoxicillin 500mg',
      genericName: 'Amoxicillin Trihydrate',
      category: 'Antibiotic',
      unit: 'packs',
      unitCostUsd: 8,
      requiresColdChain: false,
      supplierLeadTimeDays: 6,
      minSafeDispensingDays: 7,
    },
    {
      id: 'insulin-glargine',
      name: 'Insulin Glargine',
      genericName: 'Insulin Glargine 100 IU/mL',
      category: 'Endocrine · Cold-Chain',
      unit: 'vials',
      unitCostUsd: 34,
      requiresColdChain: true,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'paracetamol-iv',
      name: 'Paracetamol IV 1g',
      genericName: 'Acetaminophen Intravenous',
      category: 'Analgesic',
      unit: 'vials',
      unitCostUsd: 9,
      requiresColdChain: false,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'ceftriaxone-1g',
      name: 'Ceftriaxone 1g IV',
      genericName: 'Ceftriaxone Sodium',
      category: 'Antibiotic',
      unit: 'vials',
      unitCostUsd: 14,
      requiresColdChain: false,
      supplierLeadTimeDays: 7,
      minSafeDispensingDays: 7,
    },
    {
      id: 'ors-sachets',
      name: 'ORS Sachets (WHO)',
      genericName: 'Oral Rehydration Salts',
      category: 'Hydration',
      unit: 'boxes',
      unitCostUsd: 6,
      requiresColdChain: false,
      supplierLeadTimeDays: 4,
      minSafeDispensingDays: 7,
    },
    {
      id: 'adrenaline-inj',
      name: 'Adrenaline 1mg/mL',
      genericName: 'Epinephrine Injection',
      category: 'Emergency',
      unit: 'ampoules',
      unitCostUsd: 16,
      requiresColdChain: false,
      supplierLeadTimeDays: 6,
      minSafeDispensingDays: 7,
    },
    {
      id: 'oxytocin-10iu',
      name: 'Oxytocin 10 IU',
      genericName: 'Oxytocin Injection',
      category: 'Maternal · Cold-Chain',
      unit: 'ampoules',
      unitCostUsd: 12,
      requiresColdChain: true,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'metformin-500',
      name: 'Metformin 500mg',
      genericName: 'Metformin Hydrochloride',
      category: 'Endocrine',
      unit: 'bottles',
      unitCostUsd: 7,
      requiresColdChain: false,
      supplierLeadTimeDays: 5,
      minSafeDispensingDays: 7,
    },
    {
      id: 'azithromycin-250',
      name: 'Azithromycin 250mg',
      genericName: 'Azithromycin Dihydrate',
      category: 'Antibiotic',
      unit: 'packs',
      unitCostUsd: 11,
      requiresColdChain: false,
      supplierLeadTimeDays: 6,
      minSafeDispensingDays: 7,
    },
    {
      id: 'salbutamol-inh',
      name: 'Salbutamol Inhaler',
      genericName: 'Albuterol 100mcg MDI',
      category: 'Respiratory',
      unit: 'inhalers',
      unitCostUsd: 15,
      requiresColdChain: false,
      supplierLeadTimeDays: 7,
      minSafeDispensingDays: 7,
    },
    {
      id: 'gentamicin-inj',
      name: 'Gentamicin 80mg/2mL',
      genericName: 'Gentamicin Sulfate',
      category: 'Antibiotic',
      unit: 'vials',
      unitCostUsd: 10,
      requiresColdChain: false,
      supplierLeadTimeDays: 6,
      minSafeDispensingDays: 7,
    },
    {
      id: 'artesunate-iv',
      name: 'Artesunate 60mg IV',
      genericName: 'Artesunate Antimalarial',
      category: 'Antimalarial',
      unit: 'vials',
      unitCostUsd: 24,
      requiresColdChain: false,
      supplierLeadTimeDays: 8,
      minSafeDispensingDays: 7,
    },
  ];

  // Build realistic road matrix between all 6 facilities
  const routes: RouteEdge[] = [];
  for (const from of facilities) {
    for (const to of facilities) {
      if (from.id === to.id) continue;
      const dLat = (from.coordinates.lat - to.coordinates.lat) * 111;
      const dLng = (from.coordinates.lng - to.coordinates.lng) * 105;
      const distanceKm = Math.max(12, Math.round(Math.sqrt(dLat * dLat + dLng * dLng) * 1.25));
      const transitDays = distanceKm <= 38 ? 1 : 2;
      const supportsColdChain = from.hasColdChainStorage && to.hasColdChainStorage;
      routes.push({
        fromFacilityId: from.id,
        toFacilityId: to.id,
        distanceKm,
        transitDays,
        supportsColdChain,
      });
    }
  }

  // Deterministic inventory & consumption profiles across 6 x 12 matrix
  const batches: InventoryBatch[] = [];
  const consumption: DailyConsumptionRecord[] = [];

  const baseRates: Record<string, number> = {
    'dh-central': 6.0,
    'sdh-east': 3.5,
    'sdh-west': 3.2,
    'phc-north': 2.2,
    'phc-south': 1.8,
    'phc-river': 1.6,
  };

  const medRateFactors: Record<string, number> = {
    'amox-500': 1.4,
    'insulin-glargine': 0.7,
    'paracetamol-iv': 1.3,
    'ceftriaxone-1g': 0.9,
    'ors-sachets': 1.8,
    'adrenaline-inj': 0.5,
    'oxytocin-10iu': 0.6,
    'metformin-500': 1.5,
    'azithromycin-250': 1.0,
    'salbutamol-inh': 0.65,
    'gentamicin-inj': 0.75,
    'artesunate-iv': 0.55,
  };

  for (let fIdx = 0; fIdx < facilities.length; fIdx += 1) {
    const fac = facilities[fIdx];
    if (!fac) continue;
    for (let mIdx = 0; mIdx < medicines.length; mIdx += 1) {
      const med = medicines[mIdx];
      if (!med) continue;

      const base = Math.max(
        1.0,
        Math.round((baseRates[fac.id] ?? 2) * (medRateFactors[med.id] ?? 1) * 10) / 10
      );

      // Inject specific realistic clinical hotspots & surges
      let surge = 1.0;
      let daysStock: number;
      let shortExpiryBatch: { qty: number; expDays: number } | null = null;

      if (fac.id === 'phc-north' && med.id === 'amox-500') {
        surge = 1.48; // Emerging respiratory surge (+48% 7d)
        daysStock = 4.2;
      } else if (fac.id === 'dh-central' && med.id === 'amox-500') {
        daysStock = 52;
        shortExpiryBatch = { qty: 240, expDays: 22 };
      } else if (fac.id === 'phc-river' && med.id === 'insulin-glargine') {
        daysStock = 3.5;
      } else if (fac.id === 'sdh-east' && med.id === 'insulin-glargine') {
        daysStock = 55;
        shortExpiryBatch = { qty: 95, expDays: 24 };
      } else if (fac.id === 'phc-south' && med.id === 'oxytocin-10iu') {
        // Non-cold-chain facility with low stock — verifies cold-chain block
        daysStock = 4.5;
      } else if (fac.id === 'dh-central' && med.id === 'oxytocin-10iu') {
        daysStock = 58;
        shortExpiryBatch = { qty: 110, expDays: 21 };
      } else if (fac.id === 'sdh-west' && med.id === 'ceftriaxone-1g') {
        surge = 1.35;
        daysStock = 4.8;
      } else if (fac.id === 'sdh-east' && med.id === 'ceftriaxone-1g') {
        daysStock = 48;
        shortExpiryBatch = { qty: 100, expDays: 27 };
      } else if (fac.id === 'phc-south' && med.id === 'ors-sachets') {
        surge = 1.55;
        daysStock = 3.8;
      } else if (fac.id === 'dh-central' && med.id === 'ors-sachets') {
        daysStock = 46;
        shortExpiryBatch = { qty: 290, expDays: 24 };
      } else if (fac.id === 'phc-north' && med.id === 'artesunate-iv') {
        daysStock = 5.0;
      } else if (fac.id === 'sdh-west' && med.id === 'artesunate-iv') {
        daysStock = 54;
        shortExpiryBatch = { qty: 65, expDays: 28 };
      } else if (fac.id === 'phc-river' && med.id === 'adrenaline-inj') {
        daysStock = 8.5; // Warning
      } else if (fac.id === 'dh-central' && med.id === 'paracetamol-iv') {
        daysStock = 42;
        shortExpiryBatch = { qty: 180, expDays: 28 };
      } else if (fac.id === 'sdh-west' && med.id === 'paracetamol-iv') {
        daysStock = 7.5; // Warning
      } else {
        // Healthy varied stock 18..34d
        daysStock = 18 + ((fIdx * 5 + mIdx * 7) % 16);
      }

      consumption.push({
        facilityId: fac.id,
        medicineId: med.id,
        dailyUnits: makeTrendSeries(base, surge, fIdx * 13 + mIdx + 1),
      });

      const totalQty = Math.max(4, Math.round(base * daysStock));
      const code = `${fac.id.slice(0, 3).toUpperCase()}-${med.id.slice(0, 3).toUpperCase()}`;

      if (shortExpiryBatch) {
        const longQty = Math.max(15, totalQty - shortExpiryBatch.qty);
        batches.push({
          batchId: `${code}-A1`,
          facilityId: fac.id,
          medicineId: med.id,
          quantity: shortExpiryBatch.qty,
          expiryDate: addDaysIso(ref, shortExpiryBatch.expDays),
          receivedDate: addDaysIso(ref, -140),
        });
        batches.push({
          batchId: `${code}-B2`,
          facilityId: fac.id,
          medicineId: med.id,
          quantity: longQty,
          expiryDate: addDaysIso(ref, 175),
          receivedDate: addDaysIso(ref, -20),
        });
      } else {
        batches.push({
          batchId: `${code}-01`,
          facilityId: fac.id,
          medicineId: med.id,
          quantity: totalQty,
          expiryDate: addDaysIso(ref, 75 + ((fIdx * 17 + mIdx * 23) % 140)),
          receivedDate: addDaysIso(ref, -30),
        });
      }
    }
  }

  // Add one near-expired quarantine batch (<7d safe dispensing window) to demonstrate FEFO Quarantine alert
  batches.push({
    batchId: 'DGH-AZI-Q9',
    facilityId: 'dh-central',
    medicineId: 'azithromycin-250',
    quantity: 18,
    expiryDate: addDaysIso(ref, 4),
    receivedDate: addDaysIso(ref, -180),
  });

  const pendingPos: PendingPurchaseOrder[] = [
    {
      id: 'PO-2026-881',
      facilityId: 'dh-central',
      medicineId: 'salbutamol-inh',
      quantity: 80,
      expectedArrivalDate: addDaysIso(ref, 4),
    },
  ];

  return {
    id: 'regional',
    name: 'Regional Network (6 Facilities)',
    description:
      '6 healthcare facilities across 12 WHO Essential Medicines with 30-day consumption time-series, surge alerts, and cold-chain constraints.',
    referenceDate: ref,
    facilities,
    medicines,
    batches,
    consumption,
    routes,
    pendingPos,
  };
}
