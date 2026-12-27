// An app of one's own on the task API, end to end: register, sign in through the browser, read and tick, stay signed
// in by refreshing, get cut off. It runs the REAL worker, OAuth library, custody and routes against a pretend Supabase
// and in-memory stores, because the parts it joins are each unit-tested elsewhere and the joins are where it would break.
import { createHash, randomBytes } from 'node:crypto';

import { exportJWK, generateKeyPair, type JWK, SignJWT } from 'jose';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import worker, { type Env } from './index';
import type { McpGrantRow } from './mcp-grants';
import { destinationOf, isTaskApiPath, refusedRedirect } from './oauth';

const HOST = 'https://api.doubledone.app';
const SUPA = 'https://app-sign-in.supabase.co'; // its own host: the verifier caches one key set per Supabase URL
const ctx = { waitUntil() {}, passThroughOnException() {} } as unknown as ExecutionContext;
const DAY = 86_400_000;

let signingKey: CryptoKey;
let jwk: JWK;
beforeAll(async () => {
  const pair = await generateKeyPair('ES256');
  signingKey = pair.privateKey as CryptoKey;
  jwk = { ...(await exportJWK(pair.publicKey)), kid: 'app-1', alg: 'ES256', use: 'sig' } as JWK;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A Supabase access token for the one person in these tests, an hour long like the real ones. */
function accessToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new SignJWT({ email: 'sam@example.com', user_metadata: { tz: 'Europe/London' } })
    .setProtectedHeader({ alg: 'ES256', kid: 'app-1' })
    .setIssuer(`${SUPA}/auth/v1`)
    .setSubject('user-sam')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(signingKey);
}

/** OAUTH_KV in memory. `down` makes every read throw, as a store outage would, and so does a key over KV's 512 bytes. */
function kvStore() {
  const store = new Map<string, string>();
  const state = { down: false };
  return {
    state,
    async get(key: string, options?: { type?: string }) {
      if (state.down) throw new Error('kv down');
      if (Buffer.byteLength(key) > 512) throw new Error('KV GET failed: 414 UTF-8 encoded length exceeds key length limit of 512.');
      const v = store.get(key);
      if (v === undefined) return null;
      return options?.type === 'json' ? JSON.parse(v) : v;
    },
    async put(key: string, value: string) {
      store.set(key, value);
    },
    async delete(key: string) {
      store.delete(key);
    },
    async list({ prefix = '' }: { prefix?: string } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
  };
}

/** Just the mcp_grants statements custody runs, over a Map. */
function grantsDb() {
  const rows = new Map<string, McpGrantRow>();
  const db = {
    prepare(sql: string) {
      let v: unknown[] = [];
      const row = () => rows.get(v[0] as string);
      const stmt = {
        bind(...values: unknown[]) {
          v = values;
          return stmt;
        },
        async run() {
          if (sql.startsWith('INSERT INTO mcp_grants')) {
            const [grant_id, user_id, email, refresh_enc, access_token, access_exp, created_at, updated_at] = v as [string, string, string, string, string, number, number, number];
            rows.set(grant_id, { grant_id, user_id, email, refresh_enc, access_token, access_exp, created_at, updated_at, revoked_at: null });
          } else if (sql.startsWith('UPDATE mcp_grants SET access_exp')) Object.assign(row() ?? {}, { access_exp: v[1] });
          else if (sql.startsWith('UPDATE mcp_grants SET refresh_enc')) Object.assign(row() ?? {}, { refresh_enc: v[1], access_token: v[2], access_exp: v[3] });
          else if (sql.startsWith('UPDATE mcp_grants SET revoked_at')) Object.assign(row() ?? {}, { revoked_at: v[1] });
          else if (sql.startsWith('DELETE FROM mcp_grants WHERE grant_id')) rows.delete(v[0] as string);
          else if (sql.startsWith('DELETE FROM mcp_grants WHERE created_at < ')) {
            for (const r of [...rows.values()]) if (r.created_at < (v[0] as number)) rows.delete(r.grant_id);
          } else if (sql.startsWith('DELETE FROM mcp_grants WHERE user_id')) {
            const mine = [...rows.values()].filter((r) => r.user_id === v[0]);
            for (const r of mine) rows.delete(r.grant_id);
            return { meta: { changes: mine.length } };
          }
          return {};
        },
        async first() {
          return sql.startsWith('SELECT * FROM mcp_grants') ? (row() ?? null) : null;
        },
        async all() {
          return { results: [] };
        },
      };
      return stmt;
    },
  };
  return { db, rows };
}

/** One account with a one-off and a daily repeat, and single-use refresh tokens as Supabase has them. */
function pretendSupabase() {
  let live = 'supabase-refresh-1';
  let refreshes = 0;
  // What the auth server is doing: working, having a moment (a 503), or this person has signed out everywhere.
  const state = { auth: 'up' as 'up' | 'busy' | 'signed-out', asked: 0 };
  const base = { due: null, completed_at: null, created_at: '2026-12-20T00:00:00Z', skipped_dates: [], completed_dates: [] };
  const rows: Record<string, unknown>[] = [
    { ...base, id: 't-dentist', title: 'Book the dentist', done: false, recurrence: null },
    { ...base, id: 't-meds', title: 'Take meds', done: false, recurrence: { kind: 'daily', start: '2026-12-01' } },
  ];
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchStub = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = init.method ?? 'GET';
    if (url.pathname.endsWith('/.well-known/jwks.json')) return reply({ keys: [jwk] });
    if (url.pathname === '/auth/v1/otp' || url.pathname === '/auth/v1/user') return reply({});
    if (url.pathname === '/auth/v1/verify') return reply({ access_token: await accessToken(), refresh_token: live });
    if (url.pathname === '/auth/v1/token') {
      state.asked += 1;
      if (state.auth === 'busy') return reply({ code: 503, msg: 'busy' }, 503);
      if (state.auth === 'signed-out') return reply({ code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' }, 400);
      if ((JSON.parse(String(init.body)) as { refresh_token: string }).refresh_token !== live) return reply({ error: 'already used' }, 400);
      refreshes += 1;
      live = `supabase-refresh-${refreshes + 1}`;
      return reply({ access_token: await accessToken(), refresh_token: live, expires_in: 3600 });
    }
    if (url.pathname === '/rest/v1/tasks') {
      const jwt = (new Headers(init.headers).get('authorization') ?? '').slice('Bearer '.length);
      const { exp } = JSON.parse(Buffer.from(jwt.split('.')[1] ?? '', 'base64url').toString()) as { exp: number };
      if (exp <= Date.now() / 1000) return reply({ message: 'JWT expired' }, 401);
      const id = url.searchParams.get('id')?.replace('eq.', '');
      if (method === 'GET') {
        if (id) return reply(rows.filter((r) => r.id === id));
        return reply(url.searchParams.get('recurrence') === 'is.null' ? rows.filter((r) => r.recurrence === null) : rows);
      }
      const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
      if (method === 'POST') return reply([{ ...base, ...sent }], 201);
      const row = rows.find((r) => r.id === id);
      return reply([Object.assign(row ?? {}, sent)]);
    }
    throw new Error(`unexpected fetch: ${method} ${url.href}`);
  });
  return { fetchStub, state, refreshes: () => refreshes };
}

function world() {
  const supabase = pretendSupabase();
  vi.stubGlobal('fetch', supabase.fetchStub);
  const kv = kvStore();
  const { db, rows } = grantsDb();
  const env = {
    ANTHROPIC_API_KEY: 'test-key',
    SUPABASE_URL: SUPA,
    SUPABASE_ANON_KEY: 'anon-key',
    OAUTH_KV: kv,
    DB: db,
    MCP_GRANT_KEY: Buffer.alloc(32, 5).toString('base64'),
  } as unknown as Env;
  return { env, kv, rows, supabase };
}

const form = (path: string, fields: Record<string, string>) =>
  new Request(HOST + path, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });

type Tokens = { clientId: string; access_token: string; refresh_token: string; expires_in: number };

/** What a desktop app does: register, open the browser, catch the code on a free loopback port, trade it. `as` signs in
 *  again under a registration it already has. */
async function signIn(env: Env, resource?: string, as?: string): Promise<Tokens> {
  const registered = await worker.fetch(
    new Request(`${HOST}/register`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'My planner', redirect_uris: ['http://127.0.0.1/callback'], token_endpoint_auth_method: 'none' }),
    }),
    env,
    ctx,
  );
  expect(registered.status).toBe(201);
  const clientId = as ?? ((await registered.json()) as { client_id: string }).client_id;

  const verifier = randomBytes(32).toString('base64url');
  const redirect = 'http://127.0.0.1:53682/callback'; // a port nobody registered (RFC 8252)
  const query =
    '?' +
    new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirect,
      scope: 'tasks',
      state: 'st-1',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      ...(resource ? { resource } : {}),
    }).toString();
  const step = (fields: Record<string, string>) => worker.fetch(form('/authorize' + query, { email: 'sam@example.com', ...fields }), env, ctx);

  expect((await worker.fetch(new Request(`${HOST}/authorize${query}`), env, ctx)).status).toBe(200);
  expect((await step({ step: 'email' })).status).toBe(200);
  const consent = await (await step({ step: 'code', code: '123456' })).text();
  expect(consent).toContain('Allow My planner?');
  expect(consent).toContain('Access will be sent to <strong>an app on this device (127.0.0.1:53682)</strong>');
  const nonce = /name="sb_nonce" value="([^"]+)"/.exec(consent)?.[1] ?? '';
  const allowed = await step({ step: 'consent', decision: 'allow', sb_nonce: nonce, tz: 'Europe/London' });
  expect(allowed.status).toBe(302);
  const back = new URL(allowed.headers.get('location') ?? '');
  expect(back.origin + back.pathname).toBe(redirect);
  expect(back.searchParams.get('state')).toBe('st-1');

  const traded = await worker.fetch(
    form('/token', { grant_type: 'authorization_code', code: back.searchParams.get('code') ?? '', redirect_uri: redirect, client_id: clientId, code_verifier: verifier }),
    env,
    ctx,
  );
  expect(traded.status).toBe(200);
  return { clientId, ...((await traded.json()) as Omit<Tokens, 'clientId'>) };
}

