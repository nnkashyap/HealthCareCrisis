import { useState } from 'react';
import { CheckCircle2, Lock } from 'lucide-react';
import type { IntelligenceSnapshot, TransferProposal } from '../../domain/types';
import { AuditTrailPanel } from './AuditTrailPanel';
import { EmergencyRequestForm } from './EmergencyRequestForm';
import { ProposalCard } from './ProposalCard';

interface TransfersViewProps {
  snapshot: IntelligenceSnapshot;
  highlightedTransferId: string | null;
  onApproveTransfer: (proposalId: string, modifiedQuantity: number) => Promise<void>;
  onRejectTransfer: (proposalId: string, reason: string) => Promise<void>;
  onRequestEmergencyTransfer: (params: {
    facilityId: string;
    medicineId: string;
    requestedQuantity: number;
    note: string;
  }) => Promise<void>;
}

export function TransfersView({
  snapshot,
  highlightedTransferId,
  onApproveTransfer,
  onRejectTransfer,
  onRequestEmergencyTransfer,
}: TransfersViewProps) {
  const [activeTab, setActiveTab] = useState<'proposals' | 'audit'>('proposals');
  const [qtyEdits, setQtyEdits] = useState<Record<string, string>>({});
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const isCoordinator = snapshot.role === 'COORDINATOR';
  const defaultFacId = snapshot.scopedFacilityId ?? snapshot.facilities[0]?.id ?? '';

  const getEditedQty = (proposal: TransferProposal): number => {
    const raw = qtyEdits[proposal.id];
    if (raw === undefined) return proposal.quantity;
    const parsed = Number.parseInt(raw, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : proposal.quantity;
  };

  const handleApprove = async (proposal: TransferProposal) => {
    setActionError(null);
    setBusyId(proposal.id);
    try {
      await onApproveTransfer(proposal.id, getEditedQty(proposal));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to approve transfer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async (proposalId: string) => {
    if (rejectReason.trim().length < 3) {
      setRejectError('Enter a rejection reason (minimum 3 characters) for audit logging.');
      return;
    }
    setRejectError(null);
    setActionError(null);
    setBusyId(proposalId);
    try {
      await onRejectTransfer(proposalId, rejectReason.trim());
      setRejectingId(null);
      setRejectReason('');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to reject transfer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleEmergencySubmit = async (params: {
    facilityId: string;
    medicineId: string;
    requestedQuantity: number;
    note: string;
  }) => {
    await onRequestEmergencyTransfer(params);
    setActiveTab('audit');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Smart Resource Redistribution Hub
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Constraint-verified donor-recipient transfer matching with donor safety stock,
            shelf-life, and cold-chain validation.
          </p>
        </div>

        <div
          className="inline-flex items-center gap-1 self-start rounded-lg bg-slate-200/70 p-1"
          role="tablist"
          aria-label="Redistribution views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'proposals'}
            onClick={() => setActiveTab('proposals')}
            className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'proposals'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            AI Proposals ({snapshot.transferProposals.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className={`min-h-[36px] rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            Audit Trail ({snapshot.auditTrail.length})
          </button>
        </div>
      </div>

      {!isCoordinator && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-100/80 px-4 py-3 text-xs text-slate-700"
        >
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" aria-hidden="true" />
          <div>
            <p className="font-semibold text-slate-900">
              Facility Pharmacist Scope — Read-Only Approval Gate
            </p>
            <p className="mt-0.5">
              Inter-facility transfer approvals and rejections require District Supply Coordinator
              authorization (enforced server-side via RBAC). You can submit an emergency transfer
              request below for coordinator review.
            </p>
          </div>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {actionError}
        </div>
      )}

      {activeTab === 'proposals' ? (
        <div className="space-y-6">
          {snapshot.transferProposals.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
              <CheckCircle2 className="mx-auto h-7 w-7 text-emerald-700" aria-hidden="true" />
              <h2 className="mt-2 text-base font-semibold text-slate-900">
                No Pending Transfer Proposals
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                All constraint-verified transfers have been processed. Inspect the Audit Trail tab
                to review approved and rejected decisions.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {snapshot.transferProposals.map((prop) => (
                <ProposalCard
                  key={prop.id}
                  proposal={prop}
                  isCoordinator={isCoordinator}
                  isHighlighted={highlightedTransferId === prop.id}
                  isRejecting={rejectingId === prop.id}
                  isBusy={busyId === prop.id}
                  qtyValue={qtyEdits[prop.id] ?? String(prop.quantity)}
                  rejectReason={rejectReason}
                  rejectError={rejectingId === prop.id ? rejectError : null}
                  onQtyChange={(val) => setQtyEdits((prev) => ({ ...prev, [prop.id]: val }))}
                  onToggleReject={() => {
                    setRejectingId(rejectingId === prop.id ? null : prop.id);
                    setRejectReason('');
                    setRejectError(null);
                  }}
                  onRejectReasonChange={(val) => {
                    setRejectReason(val);
                    if (rejectError) setRejectError(null);
                  }}
                  onApprove={() => void handleApprove(prop)}
                  onRejectConfirm={() => void handleRejectConfirm(prop.id)}
                />
              ))}
            </div>
          )}

          {!isCoordinator && (
            <EmergencyRequestForm
              facilityId={defaultFacId}
              medicines={snapshot.medicines}
              onSubmit={handleEmergencySubmit}
            />
          )}
        </div>
      ) : (
        <AuditTrailPanel
          completedTransfers={snapshot.completedTransfers}
          auditTrail={snapshot.auditTrail}
        />
      )}
    </div>
  );
}
