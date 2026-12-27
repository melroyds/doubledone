// MCP OAuth grant custody: the bridge between a workers-oauth-provider grant and the
// user's OWN Supabase session. The provider hands /mcp requests a props.grantId; this
// module turns that id into a live Supabase access token by holding the user's ROTATING
// refresh token in D1 (mcp_grants), AES-GCM-256-encrypted under the MCP_GRANT_KEY Worker
// secret. The server still holds NO elevated key: every task call runs as the user under
// row-level security, exactly like the legacy pasted-token path.
//
// Supabase refresh tokens are SINGLE-USE: each refresh consumes the old token and issues
// a new one, so the rotated token is persisted in the SAME UPDATE that caches the new
// access token. Concurrent refreshes can race; Supabase keeps a short reuse grace window
// for exactly this, so we deliberately do NOT build distributed locking. A refresh the
// auth server REJECTS marks the row revoked_at and returns null, which /mcp surfaces as a
// 401 invalid_token so the client re-runs the OAuth flow cleanly. A merely TRANSIENT
// failure (network, 5xx, 429) returns null WITHOUT revoking, so a Supabase blip never
// burns a healthy grant. The one exception is a row whose cached token was marked stale
// on purpose while it is still good (a new connection that kept a time zone, #24): a
// transient failure returns that token instead, because a null would 401 a connection
// made seconds ago and the connector would drop it.
//
// Which rejections revoke: 401/403/404 are unambiguous (the token/user/family is gone), and
// so is a 400 whose error_code says the session is over (ENDED_CODES: the person signed out,
// or the session ran out), so they revoke. Without that second half a signed-out connection
// asked Supabase again on every single call, and Supabase counts refreshes per address, so
// one app in a loop could have cost everybody theirs (review, 2026-12-27).
// Any OTHER 400 is NOT revoked: a 400 is exactly what the LOSER of a
// concurrent-rotation race gets when Supabase's reuse-grace window is off or short (a
// plausible operator hardening the code cannot see), and bricking a healthy grant there
// forces the user through the whole OAuth flow again for no fault of their own. A truly
// dead grant that returns 400 simply keeps returning null (the tool call 401s and the
// connector re-authorizes), so declining to revoke on 400 costs a stale row, not access.
//
// The crypto (encryptSecret/decryptSecret) is pure and unit-tested; getAccessToken's
// fetch is mocked in tests. Never log tokens, codes, or emails here.

import type { D1LikeDatabase } from './telemetry';

export interface GrantsEnv {
  DB?: D1LikeDatabase;
  /** base64 of exactly 32 random bytes: the AES-GCM-256 custody key (a Worker secret,
   *  set with `npx wrangler secret put MCP_GRANT_KEY`). Unset = custody is off and every
   *  lookup fails closed to null. */
  MCP_GRANT_KEY?: string;
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
}

/** One mcp_grants row (see server/d1/schema.sql). access_exp is epoch SECONDS (it mirrors
 *  the JWT exp claim); created_at / updated_at / revoked_at are epoch ms. */
export type McpGrantRow = {
  grant_id: string;
  user_id: string;
  email: string;
  refresh_enc: string;
  access_token: string | null;
  access_exp: number | null;
  created_at: number;
  updated_at: number;
  revoked_at: number | null;
};

// --- AES-GCM-256 for the refresh token at rest --------------------------------

const IV_BYTES = 12; // 96-bit IV, the AES-GCM standard size
const ACCESS_SKEW_SECONDS = 60; // treat a cached access token as stale this early

/** The error_code values on a 400 that mean this session is over for good. Supabase's own names (auth-js error-codes.ts).
 *  Two are left out on purpose. refresh_token_already_used is the loser of a refresh race, on a healthy connection.
 *  validation_failed means the token is not a token at all, and every one we hold came from Supabase, so if it were ever
 *  sent for ours the fault would be theirs, and believing it would end everybody's connection at once. */
const ENDED_CODES = new Set(['refresh_token_not_found', 'session_not_found', 'session_expired', 'user_banned']);

/** A sign-in cannot outlive 30 days (the library's refresh TTL, never extended), so nothing can use a row older than this. */
export const GRANT_KEEP_DAYS = 31;

function bytesToB64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function b64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

