import { createReferenceScenarioDataset } from './referenceScenario.ts';
import { createRegionalNetworkDataset } from './regionalNetwork.ts';
import { computeIntelligenceSnapshot, DEFAULT_SIMULATION_PARAMS } from '../domain/engine.ts';
import { addDaysIso } from '../domain/forecasting.ts';
import type {
  AuditEntry,
  DatasetBundle,
  DatasetId,
  IntelligenceSnapshot,
  TransferProposal,
  UserRole,
  WhatIfSimulationParams,
} from '../domain/types.ts';

interface DatasetRuntimeState {
  dataset: DatasetBundle;
  simulation: WhatIfSimulationParams;
  completedTransfers: TransferProposal[];
  rejectedProposalIds: Set<string>;
  auditTrail: AuditEntry[];
  snapshotCache: Map<string, IntelligenceSnapshot>;
}

const MAX_CACHE_ENTRIES = 24;

function createInitialRuntimeState(datasetId: DatasetId): DatasetRuntimeState {
  const dataset =
    datasetId === 'reference' ? createReferenceScenarioDataset() : createRegionalNetworkDataset();

  return {
    dataset,
    simulation: { ...DEFAULT_SIMULATION_PARAMS },
    completedTransfers: [],
    rejectedProposalIds: new Set<string>(),
    auditTrail: [
      {
        id: `audit-init-${datasetId}`,
        timestamp: `${dataset.referenceDate}T07:30:00Z`,
        actorRole: 'COORDINATOR',
        actorLabel: 'System Telemetry Sync',
        action: 'DATASET_RESET',
        summary: `Loaded ${dataset.name}`,
        details: `Synchronized ${dataset.facilities.length} facilities, ${dataset.medicines.length} medicines, and ${dataset.batches.length} active inventory batches.`,
      },
    ],
    snapshotCache: new Map<string, IntelligenceSnapshot>(),
  };
}

class SupplyRepository {
  private states: Map<DatasetId, DatasetRuntimeState> = new Map();

  constructor() {
    this.states.set('reference', createInitialRuntimeState('reference'));
    this.states.set('regional', createInitialRuntimeState('regional'));
  }

  private getState(datasetId: DatasetId): DatasetRuntimeState {
    let state = this.states.get(datasetId);
    if (!state) {
      state = createInitialRuntimeState(datasetId);
      this.states.set(datasetId, state);
    }
    return state;
  }

  private invalidateCache(state: DatasetRuntimeState): void {
    state.snapshotCache.clear();
  }

  private cacheSnapshot(
    state: DatasetRuntimeState,
    key: string,
    snapshot: IntelligenceSnapshot
  ): void {
    if (state.snapshotCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = state.snapshotCache.keys().next().value;
      if (oldestKey) state.snapshotCache.delete(oldestKey);
    }
    state.snapshotCache.set(key, snapshot);
  }

  public getSnapshot(params: {
    datasetId: DatasetId;
    role: UserRole;
    scopedFacilityId: string | null;
  }): IntelligenceSnapshot {
    const state = this.getState(params.datasetId);
    const cacheKey = `${params.role}::${params.scopedFacilityId ?? 'ALL'}`;
    const cached = state.snapshotCache.get(cacheKey);
    if (cached) return cached;

    const snapshot = computeIntelligenceSnapshot({
      dataset: state.dataset,
      role: params.role,
      scopedFacilityId: params.scopedFacilityId,
      simulation: state.simulation,
      completedTransfers: state.completedTransfers,
      rejectedProposalIds: state.rejectedProposalIds,
      auditTrail: state.auditTrail,
    });

    this.cacheSnapshot(state, cacheKey, snapshot);
    return snapshot;
  }

