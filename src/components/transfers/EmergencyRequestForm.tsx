import { useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { Medicine } from '../../domain/types';

interface EmergencyRequestFormProps {
  facilityId: string;
  medicines: readonly Medicine[];
  onSubmit: (params: {
    facilityId: string;
    medicineId: string;
    requestedQuantity: number;
    note: string;
  }) => Promise<void>;
}

export function EmergencyRequestForm({
  facilityId,
  medicines,
  onSubmit,
}: EmergencyRequestFormProps) {
  const [medId, setMedId] = useState(medicines[0]?.id ?? '');
  const [qty, setQty] = useState('15');
  const [note, setNote] = useState('Emergency ward restock needed prior to supplier delivery');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedQty = Number.parseInt(qty, 10);
    if (!Number.isInteger(parsedQty) || parsedQty <= 0) {
      setError('Requested quantity must be a positive whole number.');
      return;
    }
    if (note.trim().length < 3) {
      setError('Provide a brief operational justification for the transfer request.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit({
        facilityId,
        medicineId: medId || medicines[0]?.id || '',
        requestedQuantity: parsedQty,
        note: note.trim(),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit emergency request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="emergency-request-heading"
      className="rounded-lg border border-slate-200 bg-white p-5"
    >
      <h2 id="emergency-request-heading" className="text-base font-semibold text-slate-900">
        Request Emergency Inter-Facility Transfer
      </h2>
      <p className="mt-0.5 text-xs text-slate-600">
        Submit a priority transfer request to the District Supply Coordinator for your facility.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end"
      >
        <div className="sm:col-span-4">
          <label htmlFor="req-med" className="block text-xs font-semibold text-slate-700">
            Medicine
          </label>
          <select
            id="req-med"
            value={medId || medicines[0]?.id || ''}
            onChange={(e) => setMedId(e.target.value)}
            className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="req-qty" className="block text-xs font-semibold text-slate-700">
            Units Needed
          </label>
          <input
            id="req-qty"
            type="number"
            min={1}
            max={5000}
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            aria-invalid={error !== null}
            aria-describedby={error ? 'emergency-req-error' : undefined}
            className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900"
          />
        </div>

        <div className="sm:col-span-4">
          <label htmlFor="req-note" className="block text-xs font-semibold text-slate-700">
            Clinical / Operational Justification
          </label>
          <input
            id="req-note"
            type="text"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            aria-invalid={error !== null}
            aria-describedby={error ? 'emergency-req-error' : undefined}
            className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3 py-2 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{submitting ? 'Sending...' : 'Request'}</span>
          </button>
        </div>
      </form>

      {error && (
        <p id="emergency-req-error" role="alert" className="mt-3 text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
