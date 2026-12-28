import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import { fitNote, meetsFloor, NOTE_MAX, readMonthAnswer, readNoteReply, RECEIPT_FRESH_MS, sendNote, setLastNoteOutcome, takeLastNoteOutcome } from './note';

vi.mock('./supabase', () => ({ authHeader: async () => null })); // hoisted above the import by vitest

describe('the floor (mirrored in server/src/gifts.ts, same vectors)', () => {
  it.each(['Love it', 'Mi piace', 'Très bien', 'Tagesübersicht', 'The Later folds are lovely, thank you'])('passes %j', (t) => {
    expect(meetsFloor(t)).toBe(true);
  });
  it.each(['', 'ok', 'great', 'asdfghjkl', 'hi hi', '!!! ??? 123 456'])('stops %j', (t) => {
    expect(meetsFloor(t)).toBe(false);
  });
  // An address left for a reply is not words (2026-12-28). These two lists are the same in both suites.
  it.each([
    'Love it jane@example.com',
    'Email me: jane@example.com',
    'I use it @ work',
    'Instagram @doubledoneapp',
    'Love @doubledone.app',
    'Mastodon @jane@mastodon.social',
    'jane@example.com,love it',
    'YouTube: https://www.youtube.com/@someone',
    'Gracias amig@s',
    'Mil gracias, chic@s.',
    'とても気に入っています。返信はjane@example.comまでお願いします。',
    '我很喜欢这个应用，请回复jane@example.com谢谢',
  ])('passes %j', (t) => {
    expect(meetsFloor(t)).toBe(true);
  });
  it.each([
    'jane@example.com',
    'ok jane.smith+list@mail.example.com',
    '<jane@example.com>',
    'jane＠example.com',
    'zoé@exemple.fr',
    'jürgen.groß@beispiel.de',
    'info@müller.de',
    'jane﹫example.com',
    'jane@example.com,bob@example.com',
  ])('stops %j', (t) => {
    expect(meetsFloor(t)).toBe(false);
  });
  // The app counts again at every letter. Nearly four times the longest note, so a count whose time grows with the
  // square of the length (the {1,64} gone, say) takes seconds here instead of hiding in a few milliseconds.
  it('takes time in step with the length of the note', () => {
    const started = performance.now();
    for (const t of ['a'.repeat(60_000), 'a@'.repeat(30_000), 'a@b.'.repeat(15_000), '@'.repeat(60_000)]) meetsFloor(t);
    expect(performance.now() - started).toBeLessThan(500);
  });
});

// Until 2026-12-28 the box had no limit and the server stopped at 4,000, so a long note could never be sent and the app
// said to try again.
describe('the longest note', () => {
  const read = (path: string) => readFileSync(join(__dirname, path), 'utf8');

  it('is one number in the app and on the server, so a note the box holds is never turned away', () => {
    const server = read('../../../server/src/feedback.ts').match(/export const FEEDBACK_MAX = ([\d_]+);/);
    expect(Number(server?.[1].replace(/_/g, ''))).toBe(NOTE_MAX);
  });

  it('leaves a note that fits exactly as it was written', () => {
    for (const t of ['', 'Love it', '  two  spaces \n', 'a'.repeat(NOTE_MAX), `${'a'.repeat(NOTE_MAX - 2)}😀`]) expect(fitNote(t)).toBe(t);
  });

  it('stops a longer one there, and never through the middle of an emoji', () => {
    expect(fitNote('a'.repeat(NOTE_MAX + 1))).toBe('a'.repeat(NOTE_MAX));
    expect(fitNote(`${'a'.repeat(NOTE_MAX - 1)}😀`)).toBe('a'.repeat(NOTE_MAX - 1));
  });

  // Read from the source, because the suite renders no screens. Both ways into the box: what is typed or pasted, and a
  // saved draft, which a limit on the box itself does not touch.
  it('holds on the note screen, for what is typed or pasted and for a draft that comes back', () => {
    const screen = read('../app/note.tsx');
    expect(screen).toContain('maxLength={NOTE_MAX}');
    expect(screen).toContain('const next = fitNote(typed);\n    setText(next);');
    expect(screen).toContain('setText((now) => (now ? now : fitNote(d)))');
    expect(screen.match(/setText\(/g)).toHaveLength(2);
  });
});

describe('reading the eligibility answer', () => {
  it('only a 200 with a boolean canGet is an answer', () => {
    expect(readMonthAnswer(200, { canGet: true })).toBe('yes');
    expect(readMonthAnswer(200, { canGet: false })).toBe('no');
    expect(readMonthAnswer(503, { error: 'unavailable' })).toBe('unknown');
    expect(readMonthAnswer(200, 'doubledone-ai')).toBe('unknown'); // an older deploy's catch-all
    expect(readMonthAnswer(200, null)).toBe('unknown');
  });
});

describe('reading the send reply', () => {
  it('ok only on a real { ok: true }, with the end when a month was given', () => {
    expect(readNoteReply(200, { ok: true })).toEqual({ ok: true, givenUntil: null });
    expect(readNoteReply(200, { ok: true, givenUntil: 1_800_000_000 })).toEqual({ ok: true, givenUntil: 1_800_000_000 });
    expect(readNoteReply(200, 'doubledone-ai')).toEqual({ ok: false });
    expect(readNoteReply(502, { error: 'could not send just now' })).toEqual({ ok: false });
  });
});

describe('sending a note', () => {
  it('sends the words, the kind of device and the AI setting, and nothing that says who wrote', async () => {
    const fetchFn = vi.fn(async (_url: unknown, _init?: RequestInit) => new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchFn);
    try {
      await sendNote('Love it. jane@example.com', 'web', false, false);
    } finally {
      vi.unstubAllGlobals();
    }
    const init = fetchFn.mock.calls[0][1];
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(JSON.parse(String(init?.body))).toEqual({ text: 'Love it. jane@example.com', context: 'web', ai: false });
  });
});

describe('the Settings receipt', () => {
  it('is taken once, then gone', () => {
    setLastNoteOutcome({ kind: 'sent' });
    expect(takeLastNoteOutcome()).toEqual({ kind: 'sent' });
    expect(takeLastNoteOutcome()).toBeNull();
  });
  it('goes stale when left unread, so it never greets a later visit', () => {
    setLastNoteOutcome({ kind: 'given', until: 1 }, 1_000);
    expect(takeLastNoteOutcome(1_000 + RECEIPT_FRESH_MS + 1)).toBeNull();
    setLastNoteOutcome({ kind: 'sent' }, 5_000);
    expect(takeLastNoteOutcome(4_000)).toBeNull(); // a clock moved backwards reads as stale too
  });
});