  public applySimulation(
    datasetId: DatasetId,
    simulation: WhatIfSimulationParams,
    actorRole: UserRole
  ): IntelligenceSnapshot {
    const state = this.getState(datasetId);
    state.simulation = { ...simulation };
    state.auditTrail.unshift({
      id: `audit-sim-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorRole,
      actorLabel: actorRole === 'COORDINATOR' ? 'District Coordinator' : 'Facility Pharmacist',
      action: 'SIMULATION_APPLIED',
      summary: simulation.active
        ? `What-If Scenario Active: ${simulation.label}`
        : 'Cleared What-If Scenario (Restored Baseline)',
      details: simulation.active
        ? `Demand x${simulation.demandMultiplier.toFixed(2)}, Lead Time +${simulation.supplierLeadTimeDeltaDays}d, Scope: ${simulation.targetFacilityId}/${simulation.targetMedicineId}`
        : 'Reverted demand multipliers and lead-time shifts to baseline telemetry.',
    });
    this.invalidateCache(state);
    return this.getSnapshot({ datasetId, role: actorRole, scopedFacilityId: null });
  }

  public decideTransfer(params: {
    datasetId: DatasetId;
    proposalId: string;
    decision: 'APPROVE' | 'REJECT';
    modifiedQuantity?: number;
    reason?: string;
    actorLabel: string;
  }):
    | { ok: true; transfer: TransferProposal; snapshot: IntelligenceSnapshot }
    | { ok: false; error: string; statusCode: number } {
    const state = this.getState(params.datasetId);
    const fullSnapshot = this.getSnapshot({
      datasetId: params.datasetId,
      role: 'COORDINATOR',
      scopedFacilityId: null,
    });

    const proposal = fullSnapshot.transferProposals.find((p) => p.id === params.proposalId);
    if (!proposal) {
      return {
        ok: false,
        error: 'Transfer proposal not found or already resolved.',
        statusCode: 404,
      };
    }

    if (params.decision === 'REJECT') {
      state.rejectedProposalIds.add(proposal.id);
      const rejectedTransfer: TransferProposal = {
        ...proposal,
        status: 'REJECTED',
        decidedBy: params.actorLabel,
        decisionReason: params.reason ?? 'Rejected by coordinator',
        timestamp: new Date().toISOString(),
      };
      state.completedTransfers.unshift(rejectedTransfer);
      state.auditTrail.unshift({
        id: `audit-rej-${Date.now()}`,
        timestamp: rejectedTransfer.timestamp,
        actorRole: 'COORDINATOR',
        actorLabel: params.actorLabel,
        action: 'TRANSFER_REJECTED',
        summary: `Rejected transfer: ${proposal.quantity}u ${proposal.medicineName} (${proposal.fromFacilityName} -> ${proposal.toFacilityName})`,
        details: `Reason: ${rejectedTransfer.decisionReason}`,
        facilityId: proposal.toFacilityId,
        medicineId: proposal.medicineId,
        transferId: proposal.id,
      });
      this.invalidateCache(state);
      return {
        ok: true,
        transfer: rejectedTransfer,
        snapshot: this.getSnapshot({
          datasetId: params.datasetId,
          role: 'COORDINATOR',
          scopedFacilityId: null,
        }),
      };
    }

    // APPROVE path: validate donor batch quantity & dynamically update batch states
    const sourceBatch = state.dataset.batches.find(
      (b) =>
        b.batchId === proposal.batchId &&
        b.facilityId === proposal.fromFacilityId &&
        b.medicineId === proposal.medicineId
    );

    if (!sourceBatch) {
      return {
        ok: false,
        error: `Source batch ${proposal.batchId} is no longer available at ${proposal.fromFacilityName}.`,
        statusCode: 409,
      };
    }

    const finalQty = params.modifiedQuantity ?? proposal.quantity;
    if (finalQty > sourceBatch.quantity) {
      return {
        ok: false,
        error: `Modified quantity (${finalQty}) exceeds available batch quantity (${sourceBatch.quantity}).`,
        statusCode: 400,
      };
    }

    // Verify donor safety stock won't be breached if quantity was manually increased
    const donorForecast = fullSnapshot.forecasts.find(
      (f) => f.facilityId === proposal.fromFacilityId && f.medicineId === proposal.medicineId
    );
    const donorFacility = state.dataset.facilities.find((f) => f.id === proposal.fromFacilityId);
    if (donorForecast && donorFacility && donorForecast.effectiveDailyBurn > 0) {
      const remainingAfter = donorForecast.usableStock - finalQty;
      const dosAfter = remainingAfter / donorForecast.effectiveDailyBurn;
      if (dosAfter < donorFacility.safetyStockDays) {
        return {
          ok: false,
          error: `Transferring ${finalQty} units would reduce ${donorFacility.shortName} to ${dosAfter.toFixed(1)}d DoS, below its ${donorFacility.safetyStockDays}d safety stock threshold.`,
          statusCode: 400,
        };
      }
    }

    // Mutate donor & recipient inventory batches atomically
    sourceBatch.quantity -= finalQty;
    const transferBatchId = `${sourceBatch.batchId}-TR-${state.completedTransfers.length + 1}`;
    state.dataset.batches.push({
      batchId: transferBatchId,
      facilityId: proposal.toFacilityId,
      medicineId: proposal.medicineId,
      quantity: finalQty,
      expiryDate: sourceBatch.expiryDate,
      receivedDate: state.dataset.referenceDate,
    });

    const approvedTransfer: TransferProposal = {
      ...proposal,
      quantity: finalQty,
      expiryUnitsSaved: Math.min(finalQty, proposal.expiryUnitsSaved),
      estimatedCostSavedUsd: Math.round(finalQty * proposal.unitCostUsd * 100) / 100,
      status: 'APPROVED',
      decidedBy: params.actorLabel,
      decisionReason: params.reason || 'Approved via constraint-verified workflow',
      timestamp: new Date().toISOString(),
    };

    state.completedTransfers.unshift(approvedTransfer);
    state.auditTrail.unshift({
      id: `audit-app-${Date.now()}`,
      timestamp: approvedTransfer.timestamp,
      actorRole: 'COORDINATOR',
      actorLabel: params.actorLabel,
      action: 'TRANSFER_APPROVED',
      summary: `Approved transfer: ${finalQty}u ${proposal.medicineName} (${proposal.fromFacilityName} -> ${proposal.toFacilityName})`,
      details: `Batch ${proposal.batchId} split into ${transferBatchId} (exp ${proposal.batchExpiryDate}). ${approvedTransfer.decisionReason}.`,
      facilityId: proposal.toFacilityId,
      medicineId: proposal.medicineId,
      transferId: proposal.id,
    });

    this.invalidateCache(state);
    return {
      ok: true,
      transfer: approvedTransfer,
      snapshot: this.getSnapshot({
        datasetId: params.datasetId,
        role: 'COORDINATOR',
        scopedFacilityId: null,
      }),
    };
  }

  public recordEmergencyRequest(params: {
    datasetId: DatasetId;
    facilityId: string;
    medicineId: string;
    requestedQuantity: number;
    note: string;
    actorRole: UserRole;
  }): { ok: true; entry: AuditEntry } | { ok: false; error: string; statusCode: number } {
    const state = this.getState(params.datasetId);
    const fac = state.dataset.facilities.find((f) => f.id === params.facilityId);
    const med = state.dataset.medicines.find((m) => m.id === params.medicineId);
    if (!fac || !med) {
      return { ok: false, error: 'Facility or medicine not found.', statusCode: 404 };
    }

    const entry: AuditEntry = {
      id: `audit-req-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorRole: params.actorRole,
      actorLabel:
        params.actorRole === 'PHARMACIST'
          ? `Pharmacist (${fac.shortName})`
          : 'District Coordinator',
      action: 'TRANSFER_REQUESTED',
      summary: `Emergency transfer requested: ${params.requestedQuantity}u ${med.name} for ${fac.shortName}`,
      details: params.note,
      facilityId: fac.id,
      medicineId: med.id,
    };

    state.auditTrail.unshift(entry);
    this.invalidateCache(state);
    return { ok: true, entry };
  }

  public recordInventoryUpdate(params: {
    datasetId: DatasetId;
    facilityId: string;
    medicineId: string;
    updateType: 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT';
    units: number;
    expiryDaysFromNow?: number;
    note?: string;
    actorRole: UserRole;
  }):
    | { ok: true; snapshot: IntelligenceSnapshot }
    | { ok: false; error: string; statusCode: number } {
    const state = this.getState(params.datasetId);
    const fac = state.dataset.facilities.find((f) => f.id === params.facilityId);
    const med = state.dataset.medicines.find((m) => m.id === params.medicineId);
    if (!fac || !med) {
      return { ok: false, error: 'Facility or medicine not found.', statusCode: 404 };
    }

    if (params.updateType === 'CONSUMPTION_SPIKE') {
      // Deduct via FEFO across usable batches and bump recent 7d consumption
      let remainingToDeduct = params.units;
      const facilityBatches = state.dataset.batches
        .filter((b) => b.facilityId === fac.id && b.medicineId === med.id && b.quantity > 0)
        .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate));

      for (const batch of facilityBatches) {
        if (remainingToDeduct <= 0) break;
        const deduct = Math.min(batch.quantity, remainingToDeduct);
        batch.quantity -= deduct;
        remainingToDeduct -= deduct;
      }

      const rec = state.dataset.consumption.find(
        (c) => c.facilityId === fac.id && c.medicineId === med.id
      );
      if (rec && rec.dailyUnits.length > 0) {
        const lastIdx = rec.dailyUnits.length - 1;
        rec.dailyUnits[lastIdx] = (rec.dailyUnits[lastIdx] ?? 0) + params.units;
      }
    } else {
      const expDays = params.expiryDaysFromNow ?? 180;
      state.dataset.batches.push({
        batchId: `REC-${fac.id.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`,
        facilityId: fac.id,
        medicineId: med.id,
        quantity: params.units,
        expiryDate: addDaysIso(state.dataset.referenceDate, expDays),
        receivedDate: state.dataset.referenceDate,
      });
    }

