import React, { useState } from 'react';
import { CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { api } from '../../lib/api';
import { card, errorBox, input, primary, secondary } from '../../lib/ui';

interface Check { key: string; label: string; state: 'ok' | 'problem' | 'unknown'; detail: string; fix?: string; code?: string }

const ICON = {
  ok: <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Good" />,
  problem: <XCircle className="h-5 w-5 shrink-0 text-rose-600" aria-label="Problem" />,
  unknown: <HelpCircle className="h-5 w-5 shrink-0 text-amber-600" aria-label="Check this" />,
};

export const CodeBlock: React.FC<{ code: string }> = ({ code }) => {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-2 space-y-2">
      <pre className="max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-[11px] text-slate-100">{code}</pre>
      <button
        type="button"
        className={secondary}
        onClick={async () => {
          await navigator.clipboard.writeText(code);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        {copied ? 'Copied' : 'Copy code'}
      </button>
    </div>
  );
};

export const SiteCheckSection: React.FC = () => {
  const [url, setUrl] = useState('');
  const [result, setResult] = useState<{ url: string; checks: Check[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      setResult(await api('/site-check', { body: { url } }));
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const problems = result?.checks.filter((c) => c.state === 'problem').length || 0;
  return (
    <div className="p-3.5 sm:p-5 lg:p-6 space-y-4 max-w-3xl mx-auto w-full">
      <form onSubmit={run} className={`${card} space-y-3`}>
        <label className="block space-y-1 text-sm font-bold">
          <span>Your website</span>
          <input className={input} required placeholder="mybusiness.com" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        <p className="text-xs text-slate-600 dark:text-slate-400">Use the exact page your ads open. This checks one page and does not change your website.</p>
        <button className={primary} disabled={busy}>{busy ? 'Checking...' : 'Find problems'}</button>
      </form>
      {error && <p role="alert" className={errorBox}>{error}</p>}
      {result && (
        <div className={card}>
          <h2 className="text-base font-bold">{problems ? `${problems} ${problems === 1 ? 'problem' : 'problems'} found` : 'No problems found'}</h2>
          <p className="break-all text-xs text-slate-500">{result.url}</p>
          <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
            {result.checks.map((c) => (
              <li key={c.key} className="flex gap-3 py-3">
                {ICON[c.state]}
                <div className="min-w-0 flex-1 text-xs">
                  <div className="text-sm font-semibold">{c.label}</div>
                  <div className="break-words text-slate-600 dark:text-slate-400">{c.detail}</div>
                  {c.fix && <div className="mt-1"><strong>How to fix:</strong> {c.fix}</div>}
                  {c.code && <CodeBlock code={c.code} />}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
