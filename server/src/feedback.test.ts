import { describe, expect, it } from 'vitest';

import { buildFeedbackEmail, FEEDBACK_MAX, parseFeedback } from './feedback';

describe('parseFeedback', () => {
  it('rejects a non-object body', () => {
    expect(parseFeedback(null)).toEqual({ ok: false, error: 'invalid body' });
    expect(parseFeedback('x')).toEqual({ ok: false, error: 'invalid body' });
  });

  it('rejects empty or whitespace text', () => {
    expect(parseFeedback({}).ok).toBe(false);
    expect(parseFeedback({ text: '   ' }).ok).toBe(false);
  });

  it('takes a note right up to the cap, spaces around it aside, and nothing past it', () => {
    const longest = 'a'.repeat(FEEDBACK_MAX);
    expect(parseFeedback({ text: `  ${longest}\n` })).toEqual({ ok: true, text: longest, context: undefined, aiAllowed: false });
    expect(parseFeedback({ text: `${longest}a` })).toEqual({ ok: false, error: 'text is too long' });
  });

  it('trims and accepts valid text', () => {
    expect(parseFeedback({ text: '  hello  ' })).toEqual({ ok: true, text: 'hello', context: undefined, aiAllowed: false });
  });

  it('keeps an optional context, capped at 200', () => {
    expect(parseFeedback({ text: 'hi', context: '  web  ' })).toEqual({ ok: true, text: 'hi', context: 'web', aiAllowed: false });
    const long = parseFeedback({ text: 'hi', context: 'x'.repeat(500) });
    expect(long.ok).toBe(true);
    if (long.ok) expect(long.context).toBe('x'.repeat(200));
  });

  it('lets the note check use AI only when the sender says ai: true (an older client sends nothing)', () => {
    const on = parseFeedback({ text: 'hi', ai: true });
    const off = parseFeedback({ text: 'hi', ai: 'yes' });
    expect(on.ok && on.aiAllowed).toBe(true);
    expect(off.ok && off.aiAllowed).toBe(false);
  });
});

describe('buildFeedbackEmail', () => {
  const base = { from: 'feedback@doubledone.app', to: 'inbox@example.com', uuid: 'uuid-1', date: 'Mon, 23 Jun 2026 00:00:00 GMT' };

  function decodeBody(raw: string): string {
    const body = raw.split('\r\n\r\n')[1] ?? '';
    const bin = atob(body.replace(/\r\n/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  }

  it('sets the standard headers', () => {
    const raw = buildFeedbackEmail({ ...base, text: 'hello' });
    expect(raw).toContain('From: DoubleDone feedback <feedback@doubledone.app>');
    expect(raw).toContain('To: inbox@example.com');
    expect(raw).toContain('Subject: DoubleDone feedback');
    expect(raw).toContain('Message-ID: <uuid-1@doubledone.app>');
    expect(raw).toContain('Content-Transfer-Encoding: base64');
  });

  it('round-trips unicode in the body', () => {
    const text = 'Love it 🎉, the café is lovely ✨';
    expect(decodeBody(buildFeedbackEmail({ ...base, text }))).toBe(text);
  });

  it('appends the context line when present', () => {
    expect(decodeBody(buildFeedbackEmail({ ...base, text: 'hi', context: 'web' }))).toBe('hi\r\n\r\n--\r\nSent from web');
  });
});
