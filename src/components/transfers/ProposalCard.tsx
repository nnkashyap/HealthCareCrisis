import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Lock,
  Snowflake,
  XCircle,
} from 'lucide-react';
import type { TransferProposal } from '../../domain/types';

interface ProposalCardProps {
  proposal: TransferProposal;
  isCoordinator: boolean;
  isHighlighted: boolean;
  isRejecting: boolean;
  isBusy: boolean;
  qtyValue: string;
  rejectReason: string;
  rejectError: string | null;
  onQtyChange: (value: string) => void;
  onToggleReject: () => void;
  onRejectReasonChange: (value: string) => void;
  onApprove: () => void;
  onRejectConfirm: () => void;
}

export function ProposalCard({
  proposal,
  isCoordinator,
  isHighlighted,
  isRejecting,
  isBusy,
  qtyValue,
  rejectReason,
  rejectError,
  onQtyChange,
  onToggleReject,
  onRejectReasonChange,
  onApprove,
  onRejectConfirm,
}: ProposalCardProps) {
  const rejectErrorId = `reject-error-${proposal.id}`;

  return (
    <article
      className={`rounded-lg border bg-white p-5 transition-colors ${
        isHighlighted ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200'
      }`}
    >
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-mono font-semibold text-teal-800">
              Match Score {proposal.matchScore}/100
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">Batch {proposal.batchId}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Exp {proposal.batchExpiryDate} ({proposal.batchDaysUntilExpiry}d)
            </span>
            {proposal.requiresColdChain && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-medium text-sky-800">
                  <Snowflake className="h-3 w-3" aria-hidden="true" />
                  Cold-Chain Corridor
                </span>
              </>
            )}
            {proposal.urgentExpress && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  Urgent Express
                </span>
              </>
            )}
          </div>

          <h2 className="mt-1.5 text-base font-semibold text-slate-900">
            {proposal.medicineName} — {proposal.quantity} units
          </h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
            <span className="font-medium text-slate-900">{proposal.fromFacilityName}</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-600" aria-hidden="true" />
            <span className="font-medium text-slate-900">{proposal.toFacilityName}</span>
            <span className="font-mono text-xs text-slate-600">
              ({proposal.distanceKm} km · {proposal.estimatedTransitDays}d transit)
            </span>
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
          <div>
            <p className="text-slate-600">Recipient DoS</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {proposal.recipientDosBefore}d -&gt;{' '}
              <span className="text-emerald-700">{proposal.recipientDosAfter}d</span>
            </p>
          </div>
          <div>
            <p className="text-slate-600">Expiry Saved</p>
            <p className="mt-0.5 font-semibold text-teal-800">{proposal.expiryUnitsSaved}u</p>
          </div>
          <div>
            <p className="text-slate-600">Cost Avoided</p>
            <p className="mt-0.5 font-semibold text-emerald-700">
              ${proposal.estimatedCostSavedUsd.toLocaleString()}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <ConstraintCheckItem
          label={`Donor Safety Stock (${proposal.donorDosAfter}d after)`}
          passed={proposal.constraintsPassed.donorSafetyStockPreserved}
        />
        <ConstraintCheckItem
          label="Consumed Before Expiry"
          passed={proposal.constraintsPassed.consumedBeforeExpiry}
        />
        <ConstraintCheckItem
          label={proposal.requiresColdChain ? 'Cold-Chain Verified' : 'Ambient Route OK'}
          passed={proposal.constraintsPassed.coldChainCompatible}
        />
        <ConstraintCheckItem
          label={
            proposal.constraintsPassed.arrivesBeforeStockout
              ? `Transit (${proposal.estimatedTransitDays}d) < Stockout`
              : 'Urgent Express Required'
          }
          passed={proposal.constraintsPassed.arrivesBeforeStockout}
        />
      </div>

      <p className="mt-4 text-sm leading-relaxed text-slate-700">{proposal.explanation}</p>

      <div className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor={`qty-${proposal.id}`}
              className="block text-xs font-medium text-slate-700"
            >
              Transfer Quantity
            </label>
            <input
              id={`qty-${proposal.id}`}
              type="number"
              min={1}
              max={5000}
              disabled={!isCoordinator || isBusy}
              value={qtyValue}
              onChange={(e) => onQtyChange(e.target.value)}
              className="mt-1 min-h-[40px] w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-600"
            />
          </div>
          <p className="pb-2 font-mono text-xs text-slate-600">
            Breakdown: Urgency {proposal.scoreBreakdown.urgency} · Waste{' '}
            {proposal.scoreBreakdown.wasteSaved} · Proximity {proposal.scoreBreakdown.proximity} ·
            Buffer {proposal.scoreBreakdown.donorBuffer}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isCoordinator ? (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={onToggleReject}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isRejecting ? 'Cancel Reject' : 'Reject'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={onApprove}
                aria-label={`Approve transfer of ${proposal.medicineName} from ${proposal.fromFacilityName} to ${proposal.toFacilityName}`}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{isBusy ? 'Approving...' : 'Approve Transfer'}</span>
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Coordinator Approval Required
            </span>
          )}
        </div>
      </div>

      {isCoordinator && isRejecting && (
        <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor={`reject-reason-${proposal.id}`}
              className="block text-xs font-semibold text-slate-700"
            >
              Mandatory Rejection Reason (logged to Audit Trail)
            </label>
            <input
              id={`reject-reason-${proposal.id}`}
              type="text"
              value={rejectReason}
              onChange={(e) => onRejectReasonChange(e.target.value)}
              aria-invalid={rejectError !== null}
              aria-describedby={rejectError ? rejectErrorId : undefined}
              placeholder="e.g., Road closure on east highway; supplier shipment arriving tomorrow"
              className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-500"
            />
            {rejectError && (
              <p id={rejectErrorId} role="alert" className="mt-1 text-xs font-medium text-red-700">
                {rejectError}
              </p>
            )}
          </div>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRejectConfirm}
            className="min-h-[40px] rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50 whitespace-nowrap"
          >
            Confirm Rejection
          </button>
        </div>
      )}
    </article>
  );
}

function ConstraintCheckItem({ label, passed }: { label: string; passed: boolean }) {
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {passed ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
      )}
      <span className={passed ? 'text-slate-700' : 'font-medium text-amber-800'}>{label}</span>
    </div>
  );
}
