import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Lock,
  Send,
  Snowflake,
  XCircle,
} from 'lucide-react';
import type { IntelligenceSnapshot, TransferProposal } from '../../domain/types';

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
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Pharmacist Emergency Request form state
  const defaultFacId = snapshot.scopedFacilityId ?? snapshot.facilities[0]?.id ?? '';
  const [reqMedId, setReqMedId] = useState(snapshot.medicines[0]?.id ?? '');
  const [reqQty, setReqQty] = useState('15');
  const [reqNote, setReqNote] = useState('Emergency ward restock needed prior to supplier delivery');
  const [reqSubmitting, setReqSubmitting] = useState(false);

  const isCoordinator = snapshot.role === 'COORDINATOR';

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
      setActionError('Enter a rejection reason (minimum 3 characters) for audit logging.');
      return;
    }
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

  const handleEmergencySubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedQty = Number.parseInt(reqQty, 10);
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setActionError('Requested quantity must be a positive whole number.');
      return;
    }
    if (reqNote.trim().length < 3) {
      setActionError('Provide a brief operational justification for the transfer request.');
      return;
    }
    setActionError(null);
    setReqSubmitting(true);
    try {
      await onRequestEmergencyTransfer({
        facilityId: defaultFacId,
        medicineId: reqMedId || snapshot.medicines[0]?.id || '',
        requestedQuantity: parsedQty,
        note: reqNote.trim(),
      });
      setActiveTab('audit');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to submit emergency request.');
    } finally {
      setReqSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Smart Resource Redistribution Hub
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Constraint-verified donor-recipient transfer matching with donor safety stock, shelf-life, and cold-chain validation.
          </p>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 self-start"
          role="tablist"
          aria-label="Redistribution views"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'proposals'}
            onClick={() => setActiveTab('proposals')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'proposals'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            AI Proposals ({snapshot.transferProposals.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Trail ({snapshot.auditTrail.length})
          </button>
        </div>
      </div>

      {/* RBAC Notice when Pharmacist persona is active */}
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
              Inter-facility transfer approvals and rejections require District Supply Coordinator authorization (enforced server-side via RBAC). You can submit an emergency transfer request below for coordinator review.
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
              <CheckCircle2
                className="mx-auto h-7 w-7 text-emerald-700"
                aria-hidden="true"
              />
              <h2 className="mt-2 text-base font-semibold text-slate-900">
                No Pending Transfer Proposals
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                All constraint-verified transfers have been processed. Inspect the Audit Trail tab to review approved and rejected decisions.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {snapshot.transferProposals.map((prop) => {
                const isHighlighted = highlightedTransferId === prop.id;
                const isRejecting = rejectingId === prop.id;
                const isBusy = busyId === prop.id;

                return (
                  <article
                    key={prop.id}
                    className={`rounded-lg border bg-white p-5 transition-colors ${
                      isHighlighted ? 'border-teal-700 ring-1 ring-teal-700' : 'border-slate-200'
                    }`}
                  >
                    {/* Header Row */}
                    <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 lg:flex-row lg:items-start lg:justify-between">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-semibold text-teal-800">
                            Match Score {prop.matchScore}/100
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Batch {prop.batchId}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">
                            Exp {prop.batchExpiryDate} ({prop.batchDaysUntilExpiry}d)
                          </span>
                          {prop.requiresColdChain && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 font-medium text-sky-800">
                                <Snowflake className="h-3 w-3" aria-hidden="true" />
                                Cold-Chain Corridor
                              </span>
                            </>
                          )}
                          {prop.urgentExpress && (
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
                          {prop.medicineName} — {prop.quantity} units
                        </h2>
                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-slate-700">
                          <span className="font-medium text-slate-900">
                            {prop.fromFacilityName}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                          <span className="font-medium text-slate-900">
                            {prop.toFacilityName}
                          </span>
                          <span className="font-mono text-xs text-slate-500">
                            ({prop.distanceKm} km · {prop.estimatedTransitDays}d transit)
                          </span>
                        </p>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-5 font-mono text-xs tabular-nums">
                        <div>
                          <p className="text-slate-500">Recipient DoS</p>
                          <p className="mt-0.5 font-semibold text-slate-900">
                            {prop.recipientDosBefore}d -&gt;{' '}
                            <span className="text-emerald-700">{prop.recipientDosAfter}d</span>
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Expiry Saved</p>
                          <p className="mt-0.5 font-semibold text-teal-800">
                            {prop.expiryUnitsSaved}u
                          </p>
                        </div>
                        <div>
                          <p className="text-slate-500">Cost Avoided</p>
                          <p className="mt-0.5 font-semibold text-emerald-700">
                            ${prop.estimatedCostSavedUsd.toLocaleString()}
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Constraint Verification Checklist */}
                    <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      <ConstraintCheckItem
                        label={`Donor Safety Stock (${prop.donorDosAfter}d after)`}
                        passed={prop.constraintsPassed.donorSafetyStockPreserved}
                      />
                      <ConstraintCheckItem
                        label="Consumed Before Expiry"
                        passed={prop.constraintsPassed.consumedBeforeExpiry}
                      />
                      <ConstraintCheckItem
                        label={
                          prop.requiresColdChain
                            ? 'Cold-Chain Verified'
                            : 'Ambient Route OK'
                        }
                        passed={prop.constraintsPassed.coldChainCompatible}
                      />
                      <ConstraintCheckItem
                        label={
                          prop.constraintsPassed.arrivesBeforeStockout
                            ? `Transit (${prop.estimatedTransitDays}d) < Stockout`
                            : 'Urgent Express Required'
                        }
                        passed={prop.constraintsPassed.arrivesBeforeStockout}
                      />
                    </div>

                    {/* Causal Explanation */}
                    <p className="mt-4 text-sm leading-relaxed text-slate-700">
                      {prop.explanation}
                    </p>

                    {/* Coordinator Action Bar */}
                    <div className="mt-5 flex flex-col gap-3 border-t border-slate-200 pt-4 sm:flex-row sm:items-end sm:justify-between">
                      <div className="flex items-end gap-3">
                        <div>
                          <label
                            htmlFor={`qty-${prop.id}`}
                            className="block text-xs font-medium text-slate-600"
                          >
                            Transfer Quantity
                          </label>
                          <input
                            id={`qty-${prop.id}`}
                            type="number"
                            min={1}
                            max={5000}
                            disabled={!isCoordinator || isBusy}
                            value={qtyEdits[prop.id] ?? String(prop.quantity)}
                            onChange={(e) =>
                              setQtyEdits((prev) => ({ ...prev, [prop.id]: e.target.value }))
                            }
                            className="mt-1 w-28 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-sm tabular-nums text-slate-900 disabled:bg-slate-100 disabled:text-slate-500"
                          />
                        </div>
                        <p className="pb-2 font-mono text-xs text-slate-500">
                          Breakdown: Urgency {prop.scoreBreakdown.urgency} · Waste{' '}
                          {prop.scoreBreakdown.wasteSaved} · Proximity{' '}
                          {prop.scoreBreakdown.proximity} · Buffer{' '}
                          {prop.scoreBreakdown.donorBuffer}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {isCoordinator ? (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => {
                                setRejectingId(isRejecting ? null : prop.id);
                                setRejectReason('');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isRejecting ? 'Cancel Reject' : 'Reject'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApprove(prop)}
                              aria-label={`Approve transfer of ${prop.medicineName} from ${prop.fromFacilityName} to ${prop.toFacilityName}`}
                              className="inline-flex items-center gap-1.5 rounded-md bg-teal-700 px-4 py-2 text-xs font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
                            >
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>{isBusy ? 'Approving...' : 'Approve Transfer'}</span>
                            </button>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500">
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                            Coordinator Approval Required
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Mandatory Rejection Reason Form */}
                    {isCoordinator && isRejecting && (
                      <div className="mt-4 flex flex-col gap-2 border-t border-slate-200 pt-4 sm:flex-row sm:items-end">
                        <div className="flex-1">
                          <label
                            htmlFor={`reject-reason-${prop.id}`}
                            className="block text-xs font-semibold text-slate-700"
                          >
                            Mandatory Rejection Reason (logged to Audit Trail)
                          </label>
                          <input
                            id={`reject-reason-${prop.id}`}
                            type="text"
                            value={rejectReason}
                            onChange={(e) => setRejectReason(e.target.value)}
                            placeholder="e.g., Road closure on east highway; supplier shipment arriving tomorrow"
                            className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRejectConfirm(prop.id)}
                          className="rounded-md bg-red-700 px-4 py-2 text-xs font-medium text-white hover:bg-red-800 disabled:opacity-50 whitespace-nowrap"
                        >
                          Confirm Rejection
                        </button>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}

          {/* Pharmacist Emergency Transfer Request Form */}
          {!isCoordinator && (
            <section
              aria-labelledby="emergency-request-heading"
              className="rounded-lg border border-slate-200 bg-white p-5"
            >
              <h2
                id="emergency-request-heading"
                className="text-base font-semibold text-slate-900"
              >
                Request Emergency Inter-Facility Transfer
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                Submit a priority transfer request to the District Supply Coordinator for your facility.
              </p>

              <form
                onSubmit={handleEmergencySubmit}
                className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end"
              >
                <div className="sm:col-span-4">
                  <label
                    htmlFor="req-med"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Medicine
                  </label>
                  <select
                    id="req-med"
                    value={reqMedId || snapshot.medicines[0]?.id || ''}
                    onChange={(e) => setReqMedId(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  >
                    {snapshot.medicines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label
                    htmlFor="req-qty"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Units Needed
                  </label>
                  <input
                    id="req-qty"
                    type="number"
                    min={1}
                    max={5000}
                    value={reqQty}
                    onChange={(e) => setReqQty(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label
                    htmlFor="req-note"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Clinical / Operational Justification
                  </label>
                  <input
                    id="req-note"
                    type="text"
                    value={reqNote}
                    onChange={(e) => setReqNote(e.target.value)}
                    className="mt-1 block w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                  />
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={reqSubmitting}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{reqSubmitting ? 'Sending...' : 'Request'}</span>
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      ) : (
        /* Audit Trail & Completed Transfers */
        <div className="space-y-6">
          {snapshot.completedTransfers.length > 0 && (
            <section
              aria-labelledby="completed-transfers-heading"
              className="overflow-x-auto rounded-lg border border-slate-200 bg-white"
            >
              <div className="border-b border-slate-200 px-5 py-4">
                <h2
                  id="completed-transfers-heading"
                  className="text-base font-semibold text-slate-900"
                >
                  Processed Transfer Decisions
                </h2>
              </div>
              <table className="w-full border-collapse text-left text-sm">
                <caption className="sr-only">Approved and rejected inter-facility transfers</caption>
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                    <th scope="col" className="px-4 py-3">Status</th>
                    <th scope="col" className="px-4 py-3">Medicine &amp; Batch</th>
                    <th scope="col" className="px-4 py-3">Route</th>
                    <th scope="col" className="px-4 py-3 text-right">Quantity</th>
                    <th scope="col" className="px-4 py-3">Decision &amp; Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {snapshot.completedTransfers.map((tr) => (
                    <tr key={`${tr.id}-${tr.timestamp}`}>
                      <td className="px-4 py-3 font-mono text-xs font-semibold">
                        <span
                          className={
                            tr.status === 'APPROVED' ? 'text-emerald-700' : 'text-red-700'
                          }
                        >
                          {tr.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{tr.medicineName}</p>
                        <p className="font-mono text-xs text-slate-500">Batch {tr.batchId}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {tr.fromFacilityName} -&gt; {tr.toFacilityName}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs font-semibold tabular-nums text-slate-900">
                        {tr.quantity}u
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        <p className="font-medium text-slate-800">{tr.decidedBy}</p>
                        <p className="mt-0.5">{tr.decisionReason}</p>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          <section
            aria-labelledby="audit-log-heading"
            className="rounded-lg border border-slate-200 bg-white"
          >
            <div className="border-b border-slate-200 px-5 py-4">
              <h2
                id="audit-log-heading"
                className="text-base font-semibold text-slate-900"
              >
                Immutable Governance Audit Trail
              </h2>
            </div>
            <ol className="divide-y divide-slate-200">
              {snapshot.auditTrail.map((entry) => (
                <li key={entry.id} className="px-5 py-3.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-mono font-semibold text-slate-800">
                      {entry.action}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{entry.actorLabel}</span>
                    <span aria-hidden="true">·</span>
                    <time className="font-mono">{entry.timestamp.replace('T', ' ').slice(0, 19)} UTC</time>
                  </div>
                  <p className="mt-1 text-sm font-medium text-slate-900">{entry.summary}</p>
                  <p className="mt-0.5 text-xs text-slate-600">{entry.details}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
}

function ConstraintCheckItem({
  label,
  passed,
}: {
  label: string;
  passed: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 text-xs">
      {passed ? (
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
      ) : (
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
      )}
      <span className={passed ? 'text-slate-700' : 'font-medium text-amber-800'}>
        {label}
      </span>
    </div>
  );
}
