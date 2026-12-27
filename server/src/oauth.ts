// OAuth 2.1 sign-in: the connect-by-URL path for claude.ai / Claude Cowork / ChatGPT
// connectors, and since 2026-12-27 for anyone's own app on the task API (/api/v1) too.
// @cloudflare/workers-oauth-provider does all the protocol plumbing
// (RFC 8414 + 9728 metadata, /token with PKCE, /register dynamic client registration,
// its own opaque tokens hashed into OAUTH_KV, end-to-end-encrypted props); this module
// supplies what the library deliberately leaves to the app:
//
//   - the /authorize UI: a calm three-screen sign-in (email -> 6-digit Supabase OTP ->
//     consent), existing DoubleDone accounts only, served straight from the Worker
//   - the bridge from a provider grant to the user's OWN Supabase session, held in
//     D1 grant custody (mcp-grants.ts) so the server never needs an elevated key
//   - the /mcp triage: a JWT-shaped bearer is the legacy pasted token and keeps its
//     old path byte-for-byte; anything else is the provider's business, including the
//     RFC 9728 401 challenge that kicks a connector into the OAuth flow
//   - the same triage for the task API: an app's sign-in token comes here, is swapped for the
//     person's own Supabase token out of custody, and api.ts carries on exactly as it would for
//     a pasted one. One sign-in, one scope, one kill switch for both surfaces.
//
// index.ts composes this in front of the existing router so ONLY /mcp, the OAuth endpoints and
// a signed-in app's calls to /api/v1 change hands; every other route is untouched.

import {
  type AuthRequest,
  type ClientInfo,
  getOAuthApi,
  type OAuthHelpers,
  OAuthProvider,
  type OAuthProviderOptions,
} from '@cloudflare/workers-oauth-provider';

import { type ApiEnv, bearer as apiBearer, handleApi, ourFault, unauthorized } from './api';
import {
  decryptSecret,
  deleteGrant,
  deleteGrantsForUser,
  encryptSecret,
  getAccessToken,
  type GrantsEnv,
  jwtExp,
  markAccessStale,
  putGrant,
  resolveAccess,
} from './mcp-grants';
import { decodeJwtEmail, handleMcp, type McpEnv } from './mcp';
import { defaultVerifySub } from './premium';
import { bearer } from './stripe';
import { validZone } from './zone';

// --- Env -----------------------------------------------------------------------

// Typed locally (matching the house style) so we do not depend on a specific
// @cloudflare/workers-types version. The library uses OAUTH_KV at runtime; this
// interface only documents the surface it needs.
export interface KVNamespaceLike {
  get(key: string, options?: unknown): Promise<unknown>;
  put(key: string, value: string, options?: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
  list(options?: unknown): Promise<unknown>;
}

interface RateLimiterLike {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface OAuthEnv extends McpEnv, GrantsEnv, ApiEnv {
  /** The provider's storage (clients, grants, token hashes; see wrangler.jsonc). */
  OAUTH_KV?: KVNamespaceLike;
  /** Per-IP limiter on the authorize flow's EMAIL step (5/min, wrangler.jsonc), so the
   *  sign-in page can never be scripted into an email-spam cannon. */
  OTP_LIMITER?: RateLimiterLike;
  /** Injected by the library on every request it routes to our handlers. */
  OAUTH_PROVIDER?: OAuthHelpers;
}

// --- /mcp triage helpers ---------------------------------------------------------

// Three dot-separated base64url segments: the shape of a Supabase access-token JWT
// (RFC 7515 compact serialization), i.e. the legacy pasted token. The provider's own
// tokens are `userId:grantId:secret` (colons, no dots), so the two can never collide.
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/** What a token from our own sign-in looks like, with room to spare. */
const SIGN_IN_SHAPE = /^[^:\s]{1,80}:[^:\s]{1,80}:[^:\s]{1,80}$/;

export function isJwtShaped(token: string): boolean {
  return JWT_SHAPE.test(token);
}

/** The paths that change hands to the OAuth provider. Everything else stays with the
 *  existing router. The protected-resource prefix match covers RFC 9728 §3.1's
 *  path-suffixed form (/.well-known/oauth-protected-resource/mcp), which is the URL the
 *  401 challenge on /mcp points connectors at. */
export function isOAuthPath(pathname: string): boolean {
  return (
    pathname === '/authorize' ||
    pathname === '/token' ||
    pathname === '/register' ||
    pathname === AS_METADATA ||
    pathname.startsWith(AS_METADATA + '/') ||
    pathname === '/.well-known/oauth-protected-resource' ||
    pathname.startsWith('/.well-known/oauth-protected-resource/')
  );
}

const AS_METADATA = '/.well-known/oauth-authorization-server';

/** The task API's own endpoints, which take an app's sign-in as well as a pasted token. The spec and the docs page
 *  are public, so they never go near the provider, whatever bearer a tool happens to send along with them. */
export function isTaskApiPath(pathname: string): boolean {
  if (pathname === '/api/v1/openapi.json' || pathname === '/api/v1/docs') return false;
  return pathname === '/api/v1' || pathname.startsWith('/api/v1/');
}

// --- The two protected surfaces (valid provider token -> custody -> the person's tasks) ----

// The provider has already validated the opaque token and decrypted the grant's props
// into ctx.props before either handler runs. props carry ONLY { grantId, userId, email } (no
// secrets); custody turns grantId into the user's own Supabase access token lazily, when a
// call needs it, so MCP discovery (initialize / tools/list) stays free of D1 + Supabase
// round-trips. A dead grant surfaces as a 401 from inside each handler, in that surface's words.
function grantOf(ctx: ExecutionContext): string {
  const props = (ctx as ExecutionContext & { props?: { grantId?: unknown } }).props;
  return typeof props?.grantId === 'string' ? props.grantId : '';
}

const mcpApiHandler = {
  async fetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
    const grantId = grantOf(ctx);
    return handleMcp(request, env, {
      kind: 'oauth',
      getToken: () => (grantId ? getAccessToken(env, grantId) : Promise.resolve(null)),
    });
  },
};

const taskApiHandler = {
  async fetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
    const grantId = grantOf(ctx);
    return handleApi(request, env, undefined, {
      kind: 'oauth',
      signIn: grantId,
      resolve: () => (grantId ? resolveAccess(env, grantId) : Promise.resolve({ gone: true })),
    });
  },
};

