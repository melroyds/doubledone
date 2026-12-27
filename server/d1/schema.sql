-- D1 telemetry store for the moat (pseudonymous AI-call log). Moved here from a
-- Supabase `ai_calls` table whose insert used the public anon key (anyone could
-- write). D1 is bound only to the Worker, so there is no public write path at
-- all. Same shape and posture as before: NO user_id, no IP, never tied to an
-- account; it retains the task TEXT the user typed and the returned JSON, for
-- product improvement, which is disclosed in-product (privacy policy).
--
-- Apply to the remote DB once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql

create table if not exists ai_calls (
  id integer primary key autoincrement,
  endpoint text not null,          -- 'clarify' | 'decompose' | 'plan' | 'strategise' | 'triage' | 'scrapbook'
  model text not null,             -- the model id used
  input text,                      -- JSON: the request input (task text / tasks / lines / titles)
  output text,                     -- JSON: the parsed returned value (steps / plan / items / caption)
  input_tokens integer,
  output_tokens integer,
  latency_ms integer,
  ok integer not null default 1,   -- 0/1
  error text,
  corr_id text,                    -- pseudonymous decomposition id; joins to outcomes.corr_id (the flywheel link)
  created_at text not null default (datetime('now'))
);
-- For a DB created before corr_id existed (errors harmlessly if already present):
--   ALTER TABLE ai_calls ADD COLUMN corr_id text;

-- outcomes: the completion half of the moat flywheel. Anonymously links a
-- decomposition (by its pseudonymous corr_id, the same id stamped on the offered
-- ai_calls row) to whether/when its steps got finished. NO user_id, no task text,
-- no IP: just the id, the step total, and the whole days from offer to a step
-- finishing. Worker-bound, written only by /outcome, so there is no public write path.
create table if not exists outcomes (
  id integer primary key autoincrement,
  corr_id text not null,           -- the decomposition's pseudonymous id (joins ai_calls.corr_id)
  steps_total integer,             -- how many steps the person kept when they added them (the denominator)
  days_elapsed integer,            -- whole days from the decomposition being offered to this step finishing
  created_at text not null default (datetime('now'))
);
create index if not exists outcomes_corr on outcomes (corr_id);

-- Premium entitlements, written ONLY by the verified Stripe webhook AND the verified RevenueCat
-- webhook (Apple IAP). One row per user, one place premium is decided, whichever store sold it.
-- Separate from ai_calls (which is pseudonymous): this legitimately holds a user id because it
-- gates a paid feature for that specific user. The client reads its own row via an authed Worker
-- endpoint, never directly.
create table if not exists entitlements (
  user_id text primary key,             -- Supabase auth uid (the JWT sub)
  premium integer not null default 0,   -- 0/1
  status text,                          -- subscription status (active, canceled, past_due, expired, ...)
  current_period_end integer,           -- epoch seconds, when the paid period ends
  cancel_at_period_end integer not null default 0,  -- 0/1, scheduled to cancel at the period end
  started_at text,                      -- ISO, first premium grant (the tenure clock)
  stripe_customer_id text,              -- cus_..., needed to open the billing portal (Stripe rows only)
  source text,                          -- 'stripe' | 'apple' | 'google' | null; null = a pre-2026-07 row, always Stripe
  updated_at text not null default (datetime('now')),
  rc_event_ms integer,                  -- event_timestamp_ms of the last RevenueCat event applied (an older one never overwrites it)
  rc_txn text,                          -- original_transaction_id of the store subscription behind the live premium
  stripe_sub text                       -- sub_... of the Stripe subscription the row's state is about (another one's ending never overwrites it)
);
-- For a DB created before these columns existed, add them once (errors harmlessly if
-- already present):
--   ALTER TABLE entitlements ADD COLUMN stripe_customer_id text;
--   ALTER TABLE entitlements ADD COLUMN cancel_at_period_end integer not null default 0;
--   ALTER TABLE entitlements ADD COLUMN source text;   -- null = stripe (every pre-2026-07 row)
--   ALTER TABLE entitlements ADD COLUMN rc_event_ms integer;   -- 2026-10-04, the event-order guard
--   ALTER TABLE entitlements ADD COLUMN rc_txn text;           -- 2026-10-04, which subscription a revoke is about
--   ALTER TABLE entitlements ADD COLUMN stripe_sub text;       -- 2026-11-01, which Stripe subscription; the Worker
--                                                              -- also adds it at runtime (entitlements.ts)

