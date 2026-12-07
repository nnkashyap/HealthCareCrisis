import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquareText, Send, X } from 'lucide-react';
import type { IntelligenceSnapshot } from '../../domain/types';
import { querySupplyAssistant } from '../../lib/api';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  citations?: string[];
  mode?: string;
}

interface AssistantDrawerProps {
  open: boolean;
  snapshot: IntelligenceSnapshot;
  activePage: 'overview' | 'forecasts' | 'expiry' | 'transfers' | 'procurement';
  selectedFacilityId: string | null;
  selectedMedicineId: string | null;
  onClose: () => void;
  onAnnounce: (msg: string) => void;
}

export function AssistantDrawer({
  open,
  snapshot,
  activePage,
  selectedFacilityId,
  selectedMedicineId,
  onClose,
  onAnnounce,
}: AssistantDrawerProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'Ask about predicted stockouts, FEFO batch expiry risks, redistribution constraint checks, or procurement savings. Every response is grounded in live computed inventory telemetry.',
      citations: [`Context: ${snapshot.datasetName} · ${snapshot.role}`],
    },
  ]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  if (!open) return null;

  const firstFac = snapshot.facilities[0]?.shortName ?? 'Facility A';
  const firstMed = snapshot.medicines[0]?.name.split('(')[0]?.trim() ?? 'Medicine X';

  const quickPrompts = [
    `Why is ${firstFac} at risk for ${firstMed}?`,
    'Summarize urgent approvals for today',
    'Which batches have the highest expiry waste risk?',
    `What happens if demand doubles at ${firstFac}?`,
  ];

  const sendQuery = async (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 2 || loading) return;

    setError(null);
    setInput('');
    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, sender: 'user', text: trimmed },
    ]);
    setLoading(true);

    try {
      const reply = await querySupplyAssistant({
        dataset: snapshot.datasetId,
        role: snapshot.role,
        scopedFacilityId: snapshot.scopedFacilityId,
        activePage,
        selectedFacilityId,
        selectedMedicineId,
        message: trimmed,
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: reply.answer,
          citations: reply.citations,
          mode: reply.mode,
        },
      ]);
      onAnnounce('Supply intelligence copilot response received.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach assistant.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendQuery(input);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/40"
      role="dialog"
      aria-modal="true"
      aria-labelledby="assistant-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="flex h-full w-full max-w-lg flex-col border-l border-slate-200 bg-white">
        {/* Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2">
            <MessageSquareText className="h-4 w-4 text-teal-800" aria-hidden="true" />
            <div>
              <h2
                id="assistant-drawer-title"
                className="text-base font-semibold text-slate-900"
              >
                Supply Intelligence Copilot
              </h2>
              <p className="text-xs text-slate-500">
                {snapshot.datasetName} ·{' '}
                {snapshot.role === 'COORDINATOR'
                  ? 'Coordinator Scope'
                  : `Pharmacist (${snapshot.scopedFacilityId ?? 'Local'})`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Supply Intelligence Copilot"
            className="inline-flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Quick Prompts */}
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3">
          <p className="text-[11px] font-semibold text-slate-600">
            Suggested Context Queries
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {quickPrompts.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={loading}
                onClick={() => void sendQuery(prompt)}
                className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-left text-xs text-slate-700 hover:border-teal-700 hover:text-teal-900 transition-colors"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Message Stream */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5" aria-live="polite">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={
                msg.sender === 'user'
                  ? 'ml-8 rounded-md bg-teal-700 px-3.5 py-2.5 text-sm text-white'
                  : 'mr-4 rounded-md border border-slate-200 bg-slate-50/70 px-3.5 py-3 text-sm text-slate-800'
              }
            >
              <p className="whitespace-pre-line leading-relaxed">{msg.text}</p>
              {msg.citations && msg.citations.length > 0 && (
                <div className="mt-2.5 border-t border-slate-200 pt-2 font-mono text-[11px] text-slate-600">
                  {msg.citations.join('  ·  ')}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="mr-4 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-500">
              Analyzing live inventory telemetry...
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs font-medium text-red-700">
              {error}
            </p>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input Form + Logistics Disclaimer */}
        <div className="border-t border-slate-200 bg-white p-4">
          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <label htmlFor="copilot-query-input" className="sr-only">
              Ask a supply-chain logistics question
            </label>
            <input
              ref={inputRef}
              id="copilot-query-input"
              type="text"
              maxLength={500}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about stockouts, FEFO batches, or transfers..."
              className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={loading || input.trim().length < 2}
              aria-label="Send question to copilot"
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-md bg-teal-700 px-3.5 text-sm font-medium text-white hover:bg-teal-800 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Send className="h-4 w-4" aria-hidden="true" />
              <span>Ask</span>
            </button>
          </form>
          <p className="mt-2 text-[11px] text-slate-500">
            Decision support for inventory logistics only — not clinical or prescribing advice.
          </p>
        </div>
      </aside>
    </div>
  );
}
