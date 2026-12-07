import type { AuditEntry, TransferProposal } from '../../domain/types';

interface AuditTrailPanelProps {
  completedTransfers: readonly TransferProposal[];
  auditTrail: readonly AuditEntry[];
}

export function AuditTrailPanel({ completedTransfers, auditTrail }: AuditTrailPanelProps) {
  return (
    <div className="space-y-6">
      {completedTransfers.length > 0 && (
        <section
          aria-labelledby="completed-transfers-heading"
          className="overflow-x-auto rounded-lg border border-slate-200 bg-white"
        >
          <div className="border-b border-slate-200 px-5 py-4">
            <h2 id="completed-transfers-heading" className="text-base font-semibold text-slate-900">
              Processed Transfer Decisions
            </h2>
          </div>
          <table className="w-full border-collapse text-left text-sm">
            <caption className="sr-only">Approved and rejected inter-facility transfers</caption>
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Medicine &amp; Batch
                </th>
                <th scope="col" className="px-4 py-3">
                  Route
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Quantity
                </th>
                <th scope="col" className="px-4 py-3">
                  Decision &amp; Reason
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {completedTransfers.map((tr) => (
                <tr key={`${tr.id}-${tr.timestamp}`}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <span
                      className={tr.status === 'APPROVED' ? 'text-emerald-700' : 'text-red-700'}
                    >
                      {tr.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900">{tr.medicineName}</p>
                    <p className="font-mono text-xs text-slate-600">Batch {tr.batchId}</p>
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
          <h2 id="audit-log-heading" className="text-base font-semibold text-slate-900">
            Immutable Governance Audit Trail
          </h2>
        </div>
        <ol className="divide-y divide-slate-200">
          {auditTrail.map((entry) => (
            <li key={entry.id} className="px-5 py-3.5">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <span className="font-mono font-semibold text-slate-800">{entry.action}</span>
                <span aria-hidden="true">·</span>
                <span>{entry.actorLabel}</span>
                <span aria-hidden="true">·</span>
                <time className="font-mono">
                  {entry.timestamp.replace('T', ' ').slice(0, 19)} UTC
                </time>
              </div>
              <p className="mt-1 text-sm font-medium text-slate-900">{entry.summary}</p>
              <p className="mt-0.5 text-xs text-slate-600">{entry.details}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
