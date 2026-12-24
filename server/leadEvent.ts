import crypto from 'crypto';
import { MetaLead } from '../src/types';

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function buildLeadEvent(lead: MetaLead, now: number) {
  const phone = (lead.phone || '').replace(/\D/g, '');
  const email = (lead.email || '').trim().toLowerCase();
  return {
    event_name: 'Qualified Lead',
    event_time: Math.floor(now / 1000),
    event_id: `${lead.id}_qualified`, // Meta drops repeats with the same ID
    action_source: 'system_generated',
    user_data: {
      lead_id: lead.id,
      ...(phone.length >= 8 ? { ph: [sha256(phone)] } : {}),
      ...(/\S+@\S+\.\S+/.test(email) ? { em: [sha256(email)] } : {}),
    },
    custom_data: { event_source: 'crm', lead_event_source: 'Jaaga Dashboard' },
  };
}

/** lead_id must be a JSON number, but 17 digits is too long for a JavaScript number, so write it as raw digits. */
export const eventsToJson = (events: any[]) => JSON.stringify(events).replace(/"lead_id":"(\d+)"/g, '"lead_id":$1');
