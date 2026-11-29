import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONTACT_ENDPOINT, validateContact, sendContact } from '../../src/contact.js';

describe('contact form validation and sending', () => {
  let fetchMock;
  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('rejects an empty message', async () => {
    expect(validateContact({ message: '   ', email: '' })).toEqual({ ok: false, error: 'empty' });
    expect(await sendContact({ topic: 'bug', message: '   ', email: '' })).toEqual({ ok: false, error: 'empty' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('rejects a malformed reply email', async () => {
    expect(validateContact({ message: 'tekst', email: 'nie-mail' })).toEqual({ ok: false, error: 'email' });
    expect(await sendContact({ topic: 'bug', message: 'tekst', email: 'nie-mail' })).toEqual({ ok: false, error: 'email' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('accepts a missing email', () => {
    expect(validateContact({ message: 'tekst', email: '' })).toEqual({ ok: true });
  });

  it('swallows honeypot submissions without sending', async () => {
    const result = await sendContact({ topic: 'bug', message: 'tekst', email: '', trap: 'bot' });
    expect(result).toEqual({ ok: true });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends to the Web3Forms endpoint and reports success', async () => {
    expect(CONTACT_ENDPOINT).toContain('web3forms');
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: true }) });
    const result = await sendContact({ topic: 'bug', topicLabel: 'Błąd', message: 'tekst', email: 'a@b.co' });
    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe(CONTACT_ENDPOINT);
    expect(options.method).toBe('POST');
    const payload = JSON.parse(options.body);
    expect(payload.access_key).toBeTruthy();
    expect(payload.subject).toBe('[Trecord] Błąd');
    expect(payload.replyto).toBe('a@b.co');
    expect(payload.message).toBe('tekst');
    expect(payload.botcheck).toBe('');
  });

  it('fails with a send error on a non-OK response', async () => {
    fetchMock.mockResolvedValue({ ok: false });
    const result = await sendContact({ topic: 'bug', message: 'tekst', email: 'a@b.co' });
    expect(result).toEqual({ ok: false, error: 'send' });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('fails with a send error when the service reports failure', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ success: false }) });
    const result = await sendContact({ topic: 'bug', message: 'tekst', email: '' });
    expect(result).toEqual({ ok: false, error: 'send' });
  });
});
