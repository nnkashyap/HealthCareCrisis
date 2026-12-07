import type {
  DatasetId,
  IntelligenceSnapshot,
  TransferProposal,
  UserRole,
  WhatIfSimulationParams,
} from '../domain/types';

export interface AssistantReplyPayload {
  answer: string;
  citations: string[];
  mode: 'GEMINI' | 'DETERMINISTIC' | 'SAFETY_GUARD';
  cached: boolean;
  disclaimer: string;
}

async function parseJsonOrThrow<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

function buildRoleHeaders(role: UserRole, facilityId?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-user-role': role,
  };
  if (facilityId) {
    headers['x-user-facility'] = facilityId;
  }
  return headers;
}

export async function fetchIntelligenceSnapshot(params: {
  dataset: DatasetId;
  role: UserRole;
  facilityId?: string | null;
}): Promise<IntelligenceSnapshot> {
  const qs = new URLSearchParams({
    dataset: params.dataset,
    role: params.role,
  });
  if (params.role === 'PHARMACIST' && params.facilityId) {
    qs.set('facilityId', params.facilityId);
  }
  const res = await fetch(`/api/intelligence?${qs.toString()}`, {
    headers: buildRoleHeaders(params.role, params.facilityId),
  });
  return parseJsonOrThrow<IntelligenceSnapshot>(res);
}

export async function submitTransferDecision(params: {
  dataset: DatasetId;
  role: UserRole;
  proposalId: string;
  decision: 'APPROVE' | 'REJECT';
  modifiedQuantity?: number;
  reason?: string;
}): Promise<{ transfer: TransferProposal; snapshot: IntelligenceSnapshot }> {
  const body: Record<string, unknown> = {
    dataset: params.dataset,
    proposalId: params.proposalId,
    decision: params.decision,
  };
  if (params.modifiedQuantity !== undefined) {
    body.modifiedQuantity = params.modifiedQuantity;
  }
  if (params.reason !== undefined && params.reason.trim().length > 0) {
    body.reason = params.reason.trim();
  }

  const res = await fetch('/api/transfers', {
    method: 'POST',
    headers: buildRoleHeaders(params.role),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<{ transfer: TransferProposal; snapshot: IntelligenceSnapshot }>(res);
}

export async function submitEmergencyTransferRequest(params: {
  dataset: DatasetId;
  role: UserRole;
  facilityId: string;
  medicineId: string;
  requestedQuantity: number;
  note: string;
}): Promise<{ snapshot: IntelligenceSnapshot }> {
  const res = await fetch('/api/transfers/request', {
    method: 'POST',
    headers: buildRoleHeaders(params.role, params.facilityId),
    body: JSON.stringify({
      dataset: params.dataset,
      facilityId: params.facilityId,
      medicineId: params.medicineId,
      requestedQuantity: params.requestedQuantity,
      note: params.note,
    }),
  });
  return parseJsonOrThrow<{ snapshot: IntelligenceSnapshot }>(res);
}

export async function submitInventoryUpdate(params: {
  dataset: DatasetId;
  role: UserRole;
  facilityId: string;
  medicineId: string;
  updateType: 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT';
  units: number;
  expiryDaysFromNow?: number;
  note?: string;
}): Promise<{ snapshot: IntelligenceSnapshot }> {
  const body: Record<string, unknown> = {
    dataset: params.dataset,
    facilityId: params.facilityId,
    medicineId: params.medicineId,
    updateType: params.updateType,
    units: params.units,
  };
  if (params.expiryDaysFromNow !== undefined) {
    body.expiryDaysFromNow = params.expiryDaysFromNow;
  }
  if (params.note) {
    body.note = params.note;
  }

  const res = await fetch('/api/inventory', {
    method: 'POST',
    headers: buildRoleHeaders(params.role, params.facilityId),
    body: JSON.stringify(body),
  });
  return parseJsonOrThrow<{ snapshot: IntelligenceSnapshot }>(res);
}

export async function submitSimulation(params: {
  dataset: DatasetId;
  role: UserRole;
  simulation: WhatIfSimulationParams;
}): Promise<{ snapshot: IntelligenceSnapshot }> {
  const res = await fetch('/api/simulate', {
    method: 'POST',
    headers: buildRoleHeaders(params.role),
    body: JSON.stringify({
      dataset: params.dataset,
      ...params.simulation,
    }),
  });
  return parseJsonOrThrow<{ snapshot: IntelligenceSnapshot }>(res);
}

export async function resetDatasetState(params: {
  dataset: DatasetId;
  role: UserRole;
}): Promise<{ snapshot: IntelligenceSnapshot }> {
  const res = await fetch('/api/reset', {
    method: 'POST',
    headers: buildRoleHeaders(params.role),
    body: JSON.stringify({ dataset: params.dataset }),
  });
  return parseJsonOrThrow<{ snapshot: IntelligenceSnapshot }>(res);
}

export async function querySupplyAssistant(params: {
  dataset: DatasetId;
  role: UserRole;
  scopedFacilityId: string | null;
  activePage: 'overview' | 'forecasts' | 'expiry' | 'transfers' | 'procurement';
  selectedFacilityId?: string | null;
  selectedMedicineId?: string | null;
  message: string;
}): Promise<AssistantReplyPayload> {
  const res = await fetch('/api/assistant', {
    method: 'POST',
    headers: buildRoleHeaders(params.role, params.scopedFacilityId),
    body: JSON.stringify({
      dataset: params.dataset,
      role: params.role,
      scopedFacilityId: params.scopedFacilityId,
      activePage: params.activePage,
      selectedFacilityId: params.selectedFacilityId ?? null,
      selectedMedicineId: params.selectedMedicineId ?? null,
      message: params.message,
    }),
  });
  return parseJsonOrThrow<AssistantReplyPayload>(res);
}