async function importGrantKey(keyB64: string): Promise<CryptoKey | null> {
  const raw = b64ToBytes(keyB64);
  if (!raw || raw.length !== 32) return null; // anything but a 256-bit key is a misconfig: fail closed
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

/** Encrypt a secret for the refresh_enc column. A FRESH random 12-byte IV per call (an
 *  AES-GCM IV must never be reused under one key); stored as JSON {iv, ct} base64.
 *  Returns null only when the key itself is missing or malformed. */
export async function encryptSecret(keyB64: string, plaintext: string): Promise<string | null> {
  const key = await importGrantKey(keyB64);
  if (!key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(plaintext));
  return JSON.stringify({ iv: bytesToB64(iv), ct: bytesToB64(new Uint8Array(ct)) });
}

/** Decrypt a refresh_enc value. Null for a bad key, garbage JSON, or a tampered
 *  ciphertext (AES-GCM authenticates, so tampering fails closed, never garbles). */
export async function decryptSecret(keyB64: string, stored: string): Promise<string | null> {
  const key = await importGrantKey(keyB64);
  if (!key) return null;
  try {
    const parsed = JSON.parse(stored) as { iv?: unknown; ct?: unknown };
    const iv = typeof parsed.iv === 'string' ? b64ToBytes(parsed.iv) : null;
    const ct = typeof parsed.ct === 'string' ? b64ToBytes(parsed.ct) : null;
    if (!iv || iv.length !== IV_BYTES || !ct) return null;
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

/** The `exp` (epoch seconds) from a JWT payload, unverified. Custody only uses it to
 *  time a CACHE (the token is verified by Supabase on every REST call), so a decode-only
 *  read is safe here. Mirrors decodeJwtSub's base64url handling in mcp.ts. */
export function jwtExp(token: string): number | null {
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    let b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4;
    if (pad) b64 += '='.repeat(4 - pad);
    const exp = (JSON.parse(atob(b64)) as { exp?: unknown }).exp;
    return typeof exp === 'number' && Number.isFinite(exp) ? exp : null;
  } catch {
    return null;
  }
}

// --- The custody store ---------------------------------------------------------

/** Persist a brand-new grant's custody row (called once, from the consent Allow step).
 *  False = could not store (no DB, no key, or a D1 hiccup); the caller must NOT redirect
 *  the client on false, or the minted grant would be a dud that 401s forever. */
export async function putGrant(
  env: GrantsEnv,
  g: { grantId: string; userId: string; email: string; refreshToken: string; accessToken: string; accessExp: number },
  nowMs = Date.now(),
): Promise<boolean> {
  if (!env.DB || !env.MCP_GRANT_KEY) return false;
  const enc = await encryptSecret(env.MCP_GRANT_KEY, g.refreshToken);
  if (!enc) return false;
  try {
    await env.DB.prepare(
      'INSERT INTO mcp_grants (grant_id, user_id, email, refresh_enc, access_token, access_exp, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)',
    )
      .bind(g.grantId, g.userId, g.email, enc, g.accessToken, g.accessExp, nowMs, nowMs)
      .run();
    return true;
  } catch {
    return false;
  }
}

/** Drop a custody row outright (used when a re-authorization supersedes the old grant;
 *  the provider revokes its side, this removes the now-orphaned refresh ciphertext). */
export async function deleteGrant(env: GrantsEnv, grantId: string): Promise<void> {
  if (!env.DB) return;
  try {
    await env.DB.prepare('DELETE FROM mcp_grants WHERE grant_id = ?1').bind(grantId).run();
  } catch {
    // best effort: an orphaned row is inert (encrypted, and nothing references its id)
  }
}

/** The IMMEDIATE MCP kill switch: delete every custody row for a user, so the very next
 *  getAccessToken for any of their grants returns null (row absent) with no network and no
 *  wait for a cached access token to expire. Signing out everywhere only revokes the
 *  Supabase refresh FAMILY, which the ~1h cached access token outlives; this closes that
 *  window by removing custody itself. Returns the number of rows removed (0 if custody is
 *  unconfigured or the user had none). The provider-side grants are revoked separately by
 *  the caller; this is the half that severs the token bridge at once. */
export async function deleteGrantsForUser(env: GrantsEnv, userId: string): Promise<number> {
  if (!env.DB || !userId) return 0;
  try {
    const res = (await env.DB.prepare('DELETE FROM mcp_grants WHERE user_id = ?1').bind(userId).run()) as
      | { meta?: { changes?: unknown } }
      | undefined;
    const changes = res?.meta?.changes;
    return typeof changes === 'number' ? changes : 0;
  } catch {
    return 0; // best effort: a store hiccup must not throw the disconnect handler
  }
}

/** Delete the email and the keys of every connection too old to be anybody's any more. Runs on the cron's :00 tick, and it
 *  is the privacy policy's promise (2026-12-27): until then a connection that ended by itself kept its row until
 *  Disconnect or account deletion, and an app that registers anew at each sign-in left one behind every month. Best
 *  effort, and it never throws: a missed hour is caught by the next. */
export async function purgeEndedGrants(db: D1LikeDatabase | undefined, nowMs: number): Promise<void> {
  if (!db) return;
  try {
    await db
      .prepare('DELETE FROM mcp_grants WHERE created_at < ?1')
      .bind(nowMs - GRANT_KEEP_DAYS * 86_400_000)
      .run();
  } catch {
    // best effort
  }
}

/** Mark a custody row's cached access token stale, so the next getAccessToken refreshes. Called once, from the
 *  consent Allow step, after the account has just kept the device's time zone (#24): the zone is in the NEXT token
 *  Supabase mints, not the one custody holds, so without this the first hour of a new connection would still be the
 *  UTC day. The token itself stays, and getAccessToken falls back on it while it is good if that first refresh
 *  fails for a passing reason. Best effort: a row left fresh keeps its token for its hour, on the UTC day. */
export async function markAccessStale(env: GrantsEnv, grantId: string, nowMs = Date.now()): Promise<void> {
  if (!env.DB) return;
  try {
    await env.DB.prepare('UPDATE mcp_grants SET access_exp = ?2, updated_at = ?3 WHERE grant_id = ?1')
      .bind(grantId, Math.floor(nowMs / 1000), nowMs)
      .run();
  } catch {
    // best effort: the zone arrives with the token's own refresh within the hour
  }
}

/** Supabase's machine-readable reason on a refused refresh, or ''. `error_code` is the form it sends us (no API version
 *  header), `code` the newer one. Never throws: an unreadable body is simply no reason. */
async function errorCodeOf(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { error_code?: unknown; code?: unknown } | null;
    if (typeof body?.error_code === 'string') return body.error_code;
    return typeof body?.code === 'string' ? body.code : '';
  } catch {
    return '';
  }
}

async function markRevoked(env: GrantsEnv, grantId: string, nowMs: number): Promise<void> {
  if (!env.DB) return;
  try {
    await env.DB.prepare('UPDATE mcp_grants SET revoked_at = ?2, updated_at = ?2 WHERE grant_id = ?1').bind(grantId, nowMs).run();
  } catch {
    // best effort: the refresh will be rejected again next call and re-attempt the mark
  }
}

/** What custody can say about a connection. `gone` means sign in again. `later` means nothing is wrong with the
 *  sign-in and we could not reach something just now, so asking the person to sign in again would be a lie. */
export type CustodyAnswer = { token: string } | { gone: true } | { later: true };

/** resolveAccess for the surface that only needs the token: null for gone and later alike, which /mcp surfaces as a 401
 *  invalid_token so the connector re-authorizes. */
export async function getAccessToken(env: GrantsEnv, grantId: string, nowMs = Date.now()): Promise<string | null> {
  const answer = await resolveAccess(env, grantId, nowMs);
  return 'token' in answer ? answer.token : null;
}

/**
 * The heart of custody: a provider grantId in, a live Supabase access token out, or why not.
 *
 *   row absent or revoked  -> gone, no network
 *   cached access fresh    -> return it, no network (fresh = access_exp minus 60s skew)
 *   else                   -> refresh against Supabase; persist the ROTATED refresh token
 *                             + the new cached access + exp in ONE update, return the token
 *   refresh REJECTED (401/403/404, or a 400 in ENDED_CODES: the family is dead) -> set revoked_at, gone
 *   refresh failing for a passing reason (network / 5xx / 429 / an unreadable answer) -> the
 *   cached token if it is still good by its OWN exp, else later; row untouched.
 *   Only a row marked stale on purpose (markAccessStale) has one: a row refreshed on
 *   schedule reaches this point because its token is within 60s of expiry.
 *   any other 400 (the race loser) -> that same cached token, else gone, row untouched: the winner's
 *   token is there for the next call, and a row whose rotated token was lost gets a new sign-in
 *   rather than "try again" for ever.
 */
export async function resolveAccess(env: GrantsEnv, grantId: string, nowMs = Date.now()): Promise<CustodyAnswer> {
  if (!env.DB || !env.MCP_GRANT_KEY || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return { later: true };
  let row: McpGrantRow | null;
  try {
    row = await env.DB.prepare('SELECT * FROM mcp_grants WHERE grant_id = ?1').bind(grantId).first<McpGrantRow>();
  } catch {
    return { later: true };
  }
  if (!row || row.revoked_at != null) return { gone: true };

  const nowSec = Math.floor(nowMs / 1000);
  if (row.access_token && typeof row.access_exp === 'number' && row.access_exp - ACCESS_SKEW_SECONDS > nowSec) {
    return { token: row.access_token };
  }

  // What a refresh that fails for a passing reason falls back on: the cached token while it is still good by its own
  // exp. A new connection whose zone was kept at consent starts with its still-valid consent token marked stale
  // (markAccessStale, #24), and a Supabase blip on that first refresh must not 401 it. `later` for every other row.
  const exp = row.access_token ? jwtExp(row.access_token) : null;
  const stillGood: CustodyAnswer | null =
    row.access_token && exp !== null && exp - ACCESS_SKEW_SECONDS > nowSec ? { token: row.access_token } : null;

  const refresh = await decryptSecret(env.MCP_GRANT_KEY, row.refresh_enc);
  if (!refresh) {
    // Undecryptable = the row can never refresh again (key rotated, or the column was
    // tampered with). Dead either way; mark it so future calls short-circuit.
    console.warn('[mcp-grants] undecryptable refresh token; revoking grant');
    await markRevoked(env, grantId, nowMs);
    return { gone: true };
  }

  let res: Response;
  try {
    res = await fetch(`${env.SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: refresh }),
    });
  } catch {
    return stillGood ?? { later: true }; // transient network failure: never revoke a healthy grant over a blip
  }

  if (!res.ok) {
    // An UNAMBIGUOUS rejection (401 token invalid, 403 forbidden, 404 user/token gone) =
    // the grant is dead: revoke so future calls short-circuit. So does a 400 that names the
    // session as over. Any other 400 is deliberately NOT revoked (see the header note): it is
    // the concurrent-rotation race's losing response, and a false revoke there would brick a
    // healthy grant. Everything else (5xx / 429) is Supabase having a moment; leave the row
    // for the next attempt.
    const code = res.status === 400 ? await errorCodeOf(res) : '';
    if (res.status === 401 || res.status === 403 || res.status === 404 || ENDED_CODES.has(code)) {
      console.warn(`[mcp-grants] refresh rejected (${res.status}${code ? ` ${code}` : ''}); revoking grant`);
      await markRevoked(env, grantId, nowMs);
      return { gone: true };
    }
    return stillGood ?? (res.status === 400 ? { gone: true } : { later: true });
  }

  let session: { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; expires_at?: unknown };
  try {
    session = (await res.json()) as typeof session;
  } catch {
    return stillGood ?? { later: true };
  }
  const access = typeof session.access_token === 'string' ? session.access_token : '';
  const rotated = typeof session.refresh_token === 'string' ? session.refresh_token : '';
  if (!access || !rotated) return stillGood ?? { later: true };

  const accessExp =
    typeof session.expires_at === 'number'
      ? session.expires_at
      : typeof session.expires_in === 'number'
        ? nowSec + session.expires_in
        : (jwtExp(access) ?? nowSec + 3600);

  const enc = await encryptSecret(env.MCP_GRANT_KEY, rotated);
  if (enc) {
    try {
      // One UPDATE for the rotated refresh token AND the new cached access: the old
      // refresh token is already consumed upstream, so these must land together.
      await env.DB.prepare('UPDATE mcp_grants SET refresh_enc = ?2, access_token = ?3, access_exp = ?4, updated_at = ?5 WHERE grant_id = ?1')
        .bind(grantId, enc, access, accessExp, nowMs)
        .run();
    } catch {
      // The refresh succeeded but the persist did not: return the working access token
      // anyway. The stored (already-used) refresh token gets one more chance inside
      // Supabase's reuse grace window; past it, the next refresh revokes cleanly.
    }
  }
  return { token: access };
}