// --- The /authorize UI -----------------------------------------------------------

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The shared page shell: DoubleDone's warm paper, inline CSS only, no external
 *  assets (an auth page must not phone anywhere). */
function page(status: number, body: string): Response {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Connect to DoubleDone</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #FAF6F1; color: #2B2722;
         font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', sans-serif; }
  .card { width: min(420px, calc(100vw - 32px)); background: #FFFFFF; border: 1px solid #EAE2D8;
          border-radius: 16px; padding: 28px; margin: 24px 0; box-shadow: 0 2px 14px rgba(43,39,34,0.07); }
  .brand { font-weight: 700; letter-spacing: 0.2px; color: #946475; margin-bottom: 18px; }
  h1 { font-size: 18px; margin: 0 0 8px; font-weight: 650; }
  p { font-size: 14px; line-height: 1.5; margin: 0 0 16px; color: #55504A; }
  label { display: block; font-size: 13px; margin-bottom: 6px; color: #55504A; }
  input[type="email"], input[type="text"] { width: 100%; font-size: 16px; padding: 10px 12px;
          border: 1px solid #D9D0C5; border-radius: 10px; background: #FDFBF8; color: #2B2722; }
  input:focus { outline: 2px solid #946475; outline-offset: 1px; border-color: #946475; }
  button { width: 100%; margin-top: 14px; padding: 11px 14px; font-size: 15px; font-weight: 600;
           border: 0; border-radius: 10px; background: #946475; color: #FFFFFF; cursor: pointer; }
  button.quiet { background: transparent; color: #55504A; font-weight: 500; margin-top: 6px; }
  .err { background: #F7EDEA; border: 1px solid #E5CCC4; color: #7A4638; border-radius: 10px;
         padding: 10px 12px; font-size: 13px; line-height: 1.45; margin-bottom: 14px; }
  .fine { font-size: 12px; color: #8A837B; margin-top: 14px; margin-bottom: 0; }
  /* A name or an address the app chose must wrap: cut off at a phone's edge, the end of a long host (its real owner)
     would never be seen. */
  h1, p { overflow-wrap: anywhere; }
</style>
</head>
<body><main class="card"><div class="brand">DoubleDone</div>
${body}
</main></body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      // No other site may frame the sign-in and dress up its Allow button. frame-ancestors on its own leaves the
      // consent page's inline time-zone script alone, where a script-src would silently stop it.
      'content-security-policy': "frame-ancestors 'none'",
      'x-frame-options': 'DENY',
    },
  });
}

// --- The verify->consent session carry (a stateless ENCRYPTED token, not KV) -----------
//
// Between the code-verify step and the Allow click, the user's OWN Supabase access +
// refresh tokens must survive one HTTP round-trip. Two things it must NOT be:
//   1. Plaintext hidden fields, which put a long-lived rotating refresh token into the
//      rendered HTML where an extension / "view source" / autofill / logging proxy sees it.
//   2. A KV-stashed nonce, which we tried, and which BROKE for real users: the nonce is
//      written in the code-step request and read back in the Allow-step request, and
//      Cloudflare KV does NOT guarantee read-your-write across two requests (a read right
//      after a write can miss). The miss surfaced as "that sign-in went stale" and looped.
//
// So the carry is STATELESS: the session is AES-GCM-encrypted (the same MCP_GRANT_KEY that
// guards custody) into an opaque blob that rides the consent page. Allow decrypts it. No
// KV write-then-read, so nothing to be inconsistent; ciphertext, so the refresh token is
// never exposed even though it rides the page. A timestamp inside bounds it to a short
// window (a stale carry is rejected). Trade-off vs the KV nonce: it is NOT single-use (a
// replayed consent POST within the window could mint a second grant), which is a minor,
// PKCE-and-state-bound risk we accept for a carry that actually works every time. It is
// also the ONLY way into the Allow step. Until 2026-12-27 plaintext hidden fields were a
// fallback for a missing key, which meant anybody could post a refresh token of their own
// making, and every call on that connection then asked Supabase about it (review). Without
// the key custody can't store a connection anyway, so the fallback never finished one.

const SESSION_CARRY_TTL_MS = 600_000; // 10 min: comfortably longer than a consent click

type StashedSession = { email: string; access: string; refresh: string };

/** Encrypt the verified session into a stateless carry token (or null if the key is unbound
 *  or encryption fails, and then the sign-in stops there). No KV. */
async function stashSession(env: OAuthEnv, s: StashedSession): Promise<string | null> {
  if (!env.MCP_GRANT_KEY) return null;
  const enc = await encryptSecret(env.MCP_GRANT_KEY, JSON.stringify({ ...s, ts: Date.now() }));
  // encryptSecret returns a JSON {"iv":..,"ct":..} string; base64 it so the carry is
  // quote-free and safe inside the consent page's value="..." attribute and a form POST.
  return enc ? btoa(enc) : null;
}

/** Decrypt a carry token back to the session. Null for a bad key, a token that will not
 *  decrypt (tampered / wrong key), malformed contents, or one older than the TTL. No KV,
 *  so this can never miss a write that "has not propagated yet". */
async function takeSession(env: OAuthEnv, token: string): Promise<StashedSession | null> {
  if (!env.MCP_GRANT_KEY || !token) return null;
  let enc: string;
  try {
    enc = atob(token); // undo the base64 wrap from stashSession; garbage token -> throw -> null
  } catch {
    return null;
  }
  const plain = await decryptSecret(env.MCP_GRANT_KEY, enc);
  if (!plain) return null;
  let o: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(plain);
    if (!parsed || typeof parsed !== 'object') return null;
    o = parsed as Record<string, unknown>;
  } catch {
    return null;
  }
  const email = typeof o.email === 'string' ? o.email : '';
  const access = typeof o.access === 'string' ? o.access : '';
  const refresh = typeof o.refresh === 'string' ? o.refresh : '';
  const ts = typeof o.ts === 'number' ? o.ts : 0;
  if (!access || !refresh) return null;
  if (Date.now() - ts > SESSION_CARRY_TTL_MS) return null; // stale carry, make them reconnect
  return { email, access, refresh };
}

type View = { search: string; clientName: string };

function errorBlock(error?: string): string {
  return error ? `<div class="err">${esc(error)}</div>\n` : '';
}

/** Step 1: which email. Existing accounts only; the page says so plainly. */
function emailPage(view: View, opts: { error?: string; email?: string; status?: number } = {}): Response {
  return page(
    opts.status ?? 200,
    `<h1>Connect ${esc(view.clientName)} to DoubleDone</h1>
<p>Sign in with the email you use in the DoubleDone app. We&#39;ll send a 6-digit code. No password needed.</p>
${errorBlock(opts.error)}<form method="post" action="/authorize${esc(view.search)}">
  <input type="hidden" name="step" value="email">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" required autocomplete="email" autofocus value="${esc(opts.email ?? '')}">
  <button type="submit">Send code</button>
</form>
<p class="fine">Existing DoubleDone accounts only. Nothing new is created here.</p>`,
  );
}

/** Step 2: the 6-digit code from the OTP email. */
function codePage(view: View, email: string, opts: { error?: string } = {}): Response {
  return page(
    200,
    `<h1>Enter your code</h1>
<p>We sent a 6-digit code to <strong>${esc(email)}</strong>. It can take a moment to arrive.</p>
${errorBlock(opts.error)}<form method="post" action="/authorize${esc(view.search)}">
  <input type="hidden" name="step" value="code">
  <input type="hidden" name="email" value="${esc(email)}">
  <label for="code">6-digit code</label>
  <input id="code" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8" required autofocus>
  <button type="submit">Continue</button>
</form>
<p class="fine">Wrong email? <a href="/authorize${esc(view.search)}">Start over</a>.</p>`,
  );
}

/** Step 3: consent. The session rides the page sealed (stashSession above), and the Allow
 *  step re-verifies the access token's signature before anything is
 *  minted. Where the grant will be sent is shown in plain words (destinationOf), because the
 *  display name is whatever the app typed when it registered: calling itself "Claude" cannot
 *  by itself send a grant to somebody else without that somebody being named here.
 *
 *  The form also carries the browser's time-zone NAME (#24), filled in by the one inline
 *  script (no external asset, nothing phoned): Allow keeps it on the account so the
 *  assistant works on the person's own day. With scripts off the field stays empty, and the
 *  agent keeps the UTC day until a zone is kept another way (Copy my token in the app). */
function consentPage(view: View, s: { email: string; destination: string; nonce: string }): Response {
  return page(
    200,
    `<h1>Allow ${esc(view.clientName)}?</h1>
<p><strong>${esc(view.clientName)}</strong> will be able to add, see, change, complete, remove, break down and search YOUR DoubleDone tasks. It acts as you, and only you.</p>
<p class="fine">Access will be sent to <strong>${esc(s.destination)}</strong>. Only continue if you recognise it.</p>
<form method="post" action="/authorize${esc(view.search)}">
  <input type="hidden" name="step" value="consent">
  <input type="hidden" name="email" value="${esc(s.email)}">
  <input type="hidden" name="tz" id="tz" value="">
  <input type="hidden" name="sb_nonce" value="${esc(s.nonce)}">
  <button type="submit" name="decision" value="allow">Allow</button>
  <button type="submit" name="decision" value="cancel" class="quiet">Cancel</button>
</form>
<p class="fine">Signed in as ${esc(s.email)}. To disconnect later, use Disconnect AI connectors in DoubleDone settings.</p>
<script>try{var z=Intl.DateTimeFormat().resolvedOptions().timeZone;if(z)document.getElementById('tz').value=z}catch(e){}</script>`,
  );
}

/** Links that only hand their address to a web browser: Android's intent:, and the browsers' own. An app coming back
 *  through one is really a website, one that no page could name honestly, and no app needs it. */
const BROWSER_LINKS = new Set([
  'intent:', 'android-app:', 'microsoft-edge:', 'googlechrome:', 'googlechromes:', 'googlechrome-x-callback:', 'x-safari-http:',
  'x-safari-https:', 'firefox:', 'firefox-focus:', 'opera-http:', 'opera-https:', 'touch-http:', 'touch-https:', 'brave:',
]);

/** A redirect we refuse before any code is emailed: a browser link in disguise, or one with a `#`, which OAuth forbids
 *  (RFC 6749 3.1.2) and which an Android intent needs to reach a website. */
export function refusedRedirect(redirectUri: string): boolean {
  if (redirectUri.includes('#')) return true;
  try {
    return BROWSER_LINKS.has(new URL(redirectUri).protocol);
  } catch {
    return true;
  }
}

/** Where a validated redirect_uri really goes, for the consent page. Only a web address HAS a host. Any other scheme
 *  opens whichever app on the device claims it, and the part after its slashes is just text its author chose, so
 *  `evil://claude.ai/...` must never read as plain claude.ai (review, 2026-12-27). It is called an app, and its whole
 *  address is shown as well, because BROWSER_LINKS can't know every scheme that opens a website. `href`, not the raw
 *  text: it spells out invisible characters that would redraw the line. An app on this computer says so, because
 *  "127.0.0.1:53682" is not something a person can recognise. */
export function destinationOf(redirectUri: string): string {
  let url: URL;
  try {
    url = new URL(redirectUri);
  } catch {
    return redirectUri;
  }
  if (url.protocol === 'https:') return url.host;
  if (url.protocol !== 'http:') return `the app on this device that opens ${url.protocol} links (${url.href})`;
  const here = url.hostname === 'localhost' || url.hostname === '[::1]' || /^127(\.\d{1,3}){3}$/.test(url.hostname);
  return here ? `an app on this device (${url.host})` : `http://${url.host}, which is not a secure address`;
}

function plainErrorPage(status: number, message: string): Response {
  return page(status, `<h1>Hmm, that didn&#39;t work</h1><p>${esc(message)}</p>`);
}

/** A rejected authorization (here: missing/invalid PKCE) returned the RFC 6749 §4.1.2.1
 *  way -- redirect the OAuth error back to the client's validated redirect_uri so its SDK
 *  surfaces it -- with a plain-page fallback if that URL cannot be built. redirectUri has
 *  already been validated against the registered client by parseAuthRequest, so this never
 *  redirects to an attacker-chosen location. */
function pkceRequiredResponse(authReq: AuthRequest): Response {
  try {
    const back = new URL(authReq.redirectUri);
    back.searchParams.set('error', 'invalid_request');
    back.searchParams.set('error_description', 'code_challenge with S256 is required (PKCE)');
    if (authReq.state) back.searchParams.set('state', authReq.state);
    return Response.redirect(back.toString(), 302);
  } catch {
    return plainErrorPage(400, 'This connection needs a newer, more secure sign-in. Update the app you came from, then connect again.');
  }
}

// --- The /authorize steps ----------------------------------------------------------

async function stepEmail(request: Request, env: OAuthEnv, ctx: ExecutionContext, form: FormData, view: View): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return plainErrorPage(500, 'Sign-in is not configured on this server.');
  const email = String(form.get('email') ?? '').trim();
  if (!email || !email.includes('@')) {
    return emailPage(view, { error: 'Enter the email you use in DoubleDone.' });
  }
  // Rate-limit BEFORE any email leaves the building. Skipped cleanly when the binding
  // is absent (tests / local dev), same convention as AI_LIMITER in index.ts.
  if (env.OTP_LIMITER) {
    const ip = request.headers.get('CF-Connecting-IP') ?? 'anon';
    const { success } = await env.OTP_LIMITER.limit({ key: ip });
    if (!success) {
      return emailPage(view, {
        status: 429,
        email,
        error: 'A few codes went out just now. Wait a minute, then try again. Your place is safe.',
      });
    }
  }
  // create_user:false is the whole point: a connector is not a place to create accounts.
  // Fire the OTP but DISCARD the outcome: we advance to the code page with the SAME response
  // whatever Supabase said (OK, a 429, or a refusal for an unknown account). The branches
  // used to be visibly different, which turned this pre-auth step into a membership oracle
  // -- a distinct "No DoubleDone account" reply confirms whether a given person uses
  // DoubleDone. For an audience where that (a neurodivergence-support tool) is sensitive, we
  // refuse to disclose it: an unknown email simply never receives a code, so the code step
  // fails for them at verify. Only proving inbox control advances further. A network throw
  // is swallowed for the same reason -- it must not become a distinguishable branch either.
  // And the page does not WAIT for the answer: sending a real email takes Supabase longer than
  // refusing an unknown one, so a page that waited would tell the two apart by the clock.
  ctx.waitUntil(
    fetch(`${env.SUPABASE_URL}/auth/v1/otp`, {
      method: 'POST',
      headers: { apikey: env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
      body: JSON.stringify({ email, create_user: false }),
    }).then(
      () => undefined,
      () => undefined,
    ),
  );
  return codePage(view, email);
}

async function stepCode(env: OAuthEnv, form: FormData, view: View, authReq: AuthRequest): Promise<Response> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return plainErrorPage(500, 'Sign-in is not configured on this server.');
  const email = String(form.get('email') ?? '').trim();
  if (!email) return emailPage(view, { error: 'Start again with your email.' });
  const code = String(form.get('code') ?? '').trim();
  if (!/^[0-9]{6,8}$/.test(code)) {
    return codePage(view, email, { error: 'Enter the 6-digit code from the email.' });
  }
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/verify`, {
    method: 'POST',
    headers: { apikey: env.SUPABASE_ANON_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'email', email, token: code }),
  });
  if (!res.ok) {
    return codePage(view, email, { error: "That code didn't match (they expire quickly). Check the newest email, or start over for a fresh one." });
  }
  let session: { access_token?: unknown; refresh_token?: unknown } | null = null;
  try {
    session = (await res.json()) as { access_token?: unknown; refresh_token?: unknown };
  } catch {
    session = null;
  }
  const access = typeof session?.access_token === 'string' ? session.access_token : '';
  const refresh = typeof session?.refresh_token === 'string' ? session.refresh_token : '';
  if (!access || !refresh) {
    return codePage(view, email, { error: 'Something went sideways signing you in. Try the code again.' });
  }
  // Sealed, so the rotating refresh token never enters the consent HTML. No key means custody could not keep the
  // connection either, so say so now rather than after Allow.
  const nonce = await stashSession(env, { email, access, refresh });
  if (!nonce) return plainErrorPage(500, 'Sign-in is not configured on this server.');
  return consentPage(view, { email, destination: destinationOf(authReq.redirectUri), nonce });
}

/** Custody rows belonging to grants this re-authorization is about to replace get
 *  removed, so superseded refresh ciphertexts do not pile up in D1 AND the old connection
 *  goes dead (its token resolves to a missing custody row and 401s). We do NOT revoke the
 *  provider-side grants here (completeAuthorization runs with revokeExistingGrants:false, on
 *  purpose, see there): revoking mid-connect is what caused the "Grant not found" loop. The
 *  old provider grant records simply age out via KV TTL, harmless once custody is gone. The
 *  custodyGrantId lives in the grant's unencrypted metadata for exactly this lookup, and it
 *  is only a random uuid, never a secret. */
async function retireReplacedGrants(helpers: OAuthHelpers, env: GrantsEnv, userId: string, clientId: string): Promise<void> {
  try {
    let cursor: string | undefined;
    do {
      const pageResult = await helpers.listUserGrants(userId, { cursor });
      for (const g of pageResult.items) {
        if (g.clientId !== clientId) continue;
        const custodyId = (g.metadata as { custodyGrantId?: unknown } | null)?.custodyGrantId;
        if (typeof custodyId === 'string' && custodyId) await deleteGrant(env, custodyId);
      }
      cursor = pageResult.cursor;
    } while (cursor);
  } catch {
    // best effort: an orphaned custody row is inert (encrypted, and nothing references it)
  }
}

/** How long the account's time-zone write may take before it is given up on: it must never hold up a consent or a
 *  disconnect for long. */
const ZONE_WRITE_TIMEOUT_MS = 3000;

/** Keep the device's time zone on the person's OWN account (user_metadata.tz), or with null clear it, using their
 *  own access token under the anon key, exactly the write the app's supabase.auth.updateUser makes. No elevated key.
 *  Best effort and bounded: true only when Supabase said yes, never a throw. The zone is never logged. */
async function writeAccountZone(env: OAuthEnv, accessToken: string, zone: string | null): Promise<boolean> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !accessToken) return false;
  try {
    const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      method: 'PUT',
      headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
      body: JSON.stringify({ data: { tz: zone } }),
      signal: AbortSignal.timeout(ZONE_WRITE_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function stepConsent(env: OAuthEnv, helpers: OAuthHelpers, authReq: AuthRequest, form: FormData): Promise<Response> {
  const decision = String(form.get('decision') ?? '');

  // Open the session the code step sealed. Nothing else is accepted: only we can seal one, so the refresh token in it
  // is one Supabase gave us for the person who typed the code, never one somebody posted. The access token's signature
  // is still re-verified below before anything is minted.
  const session = await takeSession(env, String(form.get('sb_nonce') ?? ''));
  const access = session?.access ?? '';
  const refresh = session?.refresh ?? '';

  if (decision !== 'allow') {
    // Cancel: tidy away the session the code step just minted -- scope=local ONLY (the
    // default scope is global, which would sign the user out of their own app
    // everywhere), best-effort -- then hand the client a clean access_denied. The
    // redirect target is safe: parseAuthRequest validated it against the registered client.
    if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY && access) {
      try {
        await fetch(`${env.SUPABASE_URL}/auth/v1/logout?scope=local`, {
          method: 'POST',
          headers: { apikey: env.SUPABASE_ANON_KEY, authorization: `Bearer ${access}` },
        });
      } catch {
        // best effort; an abandoned session simply ages out
      }
    }
    const back = new URL(authReq.redirectUri);
    back.searchParams.set('error', 'access_denied');
    if (authReq.state) back.searchParams.set('state', authReq.state);
    return Response.redirect(back.toString(), 302);
  }

  if (!env.SUPABASE_URL) return plainErrorPage(500, 'Sign-in is not configured on this server.');
  if (!access || !refresh) return plainErrorPage(400, 'That sign-in went stale. Go back to the app you came from and connect again.');

  // The token, not the form, is the identity: verify the access token's signature
  // against Supabase's JWKS (the same verifier the money gate uses) and take sub/email
  // from its claims. A forged or expired consent POST dies here, minting nothing.
  const userId = await defaultVerifySub(access, env.SUPABASE_URL);
  if (!userId) return plainErrorPage(400, 'That sign-in could not be verified. Go back to the app you came from and connect again.');
  const email = decodeJwtEmail(access) ?? String(form.get('email') ?? '');

  const grantId = crypto.randomUUID();
  await retireReplacedGrants(helpers, env, userId, authReq.clientId);

  let redirectTo: string;
  try {
    ({ redirectTo } = await helpers.completeAuthorization({
      request: authReq,
      userId,
      metadata: { custodyGrantId: grantId },
      scope: ['tasks'],
      // props are encrypted end-to-end by the library, but still: identifiers ONLY,
      // never session tokens. The tokens live in custody, under our own key.
      props: { grantId, userId, email },
      // revokeExistingGrants MUST stay false. A connector (claude.ai was the repro) makes
      // several /authorize attempts while wiring up; with the library default (revoke ON),
      // a later attempt revokes an earlier attempt's grant WHILE the connector is still
      // exchanging that earlier code at /token, which then 400s "Grant not found" and the
      // connector loops forever. Old grants do not need revoking here anyway:
      // retireReplacedGrants already deletes their custody (so their tokens 401 and they are
      // effectively dead), the explicit /mcp/disconnect hard-revokes, and the rest age out
      // via KV TTL. Turning this off is what makes a fresh connection reliable, not a dice roll.
      revokeExistingGrants: false,
    }));
  } catch {
    return plainErrorPage(400, 'This connection request is not valid any more. Go back to the app you came from and connect again.');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const ok = await putGrant(env, {
    grantId,
    userId,
    email,
    refreshToken: refresh,
    accessToken: access,
    accessExp: jwtExp(access) ?? nowSec + 3600,
  });
  if (!ok) {
    // Without custody the minted grant would 401 on every tool call forever. Better a
    // clean retry now than a wedged connector later, so no redirect on failure.
    console.warn('[mcp-oauth] custody write failed; authorization not delivered');
    return plainErrorPage(500, 'Could not finish connecting just now. Go back to the app you came from and try once more.');
  }

  // Connecting is the moment the account keeps the device's time zone (#24), so the assistant works on the
  // person's own day rather than the UTC one. Only on Allow, never on Cancel, and only once custody is stored, so a
  // connect that fails keeps nothing either. Best effort: a zone that does not validate, or a write that fails,
  // still connects, and the agent keeps the UTC day (the app keeps a zone current but never creates one, so until
  // Copy my token or the next connection).
  const zone = validZone(String(form.get('tz') ?? ''));
  if (zone && (await writeAccountZone(env, access, zone))) {
    // A zone kept just now is in the NEXT token Supabase mints, not this one. So custody's token is marked stale,
    // and the first tool call refreshes through getAccessToken's own path (rotation persisted, races covered by the
    // reuse window) and carries the zone. If that refresh fails for a passing reason, getAccessToken falls back on
    // this token while it is good, so a blip does not 401 the new connection. Without a kept zone, this token is good
    // for its whole life, as before. No tool call can arrive before the mark: the redirect below comes after it.
    await markAccessStale(env, grantId);
  }
  console.log(`[mcp-oauth] grant created: client=${authReq.clientId} custody=${grantId}`);
  return Response.redirect(redirectTo, 302);
}

// The defaultHandler: everything the provider does not handle itself lands here, which
// (given the composition in index.ts) is exactly the /authorize UI.
const authorizeHandler = {
  async fetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== '/authorize') return new Response('not found', { status: 404 });
    const helpers = env.OAUTH_PROVIDER;
    if (!helpers) return plainErrorPage(500, 'Sign-in is not available right now.');

    // Every step re-parses the OAuth params from the URL (the forms carry the original
    // query string in their action), so redirect_uri / PKCE / state handling stays
    // entirely the library's, on every request, with its client + redirect validation.
    let authReq: AuthRequest;
    let client: ClientInfo | null;
    try {
      authReq = await helpers.parseAuthRequest(request);
      client = await helpers.lookupClient(authReq.clientId);
    } catch {
      return plainErrorPage(400, 'This connection link is not valid. Go back to the app you came from and try connecting again.');
    }
    if (!client || !authReq.clientId || !authReq.redirectUri) {
      return plainErrorPage(400, 'This connection link is not valid. Go back to the app you came from and try connecting again.');
    }

    // Before anything is sent back to it (the PKCE refusal below redirects there), and before any code is emailed.
    if (refusedRedirect(authReq.redirectUri)) {
      return plainErrorPage(400, 'This connection link is not valid. Go back to the app you came from and try connecting again.');
    }

    // Enforce S256 PKCE at the door, before any UI renders or any session is minted. The
    // library (v0.8.1) treats code_challenge as OPTIONAL: allowPlainPKCE:false only rejects
    // the plain METHOD when a challenge is present, and a request with
    // code_challenge_method=S256 but NO code_challenge slips through parseAuthRequest, then
    // at /token isPkceEnabled = !!codeChallenge is false, so the whole PKCE check is skipped
    // and the code exchanges with no verifier. PKCE is the exact control that binds the code
    // to the initiating client (the wall that makes a leaked code useless), and every target
    // connector sends S256, so a request without it is not a real connector: refuse it as an
    // OAuth invalid_request. The redirect_uri was validated against the registered client by
    // parseAuthRequest above, so redirecting the error back to it is safe (and is what an
    // OAuth client expects); fall back to a plain page only if that URL will not build.
    if (!authReq.codeChallenge || authReq.codeChallengeMethod !== 'S256') {
      return pkceRequiredResponse(authReq);
    }

    const view: View = { search: url.search, clientName: client.clientName?.trim() || 'This app' };

    if (request.method === 'GET') return emailPage(view);
    if (request.method !== 'POST') return new Response('method not allowed', { status: 405 });

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return plainErrorPage(400, 'That did not come through right. Go back and try again.');
    }
    const step = String(form.get('step') ?? '');
    if (step === 'email') return stepEmail(request, env, ctx, form, view);
    if (step === 'code') return stepCode(env, form, view, authReq);
    if (step === 'consent') return stepConsent(env, helpers, authReq, form);
    return plainErrorPage(400, 'That did not come through right. Go back and try again.');
  },
};

// --- The provider ---------------------------------------------------------------

// One instance, module scope (its options are static; construction validates them).
// It serves /.well-known/*, /token and /register itself, guards /mcp and /api/v1
// with its token validation + the RFC 9728 401 challenge, and hands /authorize to the
// handler above. S256-only PKCE: OAuth 2.1 discourages plain, and every target
// connector (claude.ai, Cowork, ChatGPT) speaks S256. A desktop or phone app needs nothing
// special: the library lets a loopback redirect (http://127.0.0.1/...) use any port.
// A token asked for with `resource` set to one surface is refused on the other.
const PROVIDER_OPTIONS: OAuthProviderOptions<OAuthEnv> = {
  apiHandlers: { '/mcp': mcpApiHandler, '/api/v1': taskApiHandler },
  defaultHandler: authorizeHandler,
  authorizeEndpoint: '/authorize',
  tokenEndpoint: '/token',
  clientRegistrationEndpoint: '/register',
  scopesSupported: ['tasks'],
  allowImplicitFlow: false,
  allowPlainPKCE: false,
  resourceMetadata: { resource_name: 'DoubleDone' },
};
const provider = new OAuthProvider<OAuthEnv>(PROVIDER_OPTIONS);

/** The single entry point index.ts routes OAuth paths and non-legacy /mcp traffic to.
 *  Also folds RFC 8414's path-inserted form (/.well-known/oauth-authorization-server/mcp,
 *  which some MCP clients try first) onto the root path the library serves, for GET-ish
 *  requests only, so first-try discovery works without a fallback round-trip. */
export function oauthFetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  if (
    url.pathname.startsWith(AS_METADATA + '/') &&
    (request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS')
  ) {
    url.pathname = AS_METADATA;
    request = new Request(url.toString(), request);
  }
  return provider.fetch(request, env, ctx);
}

/** A signed-in app calling the task API. The provider checks its token and hands the call to taskApiHandler. When the
 *  provider refuses instead (an expired token, one for another surface, junk) it answers in OAuth's own words, so its
 *  401 is swapped for the one this API documents: a plain message, open CORS, and the pointer to the sign-in. A store
 *  that throws is the API's calm JSON 500, never a raw Cloudflare page. */
export async function taskApiFetch(request: Request, env: OAuthEnv, ctx: ExecutionContext): Promise<Response> {
  const token = apiBearer(request);
  // The service's tokens are `userId:grantId:secret`, under 100 characters. Anything else is a plain 401 here, because
  // it would be looked up as a storage key, and an overlong key makes the store throw.
  if (!SIGN_IN_SHAPE.test(token)) return unauthorized();
  // It reads the header letter for letter, so give it the spelling and the single space it expects.
  if (request.headers.get('Authorization') !== `Bearer ${token}`) {
    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${token}`);
    request = new Request(request, { headers });
  }
  let res: Response;
  try {
    res = await provider.fetch(request, env, ctx);
  } catch (e) {
    // Method, path and message only, as handleApi logs: never the body or the token.
    console.error('[api]', request.method, new URL(request.url).pathname, e instanceof Error ? e.message : String(e));
    return ourFault();
  }
  if (res.status !== 401) return res;
  const said = (await res.clone().json().catch(() => null)) as { error?: unknown } | null;
  return said?.error === 'invalid_token' ? unauthorized() : res;
}

/** POST /mcp/disconnect -- the IMMEDIATE, user-driven MCP kill switch, authed by the user's
 *  OWN Supabase token (verified against JWKS, so a forged token severs nothing). It DELETES
 *  every custody row for the user, which makes the very next getAccessToken for any of their
 *  connectors return null with no network -- closing the up-to-an-hour window where a cached
 *  access token would otherwise keep a distrusted connector alive after the user cut it off.
 *  (Signing out everywhere only revokes the Supabase refresh FAMILY; the cached access token
 *  outlives it. Removing custody is what makes revocation instant.) No elevated key is used:
 *  the user proves their own identity, and deletes only their own rows. If the provider
 *  helpers are in scope it also best-effort revokes the provider-side grants; the custody
 *  delete alone already severs access (a live opaque token resolves through custody to null
 *  -> 401 invalid_token -> the connector re-authorizes). The caller supplies origin-gated
 *  CORS, exactly like the Stripe handlers. */
export async function handleMcpDisconnect(request: Request, env: OAuthEnv, cors: Record<string, string>): Promise<Response> {
  const json = (status: number, body: object) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...cors } });

  const token = bearer(request);
  if (!token) return json(401, { error: 'sign_in_required' });
  if (!env.SUPABASE_URL) return json(503, { error: 'not configured' });
  const userId = await defaultVerifySub(token, env.SUPABASE_URL);
  if (!userId) return json(401, { error: 'sign_in_required' });

  // The guaranteed half: sever the token bridge immediately.
  const removed = await deleteGrantsForUser(env, userId);

  // The account keeps the device's time zone only while an assistant is connected (#24), and the privacy policy
  // says it goes when you disconnect, so clear it with the caller's own verified token. Best effort: the app clears
  // it as well if this did not land, and a failure here must never fail the disconnect.
  await writeAccountZone(env, token, null);

  // Best-effort provider-side cleanup: revoke the library's own grant records too. This route is served
  // BEFORE provider.fetch, so the helpers are never injected here; until 2026-10-05 that meant the
  // revoke below never ran, and a disconnected (or deleted) account's grants, whose props carry the
  // sign-in email, stayed in OAUTH_KV for at least the refresh TTL. getOAuthApi builds the same helpers
  // from the same options. The custody delete above is what cuts access; never let this fail the call.
  try {
    const helpers = env.OAUTH_PROVIDER ?? getOAuthApi(PROVIDER_OPTIONS, env);
    let cursor: string | undefined;
    do {
      const pageResult = await helpers.listUserGrants(userId, { cursor });
      for (const g of pageResult.items) {
        try {
          await helpers.revokeGrant(g.id, userId);
        } catch {
          // best effort per grant
        }
      }
      cursor = pageResult.cursor;
    } while (cursor);
  } catch {
    // best effort: custody is already gone, which is what severs access
  }

  return json(200, { ok: true, disconnected: removed });
}
