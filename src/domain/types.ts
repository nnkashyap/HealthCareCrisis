/**
 * Strict domain entity and analytical result contracts for MedBridge AI.
 */

export type UserRole = 'COORDINATOR' | 'PHARMACIST';
export type DatasetId = 'reference' | 'regional';
export type RiskLevel = 'CRITICAL' | 'WARNING' | 'HEALTHY' | 'SURPLUS';
export type TransferStatus = 'PROPOSED' | 'APPROVED' | 'REJECTED';
export type ExpiryAction =
  | 'REDISTRIBUTE_IMMEDIATELY'
  | 'PRIORITIZE_FEFO'
  | 'QUARANTINE_RETURN'
  | 'MONITOR';

export interface Facility {
  id: string;
  name: string;
  shortName: string;
  type: 'DISTRICT_HOSPITAL' | 'SUB_DISTRICT' | 'PHC';
  coordinates: { lat: number; lng: number };
  hasColdChainStorage: boolean;
  safetyStockDays: number;
}

export interface Medicine {
  id: string;
  name: string;
  genericName: string;
  category: string;
  unit: string;
  unitCostUsd: number;
  requiresColdChain: boolean;
  supplierLeadTimeDays: number;
  minSafeDispensingDays: number;
}

export interface InventoryBatch {
  batchId: string;
  facilityId: string;
  medicineId: string;
  quantity: number;
  expiryDate: string; // ISO-8601 YYYY-MM-DD
  receivedDate: string; // ISO-8601 YYYY-MM-DD
  quarantined?: boolean;
}

export interface DailyConsumptionRecord {
  facilityId: string;
  medicineId: string;
  /** Ordered oldest-to-newest (index 29 is most recent day) */
  dailyUnits: number[];
}

export interface RouteEdge {
  fromFacilityId: string;
  toFacilityId: string;
  distanceKm: number;
  transitDays: number;
  supportsColdChain: boolean;
}

export interface PendingPurchaseOrder {
  id: string;
  facilityId: string;
  medicineId: string;
  quantity: number;
  expectedArrivalDate: string;
}

export interface DepletionPoint {
  dayOffset: number;
  date: string;
  projectedStock: number;
  safetyStockLevel: number;
}

export interface StockoutForecast {
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  usableStock: number;
  expiredStock: number;
  avg7Day: number;
  avg14Day: number;
  avg30Day: number;
  weightedDailyBurn: number;
  trendMultiplier: number;
  trendDeltaPct: number;
  effectiveDailyBurn: number;
  dailyDemandStdDev: number;
  daysOfStock: number;
  projectedStockoutDate: string | null;
  riskLevel: RiskLevel;
  supplierLeadTimeDays: number;
  safetyStockUnits: number;
  hasExpiryRisk: boolean;
  atRiskExpiryUnits: number;
  historical30d: { day: string; units: number }[];
  depletionCurve: DepletionPoint[];
}

export interface BatchExpiryAssessment {
  batchId: string;
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  unitCostUsd: number;
  quantity: number;
  expiryDate: string;
  daysUntilExpiry: number;
  projectedConsumedUnits: number;
  atRiskExpiryUnits: number;
  atRiskValueUsd: number;
  recommendedAction: ExpiryAction;
  actionReason: string;
  candidateRecipientFacilityName: string | null;
}

export interface TransferConstraints {
  donorSafetyStockPreserved: boolean;
  consumedBeforeExpiry: boolean;
  coldChainCompatible: boolean;
  arrivesBeforeStockout: boolean;
}