    state.auditTrail.unshift({
      id: `audit-inv-${Date.now()}`,
      timestamp: new Date().toISOString(),
      actorRole: params.actorRole,
      actorLabel:
        params.actorRole === 'PHARMACIST'
          ? `Pharmacist (${fac.shortName})`
          : 'District Coordinator',
      action: 'CONSUMPTION_LOGGED',
      summary:
        params.updateType === 'CONSUMPTION_SPIKE'
          ? `Logged consumption spike: -${params.units}u ${med.name} at ${fac.shortName}`
          : `Logged stock receipt: +${params.units}u ${med.name} at ${fac.shortName}`,
      details: params.note || 'Facility inventory log updated.',
      facilityId: fac.id,
      medicineId: med.id,
    });

    this.invalidateCache(state);
    return {
      ok: true,
      snapshot: this.getSnapshot({
        datasetId: params.datasetId,
        role: params.actorRole,
        scopedFacilityId: params.actorRole === 'PHARMACIST' ? fac.id : null,
      }),
    };
  }

  public resetDataset(datasetId: DatasetId, actorRole: UserRole): IntelligenceSnapshot {
    this.states.set(datasetId, createInitialRuntimeState(datasetId));
    return this.getSnapshot({
      datasetId,
      role: actorRole,
      scopedFacilityId: null,
    });
  }
}

export const supplyRepository = new SupplyRepository();
