import { config, mailEnabled } from './config';

/** Sends through Resend's HTTPS API. Returns false (never pretends) when email isn't configured or fails. */
export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!mailEnabled()) return false;
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.mailFrom, to: [to], subject, text }),
    });
    if (!r.ok) console.error('Mail provider rejected message', r.status);
    return r.ok;
  } catch (e) { console.error('Mail send failed'); return false; }
}
