// "A month on us" (decision log 2026-10-25): the note to us, and the one question every offer surface waits on.
// The Worker gives the month (server/src/feedback-month.ts); this side asks whether it can, sends the note, and keeps
// the last outcome for Settings' one-line receipt. Pure logic is exported for tests; the fetches are thin seams.

import { retireOfferCard } from './storage';
import { authHeader } from './supabase';

const API_URL = process.env.EXPO_PUBLIC_AI_URL ?? 'https://api.doubledone.app';

/**
 * The floor a note must meet while a month is on offer, the same rule the server applies (server/src/gifts.ts,
 * held equal by both test suites): two or more words with at least six letters between them, or one word of twelve
 * letters or more. A word is a run of letters in any script. "Love it" and "Tagesübersicht" pass; "ok" does not.
 * An email address left for a reply is not words, so only what is written around it counts. It has a dot after its @
 * and none before its name, unlike "amig@s" (Spanish for everybody), "Instagram @doubledoneapp" and a Mastodon handle
 * ("@jane@mastodon.social"), which are part of the note.
 */
export function meetsFloor(text: string): boolean {
  const address = /([@\uFF20\uFE6B]?)[\w.%+'\u00C0-\u024F-]{1,64}[@\uFF20\uFE6B][\w\u00C0-\u024F-]+(?:\.[\w\u00C0-\u024F-]+)+/g;
  const said = text.replace(address, (found: string, handle: string) => (handle ? found : ' '));
  const words = said.match(/\p{L}+/gu) ?? [];
  const letters = words.reduce((n, w) => n + [...w].length, 0);
  if (words.length >= 2 && letters >= 6) return true;
  return words.some((w) => [...w].length >= 12);
}

/** The longest note the server takes (FEEDBACK_MAX in server/src/feedback.ts, held equal by note.test.ts), so whatever
 *  the box holds can be sent. About 2,800 words, far past a real note on purpose: a box cuts a longer paste without a
 *  word, on every platform. */
export const NOTE_MAX = 16_000;

/** The text as the box may hold it: nothing past NOTE_MAX, and never half an emoji. The box stops there by itself, but a
 *  draft saved before it had a limit can come back longer, and a Japanese or Chinese keyboard can go past a limit when a
 *  word is picked. An iPhone then refuses even Backspace, because the text is still over. */
export function fitNote(text: string): string {
  return text.length <= NOTE_MAX ? text : text.slice(0, NOTE_MAX).replace(/[\uD800-\uDBFF]$/, '');
}

export type MonthAnswer = 'yes' | 'no' | 'signedOut' | 'unknown';

/** Read GET /gift/eligibility's reply. Only a 200 with a boolean `canGet` is an answer: anything else (a 503, the
 *  Worker's catch-all 200 on an older deploy) is 'unknown', which every surface treats as "no offer". */
export function readMonthAnswer(status: number, body: unknown): MonthAnswer {
  if (status !== 200 || typeof body !== 'object' || body === null) return 'unknown';
  const canGet = (body as { canGet?: unknown }).canGet;
  return canGet === true ? 'yes' : canGet === false ? 'no' : 'unknown';
}

/** Can this account get a month for a note right now? Signed out is its own answer (the offer then says "once you
 *  sign in"). Never throws. */
export async function fetchMonthAnswer(): Promise<MonthAnswer> {
  const auth = await authHeader();
  if (!auth) return 'signedOut';
  try {
    const res = await fetch(`${API_URL}/gift/eligibility`, { headers: auth });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return readMonthAnswer(res.status, body);
  } catch {
    return 'unknown';
  }
}

export type NoteSent = { ok: true; givenUntil: number | null } | { ok: false };

/** Read POST /feedback's reply: ok only on a real `{ ok: true }` (a catch-all 200 must not read as sent), with the
 *  month's end when one was given. */
export function readNoteReply(status: number, body: unknown): NoteSent {
  if (status !== 200 || typeof body !== 'object' || body === null || (body as { ok?: unknown }).ok !== true) return { ok: false };
  const until = (body as { givenUntil?: unknown }).givenUntil;
  return { ok: true, givenUntil: typeof until === 'number' && Number.isFinite(until) ? until : null };
}

/** Send the note. `ai` may be true only when the screen named Claude above Send (the AI setting on AND a month on
 *  offer): only then may the server's check send the note to Claude. `withAuth` lets the bearer ride along so a month
 *  can follow; a sender the app already knows is Premium sends none, because the note never needs it and a month
 *  must never land on someone who pays. Never throws. */
export async function sendNote(text: string, context: string, ai: boolean, withAuth = true): Promise<NoteSent> {
  const auth = withAuth ? await authHeader() : null;
  try {
    const res = await fetch(`${API_URL}/feedback`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ?? {}) },
      body: JSON.stringify({ text, context, ai }),
    });
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    return readNoteReply(res.status, body);
  } catch {
    return { ok: false };
  }
}

/** The one place the last outcome lives, so Settings can show its one-line receipt until it is left. In memory on
 *  purpose: it is a receipt for this visit, never a record, so one left unread (the reader went on to Premium and
 *  then Today) goes stale and is dropped rather than greeting a later, unrelated visit. */
export type NoteOutcome = { kind: 'given'; until: number } | { kind: 'sent' };
export const RECEIPT_FRESH_MS = 5 * 60_000;
let lastOutcome: { outcome: NoteOutcome; at: number } | null = null;
export function setLastNoteOutcome(o: NoteOutcome | null, now: number = Date.now()): void {
  lastOutcome = o ? { outcome: o, at: now } : null;
}
export function takeLastNoteOutcome(now: number = Date.now()): NoteOutcome | null {
  const o = lastOutcome;
  lastOutcome = null;
  return o && now - o.at >= 0 && now - o.at <= RECEIPT_FRESH_MS ? o.outcome : null;
}

/** The booking page for a 20-minute call, from build config. Absent means the call line is left out cleanly. */
export const BOOKING_URL: string | null = process.env.EXPO_PUBLIC_BOOKING_URL?.startsWith('https://') ? process.env.EXPO_PUBLIC_BOOKING_URL : null;

/** Retire Today's offer card for good, and tell a mounted Today at once, so the card is already gone (unmounted
 *  while Today sits under the note) by the time Today is seen again. Any successful send retires it. */
const retireListeners = new Set<() => void>();
export function retireOfferNow(): void {
  void retireOfferCard();
  for (const fn of retireListeners) fn();
}
export function onOfferRetired(fn: () => void): () => void {
  retireListeners.add(fn);
  return () => {
    retireListeners.delete(fn);
  };
}