export interface TransferProposal {
  id: string;
  medicineId: string;
  medicineName: string;
  fromFacilityId: string;
  fromFacilityName: string;
  toFacilityId: string;
  toFacilityName: string;
  batchId: string;
  batchExpiryDate: string;
  batchDaysUntilExpiry: number;
  quantity: number;
  unitCostUsd: number;
  distanceKm: number;
  estimatedTransitDays: number;
  requiresColdChain: boolean;
  urgentExpress: boolean;
  matchScore: number;
  scoreBreakdown: {
    urgency: number;
    wasteSaved: number;
    proximity: number;
    donorBuffer: number;
  };
  constraintsPassed: TransferConstraints;
  recipientDosBefore: number;
  recipientDosAfter: number;
  donorDosAfter: number;
  expiryUnitsSaved: number;
  estimatedCostSavedUsd: number;
  explanation: string;
  citations: string[];
  status: TransferStatus;
  decidedBy?: string;
  decisionReason?: string;
  timestamp: string;
}

export interface ProcurementRecommendation {
  facilityId: string;
  facilityName: string;
  medicineId: string;
  medicineName: string;
  usableStock: number;
  incomingTransferUnits: number;
  outgoingTransferUnits: number;
  pendingPoUnits: number;
  expiringBeforeUseUnits: number;
  netEffectiveStock: number;
  safetyStockUnits: number;
  reorderPoint: number;
  supplierLeadTimeDays: number;
  recommendedOrderQty: number;
  orderQtyWithoutRedistribution: number;
  unitCostUsd: number;
  estimatedOrderCostUsd: number;
  costWithoutRedistributionUsd: number;
  savingsFromRedistributionUsd: number;
  needsReorder: boolean;
  urgency: 'IMMEDIATE' | 'SCHEDULED' | 'NONE';
}

export interface PriorityActionItem {
  id: string;
  rank: number;
  type: 'TRANSFER' | 'EXPIRY' | 'STOCKOUT' | 'PROCUREMENT';
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  summary: string;
  facilityId: string;
  medicineId: string;
  relatedTransferId?: string;
  causalTelemetry: {
    headline: string;
    factors: string[];
    citations: string[];
    expectedImpact: string;
  };
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorLabel: string;
  action:
    | 'TRANSFER_APPROVED'
    | 'TRANSFER_REJECTED'
    | 'TRANSFER_REQUESTED'
    | 'CONSUMPTION_LOGGED'
    | 'SIMULATION_APPLIED'
    | 'DATASET_RESET';
  summary: string;
  details: string;
  facilityId?: string;
  medicineId?: string;
  transferId?: string;
}

export interface WhatIfSimulationParams {
  active: boolean;
  label: string;
  targetFacilityId: string | 'ALL';
  targetMedicineId: string | 'ALL';
  demandMultiplier: number;
  supplierLeadTimeDeltaDays: number;
  disableColdChainFacilityId: string | null;
}

export interface DatasetBundle {
  id: DatasetId;
  name: string;
  description: string;
  referenceDate: string;
  facilities: Facility[];
  medicines: Medicine[];
  batches: InventoryBatch[];
  consumption: DailyConsumptionRecord[];
  routes: RouteEdge[];
  pendingPos: PendingPurchaseOrder[];
}

export interface ExecutiveKpis {
  predictedStockoutsUnder7d: number;
  criticalFacilitiesCount: number;
  unitsAtExpiryRisk: number;
  unitsSavedFromExpiry: number;
  pendingTransferProposals: number;
  approvedTransfersCount: number;
  estimatedProcurementSavingsUsd: number;
  totalRecommendedProcurementUsd: number;
}

export interface IntelligenceSnapshot {
  datasetId: DatasetId;
  datasetName: string;
  referenceDate: string;
  role: UserRole;
  scopedFacilityId: string | null;
  simulation: WhatIfSimulationParams;
  kpis: ExecutiveKpis;
  facilities: Facility[];
  medicines: Medicine[];
  forecasts: StockoutForecast[];
  expiryWatchlist: BatchExpiryAssessment[];
  transferProposals: TransferProposal[];
  completedTransfers: TransferProposal[];
  procurementPlan: ProcurementRecommendation[];
  priorityQueue: PriorityActionItem[];
  auditTrail: AuditEntry[];
  stateHash: string;
}
