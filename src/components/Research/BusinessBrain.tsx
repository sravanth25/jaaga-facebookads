import React, { useEffect, useState } from 'react';
import { api } from './shared';

const FIELDS = [
  ['business', 'What does your business do? *', 'e.g. We design and build modular kitchens in Hyderabad'],
  ['audience', 'Who do you sell to? *', 'e.g. Couples who just bought a 2–3 BHK flat, 28–45'],
  ['offer', 'What is your offer?', 'e.g. Free 3D design, installed in 30 days, EMI available'],
  ['pains', 'What frustrates them, or what do they want?', 'e.g. Contractors who miss deadlines and hidden costs'],
  ['proof', 'What proof do you have?', 'Only true facts: number of customers, reviews, years, guarantees'],
  ['voice', 'Language and tone', 'e.g. Simple English with some Telugu, friendly, no hype'],
] as const;
type Brain = Partial<Record<(typeof FIELDS)[number][0], string>>;

export const BusinessBrain: React.FC = () => {
  const [brain, setBrain] = useState<Brain | null>(null);
  const [status, setStatus] = useState('');

  useEffect(() => {
    api<Brain>('/brain').then(setBrain).catch((e) => setStatus(e.message));
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('Saving…');
    try {
      setBrain(await api<Brain>('/brain', 'PUT', brain));
      setStatus('Saved. New adaptations will use this.');
    } catch (err: any) {
      setStatus(err.message);
    }
  };

  return (
    <form onSubmit={submit} className="max-w-2xl space-y-4">
      <p className="text-sm text-slate-500">
        “Adapt to my business” uses these answers to turn a competitor’s hook into your own ad. It only uses what you write here.
      </p>
      {brain && FIELDS.map(([key, label, placeholder]) => (
        <label key={key} className="block text-xs font-semibold">
          {label}
          <textarea
            rows={2}
            maxLength={3000}
            required={label.endsWith('*')}
            value={brain[key] || ''}
            placeholder={placeholder}
            onChange={(e) => { setBrain({ ...brain, [key]: e.target.value }); setStatus(''); }}
            className="mt-1.5 w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-normal placeholder:text-slate-400"
          />
        </label>
      ))}
      <div className="flex items-center gap-3">
        <button disabled={!brain} className="rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5">Save</button>
        <span role="status" className="text-xs text-slate-500">{status}</span>
      </div>
    </form>
  );
};
