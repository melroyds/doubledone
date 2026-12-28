// DoubleDone AI backend (Cloudflare Worker).
// Holds the Anthropic key as a Worker secret and is the only thing that calls
// Claude. The app talks to this, never to Anthropic directly.

import type { OAuthHelpers } from '@cloudflare/workers-oauth-provider';

import { bearer as apiBearer, handleApi } from './api';
import { buildChartRequest, type ChartContext, CHART_MODEL, parseChartContext, parseChartResponse } from './chart';
import { buildClarifyRequest, CLARIFY_MODEL, parseClarifyResponse } from './clarify';
import { buildCombineRequest, COMBINE_MODEL, parseCombineResponse } from './combine';
import { buildDecomposeRequest, DECOMPOSE_MODEL, type DecomposeContext, parseDecomposeResponse } from './decompose';
import { buildFeedbackEmail, parseFeedback } from './feedback';
import { handleGiftEligibility, JUDGE_MODEL, maybeGiveForNote } from './feedback-month';
import { parseLanguage } from './lang';
import { buildLookbackSummaryRequest, LOOKBACK_SUMMARY_MODEL, parseLookbackSummaryResponse } from './lookbackSummary';
import { handleMcp, purgeBreakdownCounts } from './mcp';
import { purgeEndedGrants } from './mcp-grants';
import { handleMcpDisconnect, isJwtShaped, isOAuthPath, isTaskApiPath, type KVNamespaceLike, oauthFetch, taskApiFetch } from './oauth';
import { buildOcrRequest, type ImageMediaType, OCR_MODEL, parseMediaType, parseOcrResponse } from './ocr';
import { buildPlanRequest, parsePlanResponse, PLAN_MODEL } from './plan';
import { handleTrial, requirePremium } from './premium';
import { deleteSub, isHourTick, parsePushSub, saveSub, sendDailyNudges } from './push';
import { runMonitor } from './monitor';
import { buildSceneRequest, dataUrl, IMAGE_MODEL, imagePrompt, overDailyCap, parseImage, parseScene, parseSceneResponse, SCENE_CLAUDE_MODEL, SCENE_MODEL, sceneMessages } from './scrapbook';
import { buildEnergyRequest, ENERGY_MODEL, parseEnergyLevel, parseEnergyResponse, parseEnergyTasks } from './energy';
import { buildSequenceRequest, parseEnergy, parseSequenceResponse, SEQUENCE_MODEL } from './sequence';
import { PURCHASER_HEADER, purgeStorePremium } from './store-premium';
import { buildSplitRequest, parseSplitResponse, SPLIT_MODEL } from './split';
import { buildTinyRequest, parseTinyResponse, TINY_MODEL } from './tiny';
import { buildStrategiseRequest, parseStrategiseResponse, STRATEGISE_MODEL } from './strategise';
import { handleAnalytics } from './analytics';
import { ACTIVE_EVENTS, logAppEvent, parseAppEvent } from './events';
import { handleRcWebhook } from './revenuecat';
import { handleAppleReconcile } from './revenuecat-api';
import { handleReviewCode, handleReviewEmail } from './review-otp';
import { handleCheckout, handleCloseBilling, handleEntitlement, handlePortal, handleWebhook } from './stripe';
import { handleScrapbookPurge, type ScrapbookBucket, scrapbookOwner } from './scrapbook-purge';
import { type D1LikeDatabase, extractUsage, logAiCall, logOutcome, purgeOldAiText } from './telemetry';
import { buildTriageRequest, parseTriageResponse, TRIAGE_MODEL } from './triage';

// Cloudflare per-IP rate limiter binding (see wrangler.jsonc). Typed locally so we
// do not depend on a specific @cloudflare/workers-types version.
interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

// Workers AI binding (see wrangler.jsonc), typed locally so we do not depend on a
// specific @cloudflare/workers-types version. `run` returns the model's output.
interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

// R2 bucket binding (see wrangler.jsonc), typed locally so we do not depend on a
// specific @cloudflare/workers-types version. Holds the scrapbook keepsake images.
interface R2Binding extends ScrapbookBucket {
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string } } | null>;
}

// Cloudflare Email Routing send_email binding (see wrangler.jsonc), typed locally so we
// do not depend on a specific @cloudflare/workers-types version.
interface SendEmailBinding {
  send(message: unknown): Promise<void>;
}

export interface Env {
  ANTHROPIC_API_KEY: string;
  COMP_EMAILS?: string; // comma-separated always-premium comp allowlist (owner + feedback grants). A Worker secret, NOT in source.
  // Supabase project URL + public anon key. Used by the MCP server to proxy a
  // user's tasks (with the user's own bearer token) under row-level security. The
  // anon key is public/safe; both are Worker secrets (see CLAUDE.md), never committed.
  SUPABASE_URL?: string;
  SUPABASE_ANON_KEY?: string;
  // Per-IP rate limiter guarding the paid AI routes. Optional so tests / local
  // dev (no binding) simply skip the check.
  AI_LIMITER?: RateLimitBinding;
  // Workers AI, for the scrapbook image pipeline. Optional so tests inject a mock.
  AI?: AiBinding;
  // R2 bucket holding the scrapbook keepsake images (off the localStorage quota).
  SCRAPBOOKS?: R2Binding;
  // "on" makes /scrapbook/purge refuse a tagged keepsake to anyone but its verified owner (scrapbook-purge.ts).
  // Unset (the default) keeps the old key-is-the-capability rule while older store builds are still out.
  SCRAPBOOK_PURGE_ENFORCE?: string;
  // D1 store (Worker-bound): the moat's telemetry (pseudonymous) plus the
  // entitlements table (user-keyed) the Stripe webhook writes.
  DB?: D1LikeDatabase;
  // Stripe (test mode) for Premium. Secret key + webhook signing secret are Worker
  // secrets; the price id is a non-secret var (wrangler.jsonc). Optional so the app
  // and tests run with billing unconfigured.
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  STRIPE_PRICE_ID?: string;
  APP_URL?: string;
  // Web Push (Phase 2): the VAPID private key (the EC private JWK as a string) + the
  // contact subject. Worker secrets, never committed. Optional so the app/tests run
  // without push configured.
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  // In-app feedback: the send_email binding + the verified destination it delivers to.
  // FEEDBACK_TO is a Worker secret (the support inbox's verified address), never committed.
  // Both optional so the app + tests run with feedback unconfigured.
  SEND_EMAIL?: SendEmailBinding;
  FEEDBACK_TO?: string;
  // The launch control centre (see monitor.ts): the hard Anthropic cap in dollars (a
  // non-secret var, default 25) and an optional dead-man's-switch ping URL (a Worker
  // secret). Both drive the hourly health sweep + daily pulse on the cron below.
  ANTHROPIC_MONTHLY_CAP_USD?: string;
  HEARTBEAT_URL?: string;
  // The Analytics Centre (see analytics.ts): the shared secret gating the owner's
  // read-only /admin/analytics page. A Worker secret; unset = the page answers 503.
  ANALYTICS_TOKEN?: string;
  /** What the store-review page's address must carry (review-otp.ts). */
  REVIEW_CODE_KEY?: string;
  // MCP OAuth (the connect-by-URL path for claude.ai / Cowork / ChatGPT; see oauth.ts).
  // OAUTH_KV is the provider library's store (client registrations, grants, token
  // HASHES and encrypted props only, never a raw secret). OTP_LIMITER rate-limits the
  // authorize flow's email step per IP so the sign-in page cannot be scripted into an
  // email-spam cannon. MCP_GRANT_KEY (a Worker secret, base64 of 32 random bytes) is
  // the AES-GCM key grant custody (mcp-grants.ts) encrypts Supabase refresh tokens
  // with in D1. OAUTH_PROVIDER is injected by the library on requests it routes.
  OAUTH_KV?: KVNamespaceLike;
  OTP_LIMITER?: RateLimitBinding;
  // Per-user limit on POST /account/close-billing (see stripe.ts handleCloseBilling).
  BILLING_LIMITER?: RateLimitBinding;
  // The task API's ceiling, per account (60/min): an app's sign-in lasts a month, so a loop must not. See api.ts.
  API_LIMITER?: RateLimitBinding;
  // A RevenueCat v1 SECRET key (sk_…), a Worker secret. Read by POST /apple/reconcile, account deletion's Play
  // cancel, and the store check that lets an iPhone use Premium without an account (store-premium.ts), which
  // also keys its scrambled ids with it. Unset, the store check answers 503.
  RC_SECRET_KEY?: string;
  MCP_GRANT_KEY?: string;
  OAUTH_PROVIDER?: OAuthHelpers;
}