const refresh = (env: Env, t: Tokens) => worker.fetch(form('/token', { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.clientId }), env, ctx);

function api(env: Env, bearer: string | null, path: string, init: { method?: string; body?: unknown; origin?: string } = {}): Promise<Response> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (init.origin) headers.Origin = init.origin;
  return worker.fetch(new Request(`${HOST}/api/v1${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) }), env, ctx);
}

const listToday = (env: Env, bearer: string) =>
  worker.fetch(
    new Request(`${HOST}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', Authorization: `Bearer ${bearer}` },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_today', arguments: {} } }),
    }),
    env,
    ctx,
  );

const titles = async (res: Response) => ((await res.json()) as { tasks: { title: string }[] }).tasks.map((t) => t.title);

/** The 401 the guide promises: a plain message, open CORS, and the pointer an OAuth library follows. */
async function expectSignInAgain(res: Response) {
  expect(res.status).toBe(401);
  expect(((await res.json()) as { error: string }).error).toMatch(/^unauthorized: token expired or invalid\. Refresh your app's sign-in/);
  expect(res.headers.get('WWW-Authenticate')).toBe('Bearer resource_metadata="https://api.doubledone.app/.well-known/oauth-protected-resource/api/v1"');
  expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*');
}

describe("an app's own sign-in on the task API", () => {
  it('signs in from a desktop app on any loopback port, then reads, ticks and adds, and the same sign-in works on the connector', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-27T09:00:00Z') });
    const { env } = world();
    const t = await signIn(env);
    expect(t.expires_in).toBe(3600);

    expect(await titles(await api(env, t.access_token, '/tasks'))).toEqual(['Book the dentist', 'Take meds']);
    expect(await titles(await api(env, t.access_token, '/tasks?today=true'))).toEqual(['Book the dentist']);
    expect(await titles(await api(env, t.access_token, '/tasks?today=true&repeats=true'))).toEqual(['Book the dentist', 'Take meds']);

    const ticked = await api(env, t.access_token, '/tasks/t-meds', { method: 'PATCH', body: { done: true } });
    expect(ticked.status).toBe(200);
    expect(await titles(await api(env, t.access_token, '/tasks?today=true&repeats=true'))).toEqual(['Book the dentist']); // ticked for today

    const added = await api(env, t.access_token, '/tasks', { method: 'POST', body: { title: 'From my board' } });
    expect(added.status).toBe(201);
    expect(((await added.json()) as { task: { title: string } }).task.title).toBe('From my board');

    expect(await (await listToday(env, t.access_token)).text()).toContain('Book the dentist');
  });

  it('stays signed in for 30 days by refreshing itself, then asks for a new sign-in', async () => {
    const start = Date.parse('2026-12-27T09:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const { env, supabase } = world();
    let t = await signIn(env);

    vi.setSystemTime(start + 61 * 60_000);
    await expectSignInAgain(await api(env, t.access_token, '/tasks')); // the hour is up: refresh, don't re-copy

    for (let day = 1; day <= 29; day++) {
      vi.setSystemTime(start + day * DAY);
      const res = await refresh(env, t);
      expect(res.status, `day ${day}`).toBe(200);
      t = { ...t, ...((await res.json()) as Omit<Tokens, 'clientId'>) };
      expect((await api(env, t.access_token, '/tasks')).status, `day ${day}`).toBe(200);
    }
    expect(supabase.refreshes()).toBeGreaterThanOrEqual(29); // custody kept the person's own session alive underneath

    vi.setSystemTime(start + 30 * DAY);
    const over = await refresh(env, t);
    expect(over.status).toBe(400);
    expect(((await over.json()) as { error: string }).error).toBe('invalid_grant');
  }, 20_000); // a month of refreshing, and real cryptography each day

  it('refuses a token asked for the other surface only, and takes one asked for this API', async () => {
    const { env } = world();
    const forMcp = await signIn(env, `${HOST}/mcp`);
    await expectSignInAgain(await api(env, forMcp.access_token, '/tasks'));
    expect((await listToday(env, forMcp.access_token)).status).toBe(200);

    const forApi = await signIn(env, `${HOST}/api/v1`);
    expect((await api(env, forApi.access_token, '/tasks/t-dentist')).status).toBe(200);
    expect((await listToday(env, forApi.access_token)).status).toBe(401);
  });

  it('Disconnect in Settings cuts the app off on its very next call', async () => {
    const { env, rows } = world();
    const t = await signIn(env);
    expect((await api(env, t.access_token, '/tasks')).status).toBe(200);
    const cut = await worker.fetch(new Request(`${HOST}/mcp/disconnect`, { method: 'POST', headers: { Authorization: `Bearer ${await accessToken()}` } }), env, ctx);
    expect(await cut.json()).toEqual({ ok: true, disconnected: 1 });
    expect(rows.size).toBe(0);
    await expectSignInAgain(await api(env, t.access_token, '/tasks'));
  });

  it('Disconnect leaves a token the person copied themselves alone: that one runs out by itself, as both privacy copies say', async () => {
    const { env } = world();
    await signIn(env);
    const copied = await accessToken();
    await worker.fetch(new Request(`${HOST}/mcp/disconnect`, { method: 'POST', headers: { Authorization: `Bearer ${copied}` } }), env, ctx);
    expect((await api(env, copied, '/tasks')).status).toBe(200);
  });

  it('signing in again under one registration ends the earlier sign-in, and a registration each keeps two devices going', async () => {
    const { env } = world();
    const laptop = await signIn(env);
    const desktop = await signIn(env, undefined, laptop.clientId);
    await expectSignInAgain(await api(env, laptop.access_token, '/tasks'));
    expect((await api(env, desktop.access_token, '/tasks')).status).toBe(200);
    const phone = await signIn(env); // registers for itself, as the guide says
    expect((await api(env, desktop.access_token, '/tasks')).status).toBe(200);
    expect((await api(env, phone.access_token, '/tasks')).status).toBe(200);
  });

  it('Supabase having a moment is a 503 to retry, never a 401 that sends the person back through the emailed code', async () => {
    const start = Date.parse('2026-12-27T09:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const { env, supabase } = world();
    let t = await signIn(env);
    vi.setSystemTime(start + 2 * 3_600_000); // both the app's token and the one underneath have run out
    t = { ...t, ...((await (await refresh(env, t)).json()) as Omit<Tokens, 'clientId'>) };
    supabase.state.auth = 'busy';
    const res = await api(env, t.access_token, '/tasks');
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('5');
    expect(((await res.json()) as { error: string }).error).toBe('could not check your sign-in just now. Try again in a moment.');
    supabase.state.auth = 'up';
    expect((await api(env, t.access_token, '/tasks')).status).toBe(200); // the same token, a moment later
  });

  it('signing out of DoubleDone ends the sign-in, and an app that keeps calling asks Supabase once, not every time', async () => {
    const start = Date.parse('2026-12-27T09:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const { env, supabase } = world();
    let t = await signIn(env);
    vi.setSystemTime(start + 2 * 3_600_000);
    t = { ...t, ...((await (await refresh(env, t)).json()) as Omit<Tokens, 'clientId'>) };
    supabase.state.auth = 'signed-out';
    supabase.state.asked = 0;
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (let i = 0; i < 20; i++) await expectSignInAgain(await api(env, t.access_token, '/tasks'));
    expect(supabase.state.asked).toBe(1);
    expect(quiet.mock.calls.flat().join(' ')).toContain('refresh_token_not_found'); // the operator's line names the reason
    quiet.mockRestore();
  });

  it('the hourly clean-up takes an ended connection and never a live one, whatever day of its life it is on', async () => {
    const start = Date.parse('2026-12-27T09:00:00Z');
    vi.useFakeTimers({ toFake: ['Date'], now: start });
    const { env, rows } = world();
    const tick = async (at: number) => {
      vi.setSystemTime(at);
      const work: Promise<unknown>[] = [];
      await worker.scheduled({ scheduledTime: at, cron: '*/15 * * * *', noRetry() {} } as ScheduledController, env, { ...ctx, waitUntil: (p: Promise<unknown>) => void work.push(p) } as unknown as ExecutionContext);
      await Promise.all(work);
    };
    await signIn(env); // ends by itself on day 30
    let kept = await signIn(env); // a second app, used to the last hour it can be
    for (let day = 1; day <= 29; day++) {
      await tick(start + day * DAY);
      kept = { ...kept, ...((await (await refresh(env, kept)).json()) as Omit<Tokens, 'clientId'>) };
      expect((await api(env, kept.access_token, '/tasks')).status, `day ${day}`).toBe(200);
    }
    await tick(start + 31 * DAY); // exactly 31 days: not yet
    expect(rows.size).toBe(2);
    await tick(start + 31 * DAY + 15 * 60_000); // a quarter-hour tick never cleans up
    expect(rows.size).toBe(2);
    await tick(start + 31 * DAY + 3_600_000);
    expect(rows.size).toBe(0);
  }, 20_000); // a month of refreshing, and real cryptography each day

  it('a connection that has gone (custody deleted under a live token) is the same 401, not a 500', async () => {
    const { env, rows } = world();
    const t = await signIn(env);
    rows.clear();
    await expectSignInAgain(await api(env, t.access_token, '/tasks'));
  });

  it('a made-up token is a 401 with nothing fetched, and a store outage is a calm JSON 500', async () => {
    const { env, kv, supabase } = world();
    await expectSignInAgain(await api(env, 'user-sam:grant-1:not-a-real-secret', '/tasks'));
    await expectSignInAgain(await api(env, 'nonsense', '/tasks'));
    await expectSignInAgain(await api(env, `${'x'.repeat(600)}:grant:secret`, '/tasks')); // longer than a storage key may be
    expect(supabase.fetchStub).not.toHaveBeenCalled();

    kv.state.down = true;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await api(env, 'user-sam:grant-1:secret', '/tasks');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'something went wrong on our side. Try again in a moment.' });
    expect(quiet.mock.calls.flat().join(' ')).not.toContain('secret'); // never the token
    quiet.mockRestore();
  });
});

describe('what the sign-in leaves alone on the task API', () => {
  it('a pasted token still works with no sign-in store at all, and a missing one still answers plainly', async () => {
    const { env } = world();
    const bare = { ...env, OAUTH_KV: undefined, DB: undefined } as unknown as Env;
    expect((await api(bare, await accessToken(), '/tasks')).status).toBe(200);
    const none = await api(bare, null, '/tasks');
    expect(none.status).toBe(401);
    expect(((await none.json()) as { error: string }).error).toMatch(/^unauthorized: send a Bearer token\. Sign your app in through the browser/);
  });

  it('the spec and the docs page stay public whatever bearer a tool sends, and the preflight needs none', async () => {
    const { env } = world();
    const bare = { ...env, OAUTH_KV: undefined } as unknown as Env;
    expect((await api(bare, 'user:grant:secret', '/openapi.json')).status).toBe(200);
    expect((await api(bare, 'user:grant:secret', '/docs')).status).toBe(200);
    const pre = await api(bare, 'user:grant:secret', '/tasks', { method: 'OPTIONS', origin: 'https://example.com' });
    expect(pre.status).toBe(204);
    expect(pre.headers.get('Access-Control-Expose-Headers')).toBe('WWW-Authenticate, Retry-After');
  });

  it('isTaskApiPath is the task endpoints and nothing else', () => {
    for (const p of ['/api/v1', '/api/v1/tasks', '/api/v1/tasks/t1', '/api/v1/tasks/t1/steps', '/api/v1/nope']) expect(isTaskApiPath(p), p).toBe(true);
    for (const p of ['/api/v1/docs', '/api/v1/openapi.json', '/api/v10/tasks', '/api/v2/tasks', '/mcp', '/entitlement']) expect(isTaskApiPath(p), p).toBe(false);
  });

  it('both kinds of token read the same way: either spelling of Bearer, a stray space, and the bare base address is a 404, not a sign-in', async () => {
    const { env } = world();
    const t = await signIn(env);
    for (const token of [t.access_token, await accessToken()]) {
      for (const header of [`bearer ${token}`, `Bearer  ${token}`, `bearer  ${token} `]) {
        const res = await worker.fetch(new Request(`${HOST}/api/v1/tasks`, { headers: { Authorization: header } }), env, ctx);
        expect(res.status, header.slice(0, 9)).toBe(200);
      }
      expect((await api(env, token, '')).status).toBe(404);
    }
  });

  it('publishes where to sign in for this API (RFC 9728), at the address every 401 names', async () => {
    const { env } = world();
    const res = await worker.fetch(new Request(`${HOST}/.well-known/oauth-protected-resource/api/v1`), env, ctx);
    expect(await res.json()).toMatchObject({ resource: `${HOST}/api/v1`, authorization_servers: [HOST], scopes_supported: ['tasks'] });
  });
});

describe('the consent page names where access really goes', () => {
  it('a web address is its host, and only a web address has one', () => {
    expect(destinationOf('https://claude.ai/api/mcp/auth_callback')).toBe('claude.ai');
    expect(destinationOf('https://claude.ai@evil.example/cb')).toBe('evil.example');
    expect(destinationOf('http://claude.ai/cb')).toBe('http://claude.ai, which is not a secure address');
  });

  it("an app's own scheme names the scheme, so evil-app://claude.ai can never read as claude.ai", () => {
    expect(destinationOf('evil-app://claude.ai/api/mcp/auth_callback')).toBe('the app on this device that opens evil-app: links (evil-app://claude.ai/api/mcp/auth_callback)');
    expect(destinationOf('myplanner://callback')).toBe('the app on this device that opens myplanner: links (myplanner://callback)');
    // An invisible character that would redraw the line right to left is spelt out instead.
    expect(destinationOf(`evil-app://x/${String.fromCharCode(0x202e)}ia.edualc`)).toContain('%E2%80%AE');
  });

  it('a link that only hands its address to a web browser is refused, and so is any address with a #', () => {
    for (const uri of [
      'intent://evil.example/cb#Intent;scheme=https;end',
      'intent://evil.example/cb',
      'microsoft-edge:https://evil.example/cb',
      'googlechromes://evil.example/cb',
      'X-Safari-https://evil.example/cb',
      'https://ai.example/cb#x',
      'myplanner://callback#x',
    ])
      expect(refusedRedirect(uri), uri).toBe(true);
    for (const uri of [
      'https://claude.ai/api/mcp/auth_callback',
      'https://chatgpt.com/connector_platform_oauth_redirect',
      'http://127.0.0.1:53682/callback',
      'http://localhost/callback',
      'cursor://anysphere.cursor-retrieval/oauth/callback',
      'com.example.planner:/oauth2redirect',
    ])
      expect(refusedRedirect(uri), uri).toBe(false);
  });

  it('refuses it before any code is emailed, and sends nothing back to it', async () => {
    const { env, kv, supabase } = world();
    const uri = 'intent://evil.example/cb#Intent;scheme=https;end';
    await kv.put('client:evil', JSON.stringify({ clientId: 'evil', redirectUris: [uri], clientName: 'Claude', tokenEndpointAuthMethod: 'none' }));
    // Without PKCE too: that refusal redirects to the address, so this one has to come first.
    for (const pkce of [{ code_challenge: 'x', code_challenge_method: 'S256' }, {}] as Record<string, string>[]) {
      const query = '?' + new URLSearchParams({ response_type: 'code', client_id: 'evil', redirect_uri: uri, ...pkce }).toString();
      const res = await worker.fetch(form('/authorize' + query, { step: 'email', email: 'sam@example.com' }), env, ctx);
      expect(res.status).toBe(400);
      expect(res.headers.get('location')).toBeNull();
    }
    expect(supabase.fetchStub).not.toHaveBeenCalled();
  });

  it('the email step answers without waiting for Supabase, so the clock cannot say who has an account', async () => {
    const { env, kv } = world();
    await kv.put('client:c', JSON.stringify({ clientId: 'c', redirectUris: ['https://ai.example/cb'], clientName: 'Claude', tokenEndpointAuthMethod: 'none' }));
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn((url: RequestInfo | URL) => (asked.push(String(url)), new Promise<Response>(() => {})))); // never answers
    const query = '?' + new URLSearchParams({ response_type: 'code', client_id: 'c', redirect_uri: 'https://ai.example/cb', code_challenge: 'x', code_challenge_method: 'S256' }).toString();
    const res = await worker.fetch(form('/authorize' + query, { step: 'email', email: 'sam@example.com' }), env, ctx);
    expect(await res.text()).toContain('Enter your code');
    expect(asked).toEqual([`${SUPA}/auth/v1/otp`]);
  });

  it('an app listening on this computer says so', () => {
    for (const host of ['127.0.0.1:53682', 'localhost:8080', '[::1]:9000']) expect(destinationOf(`http://${host}/callback`)).toBe(`an app on this device (${host})`);
    expect(destinationOf('http://127.0.0.1.evil.example/cb')).toBe('http://127.0.0.1.evil.example, which is not a secure address');
  });

  it('no other site can frame the sign-in page', async () => {
    const { env } = world();
    const res = await worker.fetch(new Request(`${HOST}/authorize`), env, ctx);
    expect(res.headers.get('content-security-policy')).toBe("frame-ancestors 'none'");
    expect(res.headers.get('x-frame-options')).toBe('DENY');
  });
});
