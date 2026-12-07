import { useState, type FormEvent } from 'react';
import { PlusCircle } from 'lucide-react';
import type { Facility, Medicine } from '../../domain/types';

interface LocalStockLogFormProps {
  facility: Facility;
  medicines: readonly Medicine[];
  onSubmitUpdate: (params: {
    facilityId: string;
    medicineId: string;
    updateType: 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT';
    units: number;
    note: string;
  }) => Promise<void>;
}

export function LocalStockLogForm({ facility, medicines, onSubmitUpdate }: LocalStockLogFormProps) {
  const [medicineId, setMedicineId] = useState(medicines[0]?.id ?? '');
  const [updateType, setUpdateType] = useState<'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT'>(
    'CONSUMPTION_SPIKE'
  );
  const [units, setUnits] = useState('5');
  const [note, setNote] = useState('Sudden outpatient ward demand spike');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const parsedUnits = Number.parseInt(units, 10);
    if (!Number.isInteger(parsedUnits) || parsedUnits <= 0) {
      setError('Enter a valid positive whole number of units.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmitUpdate({
        facilityId: facility.id,
        medicineId: medicineId || medicines[0]?.id || '',
        updateType,
        units: parsedUnits,
        note: note.trim() || 'Local pharmacy update',
      });
      setUnits('5');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log inventory update.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="pharmacist-log-heading"
      className="rounded-lg border border-slate-200 bg-white lg:col-span-5"
    >
      <div className="border-b border-slate-200 px-5 py-4">
        <h2 id="pharmacist-log-heading" className="text-base font-semibold text-slate-900">
          Local Pharmacy Stock &amp; Surge Log
        </h2>
        <p className="mt-0.5 text-xs text-slate-600">
          Report sudden consumption spikes or log stock receipts for {facility.shortName}.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4 p-5">
        <div>
          <label htmlFor="ph-medicine" className="block text-xs font-semibold text-slate-700">
            Medicine
          </label>
          <select
            id="ph-medicine"
            value={medicineId || medicines[0]?.id || ''}
            onChange={(e) => setMedicineId(e.target.value)}
            className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          >
            {medicines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="ph-update-type" className="block text-xs font-semibold text-slate-700">
              Event Type
            </label>
            <select
              id="ph-update-type"
              value={updateType}
              onChange={(e) =>
                setUpdateType(e.target.value as 'CONSUMPTION_SPIKE' | 'STOCK_RECEIPT')
              }
              className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="CONSUMPTION_SPIKE">Consumption Spike (-)</option>
              <option value="STOCK_RECEIPT">Stock Receipt (+)</option>
            </select>
          </div>

          <div>
            <label htmlFor="ph-units" className="block text-xs font-semibold text-slate-700">
              Units
            </label>
            <input
              id="ph-units"
              type="number"
              min={1}
              max={5000}
              value={units}
              onChange={(e) => setUnits(e.target.value)}
              aria-invalid={error !== null}
              aria-describedby={error ? 'ph-log-error' : undefined}
              className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-sm tabular-nums text-slate-900"
              required
            />
          </div>
        </div>

        <div>
          <label htmlFor="ph-note" className="block text-xs font-semibold text-slate-700">
            Operational Note
          </label>
          <input
            id="ph-note"
            type="text"
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="mt-1 block min-h-[40px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
          />
        </div>

        {error && (
          <p id="ph-log-error" role="alert" className="text-xs font-medium text-red-700">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-teal-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors"
        >
          <PlusCircle className="h-4 w-4" aria-hidden="true" />
          <span>{submitting ? 'Updating Telemetry...' : 'Record Local Update'}</span>
        </button>
      </form>
    </section>
  );
}