-- Web Push subscriptions (Phase 2 of reminders): the browser's PushSubscription plus the
-- user's preferred LOCAL nudge hour and tz offset, so a daily "your today is here" nudge
-- can reach the web app (PC + phone) while it is closed. Worker-bound, written only by
-- /push/subscribe. NO user_id and NO task content: just a push endpoint and a time. The
-- daily cron reads this to fire each sub at its local hour. Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists push_subs (
  endpoint text primary key,            -- the PushSubscription endpoint (unique per browser)
  p256dh text not null,                 -- subscription public key (stored for future payload encryption)
  auth text not null,                   -- subscription auth secret
  hour integer not null default 9,      -- preferred LOCAL hour for the daily nudge (0-23)
  tz_offset integer not null default 0, -- minutes from UTC (Date.getTimezoneOffset; positive = behind UTC)
  created_at text not null default (datetime('now'))
);

-- The app-event beacon: pseudonymous usage counts for features that never touch the
-- Worker on their own (Settle first: the breathing room is pure client, so unlike the
-- AI features it would otherwise be invisible to the Analytics Centre). The STRICTEST
-- shape in this file: a day, an event name and a count, nothing else -- no user_id, no
-- IP, no free text, no row per event -- and the /event route only stores names on a
-- closed allowlist (server/src/events.ts), dropping everything else unwritten.
-- DAY-COARSE on purpose (2026-08-01): settle.left is not collected AND settle.guide
-- fires mid-session, so second-precision rows could still pair into rough durations at
-- low traffic. A COUNTER on purpose (2026-10-04): the old one-row-per-event table
-- (app_events, autoincrement id) kept global insertion order, so consecutive rows
-- (open a card, open its fold, set a reminder) read back as one person's session.
-- WITHOUT ROWID so not even a hidden rowid records which name was first each day.
-- "Time is not a score" holds here too. Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
-- The old app_events rows were folded in by d1/migrate-app-event-counts.sql and the
-- table dropped; nothing here recreates it.
create table if not exists app_event_counts (
  day text not null,               -- date('now'), UTC
  event text not null,             -- one of the closed allowlist, e.g. 'settle.opened'
  n integer not null,
  primary key (day, event)
) without rowid;

-- Stripe webhook idempotency: the set of event ids already applied to entitlements, so an at-least-once
-- redelivery (Stripe retries, occasional duplicates) is a no-op. Written ONLY by the verified webhook
-- handler, which fails OPEN if this table is absent (the entitlement write is an idempotent upsert), so
-- the Worker can deploy before this is applied. Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists processed_events (
  event_id text primary key,            -- Stripe event id (evt_...)
  created_at text not null default (datetime('now'))
);

-- Card-free "Try Premium" trial: a one-time 30-day Premium grant per ACCOUNT, no card, no Stripe. Write-once on
-- the user_id primary key, so one account gets one trial EVER (active or expired both block a re-trial). The
-- entitlement read checks expires_at against the clock, so it reverts to free on its own with no cron. Gated on
-- a synced (email) account, because an anonymous user has no identity to enforce one-per-person against. Apply
-- once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists trials (
  user_id text primary key,             -- the verified Supabase auth uid (JWT sub)
  started_at integer not null,          -- epoch seconds the trial began
  expires_at integer not null           -- epoch seconds the trial ends (Premium until then)
);

-- "A month on us" (2026-10-25): a month of Premium given as thanks for a note to us. One row per gift, keyed by the
-- verified Supabase auth uid and the second it was given, so the 180-day spacing can be read back. No note text, no
-- email, no IP: who, when, until when, and why. Read like trials: Premium until expires_at, no cron. The Worker also
-- creates it if missing (CREATE TABLE IF NOT EXISTS), so a deploy never depends on this file being applied first.
create table if not exists gifts (
  user_id text not null,                -- the verified Supabase auth uid (JWT sub)
  granted_at integer not null,          -- epoch seconds the month was given
  expires_at integer not null,          -- epoch seconds it ends (Premium until then)
  reason text not null,                 -- 'feedback'
  primary key (user_id, granted_at)
);

-- Scrapbook abuse backstop: a per-IP rolling-24h count of image generations, so a scripted caller cannot mint
-- unlimited keepsakes off one IP and drain the shared Workers AI budget. NO user_id, no task content: just the
-- client IP and a timestamp. Written ONLY by the /scrapbook route, which fails OPEN if this table is absent (so
-- the Worker can deploy before it is applied). The legitimate per-user cadence stays the client's job + the
-- paywall; this is only the raw-abuse ceiling. Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists scrapbook_log (
  id integer primary key autoincrement,
  ip text not null,                     -- CF-Connecting-IP of the caller (the rate-limit key)
  created_at integer not null           -- epoch ms the keepsake was generated
);
create index if not exists scrapbook_log_ip on scrapbook_log (ip, created_at);