// The app's own origins. A browser request from anywhere else is refused before
// any paid Claude call, and cross-origin reads are blocked by omitting the
// Allow-Origin header. Native apps send no Origin and pass the origin check; the
// rate limiter is what caps them (and any script).
const ALLOWED_ORIGINS = [
  'https://doubledone.app',
  'https://www.doubledone.app',
  'https://doubledone.pages.dev',
  'http://localhost:8081',
  'http://localhost:19006',
];
const AI_ROUTES = new Set(['/chart', '/clarify', '/combine', '/decompose', '/energy', '/plan', '/sequence', '/split', '/tiny', '/strategise', '/triage', '/scrapbook', '/ocr', '/lookback-summary']);
// Max request-body size (bytes) on the TEXT AI routes, so one giant payload cannot run up the Anthropic
// bill (the rate limiter bounds frequency, this bounds size). 100 KB is far above any real brain-dump or
// goal. /ocr is exempt below: it legitimately carries a photo.
const MAX_TEXT_AI_BODY = 100_000;

const OPEN_COUNTS: ReadonlySet<string> = new Set(ACTIVE_EVENTS);

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  return ALLOWED_ORIGINS.includes(origin) || origin.endsWith('.doubledone.pages.dev');
}

function corsFor(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    // The purchase header too, so a browser caller never reads the store check as a network failure (today only
    // the iPhone app sends it, and native fetch ignores CORS).
    'Access-Control-Allow-Headers': `content-type, authorization, ${PURCHASER_HEADER.toLowerCase()}`,
    Vary: 'Origin',
  };
  if (isAllowedOrigin(origin)) headers['Access-Control-Allow-Origin'] = origin as string;
  return headers;
}

/** Sanitise the optional decompose context (the qualifying answers) from a body. */
function parseContext(raw: unknown): DecomposeContext | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined;
  const c = raw as Record<string, unknown>;
  const out: DecomposeContext = {};
  if (typeof c.dueDate === 'string') out.dueDate = c.dueDate;
  else if (c.dueDate === null) out.dueDate = null;
  if (c.spread === 'gradual' || c.spread === 'sameday') out.spread = c.spread;
  if (typeof c.question === 'string') out.question = c.question;
  if (typeof c.answer === 'string') out.answer = c.answer;
  return out;
}

