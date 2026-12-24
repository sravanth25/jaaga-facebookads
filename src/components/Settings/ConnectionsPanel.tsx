import React from 'react';
import type { ConnectionSettings } from '../../types';
import { card } from '../../lib/ui';
import { CodeBlock } from '../SiteCheck/SiteCheckSection';

export const ConnectionsPanel: React.FC<{ settings: ConnectionSettings | null }> = ({ settings }) => {
  if (!settings?.ready) return null;
  const rows: Array<[string, boolean, string]> = [
    ['META_APP_SECRET', settings.ready.appSecret, 'WhatsApp leads, and proof that events really come from Meta'],
    ['META_DATASET_ID', settings.ready.dataset, 'Sending best leads to Meta'],
    ['GEMINI_API_KEY', settings.ready.gemini, 'AI ad drafts and the Ask AI button'],
    ['LEADS_SHEET_PUBHTML_URL', settings.ready.sheet, 'Google Sheet leads, every 15 minutes'],
    ['WEBSITE_ORIGINS', !!settings.websiteOrigins, 'Website enquiry form'],
  ];
  return (
    <>
      <div className={card}>
        <h3 className="text-base font-bold">What is connected</h3>
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {rows.map(([key, ok, use]) => (
            <li key={key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span><code className="font-mono font-bold">{key}</code> <span className="text-slate-500 dark:text-slate-400">{use}</span></span>
              <span className={`font-bold ${ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}`}>{ok ? 'Ready' : 'Missing'}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${card} text-xs space-y-2`}>
        <h3 className="text-base font-bold">WhatsApp leads</h3>
        <p>In your Meta app, open WhatsApp, then Configuration. Paste this Callback URL, use the same Verify Token as above, and subscribe to <code className="font-mono">messages</code>.</p>
        <CodeBlock code={settings.whatsappWebhookUrl} />
      </div>
      <div className={`${card} text-xs space-y-2`}>
        <h3 className="text-base font-bold">Website enquiry form</h3>
        <p>Paste this where the form should appear. It works only on websites listed in WEBSITE_ORIGINS{settings.websiteOrigins ? ` (now: ${settings.websiteOrigins})` : ''}.</p>
        <CodeBlock code={`<script src="${settings.appUrl}/api/public/form.js" data-button="Send enquiry" data-color="#2563eb"></script>`} />
      </div>
    </>
  );
};