-- Control-centre alert dedup (see server/src/monitor.ts): the last-sent time per alarm
-- KIND, so the hourly health sweep does not re-send the same alarm every tick. NO user
-- data of any kind: just a kind label and a timestamp. Worker-bound, written only by the
-- monitor (which also CREATEs it defensively, so the sweep works before this is applied).
-- Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists alerts_sent (
  kind text not null,             -- 'spend' | 'error' | 'scrapbook-budget' | 'scrapbook-abuse' | 'volume' | 'digest'
  created_at integer not null     -- epoch ms the alert was sent
);
create index if not exists alerts_sent_kind on alerts_sent (kind, created_at);

-- The MCP break_down cap (2026-11-01; server/src/mcp.ts overBreakdownCap): how many times this hour each
-- account asked an agent to break a task down, so an agent loop cannot drain the Anthropic budget. One atomic
-- upsert adds one and returns the count (it was a KV read and a write, which parallel calls got past). A user id,
-- an hour and a count, nothing else: no task text, no IP. The cron's :00 tick deletes the hours already over, so
-- a count lives about an hour. The Worker also creates it if missing (CREATE TABLE IF NOT EXISTS), so a deploy
-- never depends on this file being applied first.
create table if not exists breakdown_counts (
  user_id text not null,                -- the verified Supabase auth uid (JWT sub)
  hour integer not null,                -- hours since the epoch, UTC (the window)
  n integer not null,                   -- calls counted in that hour, the refused ones included
  primary key (user_id, hour)
) without rowid;

-- Premium without an account (2026-11-03; server/src/store-premium.ts). An iPhone that bought Premium signed
-- out proves it with its RevenueCat anonymous id, and the Worker asks RevenueCat before a Premium route spends.
-- These three tables are everything that check keeps. None of them ever holds the id itself: only
-- id_hash, an HMAC-SHA256 of it keyed with the RC_SECRET_KEY Worker secret, so even someone who can read D1
-- cannot join them to rc_events (which keeps the raw id as RevenueCat sends it). No user id, no IP, no feature
-- name. The Worker creates all three at runtime (CREATE TABLE IF NOT EXISTS), so a deploy never depends on this
-- file being applied first.
--
-- The latest answer per purchase. A yes lives an hour at most and never past the store's own expiry, a no a
-- minute. The cron's :00 tick deletes rows past expires_at, so an answer is gone within two hours of its check.
create table if not exists store_premium_cache (
  id_hash text primary key,             -- the scrambled id (never the id)
  premium integer not null,             -- 1 yes, 0 no
  sandbox integer not null default 0,   -- 1 when the yes came from a sandbox purchase (App Review, TestFlight)
  expires_at integer not null,          -- epoch ms; past it the row is ignored and RevenueCat is asked again
  checked_at integer not null           -- epoch ms of the check; an older check never overwrites a newer one
) without rowid;
create index if not exists store_premium_cache_exp on store_premium_cache (expires_at);
-- Counters. kind 'lookup' (RevenueCat asks for ids our webhook never saw buy, per minute, global),
-- 'lookup.known' (the same for ids it did), 'served:<id_hash>' (requests one purchase made, per hour),
-- 'sandbox:<id_hash>' and 'sandbox' (served sandbox requests per UTC day, one purchase's and everyone's). The
-- :00 tick deletes every slot already over, so a per-purchase count lives at most about two hours (a day for a
-- sandbox one).
create table if not exists store_premium_counts (
  kind text not null,
  slot integer not null,                -- minutes, hours or days since the epoch, UTC, by kind
  n integer not null,
  primary key (kind, slot)
) without rowid;
-- The scrambled ids the check refuses outright: why 'account' (a RevenueCat delivery listed the id beside an
-- account, so it works only through that account now), or 'blocked' (blocked by hand, docs/operations.md).
-- Kept like rc_events. Rotating RC_SECRET_KEY re-scrambles every id and orphans these rows.
create table if not exists store_premium_refused (
  id_hash text primary key,
  why text not null,                    -- 'account' | 'blocked'
  at integer not null                   -- epoch ms it was recorded
) without rowid;