// The application router: every route EXCEPT the MCP OAuth surface, byte-for-byte as
// it always was. The default export below wraps it, peeling off only /mcp (which is
// triaged between the legacy pasted-token path and the OAuth provider) and the OAuth
// endpoints themselves; everything else lands here untouched.
const router = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);
    const origin = request.headers.get('Origin');
    const cors = corsFor(origin);

    // /mcp is handled BEFORE this router (see the default export): a JWT-shaped bearer
    // goes to the legacy handleMcp, anything else to the OAuth provider.

    // Public REST API (token-authed, OpenAPI-described) over the user's tasks. Not
    // origin-gated: the bearer token is the auth, and handleApi carries its own CORS. A signed-in
    // app's opaque token never gets here: the default export hands it to the provider first.
    if (pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }

    // Stripe webhook: Stripe calls it server-to-server (no Origin). The signature is
    // the auth, and the raw body is needed to verify it, so it runs before anything else.
    if (pathname === '/stripe-webhook' && request.method === 'POST') {
      return handleWebhook(request, env, new Date().toISOString());
    }

    // RevenueCat webhook (Apple and Google Play): also server-to-server, no Origin. The Authorization
    // header (a shared secret) is the auth, plus RevenueCat's HMAC signature once RC_WEBHOOK_HMAC is
    // set. Writes the same D1 entitlements row as Stripe.
    if (pathname === '/rc-webhook' && request.method === 'POST') {
      return handleRcWebhook(request, env, new Date().toISOString(), Date.now());
    }

    // App Review sign-in relay: the latest OTP emailed to the review account, readable by a store
    // reviewer in a browser, at an address that carries REVIEW_CODE_KEY. Fed by the email() handler
    // below; lives only while the Email Routing rule for the review address exists. See review-otp.ts.
    if (pathname === '/review-code' && request.method === 'GET') {
      return handleReviewCode(env.DB, Date.now(), new URL(request.url).searchParams.get('key'), env.REVIEW_CODE_KEY);
    }

    // The Analytics Centre: the owner's token-gated, read-only morning glance over D1's
    // existing aggregates (money, AI spend vs cap, the moat's flywheel, scrapbooks). No
    // Origin gate (it is opened from a phone bookmark); the shared secret is the auth,
    // same posture as /rc-webhook. See analytics.ts.
    if (pathname === '/admin/analytics' && request.method === 'GET') {
      return handleAnalytics(request, env, Date.now());
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    if (pathname === '/health') {
      // Reports whether the key is wired, never the key itself.
      return Response.json({ ok: true, hasKey: Boolean(env.ANTHROPIC_API_KEY) }, { headers: cors });
    }

    // Delete a user's own scrapbook images from R2 on account deletion. A tagged image only for its verified
    // owner; an untagged (older or anonymous) one by its unguessable key, as before (scrapbook-purge.ts).
    if (pathname === '/scrapbook/purge' && request.method === 'POST') {
      return handleScrapbookPurge(request, env, cors);
    }
    // Public read for a scrapbook keepsake image stored in R2. Not origin-gated (the
    // <Image> tag loads it cross-origin), read-only, and the key is an unguessable
    // UUID. Long-cached and immutable.
    if (request.method === 'GET' && pathname.startsWith('/scrapbook-img/')) {
      if (!env.SCRAPBOOKS) return new Response('not found', { status: 404 });
      const key = decodeURIComponent(pathname.slice('/scrapbook-img/'.length));
      const obj = await env.SCRAPBOOKS.get(key);
      if (!obj) return new Response('not found', { status: 404 });
      return new Response(obj.body, {
        headers: {
          'content-type': obj.httpMetadata?.contentType ?? 'image/jpeg',
          'cache-control': 'public, max-age=31536000, immutable',
          // The web client fetch()es this image to composite the shareable keepsake page
          // (share.web.ts); without CORS that cross-origin fetch fails and the share
          // silently degrades. Safe to open: public read-only bytes behind an
          // unguessable key, already loadable cross-origin by any <img> tag.
          'access-control-allow-origin': '*',
        },
      });
    }

    // Stripe Premium: create a Checkout session, and read the current entitlement.
    // Both are authed with the user's Supabase token (the user id rides into Stripe so
    // the webhook can attribute the subscription). No Anthropic cost, so not gated.
    // The money routes: a browser call must come from the app's own origin (cross-site abuse); native apps
    // send no Origin and pass. Who is asking is settled INSIDE each handler by verifying the token's
    // signature, the same check /trial/start has always made (2026-09-25 audit).
    const moneyRoute =
      ((pathname === '/checkout' || pathname === '/portal' || pathname === '/account/close-billing') && request.method === 'POST') ||
      ((pathname === '/entitlement' || pathname === '/gift/eligibility') && request.method === 'GET');
    if (moneyRoute && origin !== null && !isAllowedOrigin(origin)) {
      return Response.json({ error: 'forbidden origin' }, { status: 403, headers: cors });
    }
    if (pathname === '/checkout' && request.method === 'POST') {
      return handleCheckout(request, env, cors);
    }
    if (pathname === '/portal' && request.method === 'POST') {
      return handlePortal(request, env, cors);
    }
    // Account deletion runs this FIRST: it cancels every Stripe subscription that can still charge the
    // caller, and the app deletes nothing unless it answers 200 with a count. Must be deployed BEFORE any
    // client that calls it ships, or deletion refuses for everyone (an unknown route answers a plain 200
    // 'doubledone-ai', which the client correctly reads as a failure).
    if (pathname === '/account/close-billing' && request.method === 'POST') {
      return handleCloseBilling(request, env, cors);
    }
    if (pathname === '/entitlement' && request.method === 'GET') {
      return handleEntitlement(request, env, cors);
    }
    if (pathname === '/trial/start' && request.method === 'POST') {
      return handleTrial(request, env, cors);
    }
    // "A month on us": can this account get a month for a note right now? Every offer surface waits on this.
    if (pathname === '/gift/eligibility' && request.method === 'GET') {
      return handleGiftEligibility(request, env, cors);
    }
    // Attach an anonymous Apple purchase to the signed-in account. No request body: the server uses
    // the verified `sub` from the caller's own token, so a caller can only ever reconcile themselves.
    if (pathname === '/apple/reconcile' && request.method === 'POST') {
      return handleAppleReconcile(request, env, cors, new Date().toISOString(), Date.now());
    }

    // Web Push (Phase 2 reminders): store / remove a browser subscription for the daily
    // nudge. Browser-only, so origin-gated; the daily cron sends to the stored subs.
    if (pathname === '/push/subscribe' && request.method === 'POST') {
      if (!isAllowedOrigin(origin)) {
        return Response.json({ error: 'forbidden origin' }, { status: 403, headers: cors });
      }
      let sub: ReturnType<typeof parsePushSub> = null;
      try {
        sub = parsePushSub(await request.json());
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!sub) {
        return Response.json({ error: 'invalid subscription' }, { status: 400, headers: cors });
      }
      // Awaited, so ok means stored (#17). A 503 leaves the browser's offset unsent, and it tries again on its next open.
      if (!(await saveSub(env, sub))) {
        return Response.json({ error: 'could not save just now' }, { status: 503, headers: cors });
      }
      return Response.json({ ok: true }, { headers: cors });
    }
    if (pathname === '/push/unsubscribe' && request.method === 'POST') {
      if (!isAllowedOrigin(origin)) {
        return Response.json({ error: 'forbidden origin' }, { status: 403, headers: cors });
      }
      let endpoint = '';
      try {
        const body = (await request.json()) as { endpoint?: unknown };
        endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!endpoint) {
        return Response.json({ error: 'endpoint required' }, { status: 400, headers: cors });
      }
      ctx.waitUntil(deleteSub(env, endpoint));
      return Response.json({ ok: true }, { headers: cors });
    }

    // Guard the paid AI routes before any upstream call. A browser request from a
    // disallowed origin is refused (cross-site abuse); native apps send no Origin
    // and pass here. A per-IP rate limit then caps scripted abuse against the
    // $25/mo Anthropic budget. Both run before the body is even read.
    if (request.method === 'POST' && (AI_ROUTES.has(pathname) || pathname === '/outcome' || pathname === '/feedback' || pathname === '/event')) {
      if (origin !== null && !isAllowedOrigin(origin)) {
        return Response.json({ error: 'forbidden origin' }, { status: 403, headers: cors });
      }
      if (env.AI_LIMITER) {
        const ip = request.headers.get('CF-Connecting-IP') ?? 'anon';
        // /event gets its OWN per-IP budget (a distinct key in the same namespace):
        // free beacon traffic must never spend the paid-AI window of a shared IP
        // (CGNAT puts thousands behind one address), nor the reverse.
        const key = pathname === '/event' ? `evt:${ip}` : ip;
        const { success } = await env.AI_LIMITER.limit({ key });
        if (!success) {
          return Response.json({ error: 'rate limited, try again shortly' }, { status: 429, headers: cors });
        }
      }
      // Size cap on the text routes (see MAX_TEXT_AI_BODY). Read a CLONE so the handler can still read the
      // body, and measure the real UTF-8 BYTE length: a content-length header can be absent or lie, and a
      // plain .length (UTF-16 code units) undercounts multibyte scripts (CJK, Cyrillic, emoji) by up to ~3x.
      // /ocr is exempt: it carries a real photo and enforces its own larger limit downstream.
      if (pathname !== '/ocr') {
        const probeBytes = new TextEncoder().encode(await request.clone().text()).length;
        if (probeBytes > MAX_TEXT_AI_BODY) {
          return Response.json({ error: 'request too large' }, { status: 413, headers: cors });
        }
      }
    }

    // The completion half of the moat flywheel: an anonymised ping that a
    // decomposition's step finished, linked only by its pseudonymous id (the same id
    // the /plan call stored on its ai_calls row). No identity, no task text, ever.
    if (pathname === '/outcome' && request.method === 'POST') {
      let corrId = '';
      let stepsTotal: number | null = null;
      let daysElapsed = 0;
      try {
        const body = (await request.json()) as { id?: unknown; steps_total?: unknown; days_elapsed?: unknown };
        corrId = typeof body.id === 'string' ? body.id : '';
        stepsTotal = typeof body.steps_total === 'number' ? Math.max(0, Math.floor(body.steps_total)) : null;
        daysElapsed = typeof body.days_elapsed === 'number' ? Math.max(0, Math.floor(body.days_elapsed)) : 0;
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!corrId) {
        return Response.json({ error: 'id is required' }, { status: 400, headers: cors });
      }
      ctx.waitUntil(logOutcome(env, { corrId, stepsTotal, daysElapsed }));
      return Response.json({ ok: true }, { headers: cors });
    }

    // The app-event beacon: a pseudonymous count that a client-only feature was used
    // (Settle first), so the Analytics Centre can see it at all. Only a CLOSED
    // allowlist of names (events.ts) can be stored — no identity, no content — and an
    // unknown name is accepted-and-dropped so probing teaches nothing. Origin-gated +
    // rate-limited + size-capped by the guard above.
    if (pathname === '/event' && request.method === 'POST') {
      let event: string | null = null;
      try {
        event = parseAppEvent(await request.json());
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      // The four open counts (2026-11-27) are kept on the device until they are answered (the client's lib/active), so
      // they get a true answer: written, and said so with `stored: true`, or a 503 that keeps them owed. Answering before
      // the write would clear a device's one new-install or sixth-week count even when D1 had failed to keep it. The
      // marker is what the device waits for, because an older Worker (a rollback, or a deploy without these names)
      // answers the same names with a plain 200 and stores nothing. Every other name, and every older app (which never
      // reads the answer), stays fire-and-forget.
      if (event && OPEN_COUNTS.has(event)) {
        if (!(await logAppEvent(env, event))) {
          return Response.json({ error: 'could not save that just now' }, { status: 503, headers: cors });
        }
        return Response.json({ ok: true, stored: true }, { headers: cors });
      } else if (event) {
        ctx.waitUntil(logAppEvent(env, event));
      }
      return Response.json({ ok: true }, { headers: cors });
    }

    // In-app feedback: the user's typed note in, an email to the support inbox out (via
    // the send_email binding). Awaited, not fire-and-forget, so the form can tell the user
    // it actually sent. Origin-gated + rate-limited by the guard above.
    if (pathname === '/feedback' && request.method === 'POST') {
      const parsed = parseFeedback(await request.json().catch(() => null));
      if (!parsed.ok) {
        return Response.json({ error: parsed.error }, { status: 400, headers: cors });
      }
      if (!env.SEND_EMAIL || !env.FEEDBACK_TO) {
        return Response.json({ error: 'feedback is not configured' }, { status: 503, headers: cors });
      }
      const from = 'feedback@doubledone.app';
      const raw = buildFeedbackEmail({
        from,
        to: env.FEEDBACK_TO,
        text: parsed.text,
        context: parsed.context,
        uuid: crypto.randomUUID(),
        date: new Date().toUTCString(),
      });
      try {
        const { EmailMessage } = (await import('cloudflare:email')) as {
          EmailMessage: new (from: string, to: string, raw: string) => unknown;
        };
        await env.SEND_EMAIL.send(new EmailMessage(from, env.FEEDBACK_TO, raw));
      } catch {
        return Response.json({ error: 'could not send just now' }, { status: 502, headers: cors });
      }
      // The note reached the inbox. Now, and only now, a month may follow it ("A month on us"). Every "no" comes
      // back as {}, so the reply never says why, and the note check never sees the sender's identity: it is sent no
      // account, and an email address they add for a reply is taken out first (judge.ts, withoutAddresses).
      const give = await maybeGiveForNote(request, env, parsed.text, parsed.aiAllowed, {
        logCheck: (e) =>
          ctx.waitUntil(
            logAiCall(env, {
              endpoint: 'noteCheck', model: JUDGE_MODEL, input: { chars: parsed.text.length }, output: e.ok ? { done: true } : null,
              inputTokens: e.raw ? extractUsage(e.raw).input : null, outputTokens: e.raw ? extractUsage(e.raw).output : null,
              latencyMs: e.latencyMs, ok: e.ok, ...(e.error ? { error: e.error } : {}),
            }),
          ),
      });
      if (give.check === 'stopped') ctx.waitUntil(logAppEvent(env, 'feedback.check.stopped'));
      if (give.check === 'failed') ctx.waitUntil(logAppEvent(env, 'feedback.check.failed'));
      if (give.givenUntil != null) ctx.waitUntil(logAppEvent(env, 'feedback.gift.given'));
      return Response.json(give.givenUntil != null ? { ok: true, givenUntil: give.givenUntil } : { ok: true }, { headers: cors });
    }

    // Break it down, call 1: a dreaded task in, three qualifying questions out.
    if (pathname === '/clarify' && request.method === 'POST') {
      let task = '';
      let language: string | undefined;
      try {
        const body = (await request.json()) as { task?: unknown; language?: unknown };
        task = typeof body.task === 'string' ? body.task.trim() : '';
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!task) {
        return Response.json({ error: 'task is required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildClarifyRequest(task, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'clarify', model: CLARIFY_MODEL, input: { task }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const questions = parseClarifyResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'clarify', model: CLARIFY_MODEL, input: { task }, output: { questions },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ questions }, { headers: cors });
    }

    // Break it down, call 2: a dreaded task (+ the qualifying answers) in, atomic
    // time-boxed steps out.
    if (pathname === '/decompose' && request.method === 'POST') {
      let task = '';
      let context: DecomposeContext | undefined;
      let language: string | undefined;
      try {
        const body = (await request.json()) as { task?: unknown; context?: unknown; language?: unknown };
        task = typeof body.task === 'string' ? body.task.trim() : '';
        context = parseContext(body.context);
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!task) {
        return Response.json({ error: 'task is required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildDecomposeRequest(task, env.ANTHROPIC_API_KEY, context, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'decompose', model: DECOMPOSE_MODEL, input: { task }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const steps = parseDecomposeResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'decompose', model: DECOMPOSE_MODEL, input: { task }, output: { steps },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ steps }, { headers: cors });
    }

    // OCR photo capture (PREMIUM): a photo of a list in, the task titles out, for the user to
    // review and edit in the brain-dump box before anything is committed. The FIRST costed route
    // behind requirePremium (the money gate): it cryptographically verifies the Supabase JWT and
    // reads the D1 entitlement, fail-closed, or, for an iPhone with no account, checks its store
    // purchase (store-premium.ts). Validation (cheap, no AI) runs before the gate so a
    // bad body is a clean 400/413; the gate runs before any vision call so non-premium never spends.
    if (pathname === '/ocr' && request.method === 'POST') {
      let imageBase64 = '';
      let mediaType: ImageMediaType = 'image/jpeg';
      let language: string | undefined;
      try {
        const body = (await request.json()) as { image?: unknown; mediaType?: unknown; language?: unknown };
        imageBase64 = typeof body.image === 'string' ? body.image.trim() : '';
        mediaType = parseMediaType(body.mediaType);
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!imageBase64) {
        return Response.json({ error: 'image is required' }, { status: 400, headers: cors });
      }
      // ~1.9MB of base64 is roughly a 1.4MB image; the client downscales to ~1080px JPEG, far
      // under this. A server backstop so a huge upload cannot run up vision tokens against the cap.
      if (imageBase64.length > 1_900_000) {
        return Response.json({ error: 'image too large' }, { status: 413, headers: cors });
      }
      // The money gate: verify the token and the premium entitlement before spending any tokens.
      // CORS on ALL of 401 / 403 / 503 (a CORS-less error reads as a network failure in the browser).
      const gate = await requirePremium(request, env);
      if (!gate.ok) {
        return Response.json({ error: 'premium required' }, { status: gate.status, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildOcrRequest(imageBase64, mediaType, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'ocr', model: OCR_MODEL, input: { bytes: imageBase64.length }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const tasks = parseOcrResponse(raw);
      const usage = extractUsage(raw);
      // Privacy: log only the image SIZE and the task COUNT, never the image or the titles. The
      // image is never stored anywhere; OCR titles are raw transcription with low moat value and
      // higher sensitivity than typed text, so they stay out of the pseudonymous log.
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'ocr', model: OCR_MODEL, input: { bytes: imageBase64.length }, output: { count: tasks.length },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ tasks }, { headers: cors });
    }

    // Lookback weekly summary (PREMIUM): a finished week's titles in, one warm display-only paragraph
    // out. Behind requirePremium like /ocr: cheap validation first, then the money gate before any spend.
    if (pathname === '/lookback-summary' && request.method === 'POST') {
      let titles: string[] = [];
      let language: string | undefined;
      try {
        const body = (await request.json()) as { titles?: unknown; language?: unknown };
        titles = Array.isArray(body.titles)
          ? body.titles.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).map((s) => s.trim())
          : [];
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (titles.length === 0) {
        return Response.json({ error: 'titles are required' }, { status: 400, headers: cors });
      }
      const gate = await requirePremium(request, env);
      if (!gate.ok) {
        return Response.json({ error: 'premium required' }, { status: gate.status, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }
      const { url, init } = buildLookbackSummaryRequest(titles, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'lookbackSummary', model: LOOKBACK_SUMMARY_MODEL, input: { count: titles.length }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const summary = parseLookbackSummaryResponse(raw);
      const usage = extractUsage(raw);
      // Privacy: log only the title COUNT and the summary LENGTH, never the titles or the paragraph.
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'lookbackSummary', model: LOOKBACK_SUMMARY_MODEL, input: { count: titles.length }, output: { chars: summary.length },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ summary }, { headers: cors });
    }

    // Chart a course (PREMIUM): a goal in, a calm ordered list of the next steps toward it out. Behind
    // requirePremium like /ocr: validate first, then the money gate before any (token-heavy Sonnet) spend.
    if (pathname === '/chart' && request.method === 'POST') {
      let goal = '';
      let context: ChartContext | undefined;
      let language: string | undefined;
      try {
        const body = (await request.json()) as { goal?: unknown; context?: unknown; language?: unknown };
        goal = typeof body.goal === 'string' ? body.goal.trim() : '';
        context = parseChartContext(body.context);
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!goal) {
        return Response.json({ error: 'goal is required' }, { status: 400, headers: cors });
      }
      const gate = await requirePremium(request, env);
      if (!gate.ok) {
        return Response.json({ error: 'premium required' }, { status: gate.status, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }
      const { url, init } = buildChartRequest(goal, env.ANTHROPIC_API_KEY, context, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'chart', model: CHART_MODEL, input: { goal }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const course = parseChartResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'chart', model: CHART_MODEL, input: { goal }, output: course,
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ course }, { headers: cors });
    }

    // Plan my order (PREMIUM): today's tasks in, a calm suggested order out. Behind requirePremium like /ocr:
    // validate first, then the money gate before any spend. Orders in place, it never moves a task to a day.
    if (pathname === '/sequence' && request.method === 'POST') {
      let seqTasks: { id: string; title: string }[] = [];
      let energy: 'low' | 'medium' | 'good' | undefined;
      let language: string | undefined;
      let day: 'work' | 'off' | undefined;
      let setting: 'indoors' | 'out' | 'either' | undefined;
      try {
        const body = (await request.json()) as { tasks?: unknown; energy?: unknown; language?: unknown; day?: unknown; setting?: unknown };
        seqTasks = Array.isArray(body.tasks)
          ? body.tasks
              .filter(
                (t): t is { id: string; title: string } =>
                  t != null && typeof (t as { id?: unknown }).id === 'string' && typeof (t as { title?: unknown }).title === 'string',
              )
              .map((t) => ({ id: t.id, title: t.title }))
          : [];
        energy = parseEnergy(body.energy);
        language = parseLanguage(body.language);
        // Anything unrecognised stays undefined, so a junk value is silently "they did not say"
        // rather than a wrong assumption baked into the plan.
        day = body.day === 'work' || body.day === 'off' ? body.day : undefined;
        setting = body.setting === 'indoors' || body.setting === 'out' || body.setting === 'either' ? body.setting : undefined;
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (seqTasks.length === 0) {
        return Response.json({ error: 'tasks are required' }, { status: 400, headers: cors });
      }
      const gate = await requirePremium(request, env);
      if (!gate.ok) {
        return Response.json({ error: 'premium required' }, { status: gate.status, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }
      const { url, init } = buildSequenceRequest(seqTasks, env.ANTHROPIC_API_KEY, energy, language, day, setting);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'sequence', model: SEQUENCE_MODEL, input: { count: seqTasks.length, energy: energy ?? null, day: day ?? null, setting: setting ?? null }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const order = parseSequenceResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'sequence', model: SEQUENCE_MODEL, input: { count: seqTasks.length, energy: energy ?? null }, output: { order: order.length },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ order }, { headers: cors });
    }

    // Break it down (phased): a dreaded task (+ answers) in, a roadmap of phases
    // plus phase-one's concrete steps out.
    if (pathname === '/plan' && request.method === 'POST') {
      let task = '';
      let context: DecomposeContext | undefined;
      let language: string | undefined;
      let corrId: string | undefined;
      try {
        const body = (await request.json()) as { task?: unknown; context?: unknown; language?: unknown; decompositionId?: unknown };
        task = typeof body.task === 'string' ? body.task.trim() : '';
        context = parseContext(body.context);
        language = parseLanguage(body.language);
        corrId = typeof body.decompositionId === 'string' ? body.decompositionId : undefined;
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!task) {
        return Response.json({ error: 'task is required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildPlanRequest(task, env.ANTHROPIC_API_KEY, context, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'plan', model: PLAN_MODEL, input: { task }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`, corrId,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const plan = parsePlanResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'plan', model: PLAN_MODEL, input: { task }, output: plan,
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true, corrId,
        }),
      );
      return Response.json({ plan }, { headers: cors });
    }

    // Strategise: an over-full day in, a calm re-spread plan out.
    if (pathname === '/strategise' && request.method === 'POST') {
      let tasks: { id: string; title: string; big?: boolean }[] = [];
      let language: string | undefined;
      try {
        const body = (await request.json()) as { tasks?: unknown; language?: unknown };
        language = parseLanguage(body.language);
        if (Array.isArray(body.tasks)) {
          tasks = body.tasks
            .filter(
              (t): t is { id: string; title: string; big?: boolean } =>
                t != null &&
                typeof (t as { id?: unknown }).id === 'string' &&
                typeof (t as { title?: unknown }).title === 'string',
            )
            .map((t) => ({ id: t.id, title: t.title, big: (t as { big?: unknown }).big === true }));
        }
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (tasks.length === 0) {
        return Response.json({ error: 'tasks are required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildStrategiseRequest(tasks, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'strategise', model: STRATEGISE_MODEL, input: { tasks }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const plan = parseStrategiseResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'strategise', model: STRATEGISE_MODEL, input: { tasks }, output: { plan },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ plan }, { headers: cors });
    }

    // AI triage: a brain-dump of lines in, each sorted into today / later / decompose.
    if (pathname === '/triage' && request.method === 'POST') {
      let lines: string[] = [];
      try {
        const body = (await request.json()) as { lines?: unknown };
        if (Array.isArray(body.lines)) {
          lines = body.lines.filter((l): l is string => typeof l === 'string' && l.trim().length > 0);
        }
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (lines.length === 0) {
        return Response.json({ error: 'lines are required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildTriageRequest(lines, env.ANTHROPIC_API_KEY);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'triage', model: TRIAGE_MODEL, input: { lines }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const items = parseTriageResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'triage', model: TRIAGE_MODEL, input: { lines }, output: { items },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ items }, { headers: cors });
    }

    // AI split: one run-on brain-dump (often dictated in a single breath, no
    // pauses) in, the separate tasks out. It ONLY splits; /triage then sorts the
    // lines. Cheap (Haiku), on the friction-free capture path.
    if (pathname === '/split' && request.method === 'POST') {
      let text = '';
      try {
        const body = (await request.json()) as { text?: unknown };
        text = typeof body.text === 'string' ? body.text.trim() : '';
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!text) {
        return Response.json({ error: 'text is required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildSplitRequest(text, env.ANTHROPIC_API_KEY);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'split', model: SPLIT_MODEL, input: { text }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const items = parseSplitResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'split', model: SPLIT_MODEL, input: { text }, output: { items },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ items }, { headers: cors });
    }

    // AI energy matching: today's open tasks plus how much the person has right now, ONE
    // task back with a warm line on why it fits. Propose-only; the client decides to start.
    // Free tier is metered CLIENT-side (15 a calendar month, the scrapbook precedent); this
    // route stays unauthenticated like /tiny, bounded by the shared rate cap and body cap.
    if (pathname === '/energy' && request.method === 'POST') {
      let tasks: ReturnType<typeof parseEnergyTasks> = [];
      let energy: ReturnType<typeof parseEnergyLevel> = 'medium';
      let language: string | undefined;
      try {
        const body = (await request.json()) as { tasks?: unknown; energy?: unknown; language?: unknown };
        tasks = parseEnergyTasks(body.tasks);
        energy = parseEnergyLevel(body.energy);
        language = parseLanguage(body.language);
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (tasks.length === 0) {
        return Response.json({ error: 'tasks are required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildEnergyRequest(tasks, energy, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'energy', model: ENERGY_MODEL, input: { count: tasks.length, energy }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const pick = parseEnergyResponse(raw, new Set(tasks.map((t) => t.id)));
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'energy', model: ENERGY_MODEL, input: { count: tasks.length, energy }, output: pick ? { picked: true } : null,
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: pick != null,
        }),
      );
      if (!pick) {
        return Response.json({ error: 'no pick' }, { status: 502, headers: cors });
      }
      return Response.json(pick, { headers: cors });
    }

    // AI "make it tiny": a dreaded task in, a 2-minute starter version out (the wall of
    // awful, shrunk). The real task is kept client-side as the silent parent.
    if (pathname === '/tiny' && request.method === 'POST') {
      let task = '';
      try {
        const body = (await request.json()) as { task?: unknown };
        task = typeof body.task === 'string' ? body.task.trim() : '';
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (!task) {
        return Response.json({ error: 'task is required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildTinyRequest(task, env.ANTHROPIC_API_KEY);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'tiny', model: TINY_MODEL, input: { task }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const tiny = parseTinyResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'tiny', model: TINY_MODEL, input: { task }, output: { tiny },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ tiny }, { headers: cors });
    }

    // Combine: several task titles in, one umbrella title out (the inverse of
    // Bite-the-Elephant). Cheap (Haiku); the client folds the tasks into the umbrella.
    if (pathname === '/combine' && request.method === 'POST') {
      let titles: string[] = [];
      let language: string | undefined;
      try {
        const body = (await request.json()) as { titles?: unknown; language?: unknown };
        language = parseLanguage(body.language);
        if (Array.isArray(body.titles)) {
          titles = body.titles
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim());
        }
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (titles.length < 2) {
        return Response.json({ error: 'at least two titles are required' }, { status: 400, headers: cors });
      }
      if (!env.ANTHROPIC_API_KEY) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      const { url, init } = buildCombineRequest(titles, env.ANTHROPIC_API_KEY, language);
      const started = Date.now();
      const upstream = await fetch(url, init as RequestInit);
      if (!upstream.ok) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'combine', model: COMBINE_MODEL, input: { titles }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: `upstream ${upstream.status}`,
          }),
        );
        return Response.json({ error: 'upstream error' }, { status: 502, headers: cors });
      }
      const raw = await upstream.json();
      const title = parseCombineResponse(raw);
      const usage = extractUsage(raw);
      ctx.waitUntil(
        logAiCall(env, {
          endpoint: 'combine', model: COMBINE_MODEL, input: { titles }, output: { title },
          inputTokens: usage.input, outputTokens: usage.output, latencyMs: Date.now() - started, ok: true,
        }),
      );
      return Response.json({ title }, { headers: cors });
    }

    // AI scrapbook: a finished week's task titles in, a calm Dusk keepsake image
    // out. A two-step Workers AI pipeline (distil an abstract scene, then render
    // it). No Anthropic call, so it runs off the Workers AI free tier, never the
    // $25/mo budget. The image comes back base64 in JSON, ready for the client.
    if (pathname === '/scrapbook' && request.method === 'POST') {
      let titles: string[] = [];
      try {
        const body = (await request.json()) as { titles?: unknown };
        if (Array.isArray(body.titles)) {
          titles = body.titles
            .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
            .map((t) => t.trim());
        }
      } catch {
        return Response.json({ error: 'invalid body' }, { status: 400, headers: cors });
      }
      if (titles.length === 0) {
        return Response.json({ error: 'titles are required' }, { status: 400, headers: cors });
      }
      if (!env.AI) {
        return Response.json({ error: 'server not configured' }, { status: 500, headers: cors });
      }

      // Abuse backstop: bound image generation per client IP over a rolling 24h, so a scripted caller cannot
      // mint unlimited keepsakes off one IP and drain the shared Workers AI budget. Generous (no legitimate
      // user, free 1/month or premium up to 4/week, comes near it). Fails OPEN: a store hiccup must never deny a
      // real keepsake.
      const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
      if (env.DB) {
        try {
          const since = Date.now() - 86_400_000;
          const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM scrapbook_log WHERE ip = ?1 AND created_at >= ?2').bind(ip, since).first<{ n: number }>();
          // Purge rows past the 24h window so this abuse log never holds an IP longer than the privacy policy promises.
          await env.DB.prepare('DELETE FROM scrapbook_log WHERE created_at < ?1').bind(since).run();
          if (row && overDailyCap(row.n)) {
            return Response.json({ error: 'rate_limited' }, { status: 429, headers: cors });
          }
        } catch {
          // fail open: a missing table or transient error must never block a keepsake
        }
      }

      const started = Date.now();
      try {
        // The scene: Claude Haiku first (grounded, one object per finished item), the
        // Workers AI 3B model as the fallback so an Anthropic hiccup never costs a
        // keepsake. Still ONE ai_calls row per keepsake (the Analytics Centre counts
        // keepsakes by those rows); the model field names the scene writer, so the
        // spend sweep prices the Haiku tokens correctly.
        let scene = '';
        let sceneModel: string = IMAGE_MODEL;
        let sceneTokens: { input: number | null; output: number | null } = { input: null, output: null };
        if (env.ANTHROPIC_API_KEY) {
          try {
            const sceneReq = buildSceneRequest(titles, env.ANTHROPIC_API_KEY);
            const upstream = await fetch(sceneReq.url, sceneReq.init as RequestInit);
            if (upstream.ok) {
              const raw = await upstream.json();
              scene = parseSceneResponse(raw);
              if (scene) {
                sceneModel = SCENE_CLAUDE_MODEL;
                sceneTokens = extractUsage(raw);
              }
            }
          } catch {
            // fall through to the Workers AI scene
          }
        }
        if (!scene) {
          const sceneRes = await env.AI.run(SCENE_MODEL, {
            messages: sceneMessages(titles),
            temperature: 0.7,
            max_tokens: 60,
          });
          scene = parseScene(sceneRes);
        }
        const imageRes = await env.AI.run(IMAGE_MODEL, { prompt: imagePrompt(scene), steps: 4 });
        const base64 = parseImage(imageRes);
        if (!base64) throw new Error('no image returned');
        // Persist the bytes to R2 and hand back a small URL, so the client stores an
        // ~80-char link instead of a ~500KB data-URL (the localStorage quota fix).
        // Falls back to the inline data-URL if R2 is unbound or hiccups.
        let image = dataUrl(base64);
        if (env.SCRAPBOOKS) {
          try {
            const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
            const key = `${crypto.randomUUID()}.jpg`;
            // A signed-in person's keepsake is tagged with their verified id, so only they can purge it
            // (scrapbook-purge.ts). Signed out, it stays untagged, as every keepsake before 2026-10-05 is.
            const owner = await scrapbookOwner(request, env.SUPABASE_URL);
            await env.SCRAPBOOKS.put(key, bytes, {
              httpMetadata: { contentType: 'image/jpeg' },
              ...(owner ? { customMetadata: { owner } } : {}),
            });
            image = `${new URL(request.url).origin}/scrapbook-img/${key}`;
          } catch {
            // keep the data-URL fallback
          }
        }
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'scrapbook', model: sceneModel, input: { titles }, output: { caption: scene },
            inputTokens: sceneTokens.input, outputTokens: sceneTokens.output, latencyMs: Date.now() - started, ok: true,
          }),
        );
        if (env.DB) {
          const db = env.DB;
          ctx.waitUntil(
            (async () => {
              try {
                // Create-if-missing first (the monitor's alerts_sent pattern): a run of generations
                // once vanished into this catch because the table postdated them, which left
                // the abuse backstop permanently open (found 2026-08-01 via the Analytics
                // Centre reading 0). Self-healing beats a manual schema apply nobody re-runs.
                await db
                  .prepare('CREATE TABLE IF NOT EXISTS scrapbook_log (id integer primary key autoincrement, ip text not null, created_at integer not null)')
                  .run();
                await db.prepare('INSERT INTO scrapbook_log (ip, created_at) VALUES (?1, ?2)').bind(ip, Date.now()).run();
              } catch {
                // best effort: the keepsake was made; the backstop log is non-critical
              }
            })(),
          );
        }
        return Response.json({ image, caption: scene }, { headers: cors });
      } catch (e) {
        ctx.waitUntil(
          logAiCall(env, {
            endpoint: 'scrapbook', model: IMAGE_MODEL, input: { titles }, output: null,
            inputTokens: null, outputTokens: null, latencyMs: Date.now() - started,
            ok: false, error: e instanceof Error ? e.message : 'scrapbook error',
          }),
        );
        return Response.json({ error: 'could not make a scrapbook just now' }, { status: 502, headers: cors });
      }
    }

    return new Response('doubledone-ai', { status: 200, headers: cors });
  },
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { pathname } = new URL(request.url);

    // Defence-in-depth body ceiling for EVERY route (it ran first before the OAuth
    // split too, so the ordering is unchanged). The per-route field caps are the real
    // backstop, but a declared Content-Length over ~2MB (a multi-megabyte JSON body
    // that would be materialised in Worker memory before any validation) is rejected
    // here first. Content-Length can be absent or spoofed, so this is a backstop, not
    // the only check. ~1.9MB matches the existing /ocr budget.
    const declaredLen = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(declaredLen) && declaredLen > 2_000_000) {
      return new Response('payload too large', { status: 413, headers: corsFor(request.headers.get('Origin')) });
    }

    // The user-driven MCP kill switch (Disconnect AI connectors in Settings): authed by the
    // user's own Supabase token, browser-origin, so origin-gated like the other app routes.
    // Deletes the caller's custody rows immediately (see handleMcpDisconnect). Placed before
    // the '/mcp' exact-match triage below; '/mcp/disconnect' is not '/mcp', but keeping it
    // here makes the ordering explicit.
    if (pathname === '/mcp/disconnect') {
      const origin = request.headers.get('Origin');
      const cors = corsFor(origin);
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
      if (request.method !== 'POST') return new Response('method not allowed', { status: 405, headers: cors });
      if (origin !== null && !isAllowedOrigin(origin)) {
        return Response.json({ error: 'forbidden origin' }, { status: 403, headers: cors });
      }
      return handleMcpDisconnect(request, env, cors);
    }

    // The MCP triage (token-authed, not origin-gated, so browser-based MCP clients
    // like the Inspector reach it):
    //   OPTIONS            -> the legacy preflight (its permissive CORS, byte-for-byte)
    //   JWT-shaped bearer  -> the legacy pasted-token path, unchanged behaviour
    //   anything else      -> the OAuth provider: opaque-token validation into the same
    //                         tool logic, or (no auth at all) the RFC 9728 401 challenge
    //                         that tells claude.ai / ChatGPT to start the OAuth flow.
    //                         That 401 deliberately ends the old open no-auth discovery.
    if (pathname === '/mcp') {
      if (request.method === 'OPTIONS') return handleMcp(request, env);
      const auth = request.headers.get('Authorization') ?? '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
      if (token && isJwtShaped(token)) return handleMcp(request, env);
      return oauthFetch(request, env, ctx);
    }

    // The task API takes the same two kinds of token. An app that signed the person in through the
    // browser sends the provider's opaque token, so the provider checks it. A pasted token, no token
    // at all, the preflight and the two public docs pages go on to the router exactly as before.
    if (isTaskApiPath(pathname) && request.method !== 'OPTIONS') {
      const token = apiBearer(request);
      if (token && !isJwtShaped(token)) return taskApiFetch(request, env, ctx);
    }

    // The OAuth endpoints (/authorize, /token, /register, the two well-known metadata
    // documents) belong to the provider; every other path is the app's, untouched.
    if (isOAuthPath(pathname)) return oauthFetch(request, env, ctx);
    return router.fetch(request, env, ctx);
  },

  // Inbound email: Cloudflare Email Routing can route an address to this Worker. The only
  // address that should ever be routed here is the App Review sign-in relay (see review-otp.ts);
  // anything else is dropped. Removing the routing rule in the dashboard is the kill switch.
  async email(message: { to: string; raw: ReadableStream; rawSize: number }, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(handleReviewEmail(message, env.DB, new Date().toISOString()));
  },

  // Daily web-push nudge (Phase 2). A Cloudflare Cron Trigger fires every 15 minutes (wrangler.jsonc), so a
  // half-hour or 45-minute time zone gets its nudge on the hour (#18); this sends a payloadless push to each
  // subscription due at this tick. Timed by the tick's own scheduledTime, not the clock it happens to run at,
  // so a slow start never moves a sub out of its window. See push.ts.
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    const at = controller.scheduledTime;
    ctx.waitUntil(sendDailyNudges(env, at));
    // Everything else stays hourly, on the :00 tick only, so the heartbeat, the D1 sweep and the purges run
    // exactly as often as they did before the nudge moved to quarter hours.
    if (!isHourTick(at)) return;
    // The control centre: ping the dead-man's-switch, sweep D1 for trouble (spend / errors / abuse), and once a
    // day send the pulse. Isolated from the nudge above so a failure in one never blocks the other. See monitor.ts.
    ctx.waitUntil(runMonitor(env, at));
    // Purge abuse-log IPs past the 24h window every hour, so the privacy policy's "no more than 24 hours" holds
    // even through a stretch with no scrapbook traffic (the request path prunes too; this is the no-traffic backstop).
    if (env.DB) {
      try {
        ctx.waitUntil(
          env.DB.prepare('DELETE FROM scrapbook_log WHERE created_at < ?1')
            .bind(at - 86_400_000)
            .run()
            .then(
              () => undefined,
              () => undefined,
            ),
        );
      } catch {
        // fail open: a transient store error must never break the tick; the request path also prunes
      }
    }
    // The break_down cap's counts for hours already over (#7). Best effort; it never throws.
    ctx.waitUntil(purgeBreakdownCounts(env.DB, at));
    // The store check's answers past their expiry and its counters whose minute, hour or day is over, so an answer
    // is gone within two hours of its check (the privacy policy's promise). Best effort, and it never throws.
    ctx.waitUntil(purgeStorePremium(env.DB, at));
    // The AI-call log's text and replies after 90 days, keeping each row's counts (the privacy policy's promise,
    // 2026-11-03). Best effort, and it never throws.
    ctx.waitUntil(purgeOldAiText(env.DB, at));
    // The email and keys of connections that ended by themselves, about a month after the sign-in (the privacy
    // policy's promise, 2026-12-27). Best effort, and it never throws.
    ctx.waitUntil(purgeEndedGrants(env.DB, at));
  },
} satisfies ExportedHandler<Env>;
