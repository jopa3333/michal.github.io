// Contact form delivery via Web3Forms (https://web3forms.com).
// The access key is public by design — Web3Forms expects it in frontend code.
export const CONTACT_ENDPOINT = 'https://api.web3forms.com/submit';
const WEB3FORMS_ACCESS_KEY = '2c499089-03d5-48e7-b5f3-71a503bbe8ab';

const MAX_MESSAGE = 2000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Returns { ok: true } or { ok: false, error: 'empty' | 'email' | 'send' }.
export function validateContact({ message, email }) {
  if (!message || !message.trim()) return { ok: false, error: 'empty' };
  if (email && !EMAIL_RE.test(email.trim())) return { ok: false, error: 'email' };
  return { ok: true };
}

export async function sendContact({ topic, topicLabel, message, email, trap = '' }) {
  const check = validateContact({ message, email });
  if (!check.ok) return check;
  // Honeypot: bots fill hidden fields; treat as sent without delivering.
  if (trap) return { ok: true };
  try {
    const response = await fetch(CONTACT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        access_key: WEB3FORMS_ACCESS_KEY,
        subject: `[Trecord] ${topicLabel || topic || 'Zgłoszenie'}`,
        from_name: 'Trecord — formularz kontaktowy',
        topic: topicLabel || topic || '',
        replyto: email ? String(email).trim().slice(0, 200) : '',
        message: String(message).trim().slice(0, MAX_MESSAGE),
        botcheck: trap,
      }),
    });
    if (!response.ok) return { ok: false, error: 'send' };
    const data = await response.json().catch(() => null);
    if (!data || data.success !== true) return { ok: false, error: 'send' };
    return { ok: true };
  } catch {
    return { ok: false, error: 'send' };
  }
}