-- MCP OAuth grant custody: the bridge between a workers-oauth-provider grant and the
-- user's own Supabase session. Holds the ROTATING Supabase refresh token AES-GCM-
-- encrypted with the MCP_GRANT_KEY Worker secret (never plaintext, never in KV), plus a
-- short-lived cached access token so most MCP calls skip the refresh round-trip. The
-- server still holds NO elevated key: every task call uses the user's own session under
-- RLS, exactly like the legacy pasted-token path. Revocation: the IMMEDIATE user-side kill
-- switch is POST /mcp/disconnect (Disconnect AI connectors in Settings), which DELETES the
-- user's rows here so the very next getAccessToken returns null with no wait -- unlike
-- signing out everywhere, which only revokes the Supabase refresh family and so leaves the
-- ~1h cached access_token alive. A re-authorization also deletes the superseded row (and the
-- provider revokes its grant). Apply once (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists mcp_grants (
  grant_id text primary key,            -- the workers-oauth-provider grant id (from props)
  user_id text not null,                -- Supabase auth uid, for support/revocation lookups
  email text not null,                  -- the verified sign-in email (shown on consent, support)
  refresh_enc text not null,            -- AES-GCM({iv,ct} base64) of the CURRENT Supabase refresh token
  access_token text,                    -- cached Supabase access token (short-lived, plaintext JWT)
  access_exp integer,                   -- epoch seconds the cached access token expires
  created_at integer not null,          -- epoch ms
  updated_at integer not null,          -- epoch ms (bumped on every rotation)
  revoked_at integer                    -- epoch ms; set = the grant is dead regardless of provider state
);
create index if not exists mcp_grants_user on mcp_grants (user_id);

-- The RevenueCat DELIVERY LOG: one append-only row per webhook received, INCLUDING the ones we
-- deliberately ignore. The entitlements table above is one row per user, last-write-wins, so it can
-- say what somebody's access is NOW and nothing whatever about how it got that way.
--
-- That gap cost a full day on 2026-08-19. A customer asked why Apple had billed them, and answering
-- "was that a trial or a real charge, and was it even production" required two third-party
-- dashboards, because entitlementFromRcEvent reads past `period_type` and `environment` and no
-- history is kept anywhere. Worse, the anonymous purchaser (App Review 5.1.1(v) forces that path)
-- resolves to no Supabase id, so their events are dropped at the door and left no trace at all: a
-- paying customer who existed nowhere in our own data.
--
-- A NAMED ALLOWLIST of columns, never a payload dump. No country, no `subscriber_attributes` (which
-- can carry $email / $displayName), no IP, no raw body. Same pseudonymous posture as the rest of
-- this database. Also self-creating at the call site (the scrapbook_log lesson: a run of generations
-- once vanished because the table postdated the code), so deploy order never matters. Apply once
-- (idempotent):
--   npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --file d1/schema.sql
create table if not exists rc_events (
  id integer primary key autoincrement,
  event_id text unique,                 -- RevenueCat's own event id; UNIQUE makes a re-delivery a no-op
  type text not null,                   -- INITIAL_PURCHASE | RENEWAL | CANCELLATION | EXPIRATION | TRANSFER | ...
  period_type text,                     -- TRIAL | NORMAL | INTRO | PROMOTIONAL. THE field this table exists for.
  environment text,                     -- SANDBOX | PRODUCTION. The other one.
  store text,                           -- APP_STORE | PLAY_STORE | ...
  product_id text,
  app_user_id text,                     -- as sent, so an $RCAnonymousID is preserved rather than erased
  original_transaction_id text,
  user_id text,                         -- the RESOLVED Supabase uid, or null when it could not be resolved
  price real,
  price_in_purchased_currency real,
  currency text,
  is_trial_conversion integer,          -- 1 | 0 | null; null means "not stated", which is not "no"
  applied integer not null default 0,   -- 1 only when writeEntitlement actually ran
  outcome text not null,                -- WHY: applied | duplicate | transfer | unresolved-user | ...
  event_timestamp_ms integer,
  created_at text not null default (datetime('now'))
);
create index if not exists rc_events_env on rc_events (environment, type);
create index if not exists rc_events_user on rc_events (user_id);
-- The store check's gate (2026-11-03): did our webhook see THIS anonymous id buy? One indexed read per Premium
-- request from an iPhone without an account. The Worker also creates it at runtime.
create index if not exists rc_events_app_user on rc_events (app_user_id);
