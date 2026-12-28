# DoubleDone, Build Plan

*The operational doc: what DoubleDone is, what has shipped, what is deliberately deferred, and what is next. A fresh working session reads its private working notes, then this. A reader from outside gets the arc of the build and the product thinking behind it. The full chronological why-trail lives in [`decision-log.md`](decision-log.md); the what-and-why of the product in [`docs/product-spec.md`](docs/product-spec.md).*

**Status (2026-12-27): live on the web, the App Store and Google Play, all at 1.10.9.** What is happening now is under "Now and next". The launch record of 2026-07-31 follows.

**Status (2026-07-31): LAUNCHED ON ALL THREE SURFACES. Web live since 2026-06-23 with real paying Stripe subscribers; the Apple App Store (v1.0 build 13) and Google Play production (versionCode 20) both went live worldwide on 2026-07-31.** iOS beat Android to production despite Google's three-week head start. App Store listing: https://apps.apple.com/au/app/doubledone/id6790136615
- **Web:** live at [doubledone.app](https://doubledone.app), auto-deployed from `main`, carrying everything through the held-card and widget waves.
- **iOS:** **LIVE on the App Store worldwide (2026-07-31).** v1.0 build 13 (premium@b0da9bd): rejected 2026-07-28 (5.1.1(v) sign-in wall before IAP + 2.3.2 duplicate promo images), fixed and resubmitted the same evening (anonymous purchase + local entitlement + ungated Restore + distinct promo images), approved 2026-07-30, released by Melroy 2026-07-30. Apple IAP live with anonymous purchase. The full why-trail is the 2026-07-28 decision-log entry.
- **Android:** **LIVE on Google Play production worldwide (2026-07-31, 176 countries + rest of world).** versionCode 20 (38981c6): the v19 wave (the constant frame, the capture door redesign, nudge expiry with the app closed, the font-scale-safe widget budget, the Focus exit fix, Calendar future-day add, the onboarding congruence pass, the 40 copy-audit fixes, the scrapbook discoverability pair) plus the capture keyboard fix, device-proven on the reporting tester's Pixel 7 before promotion. Google's production-access gate (applied 2026-07-23) cleared 2026-07-31, hours after Apple. v19 on the closed track is superseded; never promote it. **versionCode 21 built 2026-08-01** (main@9285e02: the trial panel's Monthly/Annual toggle, the Settings version line's Android debut; the 5.1.1 IAP changes compile away here). Ritual: closed track first for the trial reporter's confirmation, then promote the same build to production.
- *Correction: an earlier status line called v11 "LIVE on Google Play, released." It was in closed testing, never public production. Fixed here so the canonical doc stops repeating it.*

---

## What DoubleDone is

A calm, ADHD / AuDHD / OCD-friendly daily to-do app. The spine: **today is finite and achievable.** The home screen is Today, sized to be doable; everything else serves protecting the user from the overwhelm of the full list, and the one rule that cannot break is **never shame the backlog**. The moat is a cross-user completion-data flywheel, instrumented from day one, pseudonymous (kept without a name, account or IP address), never sold.

Stack: React Native + Expo (one codebase to iPhone, Android and the web), a Cloudflare Worker holding the Anthropic key (tiered Haiku / Sonnet), Supabase (Postgres + RLS) for optional sync, local-first and anonymous-first throughout.

---

## Shipped

The product is complete. Grouped by theme; every commit and its reasoning is in the decision-log.

**The daily loop.** Friction-free capture (brain-dump, plus talk-to-capture on web and an AI run-on splitter), AI triage ("Sort for me"), Break-it-down (a two-call qualify-then-decompose flow with phased plans for big tasks), Combine (the inverse: fold several tasks into one umbrella), Strategise (re-spread an over-full day), scheduling (one-off dates, recurring with a future start, task slices, push-to-tomorrow), the Repeating room, and the gentle close-the-day wrap.

**The Lookback and reward.** A calendar-backed Lookback of everything actually finished, complexity-weighted celebration (warmth, never points or streaks), and a held whole-task-finish "bloom" that scales with the achievement.

**The ADHD seam (Clusters A to D).** Done-is-done (OCD reassurance), the silent-parent decompose chain and Make-it-tiny (crossing the wall of awful), the low-capacity day and the evening wind-down (honouring the day), and Routines. Plus shame-free re-entry, "I also did that" off-plan logging, "just this one" focus mode, and the weight-of-today gauge. This is the founder-market-fit core.

**AI and the moat.** The Worker is the only thing that calls Claude; every call is logged pseudonymously to Cloudflare D1 (no user id, no IP), completion outcomes are reported under a random id, and a pace estimate, worked out from the steps themselves until there is enough real data, is shown at breakdown time. Telemetry shipped before the features it measures.

**Cloud and platform.** Opt-in Supabase sync (passwordless email OTP, row-level security, last-write-wins, soft-delete tombstones), full offline use, data export, and account deletion (a SECURITY DEFINER RPC, live-tested). Native Android polish (haptics, keep-awake in Focus, themed system bars, launcher shortcuts, share target) and a notification engine (per-task nudges plus daily web push).

**Design.** The "Dusk" system, then "Dusk-evolved" (a living time-of-day background, the bloom, the Rooms header), Newsreader and Atkinson Hyperlegible type, a guided first-run that onboards by doing, and a full accessibility pass.

**Developer surface (REST and MCP at parity).** A versioned public REST API (OpenAPI 3.1, v1.5.0, at `/api/v1` with a browsable Swagger UI at `/api/v1/docs`), a token-authenticated CRUD-plus-query surface over a user's tasks, open since 2026-12-27 to anybody's own app through the same browser sign-in the connectors use: create-on-today with an optional future date *or* repeat cadence (never both), patch any field, and three read modes (a `q` substring search over open tasks, an `upcoming` 1-30 day look-ahead, and the app's `today` view). Alongside it, an MCP server (ten tools: add / list-today / list-upcoming / complete / update / delete, the propose-only `break_down`, `add_steps` for linked steps after the user's yes, and a `search` + `fetch` pair implementing the OpenAI Deep Research connector contract) that lets AI agents drive a user's tasks, with two auth paths (a pasted Supabase JWT, or OAuth 2.1 sign-in with S256 PKCE and a Disconnect kill switch). Both are bearer-authed under RLS with no elevated key, and both share the same recurrence engine (`buildRecurrence`) so a repeating task made by an agent, the REST API, or the app is identical in shape. AI actions (Break-it-down) are MCP-only by design; the REST API stays CRUD-plus-query.

**Monetisation and operations.** Premium **live** on all three: Stripe on the web (A$5/mo or A$50/yr), Apple in-app purchase on iPhone and Google Play Billing on Android at each store's own price, with a 30-day card-free trial and, since October 2026, a month on us for a note, the AI Scrapbook keepsake the flagship paid delight, with the money path hardened (per-IP scrapbook backstop, double-subscription guard, dispute / refund / failed-payment alerts). The **launch control centre**: an hourly health sweep, a daily pulse, a dead-man's-switch heartbeat, and the $25 spend cap watched in real time (see **[`docs/operations.md`](docs/operations.md)**). The premium backlog and the free-versus-premium wall live in **[`docs/premium.md`](docs/premium.md)**.

**Added since the store launch.** Settle, Ours (one list for two people), Hold me to it, monthly repeats, German as the fifth language, Today v3 with the floating + and the rooms, Where you left off, drag to reorder, month folds in Later, Today in your notifications on Android, and Premium on an iPhone without an account. Each is in [`CHANGELOG.md`](CHANGELOG.md) under its version.

---

## Now and next

**A NOTE CAN ASK FOR A REPLY, LIVE ON THE WEB 2026-12-28.** A note reaches us with nothing that says who wrote it, so we
could answer nobody. The note screen now says "Want a reply? Add your email to your note.", and its hint also asks how
people found us. Claude is never sent the address, and the privacy policy says what we use it for. Reasons in the decision
log. The Worker went live first (`b0123fe9`), because the one before it would send Claude the whole note. Melroy sent a
real note that evening by the steps for a phone, about 1,000 words with an address at the end, and all of it arrived. The
phone apps get the line with their next build. Both stores' privacy forms were compared with our own tables and corrected
the same evening, and Google's gets one more answer with the next Android build
([`docs/operations.md`](docs/operations.md), Cutting a release, step 8).

**A LONG NOTE CAN BE SENT, LIVE 2026-12-28.** The server turned away a note over 4,000 characters, and the app only said
to try again. The box and the server now both stop at 16,000, about 2,800 words. Reasons in the decision log. The Worker
(`0d1de59d`) went first and fixed the phone apps people already have too. The same real note proved this one. What is left
of MON-12 is a paste over the limit, and a Japanese or Chinese keyboard on an iPhone.

**THE FILM ON THE FRONT PAGE, LIVE 2026-12-27, together with the Safari notice.** Melroy: "DoubleDone's web splash page
should absolutely have the video in there explaining how it all works", and on the evening of the 27th, with the music and
both voices settled by his ear: "Put it live". The 1:50 walkthrough sits under the hero as a picture with a play button, tall
on a phone and wide on a laptop, with subtitles in German, Spanish, French and Italian. Reasons and costs are in the decision
log (2026-12-27). The two go together because the film says "It'll wait" and in Safari a signed-out list might not.
Melroy tried the page on an Android phone on 2026-12-28 and it works. **Nobody has tried it on a real iPhone yet:** this
paragraph said he had, and that was a mistake. The live page was then run in Safari's own engine (WebKit, set up as an
iPhone). The film plays with sound, starting the app stops it, the subtitles run in all four languages, and the notice
shows in Settings and on the last welcome screen. **Next:** LP-13 and WEB-08 on a real iPhone, and WEB-08 signed in. The
four translations of its seven lines and the subtitles are Claude's, and join the next native read.

**BOTH APPS OFF SALE WHERE THE AI FEATURES CAN'T BE OFFERED (2026-12-27, Melroy's call).** The App Store in nine
places, on top of China mainland. Google Play in ten: the seven of those nine that have a row of their own there, and
China, Cuba and Iran. Why, and which two are left, is in the decision log. **For every later release:** leave both stores'
country lists alone ([`docs/operations.md`](docs/operations.md), Cutting a release).

**THE PUBLIC REPO, AUDITED AND BROUGHT UP TO DATE (2026-12-27, on Melroy's ask).** Five reviewers read every public page
against the code and the live product, and a second one checked what they found. The README, the guides, the store records,
the test plan and this page now say what is true at 1.10.9. New: [`CONTRIBUTING.md`](CONTRIBUTING.md), a bug form, a
GitHub release for every version the stores have carried, and patched build tools. What was decided, and what was left
alone, is in the decision log. The corrected wording in `server/` (the connector's tool descriptions, the API page, and what
an app is told after a lost reply) went live the same day as Worker `977e1a50`. That evening the store
reviewers' page got its key, which made version `369e099e`: the same code, and from now on the lowest version to roll back
to, because an older one opens that page without the key. One more deploy of the same code followed that night, `5d111dd6`, so
the version behind the live one has the key as well. **Next:** the Spanish store name, subtitle and keywords, due since the
December rank check ([`docs/store-search-ranks.md`](docs/store-search-ranks.md)).

**ANYBODY'S OWN APP CAN SIGN IN TO THE TASK API, LIVE 2026-12-27** (Melroy's call: open to everybody, not to one
person, then his explicit permission to deploy, merge and start the clean-up). The first request came in, which was the
trigger. Worker `121474a7` from `2aeec85` (its rollback that day was `81e7970f`, the same but for the new `API_LIMITER`.
Since that evening, never go below `369e099e`).
Checked live without signing anyone in: every refusal and header as built, OpenAPI 1.5.0, the browser links refused, and an
AI connector made before the deploy listed Today on the new version without reconnecting. The hourly tick now deletes a
connection's email and keys 31 days after its sign-in, which can't be undone. The guide is
[`docs/api.md`](docs/api.md#sign-your-app-in), the reasons and two rounds of review are in the decision log (2026-12-27).
**Next:** API-08 on a real account, two minutes with the guide's sample and an emailed code, then API-09 and API-10. The
privacy page inside the phone apps keeps its older words until the next store build.

**1.10.9 IS LIVE ON BOTH STORES (seen 2026-12-10).** Apple approved build 51 and released it automatically at 22:01
UTC on 2026-12-07 (9:01am on the 8th in Melbourne), and Apple's lookup reads 1.10.9. The Play listing reads 1.10.9 in
AU, US and GB, dated 7 Dec 2026 (versionCode 42 at 100%). The Finished fold, the active-device counts, the backup
privacy wording and the reorder fix are now on the web and both stores. **Done 2026-12-13, on Melroy's word ("Yeah, do
that too"):** `client/public/version.json` offers 1.10.9 to both phones, so a phone on 1.10.7 or older gets the calm "a
newer version is ready" (a push to main, so it deployed the web, as `8b6a3ef` did for 1.10.7). `ACTIVE_COUNT_FROM` is
`2026-12-08` in `server/wrangler.jsonc`, live in Worker `81e7970f` (its rollback then was `aff1cc6a`, identical but for the
var). The counts run on UTC days. Apple went live at 22:01 UTC on 7 Dec, and Google's listing gives only a date, 7
Dec, so the 8th is the first UTC day iPhones counted from its start, with Android out by then or within hours, which
at this scale would not move the estimate. Too early would take in a day when a phone was not yet counting, while a
day late only delays the estimate by a day. The week-six estimate now waits only for its 69 days of history, and first
shows on 2027-02-15. **Next:** the phone checks (PRV-07, PRV-06, AUTH-13, AUTH-14, OUR-131 to OUR-134, TEL-06), not
run yet, on the live build, so a failure means a fix, not a pull. Several of their cases were stale or could not fail
as written, and were corrected on 2026-12-13, so run them from the regenerated suite.

*From here down is the record, roughly newest first. "Next" and "still to do" in an entry were true on its date. One thing
below is still in force: the core-screen freeze, until 3 January 2027.*

**1.10.9 SENT TO REVIEW ON BOTH STORES (2026-12-07, on Melroy's "I want you to deploy both in Android and Apple for
me please").** **Android:** the internal release 42 (1.10.9) promoted to Production at 100%, all countries, with the
six-language notes pasted from [`docs/release-notes/1.10.9.md`](docs/release-notes/1.10.9.md) through the clipboard
and checked against the file by hash. Ready to release, no device dropped, sent for review at 11:31pm Melbourne, and
Play's quick checks passed. Managed publishing is off, so it goes live as soon as Google approves, and until then
Remove changes on Publishing overview pulls it. **iOS:** version 1.10.9 made in App Store Connect with build 51. App Store
Connect had copied 1.10.7's What's New into every localisation, so all seven were replaced, and the App Review notes'
version paragraph with 1.10.9's, every field read back from Apple's server by hash. Released automatically after
approval, to all users at once, as 1.10.7 was. Submitted at 11:37pm Melbourne, Waiting for Review. A fact-check
before pasting corrected the approved English (the notes file says how). The phone checks were not reported before
sending, so they run while the stores review, and Play made no pre-launch report for the internal build. Both
stores approved it within a day (the entry above).

**1.10.9 BUILT FOR BOTH STORES (2026-12-07, on Melroy's "Queue the store builds for both platforms"), from main
`69ef0f5`.** It carries PRs #17 to #20: the shared list's Finished fold, the active-device counts, the Android backup
privacy wording and the reorder fix. **Android:** production AAB, versionCode 42, EAS `5e454287`. AND-23 passed in its
log (`expo-notifications@56.0.18 ✔` at install and prebuild, `- expo-notifications (56.0.18)` with no 📦), and every
phase, prebuilt module, warning and error matches the live versionCode 41. **On Internal testing since 9:16am that
morning** (Melroy's "You can do Android onto internal testing FOR me?"). The Chrome extension cannot upload a file over
10 MB and the AAB is 87.6 MB, so Melroy picked the file and Claude did the rest. Play read it as 42 (1.10.9), Ready to
release, with no device dropped, and the internal release carries no notes. **iOS:** build 51,
EAS `8ca5b584`, uploaded to App Store Connect by `--auto-submit` (EAS submission `5b500434`), its log matching the
live build 50 (0 errors, the same 9 warnings). Nothing was sent to App Review. `expo doctor` fails the same two checks
on both as on the live 1.10.7 builds: the packages' patch drift, and a Hermes memory regression that only SDK 57 fixes
(Backlog, "Expo SDK 57"). No store privacy form changes (decision log 2026-11-27, both entries). Sent to
review on both stores the same night (the entry above).

**A REORDER NO LONGER UNDOES A TICK MADE ELSEWHERE, LIVE ON THE WEB (2026-12-07, [PR #20](https://github.com/melroyds/doubledone/pull/20),
merged as `2264438` on Melroy's word, built 2026-12-01).** Found by the work/home review: every drag, Move up or Move down on the held card,
and Plan my day's "Use this order" stamped all of Today as just edited, and so did Lighten today's "Use this spread"
for every task it kept and Remind me for its task. So a tick, a removal, a rename or a move made on the web, on
another phone or by an assistant, and not yet pulled to this phone, was undone everywhere at the next sync. None of
the three stamps now, because the merge already carries the order and the reminder (decision log 2026-12-01). Four
narrower writes of the same kind are parked in the Backlog. A bug fix, so the freeze allows it. **Next:** AUTH-13 and
AUTH-14 on a phone and the web once the phones carry it, with the next store build (Remind me lives only there).

**THE PRIVACY CLAIM ABOUT ANDROID BACKUPS, FIXED, LIVE ON THE WEB (2026-12-07, [PR #19](https://github.com/melroyds/doubledone/pull/19),
merged as `4fcd8ce` on Melroy's word, built 2026-11-27).** "What you write never leaves the device" was untrue on Android, whose own backup copies the app's data
to the person's Google account (Expo's default `allowBackup`, no backup rules). Both privacy copies, the front page's
privacy line and the welcome's AI-off note now say what you write is never sent to us unless you choose an AI feature
or sync, and the policy names the backup (decision log 2026-11-27). Backups stay on, which keeps a signed-out list
through a new phone. Turning them off is Melroy's call and would need a store build. Read back from doubledone.app
after the deploy: the privacy page carries the backup sentence and the 27 November date. **Next:** the phones carry the
new lines from their next store build (PRV-07).

**ACTIVE DEVICES, COUNTED WITH NO DEVICE ID, LIVE ON THE WEB AS 1.10.9 (2026-12-06, [PR #18](https://github.com/melroyds/doubledone/pull/18),
merged as `ed038dd` on Melroy's word, after Worker `aff1cc6a` went live, built 2026-11-27).** Melroy asked how to see daily active users, free as well as paid, and chose the daily and weekly counts
plus the week-six counter. Opening the app now sends bare names to the beacon that already exists: `day.opened` once a
UTC day per device, `week.opened` once a UTC week, `device.new` on a new install's first open, and `week.six.opened` on
its first open in days 35 to 41, the spec's retention bar as a number. A name that gets no answer is kept and sent when
it can be, so very rarely one arrives twice, and the Worker answers these four only once they are stored. A device
already in use is never counted as new and the web's landing page is never counted. On the web neither is a browser
that says it is automation or a crawler, but a store's own test devices do count, as new devices that never return.
The Analytics Centre gains an Active devices section after Money. With no device id a week is its own count, and the
week-six figure is an estimate the page explains and holds back until `ACTIVE_COUNT_FROM` names the day the phones
began counting, and then for ten weeks. Three adversarial reviews shaped it (decision log 2026-11-27). **Melroy's
call, 2026-12-06: ship as built.** The privacy pages disclose the note the device keeps, and the count is gated in one
place, `client/src/lib/active-watch.ts`. **Next:** TEL-05 and TEL-07 against a local Worker, and ANA-02 on the deployed page.
The phones count from their next store build, on Melroy's ask (TEL-06, PRV-06). Once both store builds carrying the
count are live, set `ACTIVE_COUNT_FROM` in `server/wrangler.jsonc` to the later release day and deploy the Worker, or
the week-six estimate never starts.

**A "FINISHED" FOLD ON THE SHARED LIST, LIVE ON THE WEB AS 1.10.8 (2026-11-21, [PR #17](https://github.com/melroyds/doubledone/pull/17), merged as `060bda3` on Melroy's word).** It
was parked an hour earlier with "a shared list gets cluttered" as its trigger, and Melroy's own list was it ("I see
items from a week+ ago. It irks me."). The shared list is not one of the four frozen screens. A finished one-off now
leaves the working rows once its day has passed and this phone has shown it finished, into a collapsed "Finished"
line at the foot (Today's done line, with no number), still on the list and one tap away. Removal is still the only
way off. An adversarial review broke the first version the same night (a tick made with no signal folded on the other
phone without ever being shown), so the fold is now decided once per visit from each phone's own record of what it
has drawn, and a second review of that rework found five more, all fixed (decision log 2026-11-20). Read back from
doubledone.app after the deploy: `version.json` says web 1.10.8, and the live bundle carries the line's labels in all
five languages. **Next:** OUR-131 to OUR-134 on two phones, on the web now. The phones get it with the next store
build, on his word.

**1.10.7 IS LIVE ON BOTH STORES (2026-11-16), SO `version.json` OFFERS IT TO OLDER PHONES.** Melroy confirmed it,
and the stores' own listings agree: Apple's lookup reads 1.10.7 in AU and US (the automatic release sent out build 50
at 20:48 UTC on 2026-11-15), and the Play listing reads 1.10.7 (versionCode 41 at 100%). `client/public/version.json`
ios and android both went to 1.10.7, so an iPhone on 1.10.1 or an Android phone on 1.10.0 gets the calm "a newer
version is ready". Both builds carry the overnight Low reset (`2cb3dc2`, on the web since 2026-11-02), so it is now
live on all three, and TOD-46 on a phone is its first real-use check. **Next, in real use:** (1) one real purchase made
signed out on the App Store with Melroy's own Apple ID, then PREM-72, 73 and 77's server checks (the entry below),
(2) the glance's first real morning (AND-21) and the rest of the Android pass in the glance entry, (3) Hold me to it's
next 09:30 on the iPhone, with no knock about a task that left Today.

**IOS 1.10.7 (BUILD 50) PASSED FOUNDER TESTING, BAR THE ONE PATH THIS IPHONE CANNOT TEST, AND ITS STORE TEXT IS
WRITTEN (2026-11-15).** On TestFlight, all passed: sign-in with the code typed offline and then online (AUTH-09), the
four AI features signed in on the review account, their German answers (I18N-03), Hold me to it ending with its task
(HLD-09 to HLD-12, each confirmed at once because the next hold never asked "One thing at a time", with the control's
knock and the next 09:30 still to come), the reminder's two-way switch and its Off staying off (SET-23, SET-17), the add
panel (CAP-20, CAP-21's days, "Every Sunday" in the Repeating room, Tidy's label) and sharing (CAP-14). **Not testable
on this iPhone: a purchase made signed out** (PREM-72, 73, 77, 79, 80 and 81). TestFlight buys with Melroy's own Apple
ID, whose earlier test subscription belongs to his account under keep-with-original: the purchase arrived as a
RENEWAL for that account (outcome `sandbox`, nothing granted), and the signed-out install met the paywall. With no Mac
there is no Developer menu for a sandbox account. Accepted, because a failure leaves a signed-out buyer where 1.10.1
already does, refused, now with an honest line. **After release:** one real purchase signed out with his own Apple ID
(the App Store's real purchase history is separate from TestFlight's), then PREM-72, 73 and 77's server checks. The
What's New (five pastes, natively read) and the App Review notes are in
[`docs/release-notes/1.10.7.md`](docs/release-notes/1.10.7.md). App Privacy needs no change (the 2026-11 note in
`docs/ios-submission-prep.md`). **Submitted to App Review on 2026-11-15**, set to release automatically. Melroy
kept the What's New's first line though no phone tested it, judged manual release unnecessary once the control's
knock had come, and cleared the review account first. Android 1.10.7 versionCode 41 was sent to Play production review
the same day at 100%, with its natively read notes (`docs/release-notes/1.10.7.md`). Play's new app-level trader
question was answered Yes (the account's trader status applies), and its optional Terms of Service link was left
blank (Backlog). `client/public/version.json` is bumped for each store only once it is live there.

**TODAY IN YOUR NOTIFICATIONS: THE DELIVERY FIX IS MERGED, AND ANDROID 1.10.7 VERSIONCODE 41 IS THE FIRST BUILD WITH
ITS PATCH (2026-11-15, on Melroy's ask).** PR #16 merged as `13cddd0` (`premium` level with it), then one EAS build:
Android 1.10.7 versionCode 41 (build `2e9687f5`, production profile, app bundle).
**AND-23 passed, read from the
build's own log:** `expo-notifications@56.0.18 ✔` under "Applying patches..." in Install dependencies,
`- expo-notifications (56.0.18)` with no [📦] under "Using expo modules" in Run gradlew (the modules still linked
prebuilt keep it, for example expo-dom-webview), `:expo-notifications:compileReleaseKotlin` ran with no warning on
the patched builder, and the build succeeded. So the glance's look and 9:30 pm expiry, and July's nudge shelf life,
reach a phone for the first time. Before the merge, Melroy's check on 1.10.7 (2026-11-12): picking the choice again
inside the window showed the glance within seconds, so posting works on that phone and the lost morning arrival was
the whole failure. Settled by the merge: the glance's next arrival stays armed while its category is off, as built.
The `CLAUDE.md` gotcha on the patch was refreshed on 2026-11-12 (it now names `buildFromSource`,
`native-patches.test.ts` and AND-23). The why is the 2026-11-12 and 2026-11-15 decision-log entries.
**Done 2026-11-15:** versionCode 41 went to Play's Internal testing track, Melroy's check on his phone passed, and it
was sent to production review the same day at 100%. **Still to come, in real use:** the first morning arrival
(AND-21, its third morning repeats 12 Nov's on purpose), AND-22, AND-24, SET-24 to SET-29, and, because every
notification goes through the patched builder for the first time, AND-10, AND-12, AND-13 and AND-16. versionCode 40
holds none of the patch and was never promoted. The iPhone's 1.10.7 (build 50) is untouched by the fix and stays the iPhone build. What the fix left open
is in the Backlog's 2026-11-12 entry.

**THE 1.10.7 STORE BUILDS ARE MADE, AWAITING FOUNDER TESTING (2026-11-11, on Melroy's ask).** Android 1.10.7
versionCode 40 (an app bundle with R8 on for the first time, which built clean: see the correction below) and iOS
1.10.7 build 50, uploaded to App Store Connect for TestFlight only (not submitted for review,
by Melroy's call). They carry everything since the store versions (iOS 1.10.1, Android 1.10.0): Premium without an
account's iPhone half, the AI language fix, Today in your notifications (PR #15) with the widget fixes and the new
notification icon, and every client fix since. **Next:** Melroy's founder testing. Android goes to Play's Internal
testing track (only him, never the closed track, which may hold a payer), for AND-11 (R8), AND-12 to AND-22 (the
glance) and AND-16 (every notification type, because the patch touches the shared builder). iOS from TestFlight, for
PREM-72 to 81 and I18N-03. Then the store submissions are his, and `client/public/version.json` is bumped by hand
only once each store has it live. If R8 fails the phone test, the release ships without it (decided earlier).
*Corrected 2026-11-12: this entry first also called the Android build "the first real compile of the
expo-notifications patch". It was not one. Like every Android build before it, it linked expo-notifications' prebuilt
library, which holds none of the patch, so on it the glance and AND-16 run upstream's builder. The glance's cases move
to the next build (the entry above). AND-11 and the iPhone's checks still run on these builds.*
*Superseded on Android 2026-11-15 by versionCode 41 (the entry above), which carries the patch, so AND-11 runs there
too and versionCode 40 is never promoted. Build 50 stays the iPhone build: nothing merged since its commit
(`f59ba29`) changes the iPhone, checked the same day. Its App Store What's New and review notes were written the same
day (the iOS entry at the top).*

**THE TWO BUGS REPORTED ON iOS ARE CONFIRMED FIXED (2026-11-03, Melroy).** The iOS 27 add-panel scroll is gone on 1.10.1
from the App Store (CAP-20 passes on the device that found it), and Chart a course answers once the person signs in, which
attaches the App Store purchase to the account. Option 1's iPhone half still rides the store build, for anyone who never
signs in.

**PREMIUM WITHOUT AN ACCOUNT, THE AI LOG'S 90 DAYS AND THE LANGUAGE FIX ARE LIVE (2026-11-03 morning).** The
privacy pages went out first (36e79f8, with Chart a course, Reflect on this week and Scan now sending the app's
language), then Melroy dropped the old Supabase `ai_calls` table and deployed Worker `5389bfa1` (rollback `666a23d4`;
checked: bindings, secrets and handlers identical, /health 200, `info.version` 1.4.0, money routes 401 JSON, the
Stripe webhook 400, /chart with no or a malformed purchase id 401 JSON). PREM-74 PASSED in the live log stream:
`x-purchaser-token` REDACTED, no RCAnonymousID anywhere. The first 90-day purge ran on the 23:00 UTC tick: every
row older than 90 days lost its text, and every row kept its counts. **Next:** the iPhone store build carries the
app half (week of 16 to 22 Nov, on Melroy's ask), with PREM-72 to 81 and I18N-03 on the device. Until then a
buyer in that position can sign in with an email new to DoubleDone, which attaches the purchase to that account (an email
used before may need a Restore, see the runbook).

**PREMIUM WITHOUT AN ACCOUNT (OPTION 1): BUILT AND REVIEWED ON MAIN, NOT PUSHED, NOT DEPLOYED (2026-11-03, on
Melroy's "Please go on Option 1").** Somebody who bought Premium on an iPhone without signing in was told
by Chart a course to rephrase the goal: the four server-gated features (Scan, Chart a course, Plan my day, Reflect on
this week) needed an account the phone did not have, and refused before any AI saw the goal. Anybody who bought without
signing in was in the same place. Now an iPhone with no account sends its RevenueCat anonymous id in
`X-Purchaser-Token`, the Worker checks it against our own webhook log and RevenueCat, and nobody is made to sign in.
Every Premium miss says what happened, in five languages, and only the AI's own empty answer suggests rephrasing.
Built as `c99309c` (the Worker's store check), `561d5ab` (the app half), `18416d5` (sign-in and Restore) and `2ce398f`
(the new lines in four languages), then reviewed, with all seven findings applied (`76b96f5`, `4f17650`, `68d2a26`,
`2ee42dd`, `b5c36c1`, `7a3e0aa` and the docs commit). **Melroy's part, in this order** (the detail is in
[`docs/operations.md`](docs/operations.md), "Shipping it, in this order"):
1. **Approve the privacy section** drafted in
   [`docs/design-source/premium-without-account/privacy-draft.md`](docs/design-source/premium-without-account/privacy-draft.md).
   A session then puts it on both privacy pages, with Last updated and PRV-03, in one commit. It must be live before
   step 3, because the new Worker starts keeping scrambled anonymous ids from its first RevenueCat delivery for an
   account.
2. **Push main**, the web deploy: the honest lines and both privacy pages. Bump `client/app.json` first, as on 2 Nov,
   if open tabs should be offered the reload.
3. **Deploy the Worker** from `server/` on main. The rollback target is `666a23d4`, and a rollback past this change
   must clear the two store-check tables at once (the runbook has the commands). Record the version in CLAUDE.md's
   Worker row, with the store check.
4. **The iPhone store build** in the week of 16 to 22 Nov carries the app half that sends the id.

**The live checks:** after step 3, PREM-74 (every probe answers 401 with the JSON body, and Cloudflare's Logs show
`x-purchaser-token` as REDACTED with no `RCAnonymousID` anywhere, or the store build waits), then PREM-75 and PREM-78.
Before step 4, the read-only RevenueCat lookup of the anonymous App Store customers. With the build, PREM-72, 73,
79, 80 and 81 on TestFlight (81 can take a day). PREM-77 can run on today's TestFlight build at any time, and PREM-76,
CHART-09, OCR-08 and SEQ-09 on a local `npm run dev`. Until the store build, the anonymous buyers' stopgap is in
the runbook: sign in with an email never used before, and if Premium vanishes, Restore, then relaunch.

**THE 1 NOV SWEEP IS CLOSED (2026-11-02, evening, on Melroy's "do 27, 31 and 34 next. I want to close this off").**
#31 (a7542c6: on the web, Today says when the browser keeps nothing), #34 (fc71406 and e22ca82: the paywall's
privacy and Google Play links, the month-day chips and German Settings' AGB say their visible words first), #27
(a0788ca: the German, French, Spanish and Italian listings say the app's current words, in the files the gate checks)
and the German landing's six lines (9b4caba), as web 1.10.6. **Melroy's part:** the four Play descriptions are LIVE (pasted and through review 2026-11-03,
checked character for character on all five listings, French no-break spaces included), and the four App Store descriptions go in with the next iOS version, from the paste pack, which is generated from the
checked files and never retyped. Every other sweep item is fixed. **Still to do:** the store build in the week of 16
to 22 Nov (every client fix to the phones, and R8 by 1 Dec), on Melroy's ask.

**THE 2 NOV FIX BATCH AND #24: LIVE (2026-11-02 afternoon, on Melroy's "Ship everything that makes sense").** Web
1.10.4 (355af17: Tidy says it uses AI, #33 and #37 with their review's nine fixes, the Add label, Quiet's rows,
Settle's words), then web 1.10.5 (59534b7: #24's app half, its review's eight fixes, and Settle's dustier rose), then
Melroy deployed Worker `666a23d4` from main `59534b7` (rollback `6d50a3eb`; checked: bindings, secrets and handlers
identical, /health 200, `info.version` 1.4.0, /mcp/disconnect and /entitlement 401 JSON, the Stripe webhook 400 bad
signature). The look's four calls went the way the look page picked (decision log, same day). **Still to do:**
Melroy reconnects his Claude connector once, because a connection made before today holds no zone and stays on the
UTC day; the checks only the live systems can prove (MCP-31 and MCP-32: the zone lands in user_metadata and in the
next token, `"tz": null` removes the key, the Worker's Intl in production, a new connection's first call refreshing
custody, the copy on Safari); the phones get all of it with the store build in the week of 16 to 22 Nov, on Melroy's
ask; and #27, the store listings, is the one sweep item left.

**THE 2 NOV FIX BATCH: COMMITTED ON MAIN, NOT PUSHED (2026-11-02).** Melroy's "Fix it with B" and "fix #33 and
#37 yourself", in six lanes (beed91b, a42213c, 97b41f5, bed4f4b, a1f0f3f, c2b0e50), then the review's nine
findings (1cd3292, 0044328, b96e16c, a8df1c4, 277681b, 00e73b3, 0fa93ef and the docs commit), and app 1.10.4 so
open web tabs are offered the reload (decision log, same day). **Done:** #33 (the web hears which chip, segment and swatch
is picked) and #37 (Space and the arrows on the web, now also on the other checklists, the Today · Ours words and
the welcome's Keep or Tuck, and Space ticks as the key comes up). **Waiting on Melroy's look at pictures before the
push:** #4 as Path B (the Tidy offer reads "Tidy this into tasks with AI"), #26 (CAP-21: the Add label whole on up
to seven lines, in a box with round corners from three), #35 (A11Y-19: Quiet's rows on the light sky) and #36
(A11Y-20: Settle's words and the Menu's ✦). The push to main is the web deploy, on Melroy's word. The phones get
all of it with the store build in the week of 16 to 22 Nov. **Still open from the sweep:** #24 (an agent naming its
own day, a Worker change) and #27 (the store listings).

**THE STRIPE GUARD, THE COPY BATCH AND THE LOW FIX: BUILT AND REVIEWED (2026-11-02, overnight, on Melroy's "run
whatever needs running").** a4573db and 78410dd (the Stripe webhook writes the live subscription; an ending never
waits on the read; a stale id heals; a failed read emails the owner), 0fbe199 and its review fixes (the copy batch
in five languages), and the Low reset, as app 1.10.3. **LIVE 2026-11-02 morning: Melroy deployed Worker `6d50a3eb` (rollback `7139f696`; bindings identical, /health 200, `info.version` 1.3.1, the webhook answers 400 bad signature, money routes 401 JSON), then main was pushed as web 1.10.3. The Stripe proof is the next real delivery's reply in Stripe's dashboard (`"live":`). The plan as it stood overnight:** the overnight production deploy was refused by the session permission layer, so Melroy runs, in order: (1) the Worker deploy from server/ on main (rollback target 7139f696), (2) the push to main, which ships web 1.10.3. The Worker goes first, because the privacy page now says the I-also-did-that count has stopped, which only the new Worker makes true for older phones.** *(What this paragraph listed as open is settled by the 2 Nov fix batch above: the stacked hint seat
(#4) is out, decided as Path B, and #26, #33, #35, #36 and #37 are fixed on main. Still open: #24 and #27, plus the
parked review items in the decision log.)*

**THE 1 NOV BUG SWEEP: 24 FIXED, LIVE ON THE WEB AND THE WORKER (2026-11-01 evening).** Melroy deployed Worker `7139f696` from main `586b2de` (rollback `636a1611`; bindings identical, `info.version` 1.3.1, money routes 401 JSON), then the web went out as 1.10.2 (deploy-web and CI green; the live bundle carries the fixes, sw.js renotifies and takes over at once). Still to run: PREM-62 (a real card, then cancel), and the phones get the client fixes with the store build in the week of 16 to 22 Nov. *(The plan as written before the deploy follows.)* **Was: 24 FIXED ON MAIN, NOTHING PUSHED OR DEPLOYED.** 40 bugs confirmed besides R8;
the full report with every file and fix is the sweep's own (decision-log, same day). Fixed and tested, in lanes
6b9f52d, d51961c, 5942fc0, 71bcbc3, 51a8533, b4851c8 and 54dba4d, plus the review's follow-ups. **Deploy order, each on
Melroy's word:** (1) the Worker, carrying the billing fix 80d8823 and the Worker batch 6b9f52d (rollback target
`636a1611`), then PREM-62; (2) the push to main, which ships the web fixes and app version 1.10.2, and must follow the
Worker because the paywall's new spoken label promises the free month's end; (3) the store build in the week of 16 to
22 Nov, carrying every client fix to the phones. Deploy checks probe behaviour, never a 200: `/push/subscribe` answers
503 JSON when it cannot store, `GET /api/v1/openapi.json` reports `1.3.1`, a cron log shows ticks at :15/:30/:45 with
no heartbeat on them, and `breakdown_counts` exists after the first break_down. **Waiting on Melroy (Group C):** the
Stripe order guard (#1, a D1 change and its own deploy), the share target (#5, remove it), the "I also did that" count
(#6, stop it), the privacy page's record count (#6, three, or a provable deletion), the social kit's "read to you"
(#28, before 10 Nov), the contrast pass (#35, #36), the store listings (#27) and the five-language copy batch (#4,
#13, #14, #25, #34, #38, #39, #40, #10/#31), plus #24 and #26, and the a11y pair #33 and #37.

**CORE-SCREEN FREEZE until Sun 3 Jan 2027 (Melroy, 2026-11-01: "do a freeze of the core screens").** Today, the add
panel, the held card and the Calendar do not change, because the posts from Tue 10 Nov show them as they are.
Still allowed: bug fixes (Melroy: "I want to fix all bug fixes, especially if it's on web"), anything that makes the
app say something true, R8, the store update in the week of 16 to 22 Nov, and work away from those four screens that
has a measured reason. On 3 Jan the next build comes from a gate that opened, never from a new idea.

**The rest-day gate is LIVE 2026-11-01: Melroy deployed Worker `636a1611` from main `46675a7`** (rollback target
`84cded96`; checked: bindings identical, /health 200, a new route still answers 401 JSON without a token). Next: read
D1 on 2 or 3 Nov to see the first rows (the command below). The original note follows.
**The rest-day gate is BUILT on main 2026-11-01, waiting on ONE Worker deploy (Melroy).** Two bare counters,
`day.closed.morning` (a Goodnight between 05:00 and 11:59 local) and `reentry.shown` (the welcome-back note after 4+
days away), are on both allowlists, and both privacy copies name them, alongside the web reminder's push store that no
section had named. The web pushes them on main; the phones send them from the next store build, and until the Worker
is deployed it drops both names unstored. Deploy from `server/` on main: `npx wrangler deployments list` first (the
rollback target), check `git diff --stat main premium -- server` is empty, then `npx wrangler deploy`. Smoke check:
a status proves nothing (`/event` answers 200 to unknown names too, and a test POST would put a fake row in the gate),
so read D1 a day or two later: `npm exec -w server -- wrangler d1 execute doubledone-telemetry --remote --command
"SELECT day, event, n FROM app_event_counts WHERE event IN ('day.closed.morning','reentry.shown')"`.
**Read the gate 21 days after the first store build that carries the counters** (the R8 Android build, due by
1 Dec, or the next iOS build; 1.10.1 does not carry them), with the web counting from the Worker deploy meanwhile, so
a web-only read around 22 Nov is an early look, not the verdict: build "Set today aside" only if `day.closed.morning`
has rows on 3 or more distinct days, or 3 people have asked for a rest day. The Backlog entry has
the design.

**iOS 1.10.1 (build 49) LIVE on the App Store 2026-11-03 (Melroy), so `version.json` ios is 1.10.1.** It went to App Review on 2026-11-01, pasted from `docs/release-notes/1.10.1.md`. Melroy, 2026-11-01, after TestFlight: "Looks good to me for release." The iOS 27 phone that showed the bug is still the decisive CAP-20 check once 1.10.1 is live. iOS 1.10.1 build 49 QUEUED
2026-11-01 on Melroy's "set up an iOS build" (EAS `865365f0`, from main `4758f8e`, with `--auto-submit`, so it goes to
TestFlight by itself; submission `7c88c5d5`). Android not built: the fix is iOS-only behaviour.
The bug (an iPhone 16 Pro, iOS 27.0.1, 1.10.0 and 1.9, screen video 2026-10-27): typing in the add panel
on Apple's keyboard made Today's list BEHIND the panel climb one step per keystroke to its top. **FIXED on main
2026-11-01, not yet on any phone** (it is native behaviour, so the web deploy changes nothing for iPhones).
- **Cause, confirmed in React Native 0.85.3's source by two independent reviews:** Today's ScrollView set
  `automaticallyAdjustKeyboardInsets`, and RN's handler for it (`RCTScrollViewComponentView`'s
  `_keyboardWillChangeFrame`) shifts the list's offset by each keyboard frame change while the focused field is
  OUTSIDE the list and carries an input accessory view. The panel's box is the one field in the app that does (its
  Done bar), and iOS 27's keyboard posts a frame change per keystroke. Card editors inside the list cannot climb.
- **The fix:** `automaticallyAdjustKeyboardInsets={!sheetOpen}` (today.tsx), plus two holes the reviews found in
  CaptureSheet.tsx: the panel now reports itself open in the same handler that opens it (a share or the Brain dump
  shortcut focuses the box 60ms after opening, which could beat an effect-delayed report and strand a keyboard-high
  gap after Close), and a panel shut by `hidden` puts its keyboard away (else the climb resumed behind it).
- **Device test:** CAP-20 (pill, a Notes share and the Brain dump shortcut, each typed in and closed; no step per
  keystroke, no gap after Close) and LEFT-10 (the card's line field still rises above the keyboard). If CAP-20
  still climbs, the sharp A/B is to drop the box's `inputAccessoryViewID` (BrainDump.tsx): the shift becomes zero.

**SOCIAL KIT READY (item 9 of the outside growth review, 2026-11-01):** Melroy committed to Instagram and/or Facebook for 12 weeks
from Tue 10 Nov. The kit (set-up, P1 to P12, R1 to R8, the reply guide, and twenty calls each with a default) is a
private claude.ai page, its source in `docs/doubledone-social-kit.md` (gitignored by `docs/doubledone-*`, kept out of
this public repo). Every claim was checked against the code on 1 Nov, every line red-teamed for truth, Meta policy
and voice. **The two web changes it needed are DONE and pushed 2026-11-01, on Melroy's word:** (1) the parked "one
campaign label per channel" (Backlog; its trigger, Melroy posting on a schedule, has now fired): `?ref=instagram` and
`?ref=facebook` passed into the badges' `ct` and `utm_campaign`, from a fixed list; (2) `client/public/privacy.html`
line 70 still says "the Lookback" where the app says "the Calendar" (legal page, needs his OK). Item 8 of that review (the
90-day plan and Product Hunt prep) is the only one of the eleven left.

**DONE 2026-12-19, four weeks late: the second rerun of the store search ranks** (due around 2026-11-22). The searches the name
spells out climbed, almost everything else slipped, and Spain and Mexico still show nothing, so the Spanish rework is due
in the next store version. *(The original entry follows.)* (`python scripts/store-ranks.py --append`, about four minutes). The baseline and its reading are in [`docs/store-search-ranks.md`](docs/store-search-ranks.md).
Judge the keyword sets only from the second rerun. Same sitting: Play Console's acquisition report by search term.

**R8 IS SWITCHED ON in `client/app.json` (2026-11-03), and live on Google Play since 1.10.7 (versionCode 41, 2026-11-16)**: code shrinking on, resource
shrinking off, and four libraries kept whole. The store build in the week of 16 to 22 Nov is that build, closed track first,
with AND-11 as its device pass; if anything fails, that release ships without R8 and R8 gets its own build by 1 Dec.
*(As dated before:)* **DATED: 2026-12-01 at the latest, the R8 Android build** (Backlog, "R8 shrinking"): its own build, a closed-track
device pass of widget, share, purchases, reminders and Ours, and the mapping file, well before Google's February
2027 deadline. Sooner if the SDK 57 upgrade lands first.

**1.10.0 BUILT FOR BOTH STORES, 2026-10-25** (on Melroy's "Build both please"): drag by the grip and "A month on us" for
the phones, version string bumped in `5b037ab` because 1.9.1 is in App Review. Android: production AAB, versionCode 39,
EAS `ef69ead0` from `5b037ab`, on the internal track for Melroy's device pass. iOS: build 48, EAS `33d40b3f` from
`d067fd2` (same app code), uploaded to TestFlight by `eas submit` the same evening. The first two iOS attempts never
queued (no quota spent): Apple answered 401 to EAS's stored App Store Connect key, so Melroy ran the build in his
terminal and signed in to Apple, after which the submit ran headless. Release notes, every language, natively read and
script-checked, plus the App Review paragraph that explains the month: `docs/release-notes/1.10.0.md`. Android device pass: the drag cases TOD-41 to TOD-44 all PASSED on Melroy's phone (2026-10-25: "The Drag tests all work"),
with TOD-43 reworded from it (a shade pulled with the dragging finger still down leaves the drag running, which is
right). The feedback cases passed on Android too (2026-10-25): Settings' note screen, the
sign-in trip, the screen's rules, the mash stopped by the check, a real note given its month with the call line,
offline, the keyboard, and the Today card with Not now (seen by moving the phone's clock 8 days on, signed out).
MON-08, the end line, was skipped on Melroy's call ("I feel it's excessive"): it is covered by month-end.test.ts
and was checked in the browser during the build. The drag cases passed on the iPhone as well. **Screenshots in
every store language (2026-10-25, on Melroy's ask):** both stores, en, de, fr, es and it, each language's own app
and cast, visually QA'd by a native reviewer per store and language (Play: phones per language, tablets English
only; App Store: the 6.5 and 6.3 sets, the console's two slots, with 6.9 the spare; 6.5 re-rendered at 1260x2736
on 2026-10-26 when the slot refused 1284x2778). Upload guide: `docs/release-notes/1.10.0.md`. **iOS 1.10.0
SUBMITTED for App Review on 2026-10-26 (Melroy), with the new screenshots in every localisation. Android 1.10.0
LIVE on Google Play the same day (Melroy), so `version.json` android went 1.9.0 to 1.10.0. iOS 1.10.0 LIVE on
the App Store the same day too (Melroy), so ios went 1.9.0 to 1.10.0. Both stores now carry drag by the grip and
"A month on us".** Next: the Play
screenshots, uploaded when Melroy has the time (64 uploads, the Play half of the guide; a Play listing change
reviews on its own and locks nothing), then bump `version.json` per store once each 1.10.0 is genuinely live.

**LIVE ON THE WEB 2026-10-25: "A month on us" phase 1** (decision log, the same day). Merged to main as `edb3c54` on
Melroy's "Merge" (a fast-forward of `premium`), after its Worker went live (`84cded96`, rollback `6112b1c7`). Checked:
deploy-web and CI green; the live bundle carries the card, the note screen, `/gift/eligibility`, the end line and the
booking link (the GitHub repo variable `EXPO_PUBLIC_BOOKING_URL`); /privacy has "A note to us", dated 25 October;
`/note` renders its signed-out state. The privacy section was approved by Melroy, and the strings were native-read
before `be22a5c`. Nobody sees the Today card for a week: it waits seven days from each device's first open of this
build, and only on the open after a stored yes. The Settings line and the note screen are live at once. The booking link
is in EAS env too (production and preview, set the same evening), so the next store builds carry it. Still to do: a
phone pass of MON-01 to MON-10 with that build. Phase 2 (people already paying) is in the Backlog entry below.

**LIVE ON THE WEB 2026-10-25: drag a task by its grip** (main `865d1f6`, Melroy's "Merge to main", which also took
the privacy policy's new feature-usage line, both copies, dated 25 October; deploy-web and CI green, and the live
bundle and /privacy checked). The Worker that counts `task.dragged` is live too (`6112b1c7`, deployed by Melroy the same
evening from main; rollback target `d2bdf430`, bindings identical). Still to do: a phone pass of TOD-41 to TOD-44
with the next native build. `premium` merged
`main` the same day, so `server/` carries the new name there too.

**THE IMMEDIATE NEXT ACTION (2026-10-25): 1.9.1 carries the Later folds to the phones.** The web has had them since `e5d8913`, and the Worker's `add_task` nudge is live (`d2bdf430`, deployed by Melroy). `client/app.json` says 1.9.1 (the App Store needs a new version string once 1.9.0 is live; build numbers stay remote). Builds on Melroy's ask ("It's now build time for both apps", 2026-10-25): Android production AAB, then iOS production. **Those first builds are SUPERSEDED, never submit them** (Android versionCode 37, EAS `c710030d`, never uploaded; iOS EAS `3f425f57`, on TestFlight only): Melroy's iPhone pass of TOD-38 found a moved task unfolding its month and leaving it open, so a move into a fold now stays closed and says "Moved to {date}." (decision log 2026-10-25), and he chose a rebuild ("I'm okay with a rebuild honestly"). Rebuild both from the commit that carries it, still 1.9.1. Then device checks (TOD-38 to TOD-40 on a phone), the 1.9.1 What's New in every App Store language and the Play block (`docs/release-notes/1.9.1.md`), submit, and bump `version.json` per store once live. *(The 1.9.0 action follows.)*

**THE IMMEDIATE NEXT ACTION (2026-10-19): 1.9.0 is LIVE ON THE WEB and its Worker is deployed. Steps 10 and 11 are DONE; the store builds (12 onward) wait for Melroy's word.** Step 10: `store-1.9` fast-forwarded to `main` as `1ff8382`, deploy-web green, and doubledone.app verified (the Terms' "Not medical care", the privacy policy's rating-card line, `version.json` web 1.9.0 with ios and android still 1.8.0, the landing boot); `premium` merged to match (`0b4bb30`, `server/` identical). Step 11: Worker `eee8ea16` deployed by Melroy, rollback target `9b10290e`; smoke-tested read-only (below). *(The build record follows.)* 1.9.0 was BUILT on branch `store-1.9`. The Tier 2 store batch, to the contract in [`docs/design-source/store-1.9/plan.md`](docs/design-source/store-1.9/plan.md) (his calls at its end), in 21 commits from `809086b` to `e1585a2`, plus the release commit and the colour and copy review's nine fixes (`3d0c529` to `b30f28e`, all minor, decision log 2026-10-19):
- the store's own rating card after a good Close the day, silent, with the `review.asked` counter
- a task's options without a finger, and the + stepping aside while a task is held
- the colour roles on every screen, in light mode, with the "solved for both pools" sky tokens
- the in-app truth strings, and the iPhone welcome showing only Apple's price
- the Terms' "Not medical care" section
- the store listings rewritten for both stores, the kept-copy sentence in every language, and the gate in CI
- the six captioned App Store slides, and Play's capture and ours-room slides without Speak
- the R11 sync fix, reaching the phones at last (the web has had it since the stepped-tasks push)

`client/app.json` says 1.9.0 (build numbers stay remote, autoIncrement). The notes for both stores and the App Review notes are in [`docs/release-notes/1.9.0.md`](docs/release-notes/1.9.0.md). **Its four translations have had their native read (2026-10-19):** one reader per language, under call 7, with the fixes and the recounts recorded in the file's header. The same round took Ours' "La coche de l'un ou de l'autre vaut pour les deux." back to the French reader, who confirmed it, so `welcome.sharedLead2` in `client/src/lib/catalogs/fr.ts` now says it the same way. Order (plan steps 10 to 15):
- ~~**(10) The web.**~~ **DONE 2026-10-19, `1ff8382`.** Gates bare first (`npm run typecheck`, `npm test`, `npm run lint`, `node scripts/check-listings.mjs --play` and `--appstore`). Merge `store-1.9` into `main` and push in his weekend window: that push IS the web deploy. If the push is not on 19 October, first change "Last updated" on all four legal copies (`client/public/privacy.html`, `terms.html`, `client/src/app/privacy.tsx`, `terms.tsx`) and the date PRV-02 and LEG-06 quote. Then merge `main` into `premium` and check `git diff --stat main premium -- server` is empty.
- ~~**(11) The Worker, from `main`**~~ **DONE 2026-10-19: version `eee8ea16` at 100%, deployed by Melroy; rollback `npx wrangler rollback 9b10290e-2601-4d9d-85b7-2573b5f11d46` from `server/`.** Smoke test, all read-only or write-nothing: `/health` ok with the key; 401 without a token on `/api/v1/tasks`, `/entitlement`, `/mcp`, `/checkout` and `/account/close-billing`; a forged JWT refused on the API and `/entitlement`; `/rc-webhook` 401 and `/stripe-webhook` 400 unsigned; OpenAPI 1.3.0, the docs page 200, OAuth metadata S256 only; `/event` answers `ok` to an off-list name (which writes nothing by design) and 400 to a bad body; `wrangler versions view` shows the same bindings, secrets, handlers (fetch, email, scheduled) and flags as `9b10290e`. The real proof, a `review.asked.*` row in `app_event_counts`, can only come from a 1.9.0 phone 14 days after it updates (TEL-03). (The two review names, `review.asked.ios` and `.android`. Note the rollback target with `npx wrangler deployments list` first (live is `9b10290e`), then `npx wrangler deploy` from `server/`. No smoke-test POSTs to production `/event`. Not urgent: an older Worker drops unknown names, and nothing can ask for 14 days after the release.)
- ~~**(12) Builds, one each, only on his explicit ask**~~ **DONE 2026-10-19 on Melroy's ask.** Android versionCode 36 (EAS `cd28c35f`, from `0eb3394`). iOS build 43 (EAS `f502418b`, from `99d26e4`), after build 42 failed in Xcode on `cannot find 'SceneGeometry'`: `expo-store-review` 56.0.4 needs a newer Expo core, so it is pinned to exactly 56.0.3 (decision log, 2026-10-19). Android 36 was built with 56.0.4, whose Android code is identical to 56.0.3's, so it was not rebuilt. Neither is submitted yet: the AAB goes to Internal testing by hand, iOS to TestFlight with `eas submit` (Melroy's Apple sign-in, or a fresh App Store Connect API key made during it). *(The original step follows.)* (The quota rule.) `npx --yes eas-cli whoami` first (expect `melroyds`). Android: `npx --yes eas-cli build -p android --profile production --non-interactive` from `client/`. **iOS:** the Terms' website price is DONE (Melroy approved the iPhone's own "Premium and billing" paragraph, 2026-10-19, `6858080`, case LEG-07), so nothing waits. iOS: `npx --yes eas-cli build -p ios --profile production` from `client/`. The App Store Connect API key answered 401 on 2026-10-05: unless it has been replaced, the iOS build needs his interactive Apple sign-in.
- **(13) Device QA. ANDROID PASSED (Melroy, 2026-10-19, versionCode 36 from Internal testing): I18N-02, A11Y-09, A11Y-13, A11Y-08 and REV-01, the card itself shown by Play on the 5th good close.** His REV-01 ask reached production as `review.asked.android` = 1 on 2026-10-19, which proves the beacon, the Worker's fold and the table end to end; TEL-03 subtracts it. A11Y-08's text now matches TalkBack's real behaviour (the hint "double tap and hold to Options" is the check; an Actions-menu entry is version-dependent). **iOS build 43 is in TestFlight** (submission `e1384f2a`, headless from now on with a new App Store Connect API key, made during this submit). **iOS PASSED too (Melroy, 2026-10-19, build 43 from TestFlight): A11Y-07 (VoiceOver's Options action, after setting the rotor to Actions, and the two-finger scrub), I18N-02 (Deutsch in the app's Language row once the phone had a second language), LEG-07 and A11Y-13 (the shortcut keeps waiting words by design); A11Y-09 counted from Android, the same shared code. No sentence is cut from either store's notes.** Step 14's run sheet, every paste generated from the gated files and verified byte for byte (81 fields, 40 no-break spaces), is a private page. *(The original step follows.)* Android: the AAB to **Internal testing** first, the only track that lifts the review quota, installed from Play and never sideloaded (REV-01, A11Y-08, A11Y-09, I18N-02). iOS: TestFlight, which never shows the card (REV-05, A11Y-07). Then promote at 100% on both: the 14-day earn window is the stage. A failed A11Y-07, A11Y-08 or I18N-02 cuts one sentence from the notes (the cut table in `1.9.0.md`), and the fix rides the next build.
- ~~**(14) Consoles**~~ **DONE 2026-10-19: both stores submitted by Melroy**, from the private run sheet (every paste generated from the gated files and verified byte for byte). App Store 1.9.0 (build 43) went in with **automatic release** and no phased release (Melroy's call: the store gets the exact build he tested). Play versionCode 36 went to Production at 100% with **managed publishing off** (also his call), so each goes live on approval. What the consoles turned up, each recorded where it belongs: App Privacy never declared **Product Interaction** (the pack wrongly said it did), so it was added (Analytics, not linked) with **Photos or Videos**, **Customer Support** and **Name** (the shared-list label), and Analytics joined Other User Content's purposes (not saved then, added on 2026-12-28); Play's Data safety gained **Name**; the live 1.8.0 keywords and the primary language (English (U.S.), so the second set went into English (U.K.)) are in `docs/appstore/listing-copy.md`; Media Manager now names slots by device (Dynamic Island large took the 6.9 set, Face ID large the 6.5); Google's tag list has no to-do, task or planner tags; the header and search images wait in the Backlog. **Next, step 15, when each store says live:** Melroy tells Claude, and `version.json` gets that store's 1.9.0. *(The original step follows.)* Each paste printed from its gated file and diffed against what was sent. DEP-04 and DEP-05 are the checks.
  - **ASC, on the 1.9.0 version, in this order:** read Primary Language and the live keyword field (they pick the en-GB or en-AU second set). The name and subtitle. Description, keywords and promotional text. The localisations (German, French, Italian, Spanish (Mexico), Spanish (Spain) and the second English), each with its own name, subtitle, keywords, description, promotional text, **What's New** and Privacy Policy URL, because nothing inherits What's New. Delete the ten old shots, then upload 01 to 06 in every size slot. Confirm App Privacy already declares product interaction. The App Review notes from `1.9.0.md`, after the cut table (a failed A11Y-07 changes them too).
  - **Play:** the en-AU title, short and full descriptions. The four translations' title and full-description fixes. The capture and ours-room slides in every locale. Manage tags, up to five from Google's list (to-do list, task management and planner types, never habit tracker). App content, Health apps: confirm the answer still fits. The release notes, one paste.
- **(15) After live:** **ANDROID 1.9.0 IS LIVE on Google Play (2026-10-20, versionCode 36 at 100%; the live page title reads "DoubleDone: ADHD To-Do List", so the new name passed review), and `version.json` says `android: 1.9.0`.** **iOS 1.9.0 IS LIVE on the App Store too (build 43, released 2026-10-19 22:05 UTC by the automatic release; Apple's lookup shows 1.9.0 in AU, US, GB and DE, the name "DoubleDone: ADHD To-Do List" and the German "DoubleDone: ADHS-To-do-Liste" with its own What's New), and `version.json` says `ios: 1.9.0`. 1.9.0 is now live on all three.** `client/public/version.json` ios and android to 1.9.0 by hand, each once its store is live, then push. Baseline Apple Search Ads keyword popularity and Play's search-term report. A REV spot check on the App Store build. TEL-03 after about three weeks.

Pre-decided:
- Apple objects to "ADHD" in the name: `DoubleDone: Calm To-Do List` with `For ADHD. Nothing overdue.`, a metadata-only resubmit of the same build.
- Play flags the title: the same fallback, with ADHD kept in the short description.
- ASC refuses a slide size: use one of the other two, already rendered.

*(The previous action follows.)*

**STEPPED TASKS ARE LIVE (2026-10-19): merged to main as `03dedd7`, `premium` merged to match (`d8eef06`, server/ identical), and the Worker deployed by Melroy (version `9b10290e`; rollback target `68fb7d84`).** Smoke-tested live: OpenAPI 1.3.0 lists `/tasks/{id}/steps`, MCP lists ten tools with `add_steps`, `complete_task` has `count`, `add_task` has `parts`; health, the 401 without a token and the docs page unchanged. **Melroy's check PASSED (2026-10-19):** after refreshing the connector in claude.ai, break_down, his yes, add_steps, and the last tick closing the big task all worked on his own account (MCP-20 to MCP-22). *(The build record follows.)*

**WAS THE NEXT ACTION (2026-10-18, late night): stepped tasks are BUILT on branch `mcp-steps`, ready for a Worker deploy on Melroy's word.** Nothing is pushed or deployed. The adversarial review of the build found seven minor issues, all fixed on the branch (the struck Backlog entry lists the commits), so this plan is unchanged by them. Agents and integrations can now track a task in parts and write linked steps, and the last step closes the big task (the `add_steps` tool, MCP server 1.1.0 with ten tools, OpenAPI 1.3.0; the Backlog's struck "MCP: stepped tasks" entry has every commit). What ships: the Worker, plus ONE client fix (R11, the sync merge), which reaches the web with the push to `main` and the phones with the next store build. No migration (run `python scripts/check-migrations.py` anyway), no new secret or binding, no EAS build. **The branch is off `main`@`37bfd9f`, and `main` has since moved** (the landing redesign, `0fb6e46`). `server/` is the same on both, but the merge conflicts in `BUILD-PLAN.md` and `decision-log.md` (both sides added text in the same places: keep both, with this next action on top) and in the test-suite `.xlsx` (take either side, then run `python scripts/gen-test-suite.py`, whose source merges cleanly, so both files are rebuilt from it). Strike `main`'s own "MCP: stepped tasks" Backlog entry and its "(3) Next job" line in the same merge. Order, each on Melroy's word: (1) merge `mcp-steps` into `main`, gates green; (2) merge `main` into `premium` and check `git diff --stat main premium -- server` is empty, or the next deploy from `premium` quietly removes `add_steps`; (3) note the live version from `npx wrangler deployments list` (the rollback target); (4) `npx wrangler deploy` from `server/` on `main`; (5) the smoke test, where a status code proves nothing (the catch-all answers `200 doubledone-ai`, and the API answers 401 before routing, so the OLD Worker also 401s the new steps route): `tools/list` with any JWT-shaped bearer lists `add_steps` and `complete_task` has `count`, and the public `GET /api/v1/openapi.json` reports `info.version` `1.3.0` and lists `/tasks/{id}/steps`; then MCP-20, MCP-21 and MCP-22 on his own account, after refreshing the connector's tool list (connectors cache `tools/list`); (6) push `main` in his window (the web deploy, R11 included). If he wants the Worker before the web push, deploy from local `main` after step (1) and push it next: never deploy from `mcp-steps`. **Rollback:** `npx wrangler rollback <the version from step 3>`. Rows the new tools wrote stay valid under the old Worker: its `complete_task` just does not walk, and 1.8.0+ phones repair a stuck big task on open. **After the deploy:** the local, gitignored `CLAUDE.md` (ten tools naming `add_steps`, `parts`, OpenAPI v1.3.0, "AI actions are MCP-only, linked steps are CRUD on both", the new LATEST Worker version id), and this file's Shipped paragraph ("nine tools", the OpenAPI version). *(The previous action follows.)*

**THE LANDING REDESIGN IS LIVE (2026-10-18, night): `landing-v2` fast-forwarded to main as `0fb6e46` on Melroy's word ("Push to main too. I think it looks great."), deployed and verified on doubledone.app.** What it was: Built to Melroy's Claude Design handoff, with every line checked against the app first (10 agents, 127 claims, about 60 corrections, decision log 2026-10-18), new copy translated and natively reviewed in four languages, the official localised store badges, and 60 real screens (6 x 5 languages x 2 themes, `scripts/landing-shots.mjs`). Same branch: the four privacy-policy fixes Melroy approved, the in-app wording the native reviewers flagged (Pin has one name per language, Ours always its default name, the Spanish and French privacy notes that named the wrong features, French and Italian typography, Italian 'Le tue tendenze', Spanish neutral everywhere by Melroy's call). `server/` is untouched, so no Worker deploy. Order: (1) Melroy looks at the Cloudflare preview of `landing-v2`; (2) on his word, merge to main and push (the web deploy). **(3) Next job, Melroy asked twice: stepped tasks through MCP** (see the Backlog entry 'MCP: stepped tasks'). *(The previous action follows.)*

**THE IMMEDIATE NEXT ACTION (2026-10-18, evening): the landing REDESIGN waits on Melroy's Claude Design zip.** The crawlable landing is LIVE on main (merged and pushed on his word), and so are the self-hosted fonts (no request to Google) and the new tab title. The redesign brief is written and committed: [`docs/design-source/landing-design-prompt.md`](docs/design-source/landing-design-prompt.md), with the stress-tested review beside it (`docs/design-source/landing/review.md`, the skeptic's corrections override it) and the live page's and today's app screens. His five calls are in it: the App Store first on phones with "Or start in your browser" under it, no price figure, the founder line names friends, the fonts, the title. Order: (1) Melroy runs the prompt in Claude Design and sends the zip; (2) build to the handoff (design-first ritual), extending `scripts/screenshots.mjs` for the plan sheet, the Low day and the rested Close-the-day in five languages; (3) review, preview, his word, push. Two calls still open with him: Cloudflare Web Analytics loads on the live site and the privacy policy never names it (switch it off, or name it), and the App Store description names a wider group than the landing does (align at the next iOS version). *(The previous action follows.)*

**THE IMMEDIATE NEXT ACTION (2026-10-18): the landing page Google can read is BUILT on branch `landing`, web only, nothing deployed.** The static, crawlable landing (five languages, nine questions, the audience first, WebSite structured data, robots.txt and sitemap.xml), verified against a local `wrangler pages dev` of the export and through a six-lens review (34 findings, all fixed). The email list was built and then REMOVED on Melroy's call: email is only ever used to sign in. `server/` is identical to main, so there is NO Worker deploy. Privacy: the new "Speaking instead of typing" section, OK'd by Melroy. Order: (1) Melroy looks at the Cloudflare preview of the branch; (2) on his word, merge `landing` to main and push (the web deploy). Manual cases LP-01 to LP-08. Next after it: the landing CONTENT pass Melroy asked for (2026-10-18). *(The previous action follows.)*

**1.8.0 IS LIVE ON ALL THREE (2026-10-07): Android versionCode 35 on Google Play, iOS build 41 approved on the App Store, the web on main; `version.json` says 1.8.0 for both stores.** *(The record of the train follows.)* **THE IMMEDIATE NEXT ACTION (2026-10-04, night): "Where you left off" is LIVE on the web; the store builds are Melroy's call.** Done on his word, in order: (1) `supabase/tasks-left-off.sql` pasted by Melroy, `python scripts/check-migrations.py` reports all four columns present; (2) Worker `b4ec27ea` from main (the three `leftoff.*` names in `APP_EVENTS`; `/health` ok); (3) main pushed (`17cc806` plus this note), the web and the privacy page together; premium synced with main. **The 1.8.0 train (2026-10-05):** builds 40 (iOS) and 34 (Android) are SUPERSEDED, never submitted: Melroy's first TestFlight pass found the line field under the keyboard and the mark sitting high (`2e31722`), and asked for the empty line on the held card (`13348bb`). **iOS build 41** passed his TestFlight check ("looks fantastic") and goes to App Review with `docs/release-notes/1.8.0.md`. **Android versionCode 35** (EAS `fa8b29d8`, from `13348bb`, native inputs unchanged since versionCode 33 apart from the version) goes to closed testing first for a real-finger LEFT-10, then Production at 100%. iOS builds currently need Melroy's interactive Apple sign-in: the stored App Store Connect API key answers 401 (fix it tomorrow, a fresh key in EAS). `version.json` per store only once each is live. Manual cases LEFT-01 to LEFT-11 and TEL-02. No smoke-test POSTs to production `/event`: wait for organic counts.

**THE IMMEDIATE NEXT ACTION (2026-10-04): the telemetry review is DEPLOYED except the drop.** Done on Melroy's word: the schema (`app_event_counts`, WITHOUT ROWID, read back), Worker `b8ef17b4` from main, the fold (every old row accounted for in the new counters, coverage check 0), and the web push (`ccc698e`). **Left: step (4), `DROP TABLE app_events`, once the gate passes** (the old table has stopped growing AND the counters have grown since the fold). The phone half waits for the next store build. *(The original plan follows.)* What it does and the pre-decided readings are in the decision log (2026-10-04, telemetry). Deploy, in this order, on Melroy's OK, and never the reverse: (1) apply `server/d1/schema.sql` (creates `app_event_counts`); (2) `npx wrangler deploy` from `server/` ON MAIN (premium only after main is merged into it), with `git status --short server/` empty, noting the version id; (3) run `server/d1/migrate-app-event-counts.sql` (a re-run is a no-op) and its coverage check, which must return 0; (4) `DROP TABLE app_events` only through the file's drop gate: the old table has stopped growing AND the counters have grown since the fold, which can take a day; (5) push main (the web app and the privacy page together; if that is not 4 October, change "Last updated" on both privacy pages first). The native half (card.opened, offplan.logged and the Settings doors from phones) waits for the next store build, which is Melroy's call. No smoke-test POSTs to production `/event`: verify by version id and tests, then wait for organic rows.

**PATH A IS LIVE (2026-10-03): Android 1.7.0 (versionCode 33) sells Premium through Google Play, published at 100%. iOS 1.7.0 went live on the App Store on 2026-10-04 (the Menu doors and the paywall honesty fixes). `version.json` says 1.7.0 on all three.** The record of how it got there follows. **THE IMMEDIATE NEXT ACTION (2026-10-01): Path A, steps 3 to 11. Steps 1 and 2 are DONE.** Step 1: the Worker is deployed with slices 1 and 2 (`fe14028b`), and main `eb40ff1` is live on the web. Step 2: Melroy connected RevenueCat to Google's real-time notifications (the topic `projects/doubledone-play/topics/Play-Store-Notifications`, a test notification received). That needed two Google Cloud fixes worth remembering: the service account wants **Pub/Sub Admin**, not Editor, and the Workspace's "Domain restricted sharing" org policy (both the legacy and the managed one) has to be overridden at the `doubledone-play` project and LEFT overridden, because the topic must keep letting Google's own notification account publish. **Step 3, slice 3 (the Android paywall), is BUILT on `premium`**: commit pending Melroy's read (see the decision log, 2026-10-01). Next, in order, each on Melroy's word: **(4)** (BUILT 2026-10-03 on Melroy's ask: EAS build `bb22c802`, versionCode 32, 1.7.0. Checked against the live versionCode 31: the merged manifest adds ONLY `com.android.vending.BILLING`, no `AD_ID`, Play Billing and RevenueCat classes are in the dex, MainActivity is `singleTop` where 31 had `singleTask`) he asks for ONE production Android build (`npx --yes eas-cli build -p android --profile production --non-interactive` from `client/`, the `goog_` key already in EAS), uploaded to **Internal testing** only, and Claude compares its merged manifest with versionCode 31's (Billing in, no `AD_ID`, MainActivity `singleTop`); **(5)** M11 in Play Console: subscription `premium`, base plans `monthly` (A$5) and `annual` (A$50), Pause and Resubscribe OFF, no trial; **(6)** M13 in RevenueCat: import the products, attach both to `premium`, the `default` offering's `$rc_monthly` / `$rc_annual`, and the webhook's filter set to all apps and both environments; **(7)** ~~a Worker deploy of slice 3's server half~~ **DONE 2026-10-03: Worker `c7debb2a`, deployed FROM `premium` `eb0460d`** (a second review account, and close-billing's Play hint; verified: `/health` ok, `/account/close-billing` 401 with no token). ~~Until `premium` merges, never deploy the Worker from `main`~~ (resolved 2026-10-03: `premium` was merged into `main`, so `main` now carries the deployed Worker's code).** `SANDBOX_GRANT_UIDS` SET 2026-10-03 (three ids: both review accounts and Melroy's licence-tester account), which made Worker version `b6df62a5` (the same code). Then testers, the second review account, and the `SANDBOX_GRANT_UIDS` Worker secret; **(8)** the P1 Path A cases (PREM-47 to 60, DEL-07, PREM-29), then ONE real A$5 on a third Google account, refunded; **(9)** M16, the Play Console App content answers in `docs/play-store-release.md` section 11 (one batch with the release, never before); **(10)** M17: merge `premium` into `main` (the web deploy), then a 100% rollout (Melroy's call 2026-10-03, over the planned 20%) with Managed publishing on; **(11)** once live, `android: 1.7.0` in `client/public/version.json` by hand. The app's version is already 1.7.0 on `premium`.

**THE IMMEDIATE NEXT ACTION (2026-09-27, late morning): the 1.6.0 store builds are queued on Melroy's explicit ask.** Everything before them is DONE: the Android wording settled by its own adversarial review (`fcce551`), the Worker deployed with `/account/close-billing` (`d35bf43e`, verified live), the reviewer comp set by Melroy (`COMP_EMAILS`), and PR #13 merged as `f720171` and live on the web (which still sells exactly as before, checked live). Now: iOS 1.6.0 to TestFlight for a native pass on his iPhone (keyboard, VoiceOver, the + and its panel), then his App Store submission; the Android 1.6.0 AAB, then HIS Play Console run sheet in `docs/play-store-release.md` section 10 (replace the rejected bundle on every track at 100%, the listings, App access, Data safety, content rating, one batch, no appeal). Once Play approves: bump `version.json` `android` by hand.

**SUPERSEDED, the pre-merge list:** MORNING LIST FOR MELROY (2026-09-27, night): everything below is built, reviewed and pushed on branch `play-reader`; nothing is deployed.** It now carries Path C (`b29a074`), Quiet made free (`00843ca`) and account deletion stopping Stripe billing first (`651fade`, merged as `27ad54b`). In order: (1) approve the Android wording and the Terms draft (an adversarial wording review ran on his ask, 2026-09-27); the reviewer account comp is APPROVED, and Melroy sets it himself with `npx wrangler secret put COMP_EMAILS` (the secret's current value cannot be read back, so it must be re-entered in full with the review address added); (2) ~~OK the Worker deploy~~ **DONE 2026-09-27 on Melroy's OK: Worker version `d35bf43e` (from `60a7758`), with `BILLING_LIMITER` bound. Verified live: POST /account/close-billing answers 401 with no token and with a forged token (it answered 200 `doubledone-ai` before), /health, /entitlement and the doubledone.app CORS preflight unchanged;** (3) only THEN merge `play-reader` to main (the web deploy); (4) store builds on his ask, iOS first, then the Android AAB and the Play Console run sheet. The Worker MUST go before any client carrying the deletion change, or every deletion is refused.

**THE IMMEDIATE NEXT ACTION (2026-09-27): Path C is built on branch `play-reader`, then the store builds.** Today v3 is LIVE on the web (PR #12 merged as `e8180bd`, both phones passed in the browser first). iOS 1.5.1 is live on the App Store; Android 1.5.1 was REJECTED by Play (a fixed A$ price shown to a reviewer abroad), and the live Android 1.5.0 carries the same Stripe link-out. Path C makes the Android build sell nothing (`lib/storefront.android.ts`): no price, no purchase control, no Stripe checkout or portal, no call to action to buy elsewhere; Premium bought on the web or an iPhone works after sign-in, and the card-free month stays. Web and iOS are unchanged by construction (a compile-time split, proven by the Android and iOS bundle source maps). Order from here: (1) Melroy approves the new Android wording and the Terms draft; (2) merge `play-reader` (the only web-visible change is the legal pages' wording); (3) store builds, only on his ask: iOS first (it does not wait on Google), then ONE Android AAB carrying Today v3 and Path C, then the by-hand Play Console run sheet in `docs/play-store-release.md` ("Path C resubmission run sheet"). Path A (Play Billing) is parked in the Backlog with its trigger.

**DONE 2026-09-27, the pre-merge cleanup for `today-v3`:** removed the TEMPORARY `?kbdebug` readout in `client/src/components/CaptureSheet.tsx` (the `diag` state, `setDiagText` in the viewport listener, the `diag &&` Text and the `diag` style), added for the iPhone Safari keyboard hunt in 493c10a. Since then the branch also carries the floating + pill (07b7710), the Repeating room and Routines (d9e81b8, afc81a1), the Android Chrome address-bar fix (0a216d4) and the iPhone keyboard clearance (73dac44, 493c10a). Android web and iPhone Safari both passed on Melroy's phones (2026-09-27, the iPhone after the solid panel and the 56pt clearance in 51e2845). Merging PR #12 is the production web deploy and waits for his word.

**MERGED 2026-09-27 (`e8180bd`), was: Today v3 and the room entry are built, on their own PR, waiting for Melroy's look.** [PR #12](https://github.com/melroyds/doubledone/pull/12) on the `today-v3` branch, previewed at https://today-v3.doubledone.pages.dev (a Pages branch preview, NOT production). It carries the two Claude Design handoffs of that night: Today v3 (the tab heading, Right now up top, the one-line composer, the Menu as "The rest of the house") and the room entry (every room's top, Chart a course, Settings in five cards). Merging is the web deploy, so it waits for Melroy's word; native rides a later build on his ask. Each half had a ten-agent adversarial review and its fixes in the same PR. Not yet proven: Ours with a live pair (needs a signed-in pair) and native keyboard behaviour (needs a device build). *(The 1.5.1 action below is still current.)*

**THE IMMEDIATE NEXT ACTION (2026-09-25, evening): the 1.5.1 train is ROLLING; the stores are Melroy's.** Opened at `31e4218`. iOS build 32 (EAS `f17e0ad5`) finished and was submitted to App Store Connect headlessly (submission `58ef68f1`): Melroy creates the 1.5.1 version in ASC, attaches build 32, pastes the notes from `docs/release-notes/1.5.1.md`, submits for review. Android versionCode 30 (EAS `b705d9e0`): Melroy uploads to the closed track with the six-tag notes, then promotes. `version.json` stays 1.5.0 per store until each is genuinely live, then bump it by hand. **One-time fix on the way:** the App Store Connect API key EAS held had gone dead (Apple 401 on every call), so headless iOS builds and submits were blocked until Melroy generated a new APP_MANAGER key through `eas credentials -p ios`, assigned it to the project and revoked the old one; the CLAUDE.md iOS row should name the new key id once Melroy reads it off ASC. *(The earlier text of this action follows for the record.)* The 1.5.1 native train, on Melroy's word. The device pass is COMPLETE (2026-09-22 to 09-25): 11 of 13 cells passed first time; D2 failed and was fixed (`eba6fce`, its re-test D2b passed); D5 and D6 were re-run after a hard refresh (D5 was a tab still on the pre-merge bundle, D6 was a real bug, fixed in `0a35d65`); and **D11 (share into DoubleDone) FAILED on iPhone, passed on Android**: never a regression, iOS share had never been tested and the extension's default rule was URL-only, fixed in `app.json` on 2026-09-25 (see the Backlog entry and the CLAUDE.md gotcha), and it rides the 1.5.1 iOS build, which is the re-test. Web is live with everything ([PR #11](https://github.com/melroyds/doubledone/pull/11) as `6e06229`, plus the three same-day fixes `eba6fce`, `40cbb32`, `0a35d65`, each read back from the served bundle). `app.json` is still 1.5.0, so `version.json`'s `web` reads 1.5.0 until the train bumps it. The train, each step on Melroy's word: bump `app.json` to 1.5.1; iOS `eas build -p ios --profile production` + `eas submit -p ios --latest`; Android production AAB to the closed track, then promote; paste the notes from [`docs/release-notes/1.5.1.md`](docs/release-notes/1.5.1.md) (Apple What's New + promotional text, and the six-tag Play block, all written and ready); hand-bump `version.json` per store only when each is genuinely live. Every build only on Melroy's explicit ask. **Alongside, the API + MCP audit (2026-09-25, artifact "DoubleDone API Audit"):** **all three Tier 1 PRs SHIPPED the same day, Worker-only, each adversarially reviewed before deploy and live-verified after:** PR A (`2c011b4`, Worker `f038eac4`: the bearer is verified in front of money, AI spend and both public surfaces), PRs B + C (`23502e8`, Worker `4c92fd97`: a repeating task completed by an agent is ticked for one day and never closed, with the day named and choosable via `day`; the consent sentence says what the grant does; a malformed id is a 400 and a throw is a JSON 500 with CORS; the docs stop lying about Inspector discovery, early revoke and the UTC day; OpenAPI 1.2.3). The app's Settings hint (five catalogs) rides the 1.5.1 client build. **Tier 2 is next, after the train**, led by the timezone option (A17) and the pull-on-resume so an agent's write shows in an open app (C06); the full list is on the audit page. Known and documented until A17: the tick's default day is the UTC day, so before about 10am AEST an agent's tick lands on yesterday's date unless it passes `day`. Behind it, 2026-09-20 shipped the Ours clarity fixes from a couple's field report (PR #10 plus two follow-ups, live on web), and the three-week hold telemetry read showed Hold me to it had barely been tried: the growth problem is reach, not design, and the outreach kit (artifact "DoubleDone Outreach Kit") is the answer to that.

**1.5.0 SHIPPED EVERYWHERE (confirmed 2026-09-20 from the public store listings): Apple live 31 Aug, Play live 30 Aug, web + Worker live 30 Aug. version.json bumped to 1.5.0/1.5.0 the day of confirmation.**

*(The shipped train, for the record:)* **(2026-08-30): ship 1.5.0.** "Hold me to it" is device-proven six of
six across two rounds (the knock ladder, quiet hours, both exits, reboot survival, the in-cell
contract line, the pushpin, the page-one steps door). PR #9 is out of draft, CI green,
MERGEABLE. The train, in order, each step on Melroy's word: (1) merge PR #9 and push `main`
(that push IS the web deploy); (2) `npx wrangler deploy` from `server/` (the telemetry allowlist
grew hold.* + card-usage names; without this the Worker drops them); (3) iOS: build 29 is
already in App Store Connect, attach it to a 1.5.0 version, paste What's New, submit for
review; (4) Android: production AAB on explicit ask, closed track first, then promote, Play
notes in the six-tag block; (5) hand-bump `client/public/version.json` per store only when
1.5.0 is genuinely live there (and settle the stale 1.3.1 entries: 1.4.0's bumps were never
done). Release notes for both stores are in the 2026-08-30 chat and can be regenerated from the
decision log.

**v1.0.0 (2026-06-25).** Combine shipped; the Android home-screen widget disabled (thought at the time to be a react-native-android-widget 0.20.3 / new-architecture incompatibility, an UNCONFIRMED diagnosis; **re-enabled 2026-07-25** with a self-diagnosing headless task after a code review found the library has supported new arch since 0.16.0, see decision-log); the daily reminder verified firing on a real device; the test-reminder debug scaffold removed; the version cut from 0.1.0.

**versionCode 11 (2026-07-12).** The production AAB, cut from commit d983bbf and code-frozen under the `android-v11` git tag, device-verified on the matching APK before the cut, web deployed from the same commit. It carries the 2026-07-07 to 07-12 wave: the Quiet interface and custom colour themes (premium), Rhythms grown to a fixed-time meds mode and minutes-granular intervals (the curated 30-minute-to-12-hour ladder), the exact-alarm reliability arc (`SCHEDULE_EXACT_ALARM` declared, the "Allow alarms & reminders" door on Android 12+, the app-open resilience sweep, the one-sentence nudge health line), energy matching inside Focus mode (freemium, 15 free picks a calendar month), share-to-capture on both platforms, cross-device sync for the big flag and for scrapbooks, and the keepsake sharing as a page with its caption baked into the pixels.

**The post-launch feedback wave (2026-07-24 to 07-25), all SHIPPED.** The first real-user feedback batch, built out in two days while the stores review. In order: **edit a task's title** inline on the held card; **missed nudges swept** on app open so they never stack into a guilt-heap (the spine fix); the **rested-screen forward count** plus **planned tasks on the Calendar** (Path C, the "did I even add that?" anxiety); the **S22 label-clip fix** (a fractional flex spacer starving a label's box, retired at the layout level); the **held card rebuilt to design 1a** (curated few + More, from a Claude Design pass Melroy picked); and the **Android home-screen widget finally working** after a month misdiagnosed, plus its shape, wordmark and an always-light variant. Details per feature in the decision-log.

**The second post-launch wave (2026-07-25), all SHIPPED.** Built the same day as the first, after the widget came back to life. The **height-aware widget** (dragging it taller shows more of today, not more empty card), the **"app comes to you" pass part one** (the rested screen offers the daily reminder, then on a later evening the widget, one ask ever and never to someone who already has one), the **Focus-picker scroll fix** (a centred non-scrolling column had been clipping a long Today at both ends, so those tasks could not be selected at all), and **Plan my day learning about the day** (one calm sheet asking energy, work-day-or-off, and indoors-or-out, every answer optional, plus up / down / x editing on the order it proposes). Server: `/sequence` now takes `day` and `setting`, deployed. Cut as **versionCode 18**.

**The v19 wave (2026-07-25 to 07-26), all BUILT, awaiting Melroy's build ask.** The two Claude Design passes Melroy picked, plus the overnight follow-through: **the constant frame** on Today (one fixed action layer, a clock-resolved "Right now" slot, quiet-unavailable tools that explain themselves, the Energy pills replacing the low-day toggle, Plan-my-day reading the pill instead of asking); **capture rebuilt to "Reflex first, one door"** (the open panel is input + Add; every shaping power behind ONE door summarising itself, the Add button carrying its consequence, text surviving collapse, the frame yielding while capture is open); **nudge expiry with the app closed** (the patch-package `setTimeoutAfter` mechanism); the **height-and-font-scale-aware widget line budget**; the **Focus exit made clickable again on web**; the **Calendar's tap-a-future-day add**; the **onboarding congruence pass** (the intro now offers the reminder and mentions the widget, and repeating tasks say plainly they are not notifications); and the **empty-day panel fix** (gauge header + "A clear day."). Web ships on push; the Android AAB is deliberately **not queued** (EAS quota rule; v19 burns only on Melroy's explicit ask, and it now includes the capture redesign per his 2026-07-26 overnight instruction).

**The active work: post-release monitoring.** Watch the field: the control centre's alerts and daily pulse, real-device reports on nudge delivery now that exact alarms are in, and the first cross-device scrapbook syncs. The release paperwork trail lives in **[`docs/play-store-release.md`](docs/play-store-release.md)**.

**iOS IAP: DONE and submitted.** Apple IAP ships from iOS v1, parity-priced, absorbing Apple's 15% (see `decision-log.md`, 2026-07-15 for the decision and 2026-07-18 for the build; this REVERSED the old 3.1.3(b) hide-everything plan). The `react-native-purchases` seam (iOS-only via the inverted `purchases.ios.ts` split; Android autolink excluded so no Play Billing in the AAB), the `/rc-webhook` into the shared D1 `entitlements` row (a `source` column added, migration applied live), the paywall with StoreKit prices + Apple disclosures + Restore + the double-charge guard, all four catalogs, and the source-aware legal text are all live and **device-proven**: a real sandbox purchase, a cancellation, and the expiry webhook landing correctly (premium off 72 seconds after expiry) were each verified end to end. `premium` is merged; the Worker is deployed. Melroy's remaining dashboard steps, if any, are tracked in [`docs/ios-iap-progress.md`](docs/ios-iap-progress.md).

**Pre-launch, already done:** Stripe Premium **live** (real charges, the 30-day trial, the annual plan), the launch control centre, account deletion (live-tested), web push (live), the AI-endpoint lockdown (CORS + origin gate + rate limit), and the privacy policy + Terms (in-app and crawlable).

**Pre-launch, remaining (config and ops, not code):** let the crowd-pace estimate graduate to real cross-user data once there is volume. (The dedicated transactional sender was already done 2026-06-23: Resend SMTP with DKIM + DMARC and a branded OTP template; this line previously listed it stale.)

**Premium.** Tier 1 (the feature flag, pin-a-task, the server-side requirePremium guard, OCR photo capture, and the owner comp allowlist) is **merged to main and live (2026-06-26)**. The native OCR viewfinder is device-tested (Melroy confirmed the on-device round-trip, 2026-07-12). **Tier 2 is LIVE (2026-06-26):** Richer Lookback insights, Chart a course, and Plan my order / sequencing, each gate-green, verified in preview, and shipped (the Worker deployed with the `/lookback-summary`, `/chart`, `/sequence` routes, and `premium` merged to main), with the Premium page reframed to sell the whole suite. **Unlimited AI is deliberately HELD** for a product decision (building it would bake an irreversible D1 schema around an unanswered question, for no user-visible value, see the decision-log). The full stack-ranked roadmap, the triggers, and the free-versus-premium wall are in [`docs/premium.md`](docs/premium.md).

---

## The German version (mapped 2026-08-08, SHIPPED in 1.2.0, August 2026)

*The fifth locale, and the first ADDED rather than born in the i18n sweep. The machinery makes
this mostly a translation project: locale detection is system-driven through one resolver, the
catalog type forces key-completeness at compile time, German pluralises the easy way (exactly-one,
already the Hermes fallback's behaviour), Intl.DateTimeFormat 'de' is on the proven-safe pair,
and the AI features answer in German the moment the resolver says 'de'.*

- **Phase 0, the glossary (one agent + Melroy's eye).** German transcreations of the soul terms
  BEFORE any bulk translation, so 955 strings inherit consistent bones: Break it down / Make it
  tiny / Lighten today / Chart a course / Plan my day / the Lookback / keepsake / "a lot" / Pin.
  Register decision made now: warm informal **du**, never Sie (this brand holds your hand, it
  does not address you in a bank letter). "DoubleDone" and "Settle" never translate.
- **Phase 1, plumbing (small commit).** `Locale` union + `resolveLocale` + `aiLanguageFor`
  gain 'de'; the plural fallback's type widens; `de.ts` stubs as `: Catalog` so the compiler
  lists every missing key until Phase 2 fills them.
- **Phase 2, the panel.** The same 19-agent structure that fixed Italian, run in TRANSLATE mode:
  nine native-German translator agents (chunked, briefed with the glossary + register), nine
  independent judges, one terminology editor. German runs LONG; the brief carries the
  trim-elegantly-never-truncate rule and the UI length classes.
- **Phase 3, land + verify.** Apply, gates, German locale screenshots via the shots harness,
  ship to web (catalog header marked DRAFT pending native review, as every locale was born).
- **Phase 4, the native gate.** Unlike Italian there is no in-house native reviewer: recruit one
  (a German-speaking early adopter with a comp code is the obvious trade) and hand them the
  EN/DE review spreadsheet the pipeline already produces. Their verdict gates removing DRAFT.
- **Phase 5, the storefronts (Melroy's dashboards).** Play + App Store German metadata,
  localized screenshots, and What's New translations; both stores already serve worldwide, so
  this is discoverability polish, not availability.

## "Hold me to it" (SHIPPED in 1.5.0, 30 August 2026)

Born from user feedback (2026-08-22): some ADHD / AuDHD users said the calm energy reads as
IGNORABLE at the exact moment they need the opposite, and asked for forceful, persistent reminders.
Their word was "contract", and that word is the design: consensual firmness, agreed in a calm
moment, executed in the weak one. This stays inside the never-shame spine because shame is
judgment and force is delivery: the rule governs how the app treats the PAST; a held task is about
the FUTURE, at an intensity the user chose per task.

Three invariants that cannot break: **one contract at a time** (scarcity keeps the force
meaningful; fatigue ends with notifications off entirely), **escalation of delivery, never of
judgment** (the fifth reminder uses the same calm words as the first; no counters), and **the exit
is one tap and never questioned** (tick it or "Let it go", no confirm, no comment). The OCD caveat
is recorded in `lib/hold.ts` where the cadence lives; the autistic need for predictability is why
the ladder is fixed and readable, never randomised.

- **Wave 1 (engine): DONE** (ebe6d62). Pure `lib/hold.ts` (ladder 30m / 90m / 3h / 6h, quiet-hours
  21:30-08:30 with morning-collapse, daily 09:30 follow-up, one-at-a-time), storage, 14 tests.
- **Wave 2 (glue + UI): DONE** (b6d98e2). Own Android channel (`hold-v1`), pre-scheduled knocks with
  cancel-by-prefix, resilience-sweep healing, the held-card chip (one control, two states), the swap
  dialog, row flag + a11y suffix, catalogs ×5, E2E HLD-01..05.
- **Wave 3 (instrumentation): DONE** (b6d98e2). hold started / completed / released with a capped
  step, folded server-side into `.first`/`.ladder`/`.days`; privacy policy updated in the same
  commit; surfaces automatically in the Analytics Centre's per-event table.
- **DEVICE PASS: 9 of 10, 2026-08-23** (Melroy's iPhone, TestFlight). Quiet-night collapse, the
  08:30 + 09:30 morning knocks, the full four-knock daytime ladder (10:20 hold, all word-identical,
  app closed), both exits including release-with-a-knock-pending, REBOOT survival, and the
  permission-denied honesty case: all passed. The one fail was T1, cosmetic (an invisible row mark:
  a glyph the iOS font did not draw, in a branch ordinary rows never render; plus the fold sub-line
  overflowing). Both root-caused and fixed on the branch the same night.
- **REMAINING before 1.5.0: the round-two pass** on a fresh TestFlight build carrying everything
  (the T1 fixes, the dot, the Focus fallback, the fold at four, the strip and its ending): re-run
  T1 plus spot-check the new surfaces (HLD-06/07). PR #9 leaves draft when that passes.
- **Parked, Tier 3, trigger = real usage proving the soft version insufficient:** alarm-class
  delivery (Android full-screen intent, iOS time-sensitive). Doubles the size; permissions and
  review risk.
- **Never (Tier 4):** streaks, money stakes, social accountability. Off-spine.

## Backlog (deferred, with triggers)

- **A line on Today for signed-out Safari users (parked 2026-12-27).** Safari can clear a signed-out list after 7 days
  without use. Settings, the last Welcome screen, the landing page and the support page say so now, but somebody who
  is already past the welcome and never opens Settings meets none of them. Build it on the pattern of
  `client/src/lib/storage-probe.ts` and `today.storageBlocked`, with `inSafariTab()` from
  `client/src/lib/safari-storage.ts`. **Trigger:** the core-screen freeze ends on 3 January 2027.
- **Ask the browser to keep the list, `navigator.storage.persist()` (parked 2026-12-27).** WebKit grants it by its own
  heuristics, such as a Home Screen web app, and nothing shows that an ordinary Safari tab gets it
  (https://webkit.org/blog/14403/updates-to-storage-policy/). **Trigger:** evidence that Safari grants it in a
  normal tab.
- **A closed 'AI agent access (MCP)' row gives VoiceOver no cue (found 2026-12-13 checking SET-13).** The Settings row
  carries aria-expanded, and React Native 0.85 on iOS adds 'expanded' only when it is true and says nothing when it is
  false, so VoiceOver reads the same label open or closed (client/src/app/settings.tsx, the LinkRow). The Finished and
  Later lines avoid this by putting Show them or Hide them in their labels. **Trigger:** the next accessibility pass,
  or any change to that row: give its label an open and a closed form, as those lines do.
- **Code comments, and one catalogue key, describe behaviour that has changed (found 2026-12-13 by the suite
  review).** In client/src/app/today.tsx, around line 158, a comment says Today never writes the shared list's cache,
  while the same settle writes it a few lines later (and shareToOurs and toggleShared write it too). today.tsx around
  723 and 989, and client/src/lib/sync-merge.ts around 19, call a task's reminder time a bell, which the row stopped
  drawing in June (7bf4fd0). client/src/app/ours-list.tsx around 1015 says the held Finished line is announced as
  unavailable, which is the word NVDA uses on the web: VoiceOver says dimmed and TalkBack disabled.
  client/src/components/TaskRow.tsx around 623 and 1605, and today.tsx around 1641, still say 'Select more'.
  TaskRow.tsx around 731 and 1558 describe a preview line on More that is no longer drawn, and around 1446 say the
  Standard card keeps the accent tint, where it is a plain card with a hairline border. The catalogue key
  today.noStepsYet has no consumer in any language. Comments and an unused string only, no behaviour. **Trigger:** the
  next commit that touches any of those files.
- **More manual cases have drifted from the app (found 2026-12-13, left for a dedicated pass).** The 2026-12-13 sweep
  fixed every case on the 1.10.9 phone-check path, plus each held-card label, More step, sync order and Wi-Fi-off step
  it met. The checkers also reported these, each with code evidence: AUTH-05 (Settings has no Sign out, the link is at
  the foot of Today, and signing out keeps the list), AUTH-11 (signed out, Settings has no way to Sign in,
  except in Safari on the web, which has 'Sign in to keep your list' under Access & data since 2026-12-27), PIN-05
  (Pin is never on the card's first level, so its absence check passes without opening More), TOD-18 (its list of
  underlined text actions is stale: 'Done adding' is gone, the low-day toggle is now the Energy pills, and 'Select
  all' is a bordered pill in Standard), OUR-84 (it lists 'Break it down, Make tiny, Steps, Nudge' as the card's
  actions), SB-05 and SB-06 (the keepsake limits are a month or a week, not a day, and a signed-in keepsake now
  syncs), SB-09's remake leg, taken out on 2026-12-13 because the Calendar offers Make only for a week with no
  keepsake or a broken picture (redesign it, for example as a two-device race), SB-11, MCP-11 and MCP-14 (they name no
  cold open or sync), MCP-22 (its tiny-step leg says only 'on the next open'), and SEQ-06 (the full-day threshold is
  weighted and scaled by Energy). One is app copy rather than a case: the Repeating note says to choose Remind me
  without naming More, and REP-04 quotes it, so changing the copy means changing REP-04 in the same commit.
  **Trigger:** before the next founder testing pass for a store release, or the next change to any of those features.
- **Two new age-rating answers for Apple (seen 2026-12-07 in App Store Connect).** The version page carries one notice:
  update the Age Ratings answers for Location Sharing and Dating. The questions are locked while a version is live, and
  they aren't required until 15 Jan 2027 unless a new app is submitted or another answer in that section changes. Both
  answers are **No**: the app never reads a location, and it has nothing to do with dating. **Trigger:** the next iOS
  version, as soon as it sits in Prepare for Submission (App Information, Age Ratings). The two China mainland notices
  that sat beside this one are settled: the app is off sale there and both forms are answered (decision log,
  2026-12-27). The app came off sale in nine more places the same day, so leave Pricing and Availability as it is.
- **A country check on the AI features (parked 2026-12-27).** The same day Melroy chose to take both apps off sale in the
  places it was for (decision log), so a Worker deploy no longer brings it along. How to build it is in the private notes.
  **Trigger:** Melroy's go-ahead.
- **Expo SDK 57, for the Hermes memory fix (found 2026-12-07 in the 1.10.9 build logs).** `expo doctor` fails "Check
  for Expo SDK versions affected by Hermes V1 regressions" on every SDK 56 build, the live 1.10.7 ones included: expo
  56.0.12 ships Hermes V1 250829098.0.10, and the doctor names 250829098.0.16 as the first fixed version. Expo's SDK 57
  changelog says the regression "could drastically increase memory usage in apps importing `react-native-worklets` or
  `react-native-reanimated`", and calls `expo@57.0.9` or later "crucial for affected apps". The fix was never
  backported to SDK 56 ([expo/expo#46519](https://github.com/expo/expo/issues/46519), closed 2026-10-26), and the old
  `useHermesV1: false` flag does nothing. We are affected on paper: both packages are direct dependencies of `client/`
  (reanimated 4.3.1, worklets 0.8.3) and peers of expo-router, `@expo/ui` and expo-modules-core, though nothing in
  `client/src` imports them. The issue's own measure is a baseline that roughly doubles in a minimal app, and nothing
  ties it to a crash or a report of ours. The same upgrade clears the doctor's other failure (the SDK 56 packages
  behind their patches), frees `expo-store-review` from its exact 56.0.3 pin (CLAUDE.md gotcha), and is the SDK
  upgrade the R8 entry below waits on for the console's AGP 9.0 note. It is a native upgrade: carry the expo-notifications patch and its `buildFromSource`
  across, re-check every gotcha that names a version, and give it its own build and a device pass of widget, share,
  purchases, reminders and Ours. **Trigger:** the first report that looks like memory (the app starting over when
  brought back, a crash with nothing to show for it, a rise in Play's Android vitals), or the first quiet week after
  1.10.9 is live in both stores, whichever comes first. Expo calls the fix crucial and SDK 56 will never get it, so
  this should not wait for a report.
  **From the 2026-12-27 repo audit:** the same upgrade clears the package warnings GitHub still lists. They sit in Expo's
  own build tools, and `npm audit fix` is not the way to them: it pulls Expo past the version the app is built on.
- **The glance stayed away on one phone until its notifications were switched off and on (found 2026-11-26).** One
  Android phone never showed Today in your notifications, though Settings read "Comes at 12:00." the
  same morning, which means notifications allowed, the category on and something open on Today. Switching DoubleDone's
  notifications off and on again in Android's settings fixed it. The cause is unknown, because the status line read
  the permission as granted throughout. Two things learned on the way: the "Allow alarms & reminders" link shows
  whether or not access is allowed (the app cannot read that grant from Android 12 on), so it is no evidence either
  way, and the arrival time is the phone's own clock, so somebody abroad sees it at their local hour. **Trigger:** a
  second report of the glance missing while its status line reads as working. Then read that phone's whole channel
  state (importance, lock screen, the phone's own blocks) and give the status line a door into Android's notification
  settings, as Routines has.
- **What the glance fix left open (found 2026-11-12, by its build and its review).** (1) The accepted cost: a swipe the
  app has not seen comes back once (AND-24), before the day's first open, or with the app open when it arrives, since
  no refresh runs for an arrival. A listener for the glance arriving (`addNotificationReceivedListener`, refresh on
  GLANCE_ID) would narrow it to arrivals with the app closed, and must not refresh after the app's own posts, or a post
  whose key cannot be read loops. A native signal for a real swipe (a delete intent on the glance) would end it.
  (Turned off and on again the same day was here too, and the review closed it: SET-29.) (2) Bare counts, at most once
  a day each: `glance.seen`, `glance.putaway`, `glance.arrival.lost` (gone and never seen) and `glance.refresh.failed`
  (the glance's one line swallows every error today, so a native read that rejects would stop every refresh unseen).
  They need both allowlists (`client/src/lib/telemetry.ts`, `server/src/events.ts`), a line in both privacy copies
  (drafted in the diagnosis: "and once a day whether it showed, was put away or did not arrive (Android only, never
  what it said)") and a Worker deploy. (3) The status line is read again when the shade is let go over Settings and once more after a
  "Showing now." with nothing in the shade, and the seam retries a failed post once, but a post that keeps failing
  still reads "Showing now.", because no line in the spec names it. (4) "Turned off…" offers no door to Android's
  notification settings, and the "Alarms & reminders" door stays once allowed, because JS cannot read the grant (its
  line is worded to be true either way). (5) Closed before the merge (2026-11-12): with nothing for
  tomorrow the line is "Put away for today." alone (`glance.statusPutAwayOnly`, five languages, tested), so it never
  names an hour at which nothing comes. **Trigger:** for (1), a report of a
  swiped glance coming back. For (2), a second report of a glance that did not come, or the glance on Play production
  with people choosing it (`glance.on`). For (3) and (4), a report of the line or the door confusing someone, or
  an expo-notifications upgrade that exposes the exact-alarm grant.
- **A Terms of Service link on Google Play (parked 2026-11-15, Melroy: not now).** Play's app-level trader page asks
  for an optional Terms URL and shows it to every Android user. The public `/terms` names the website's A$ prices and
  Stripe, which Play's payment and subscription rules keep out of the store listing (1.5.1's rejection), so the field
  was left blank. The fix is an Android-safe terms page carrying only the Google Play billing and refund sections.
  **Trigger:** Melroy wants the link, or Play asks for it.
- **A lapsed subscriber who buys again signed out pays and still meets the paywall (found 2026-11-15, founder
  testing).** Under keep-with-original, an Apple ID's subscription belongs for good to the account that first bought
  it. Someone who subscribed signed in, let it lapse, reinstalled and bought again without signing in is charged, the
  purchase lands on their old account as a renewal, and the signed-out install shows the paywall. Restore cannot move
  it either. Signing in to that account brings Premium back. The same on 1.10.1, so not a regression of 1.10.7.
  **Trigger:** a report of paying and still seeing the paywall, or the paywall's next copy pass (a line such as
  "Subscribed before? Sign in to bring it back").
- **Two things Premium without an account left open (found 2026-11-03, by its build and its review).** (1) The
  iPhone's signed-in Restore reconciles without checking that RevenueCat's customer is the account, because
  `restore()` never calls `logIn`. After a sign-in whose `logIn` failed, on an account with no RevenueCat customer
  yet, the reconcile's lookup can make the bare uuid customer that 18416d5 otherwise stops the app making. The store
  check still refuses production Premium to an id merged into it. The fix is small: run `identifyPurchaser` before
  that reconcile in `premium.tsx`, as the mend does, plus a source-held rule beside the other two. (2) RevenueCat's
  Restore Behavior is keep-with-original, which RevenueCat describes for apps that require an account before
  purchase, and iOS does not: review the setting in the dashboard. **Trigger:** the next change to `premium.tsx` or
  `purchases.ios.ts` for (1), and at the latest the iOS build after the 16 to 22 Nov one. For (2), a TRANSFER alert,
  a support case about a purchase on a second Apple ID, or the next iOS submission.
- **Three small follow-ups from closing the sweep (found 2026-11-02).** (1) The weekday chips' spoken names ("Repeat
  on Mo" for a chip that shows "Mo") fail the same voice rule #34 fixed, in all five languages; the fix needs a long
  weekday placeholder and code in BrainDump and CadenceSheet, and the German wording is already read ("{day}, jeden
  {weekday} wiederholen"). (2) The paywall's Terms link could say the terms are in English, as its privacy link now
  does (German: "Nutzungsbedingungen und Erstattungsrichtlinie, auf Englisch"). (3) A browser with site data blocked
  logs seven uncaught SecurityErrors from the storage layer; they predate #31, break nothing, and Today now says what is
  happening. **Trigger:** the next copy pass for (1) and (2); a user report or an error count for (3).
- **Two more light-mode pairs for the 3 Jan colour pass (found 2026-11-02 by the look's harness).** Honey's done tick
  ring on Quiet's light sky measures 2.8:1 (the tick inside it still carries the state), and the small ✦ on Today's
  Plan my day measures 2.3:1 (decorative, on a frozen screen). Neither was in #35 or #36. **Trigger:** the 3 Jan colour
  pass, with the 14 parked dark-mode pairs and one look.
- **"Set today aside", GATED (stress-tested 2026-11-01, Melroy: "Gate").** A calm door beside Close the day for a
  sick or flat morning: closing at 9am today runs the evening wrap ("Anything else you did?", "Goodnight"), which reads
  as an audit. Six reviewers rejected the first shape (a "Rest day" mode that went quiet, plus an "Away" mode): a
  repeat exists only on its due day, so "everything can wait" hides a monthly bill or a shared pickup; phone reminders
  are daily triggers re-armed on every open, so quiet breaks on one peek, and cancelling them kills the nudge that
  brings a drifting person back (and Rhythm medication reminders); and no DoubleDone user has asked. **The reshaped
  version, if the gate opens:** one door ("Set today aside", name to confirm) with a card that says the list is safe
  exactly as it is and the reminder still comes; anything dated today is named so nothing hides; notifications do not
  change at all; peeking does not end it; every ask stands down for the day (offers, the rating card, What's New);
  never counted, free forever, invisible to an Ours partner. About 5 to 7 dev days plus Melroy's design and two store
  builds. **Trigger:** `day.closed.morning` on 3+ distinct days in the 21 days after the first store build that
  carries it (the web counts from the Worker deploy, an early look only), or 3 independent asks. If neither, close it as answered. **Away** (a holiday mode) is Tier 3 and needs three real asks
  of its own, read beside `reentry.shown`. **Never:** a weekly rest pattern, a fourth Energy pill, a reason picker, or
  any count of rest days.
- ~~**The web reminder keeps the time zone offset it was given at subscribe (found 2026-11-01).**~~ **BUILT 2026-11-01** with the app-copy batch: `refreshReminderOffset` on Today's focus re-sends only when `reminderOffsetStale` (lib/reminders-types.ts), and every older subscription is refreshed once; both privacy copies say so. `reminders.web.ts`
  sends `getTimezoneOffset()` only when the reminder is turned on or its hour changes, so after a daylight-saving
  change or a move it arrives an hour (or more) off; Melbourne moved on 5 Oct 2026, so anyone who turned it on before
  then is an hour out today. Known since Phase 2 (decision-log), never parked with a trigger. **The fix, small:** keep
  the last-sent offset on the device and re-send the subscription only when the current offset differs (on Today's
  focus, with permission already granted and a live subscription), so the server learns nothing per open. **Trigger:**
  the next web-side change touching reminders, or one report of a reminder at the wrong hour.

- ~~**TIER 1, before P12 (Thu 19 Nov): the web's "Go Premium to keep it" bills at once, mid free month (found
  2026-11-01 by the build-next review, confirmed in code).**~~ **BUILT 2026-11-01, needs a Worker deploy:** checkout
  reads the free month's end (`readActiveTrialEnd`, which throws, so a failed read refuses with 503 instead of
  charging at once) and passes it as `subscription_data[trial_end]`, floored at Stripe's 48 hours plus one
  (`STRIPE_MIN_TRIAL_LEAD_SEC`). PREM-62 is the live check. *(The original entry follows.)* During a card-free month the web paywall shows
  `premiumPrimaryAction` 'convert' ("Go Premium to keep it"; its spoken label says "after your free month"), but
  `checkoutSessionForm` (server/src/stripe.ts) passes no `subscription_data[trial_end]`, so Stripe charges the day
  they tap, and the rest of the free month is lost. That breaks the positioning's third claim ("paying never springs
  a trap") and the label's own words. P12 invites people to start one. Fix:
  pass the trial's end as `trial_end` (check Stripe's minimum lead time, about 48 hours, and choose what the last
  two days do), with a test on the form, then a Worker deploy. Trigger: now, so it ships before 19 Nov.
- ~~**The moat may have gone quiet (found 2026-11-01).**~~ **CHECKED 2026-11-01, the pipe works:** on doubledone.app, a fresh browser broke "Clear out the garage" down (clarify and plan both logged, the plan with its correlation id), accepted the steps and ticked one from Later, and its outcome row landed within seconds. So the code was not the reason for the quiet. The test's calls and its row are founder rows. *(The original note follows.)* No outcome row had arrived for a while, though
  Break it down was still making plans with correlation ids. The code path reads as intact
  (bdAccept stamps `decompositionId`, finishTasks reports it, `/outcome` logs it), so either no AI step has been
  ticked since, or something between them broke. Check: on doubledone.app, break a task down, accept the steps,
  tick one, then look for the new row in `outcomes`. Count the row as a founder row. Trigger: this week, before
  anything quotes the moat.
- ~~**App copy the screenshot QA turned up (parked 2026-10-25).**~~ **BUILT 2026-11-01** (decision-log, same date): 99 catalogue and seed-row edits, each drafted by a native writer and checked by an adversarial native reviewer per language, plus the code halves (a one-day repeat spelled out in the row and the add panel, a shared row due today saying Today, the weight hint free to wrap) and the French typographic apostrophe across the catalogue, guarded by a test. What the reviewers found beyond this list is the next entry. *(The original entry follows.)* Ten native reviewers read every store slide in five
  languages; these are UI strings, not slide faults, so each needs its own native read before it ships. Grouped,
  most-seen first:
  1. **The AI-disclosure line** (`capture.aiNoteBoth`, `aiNote`): English reads as a garden path ("...and Scan
     send what you type"), Spanish mixes two imperatives and an infinitive with no quotes, and Italian "Ordina tu per
     me" first reads as "you order for me". English names "Break it down" where the held card's button says "Break
     down", and French quotes « Décompose-la » where it says « Décomposer ». German was fixed on 2026-10-25 and is
     the model: quote the names exactly as the buttons show them. Suggested English: "When you use Sort for me,
     Break down or Scan, what you type or photograph goes to Anthropic's Claude."
  2. **The Ours subtitle** (`sharedLine`, with `m4Body`, `lead`, `sharedLead2`, `line3`): English says "day" twice
     and strands "day." on its own line; German "in euren beiden Heute" and French "vos deux Aujourd'hui" use the
     screen name as a plural; Spanish "Lo que tiene día" wants "fecha". One rewrite across the five.
  3. **A one-day repeat in short form** ("Every Sun", "Cada dom", "Ogni dom"): join the parked German "Jeden So" and
     French "Tous les dim.", and spell the weekday out when a repeat has one day.
  4. **The "a lot" row** (`markAsALot`, `weightHint`): German "Gewicht", French "poids" and Spanish "Es mucho" /
     "peso" join the parked English and Italian.
  5. **Settle:** German exit "Gehen" (read as "walk"; "Zurück"); the guide's state reads as a lamp switched on in
     three languages, French "allumé", Spanish "encendida", Italian "accesa" ("activé", "activada", "attiva");
     German breath "ein, ganz sanft…" (read as the article first).
  6. **The When sheet:** German "Setzen" and Spanish "Poner" for Set ("Festlegen", "Fijar"); Spanish "Diaria"
     against the masculine "ritmo"; Italian "Ogni pochi giorni" ("Ogni qualche giorno") and "Mensile" beside "Ogni
     giorno"; French "À tout moment" (reads as imminent) and "Hebdo"; German and Italian "you both see it" word order.
  7. **The welcome, in four languages:** French serial comma; Italian calques ("abbia mai sentito che la lista era
     troppa", "solo perché") and a comma before "e conserva"; Spanish "su lista era demasiado"; German "Es zeigt
     dir" (the app is "die App"), "Eine ruhigere Art von To-do" (a "To-do" is one task) and the "jemals ...
     beschämen" calques.
  8. **Smaller:** French "Te concentrer sur une seule chose" (Right now), Italian "Falla minuscola" (also "make it
     lowercase", in the store listings too), English "You'll both see it that day" under a named day ("tomorrow"),
     an Ours row due today or tomorrow showing a short date where the sheet says "Today" / "Tomorrow", English
     "Turn on daily reminder" (drops "the", which the catalogue elsewhere keeps), the French Calendar subtitle "Pour
     quand ta tête…" (reads as a question; "Pour les jours où…"), and the French catalogue's straight apostrophe
     beside the captions' typographic one.
  9. **Seed rows shared with the landing** (`scripts/landing-shots.mjs` and `play-assets.mjs`): Spanish "la de
     riñón" ("la renal") and "canalón" (Spain only), German "Katzenfutter, das für die Nieren" (the "das" waits for a
     verb), French "Trier le recyclage" and "Demander pour la gouttière".
     Change both scripts, then regenerate the landing pictures and the store sets.
  Trigger: the next catalogue copy pass, or before the next release's native read, whichever comes first. The
  suggested wordings are the reviewers', not yet checked against each catalogue's other uses.
- **What the 2026-11-01 native copy pass found beyond its brief (parked 2026-11-01).** Ten native agents (a writer and
  an adversarial reviewer per language) fixed the screenshot-QA list and flagged these, none of which was in it.
  Most urgent first:
  1. ~~**A disclosure gap, not just copy.**~~ **FIXED 2026-11-02 (97b41f5, Melroy's Path B):** the offer names its
     AI on its face, "Tidy this into tasks with AI" in all five languages, from one key, and the seat stays one
     line. *(The original item follows.)* The add panel's hint seat shows the Tidy offer INSTEAD of the AI note
     (BrainDump.tsx), and no note names "Tidy this into tasks", which is an AI call too (`showTidy` needs the
     shapers). So while Tidy is offered, the panel does not say where your words go. Fix the seat so the note is
     never displaced, or name Tidy in it, under the panel's own rule (BrainDump.tsx 491-495, OUR-77).
  2. ~~**The store listings now disagree with the app**~~ **FIXED IN THE FILES 2026-11-02 (a0788ca, #27):** both
     stores, all four languages, the Italian descriptions trimmed to 3969 and 3968, both retired phrases banned in
     the gate. Play is LIVE (2026-11-03, all five listings match the file exactly). The App Store goes in with the next iOS version, from the paste pack. *(The
     original item follows.)* in German, French, Spanish and Italian (the Ours line, "su lista
     era demasiado", "Falla minuscola" and four more Italian phrases). Both Italian descriptions sit at 3991 and 3992
     of 4000 characters, so pasting the new wording overflows: the listing pass needs a trim. Then add `/era
     demasiado/` to the Spanish `BANNED_BY_LANG` in `scripts/check-listings.mjs` (not before, or the gate fails).
  3. ~~**The add panel's Add label is capped at two lines**~~ **FIXED 2026-11-02 (bed4f4b, then 277681b after the
     review):** up to seven lines, which holds every label at the app's three text sizes on a screen 320 pt or
     wider, in a box with round corners from three lines, and the panel's floor follows its rows as measured.
     CAP-21 is the look. **What is left, parked:** with the phone's own font size turned up, a long weekly label
     can still reach the seventh line and end in "…" (French on five or more days at 320 pt is the likeliest). The
     fix would be shorter wording, a run of days as a range (Monday to Friday as one item) in all five languages,
     natively read, on a frozen screen. Trigger: a report from somebody with a large phone font, the next copy
     batch that touches `capture.weeklyOn`, or the next change to the Add label. *(The original item follows.)*
     (BrainDump.tsx, `numberOfLines={2}` in 55% width), and German "Hinzufügen · Wöchentlich am Mo, Mi" needs three
     at every phone width, so it is cut off today. Three lines, or a button that grows, needs a device look in
     German.
  4. **The select bar's "a lot" pair is singular** in Italian, French and Spanish ("Segna come grossa") when several
     tasks are selected: plural keys chosen when `selected.length > 1`.
  5. ~~**The same garden path, unflagged:**~~ **FIXED 2026-11-02:** the German lines in 9b4caba, the rest in the
     2 Nov copy batch (#40). *(The original item follows.)* `welcome.capturePrivacyAi` (English, Spanish), Italian `settings.aiStatusOn`,
     `landing.s1Body` and `landing.faqAiA` (bare action names, "Dopo, ordina tu per me" reads as "you order for
     me"), German `landing.sub`, `landing.faqWhoA`, `landing.promiseBody` and `welcome.heroSub`, `footerWho`,
     `promiseBody` (the old calques the welcome just lost).
  6. **French:** `ours.whenRhythm` "ses jours-là", the "pour quand" of `landing.keepBody` and `welcome.kicker`, and
     `welcome.revealCombineHint` naming buttons that read "Sélectionner plusieurs" and "Regrouper". The held card's
     « Décomposer » could become « Décompose-la » to match the capture panel (Melroy's call).
  7. **Italian:** `ordinalDay` gives "il 8", "il 11" (l'8, l'11); `capture.repeatOnDayA11y` "Ripeti ogni 15" is heard
     as every 15 days; `ours.whenAnytimeOffA11y` names a chip that reads "Quando capita".
  8. **For Melroy's native read:** Spanish "Definir · {what}" (the When sheet's Set; "Fijar" is already Pin), and
     label-in-name for "Mark as a lot" / "Marcar que es mucho", whose spoken names do not contain the visible label.
  Trigger: the next catalogue copy pass or listing update, whichever comes first; item 1 sooner, with the next
  capture-panel change.
- **Auto-scroll while dragging a task by its grip (parked 2026-10-25).** The grip carries a row only within what is
  on screen; a row dragged to the list's edge does not scroll the list along. Parked because Today is sized to be
  doable and the card's Move up / Move down still moves a task any distance. Trigger: a report of a list too long to
  drag across, or `task.dragged` counts showing people drag often enough that the edge matters.
- ~~**One campaign label per channel, passed through the website (parked 2026-10-25, item 10 of the outside growth review).**~~ **BUILT 2026-11-01** (`?ref=instagram`, `?ref=facebook`; decision log, same day). *(The original entry follows.)* Today the
  website's badges carry one label, `website` (`client/src/lib/store-links.ts`), and which post sent a visitor is
  Cloudflare Web Analytics' referrer question. The precise version: a link like `doubledone.app/?ref=instagram`
  whose label the landing passes on into the badges' `ct` and `utm_campaign`, from a fixed list of labels (never
  free text, never stored). Parked because Apple shows nothing for a campaign under five first-time downloads.
  Trigger: any one channel sending about 50 visits a week in Cloudflare Web Analytics, or Melroy starting to post
  on a schedule (item 9 of the same review).
### QUEUED by Melroy, 2026-10-03 (after Path A goes live)

- ~~**1. A telemetry review of the untouched features, then one build that fixes it all (web and mobile).**~~ **BUILT 2026-10-04 on main (`ccc698e`), not deployed;** the deploy order is the IMMEDIATE NEXT ACTION at the top, and the readings are in the decision log. *(The original entry follows.)* Found 2026-10-03: "+ I also did that" calls `track('offplan.logged')`, but that name was never added to the beacon allowlist (`BEACON_EVENTS` in `client/src/lib/telemetry.ts` and `APP_EVENTS` in `server/src/events.ts`), so it only ever reached the device's console, and Melroy was about to remove a feature with no data either way. **The job:** list every `track()` call in the client against both allowlists and the privacy policy's "Feature-usage counts" section; decide per feature whether it earns a count (a count answers a real keep, change or remove question); add the chosen names to BOTH allowlists and name them in the policy (in-app `privacy.tsx` and `public/privacy.html`) in the same commit; one Worker deploy (on Melroy's OK), then the client in the next build. **Pre-decided for "I also did that":** once it is counted, 3 weeks of data, and fewer than 5 uses across everyone means it goes. **Trigger:** Path A live on Play.
- **2. A Premium notes sub-system: date-stamped, annotated notes, like a project tracker.** **DONE 2026-10-04: reviewed as booked, reshaped into ONE free line per task ("Where you left off"), built, and live on the web (`17cc806`, decision log same day); its Tier 2 is the entry below.** *(The original entry follows.)* Melroy's idea, 2026-10-03. **First step is an adversarial review of the IDEA, not a build**, booked for **Sunday 4 October 2026**. The review must take on, at least: the spine (today is finite; does a running log of notes add a second list to manage?), the "never shame the backlog" rule (a dated trail can read as a record of what did not happen), where notes live (on a task, a day, or a project, and whether "project" brings back the folder overhead the app avoids, the same tension as categories), what is Premium and what stays free, sync and privacy (note text is user content: Supabase sync and the AI's reach), the moat (does it feed the completion flywheel or sit beside it), and the cheapest test that would tell us people want it before anything is built. **Trigger:** Melroy runs it on Sunday 4 October 2026.

- ~~**Later folds by month, so the far future stops looming**~~ **LIVE ON THE WEB 2026-10-25 (main `e5d8913`, Melroy's "Main please"; the live bundle checked for the note, the
  fold keys and Italian's "in {month}"). Built the same day (decision log): `groupLater()` and `laterFoldKey()` in `client/src/lib/today.ts`, the folds in
  `today.tsx`, seven strings in all five catalogues natively read (Italian fixed to "in {month}"), the review's
  seven fixes, manual cases TOD-38 to TOD-40 and MCP-27. Still waiting on Melroy's word: the
  Worker deploy (the MCP `add_task` nudge, rollback target `eee8ea16`) and the next store build (the phones).** *(The original entry follows.)*
  (Asked by Melroy 2026-10-24, with a screenshot.) Today's
  Later list is every future-dated one-off with no horizon: `upcomingTasks()` in `client/src/lib/today.ts` returns
  them all and `today.tsx` draws each as a full TaskRow. One reminder with many dates became 13 rows running to mid-December,
  which Melroy called intimidating, and the list grows without limit as people date things further out. That breaks
  the spine one scroll below Today. Folding is safe because a dated task already lands on Today on its own day, so
  Later's job is reassurance, not planning. **Decided shape (Path B, CONFIRMED by Melroy 2026-10-24: "I like your recommendation"; build it next session, not before, and those rows were machine-made but stand as the illustration):** the next 7
  days stay in full, as now; beyond that, one quiet fold per calendar month to the end of this year ("November · 6
  things"), then one "Next year and beyond · n" fold; every fold starts closed each time Today opens (remembering an
  open fold would rebuild the wall unasked); tapping a fold opens that month inline with the same rows and actions;
  one calm line under Later says each task comes to Today on its day. Decided against: a separate Upcoming planning
  screen (a second list to manage, against the spine), and a bare "12 more ahead, see Calendar" cap (it sends people
  away just to peek). **The upstream half:** those rows were five near-identical tasks a month, exactly what Count
  it in parts is for, and MCP `add_task` has taken `parts` since 2026-10-18. So the `add_task` tool description
  should tell agents to use `parts` rather than creating several copies of one task on one date (a Worker deploy, on
  Melroy's word). Build notes: a pure `groupLater(tasks, today)` beside `upcomingTasks()` with co-located tests
  (month and year boundaries, a 7-day band that crosses a month, a fold of one, nothing beyond the band), new strings
  in all five catalogues with a native read, a manual case in `scripts/gen-test-suite.py`, the web first, the phones
  with the next store build. Trigger: Melroy's go, or the next Today change, whichever comes first.
- **App Store screenshots for iPhone Duo (parked 2026-10-19, at the 1.9.0 console run).** App Store Connect's Media
  Manager now has an optional "iPhone Duo" slot taking near-square shots (2034 x 1398, 1398 x 2034, 2853 x 2007,
  2007 x 2853): a foldable opened flat. Left empty on purpose. Our six slides are tall phone shapes, and an honest
  Duo set means capturing the app actually running at that shape, which nobody has seen or tested. Trigger: Duo
  shows up in App Store Connect's device analytics with a real share of DoubleDone's views, or Apple makes the slot
  required. When picked up: first look at how the app lays out unfolded, then a captured set, never letterboxed
  phone slides.
- **iPad support, and with it iPad screenshots (asked 2026-10-19, declined for now).** `ios.supportsTablet` is false,
  so DoubleDone runs on an iPad in a scaled iPhone window and App Store Connect offers no iPad slot. A 13-inch shot
  of the app filling an iPad screen would show what no iPad user sees (2.3.3). The 1.3-era `docs/appstore/ipad-13/`
  set was made and deliberately never used (`4b27d3b`). Trigger: a decision to support iPad, which is a feature
  (layouts at iPad width, tested, then an iPad review), and only then a captured iPad set.
- ~~**App Store product page header and search results images**~~ **DONE: Melroy put them in with the 1.9.0
  submission (told 2026-10-25), so they went live with 1.9.0 rather than through the Asset Library afterwards, as
  planned below. When a new version is created, check the Header and Search Results tab shows them carried over;
  never re-add them. They show only on iOS 27 and later.** *(The original entry follows.)* The still pair in
  `docs/appstore/creative/` (header 3840 x 1646, text-free, for all seven localisations; search 3840 x 2560 with the
  approved "Only today, sized to feel possible." caption, for the two English localisations only), as .png (RGB, no
  alpha) and .jpg, because the header slot refused a .jpeg. Apple lets them go in on their own through the Asset
  Library, reviewed against the live version, so they wait until 1.9.0 is approved rather than riding a submission
  that already carries the new "ADHD" name. The video version was tried with Veo and scrapped (muddy colour, a hard
  sun disc, banding). Trigger: 1.9.0 approved on the App Store; then upload, check Preview in light and dark, and
  settle the brand-in-header question by eye there.
- **A Settings "Rate DoubleDone" link (parked 2026-10-19, with the review ask on `store-1.9`).** A plain link
  that opens the store listing (`STORE_URLS` in `client/src/lib/updates.ts`, plus `?action=write-review` on iOS),
  NEVER the review API: a button that calls the API looks broken once the store's quota says no. Trigger: ratings
  still flat 60 days after the asks begin (TEL-03 shows `review.asked.*` counting).
- **The accessibility Tier 3 (parked 2026-10-19, with slice 2 of `store-1.9`).** Four smaller gaps the a11y scout
  found (`docs/design-source/store-1.9/a11y.md`). Two were fixed on 2026-11-02 (bug sweep #37): Space ticks a task
  row (K5), and Energy's Low / Normal / High move with the arrow keys as one radio group. The review carried both
  further the same day: Space ticks as the key comes up, and also works on the other checklists and the Today · Ours
  words (A11Y-21), the welcome's Keep or Tuck is a radio group too (A11Y-22), and a row that cannot be ticked says
  "unavailable" on the web (A11Y-23). Still open: the floatNote
  (the sort summary and the affirmation) briefly lies over the lowest rows, and the gold ✦ (C8), a symbol that needs
  3:1. **The Menu's ✦ was solved on 2026-11-02 (bug sweep #36):** beside Chart a course it reads `premiumMark`,
  #B48C40, 3.10:1 on its white card (it was #C19A4F, 2.62:1). It is a token of its own, so the dots keep their gold
  and C8's first idea, changing `accents[2]` itself, is not needed. The other four ✦s still wear `accents[2]` in light mode: Plan my day's in the Right
  now frame and its tools panel (`today.tsx` `toolPremiumMark`, 2.52:1 on the frame, 1.51:1 on the sky in Quiet), Pin's
  in the held card (`TaskRow.tsx` `premiumStar`, 2.52:1 on the card, 2.29:1 on Quiet's held wash), Settings' Premium
  tag (`settings.tsx` `premiumTagMark`, 2.62:1 on a card, 2.36:1 on the page in Quiet) and the Chart a course page's
  Premium note (`chart.tsx` `premiumMark`, 2.36:1 on the page). `premiumMark` is solved for white only (2.98:1 on
  Today's card, 2.79:1 on the page), so each move adds its surfaces to the `premiumMark` row in `palette.test.ts` and
  solves again, and Quiet's sky needs a shade of its own, as the words have `skyAccent`. `colour-sites.test.ts` lists
  the four, so one that moves is struck there. Trigger: Melroy's look at the Menu's ✦ (A11Y-20), then Settings and
  Chart a course together, and Today's and the held card's when the freeze lifts on 3 Jan. The floatNote: a
  keyboard or screen-reader user reports it, or the next change to it.
- **Three contrast gaps the slice 3 test and the colour review found and left (parked 2026-10-19, with slice 3 of
  `store-1.9`).** All three are measured by `client/src/constants/palette.test.ts`'s model. (1) **With Quiet on,
  a task row sits straight on the sky.** Quiet drops the row's card, so its words and its check ring are drawn on
  the living sky. **Light mode's rows were fixed on 2026-11-02 (bug sweep #35):** their grey words take `skyInk`,
  their accent words `skyAccent`, the check and select rings `quiet.ring` (inkSoft, 3.1 to 3.2:1 on the sky, from
  2.1 to 2.3), and a held row's closing line gets a solid band (`quiet.doneBand`). Their values are held by
  palette.test.ts, and where TaskRow draws them by colour-sites.test.ts (0fa93ef, after the review found nothing
  held the use sites). Still
  open: Quiet's tip line above the list (the hold tip and its Got it), which is Today's and not a row, still
  `quiet.secondary` and `accentText` at 3.1 to 3.2:1 on the light sky. And in dark mode the Quiet rings stay
  inkFaint, 2.2 to 2.5:1 on the dark sky, and the closing band 3.7 to 3.9:1, so their two rows in the test are
  light-only. Trigger: the tip with the next change to Today's tips, the dark half with (2), lifting the test's
  'light' in the same commit. Already done, so not part of this: the Right now frame above the rows (RIGHT NOW,
  the tool's name, the caret) and its tools panel's unavailable names and "now" tag. The colour review found them on the sky in Quiet too (3.3 to
  4.1:1), and they took `skyInk` and `skyAccent` there on 2026-10-19, to match ENERGY just above them. (2) **In
  dark mode, pale words under the hero glow.** With the glow at full strength, inkSoft and the accent straight on
  the dark sky measure 3.9 to 4.5:1 in six of the seven themes. A real line at the top of the screen sees about 80%
  of the glow at the peak of its drift, which still leaves Dusk, Honey and Rose near 4.4:1 there (the date, the
  greeting, Quiet's Menu). The web and iPhones only, since the pools are off on Android. Melroy's call kept dark mode
  unchanged in this batch, so the test holds these ten pairs at today's ratio (`OPEN_IN_DARK`) and fails if one gets
  worse. Either fix clears it: dark `skyInk` and `skyAccent` one step lighter (Dusk #B2A89D and #CE9CAC, solved like
  the light ones), or the dark glow from 0.18 to 0.11 in `PHASE_POOLS` (`client/src/lib/phase.ts`). Trigger:
  Melroy's word, or the next change to dark mode or the pools. Strike the `OPEN_IN_DARK` entries in the same commit.
  (3) **In dark mode, the empty check ring on the accent tint** (added by the colour review, 2026-10-19). A pinned
  row sits on solid accentSoft with its ring always empty, and an Ours row changed since you looked sits on the
  opaque wash. Dark inkFaint measures 2.78 to 2.95:1 there in Dusk, Rose, Fog and Slate, where a ring needs 3:1,
  on every platform since the tint is solid. Light mode passes at 3.07 to 3.24. The test holds the four pairs in
  `OPEN_IN_DARK` too. Fix it with the rest of dark mode: a lighter dark inkFaint, or a ring shade of its own solved
  to 3:1 on both a card and the tint. Trigger: the same as (2). Strike those four entries in the same commit.
- ~~**Settle's guide words are in the task-dot hues (found and left 2026-10-19, with slice 4 of `store-1.9`).**~~
  **FIXED 2026-11-02 (bug sweep #36), with the first of the two fixes this entry named.** In light mode the guide's
  words and the rare affirmation read `accentsText` (`client/src/constants/palette.ts`): each dot's hue and
  saturation kept, its lightness solved to clear 4.6:1 on all seven themes' paper. The dots ran 2.36:1 (gold) to
  4.26:1 (periwinkle) there, and the word shades run 4.60 to 4.81:1: mauve #9B6A7D to #906073, teal #4E8C86 to
  #427671, gold #C19A4F to #876930, periwinkle #6E72A0 to #666A9B, rose #BE7F84 to #A7555C. Dark mode keeps the dots,
  6.06:1 and up. `palette.test.ts` holds the words on every paper in both schemes and each shade to its dot's hue,
  and `colour-sites.test.ts` fails on words in the raw dot hues. A11Y-20 is the look.
- **The store slides' follow-ons (parked 2026-10-19, with slice 7 of `store-1.9`).** (1) **Localised App Store
  slides** for de, es (one neutral set for both Spanish storefronts), fr and it. The harness already renders any
  language (translated sample tasks, waits by catalogue string) and its gate refuses one until
  `docs/appstore/captions.json` holds all six of its captions. The captions move into catalogue `storeShots.*` keys
  then, natively read, and German is the wrap guard's likeliest failure. Trigger: the next iOS version, with its
  localisations' native read. (2) **A Product Page Optimization test on Ours' slot** (sixth against third), run in
  App Store Connect with no new version. Trigger: 1.9.0 live for 30 days. (3) **The iPhone Duo layout** (1398x2034
  outer, 2007x2853 inner, a much squarer card than this template draws), which Apple requires from April 2027 for
  builds on the iOS 27.1 SDK. Trigger: the first build on that SDK. (4) **The other six Play slides** still show
  27 September and the colours from before slices 3 and 4. Only `capture` and `ours-room` were regenerated, because
  only those two were untrue. Trigger: the next Play listing change, or Melroy's word. `node scripts/play-assets.mjs`
  redraws all eight, but its `PLAY_SHOTS` order is not the live upload order (the 1.6.0 walkthrough put welcome
  last), so take the order from the Console.
- **Store keywords, parked with the slice 8 listing work (2026-10-19, `store-1.9`).** (1) **`executive` and
  `function`** as hidden keywords in the second English set (`docs/appstore/listing-copy.md`). Close to clinical
  language, so out for now. Trigger: Apple Search Ads shows real popularity for "executive function" planner
  searches after 1.9.0 is live, and Melroy's yes. (2) **Renaming the in-app purchase products**, since Apple
  searches their display names too. Trigger: the next IAP change in App Store Connect. (3) **Baseline the keyword
  reads** once 1.9.0 is live: Apple Search Ads keyword popularity (5 to 100) for the English set, and Play Console's
  acquisition report by search term. Trigger: 1.9.0 live on both stores (plan step 15). (4) ~~**The kept AI copy
  in the listings' privacy lines**~~ **DONE 2026-10-19 on Melroy's call (`store-1.9`):** the English, German,
  French and Italian listings, on both stores, now end their Claude line with that language's `faqAiA` sentence
  (in English, "We keep a copy without your name or account, to improve how tasks get broken down."), where the
  Spanish already carried it, so all five agree with the privacy policy. The room on the five fields that needed it
  came from deletions only, each recorded in its doc, and `node scripts/check-listings.mjs` is green. The German,
  French and Italian sentences are the landing's own words, and they ride the batch's one native read with the
  rest of the listings. *(The original:
  the four listings named Anthropic and left out the copy we keep without a name, account or IP address, which
  the privacy policy and `faqAiA` both state.)*
- **Two in-app lines the slice 5 truth pass found and left (parked 2026-10-19, with slice 5 of `store-1.9`).**
  (1) ~~**The welcome's Premium fine print names our own price on an iPhone.**~~ **DONE 2026-10-19 on Melroy's call
  (`store-1.9`):** the welcome now asks `welcomeFineKey(IAP_AVAILABLE, STRIPE_HERE)` in `lib/premium-ui.ts`, so our
  A$5 shows on the web only and an iPhone reads the store-free `premiumFinePlain`. `premium-ui.test.ts` reads every
  iPhone key in all five catalogues and fails on a currency figure, and manual case PREM-61 checks it on a phone.
  It reaches iPhones with the 1.9.0 build. *(The original: `welcome.premiumFine` ("A$5 a month, cancel anytime")
  showed wherever `STRIPE_HERE` was true, iOS as well as the web, so an iPhone in the US read A$5 while the Premium
  screen showed Apple's own US$ price.)* (2) **The capture
  and handoff lines on a signed-in welcome.** `welcome.capturePrivacyNoAi` ("Nothing here is sent anywhere") and the
  "keeps everything on this device" half of `capturePrivacyAi` are true on a first run, which is signed out, but a
  replay from Settings while signed in merges the lines into a synced list. The welcome's last screen has the same
  problem (added by the 2026-10-19 build review): `welcome.handoffFineNoAi` ("your tasks stay on this device ...
  Sign in to sync") and `welcome.handoffFineAi` ("On your device by default ... Sign in to sync") tell a signed-in,
  syncing replayer their tasks stay on the device and invite them to sign in again. The fix, for all four: read the
  session in `welcome.tsx` the way Settings does, and when signed in show a variant with no on-this-device claim
  and no sign-in invite (for the handoff, e.g. "Synced to your account. The AI features send only the text you
  choose to Claude.", and an AI-off twin), in all five catalogues, with a manual case that replays the welcome
  signed in, AI on and AI off. Trigger: the next welcome copy change.
- **Two figures of ours an iPhone still shows (found and left 2026-10-19, with the welcome fix on `store-1.9`).**
  (1) ~~**The in-app Terms name the website's price.**~~ **FIXED 2026-10-19 (`6858080`, Melroy's wording, LEG-07):
  the iPhone has its own paragraph, the App Store's price in your currency, no figure of ours.** `terms.tsx`'s "Premium and billing" for a build that sells and
  is not Android opens "On our website it costs A$5 per month or A$50 per year", and that branch is the web's AND
  the iPhone's. True about the website, but it is an A$ figure on an iPhone in every country, it names the website
  price where Apple's own is the one an iPhone buys at, and it sits close to Apple's rule on pointing buyers to
  another way to pay. The fix: an iOS variant that says Premium is sold in this app through Apple at the price the
  App Store shows before you buy, in your own currency, keeping the website line for the web, with "Last updated"
  changed on both Terms copies. It is legal text, so it waits for Melroy's word, like every Terms change. Trigger:
  his word, before the 1.9.0 iOS build is queued, or the next Terms change. (2) **"Annual · save 17%" on the
  iPhone's plan pill.** Path A kept it on iOS on purpose (decision log, 2026-10-01). Apple rounds each storefront's
  price to its own tier, so the saving may not be 17% everywhere. Trigger: a price change in App Store Connect, or
  PREM-32's production read showing a ratio far from 17% on any storefront Melroy checks.
- ~~**MCP: stepped tasks**~~ **BUILT 2026-10-18 on branch `mcp-steps`, waiting for a Worker deploy on Melroy's word** (the next action at the top says how; decision log, three entries the same day; the design and its maps in `docs/design-source/mcp-stepped-tasks-design.md` and `mcp-stepped-tasks-maps.md`, committed as `5964a41`). Commit 1 `eed5195` (parts: `parts` / `count`, REST `partsTotal` / `partsDone`); commit 2 `cd89027` (linked steps: the `add_steps` tool and `POST /tasks/{id}/steps`, the last step closing the big task when that is certain, the rest left to the app's repair, proven against the app's own rules by `server/src/settle-cases.json`). The Tier 2 fixes, each its own commit: `f049605` (no write ever lands on a removed task), `dc06e5a` (the OpenAPI drift and the repeat errors naming monthly), `8044337` (a task waiting on its steps is not removed on its own, a 409 over REST) and `940c632` (`fetch` names a task waiting on its steps and its parts, and a removed task is a miss). R11, the client merge fix, `5e76b6e` (a task in parts whose parts are all ticked after a merge is done). **The build review's fixes (2026-10-18, seven findings, all minor, each its own commit):** `ba9469d` (the parity proof claims the same end state on done, hidden and deleted, not `open_parent`, with the case in the fixture), `d15b597` (a breakdown whose hiding write is lost is read again before its steps are undone), `1ac9a83` (removing a broken-down task names every step, done ones too, when the done ones would make the app finish it; REST `stepIds`), `b34dca0` (the createTask 201 schema is `anyOf`, checked with ajv), `e2fdbaa` (the parts refusal no longer sends people to Undo a step), and `41184df` (the steps route's reply and the REST walk pinned by tests). `main` carries the original Backlog entry of this name, from `landing-v2`: strike it in the merge. **Parked from it, each with its trigger:** (1) **the completion half of the moat for agent steps** (the `decomposition_id` / `decomposition_steps` columns, a `corrId` minted by `break_down` and passed to `add_steps`, and the walk calling `logOutcome`). Trigger: MCP breakdowns reach about 5% of all offered breakdowns over four weeks, `ai_calls` with `endpoint = 'decompose'` and `input.via = 'mcp'` over every `plan` plus every `decompose` row (the app's breakdown runs through `/plan`). (2) **Removing a whole breakdown, its open steps with it**, over MCP and REST (today: delete ALL its steps one by one, done ones too, which the refusal names when two or more are done, and the app brings the big task back on its next open). The fuller fix is one PATCH over `or=(id.eq.P,parent_id.eq.P)&deleted_at=is.null` that tombstones the big task and its live steps together, pinned to the big task as read; it could also let a hidden task with no live step left be removed at once instead of waiting for the next open. Trigger: the first person who asks. (3) **`fetch` showing a big task's step progress** ("2 of 4 steps done"). Trigger: the next Deep Research change, or a report. (4) **Calendar A4**: a hidden big task with its own `due` still shows as planned on that day (`scheduledByDay` in `client/src/lib/calendar.ts` has no `silentParent` check), for app-made and agent-made breakdowns alike; when picked up, show it as the deadline it is ("due: Clear the garage"). Trigger: the next Calendar change, or a report.
- ~~**Store copy still carries two claims the landing review corrected (2026-10-18).**~~ **FIXED in the paste sources
  2026-10-19 (`store-1.9`, slice 8), and the listing gate now bans both by name.** They reach the stores when Melroy
  pastes the 1.9.0 listings (plan step 14). *(The original entry follows.)* "nobody can make your morning
  heavier" (docs/appstore/listing-copy.md:49 and :94, docs/play-store-submission-pack.md:191) and one Spanish
  vosotros line ("llega a vuestros dos Hoy", docs/play-store-listings-localised.md:189, docs/launch/ours/play-release-notes.md:48).
  Trigger: the next App Store or Play listing edit; paste from the corrected file.
- **`shared_tasks.created_by` syncs to every phone (2026-10-18).** `ours-sync.ts` pulls shared rows with
  `select('*')`, so the adding account's id lands on both devices although the app never shows it. Narrow the
  select to the columns the app uses. Trigger: the next Ours sync change (needs its own tests).
- **Settings delete confirm, shared lists (2026-10-18).** The in-app delete confirm says it deletes everything
  synced; for a user in a shared list, add a line that what they added stays for the other person (as the policy
  now says). Trigger: the next Settings or Ours build.
- **The Calendar shows a hidden broken-down parent as planned (found by the MCP design check, 2026-10-18).**
  `scheduledByDay` (client/src/lib/calendar.ts) has no `silentParent` check, unlike every other read. Trigger: the
  MCP stepped-tasks work, which touches the same rows.
- **German Ours wording, small (native reviewer, 2026-10-18).** ours.handled 'In unserer Liste erledigt.' and ours.shareTo 'In unsere Liste teilen' use the name in lower case and the second is slightly unidiomatic ('Zu Unserer Liste hinzufügen'). Trigger: the next German copy pass.

- **The landing page's carry-list (parked 2026-10-18, with the landing page build).** (1) **Per-language URLs with hreflang** (/de/, /es/, /fr/, /it/ as their own static pages), so the four translations can rank in their own markets; today they swap in for visitors but a crawler reads English. **Trigger:** a deliberate push outside AU/US/UK, or Search Console showing real non-English impressions. (2) ~~**"je nach zu viel" in German**~~ **DONE 2026-10-19 (`store-1.9`, slice 8):** "jemals nach zu viel" in all five
  catalogue lines that shared it (landing `faqWhoA` and `sub`, welcome `footerWho`, `heroSub` and `lead3`) and in the Play
  listing, together, and the listing gate bans the old phrase. It rides the batch's one native read. *(The original:
  the German reviewer: a native first reads "depending on"; it is shared by the hero, the footer and the Play listing,
  so change all of them together. Trigger: the next German copy pass.)* (3) **Count landing Begin taps** (a bare-name beacon, like the others), so the Path C test has a top-of-funnel number. **Trigger:** the Instagram test starts.

- **The front page's film in German, Spanish, French and Italian (parked 2026-12-27).** Today it is English with
  subtitles. A real version needs that language's voices, speech bubbles and app screens, and all of it is built by code,
  so each is mostly recording and listening. **Trigger:** a native speaker offers to check one, or Cloudflare shows a
  language's subtitles being fetched often enough to matter.
- **The last step of the keepsake clean-up (parked 2026-10-05).** The step and its trigger are in the private notes.
- **Keepsake images a deletion still cannot reach (found 2026-10-05).** The deletion purge only sees the device's 16 newest keepsakes (`MAX_SCRAPBOOKS`), and a remake replaces a week's image without purging the old one, so older or replaced images outlive the account in R2, unreachable but stored. **Fix:** purge the replaced key on a remake, and purge from the account's own `scrapbooks` rows (an RLS read before deleteAccount) as well as the local list. **Trigger:** before the next privacy-policy revision, or any keepsake complaint.
- ~~**Privacy policy wording for what deletion keeps, waiting for Melroy (2026-10-05).**~~ **DONE 2026-10-05 on Melroy's yes:** both pages now name the free-trial record and say the AI connector's email and keys are deleted on disconnect and on account deletion (Last updated 5 October 2026). *(The original entry follows.)* The policy says the one record kept is a billing record; deletion also keeps the free-trial record (an internal id and two dates), and the policy never mentions the AI-connector record held while an assistant is connected (now removed on disconnect and on deletion). Draft wording is in the 2026-10-05 chat. **Trigger:** Melroy's yes; then both privacy pages together, with 'Last updated' changed.
- **"Where you left off", Tier 2 (parked 2026-10-04 at the build).** Three, none drawn, room left in the design: (1) editing a big task's line from one of its steps (Focus has room for its line to become editable, nothing more); (2) a Make-it-tiny parent's line in its resurfacing line; (3) a finished task's line on its Calendar row. **Trigger:** the pre-decided reading in the decision log, four weeks after the store build: saves on most days opens Tier 2, (1) first; saves on fewer than a quarter of the days leaves it as it is.
- **Trust a known breakdown again: one-step breakdowns finish themselves (parked 2026-10-04, Melroy kept the safe rule).** Since 1.8.0, ANY hidden task with one child in its round is brought back on that child's tick rather than finished or deleted, because the 1.7.0 store apps never write `open_parent`, so a synced `false` can be stale (decision log, 2026-10-04, assumption 3). The cost: a genuine one-step breakdown needs a second tick and loses its whole-task bloom. **The revert, three places plus their tests:** `decide()` in `client/src/lib/today.ts` (`round.length === 1` back to `parent.openParent !== false && round.length === 1`), the above-the-direct-parent break in `completeAncestors` (same file), and the bring-back test in `client/src/lib/combine.ts` (`p.openParent ? roundBefore < 2 : roundBefore === 1` back to treating `false` as proof); update today.test.ts, combine.test.ts and leftoff.test.ts to match. **Trigger:** 1.8.0 (or newer) has been live on BOTH stores for 8 weeks AND the update nudge (`version.json`) has been telling every older install to update for that whole time. Not before: a single 1.7.0 phone beside a newer device is exactly the case the rule exists for.
- **Path A carry-list, from the slice 1 review (2026-09-30).** Each parked with its trigger: (1) **a row per (user, store)**, premium = any live one, because two genuinely live stores resolve to whichever sold last. Trigger: the first account with live deliveries from two stores in `rc_events`, or a support case. (2) ~~**An old EXPIRATION retried after a RENEWAL** can still revoke a payer~~ **DONE 2026-10-04**: the order guard (`rc_event_ms`, per subscription via `rc_txn`), plus the which-subscription guard for a late refund of an old subscription; see the decision log. (3) **Google account hold** (the CLIENT half landed with slice 3 on 2026-10-01: an Android buy reads RevenueCat's CustomerInfo and refuses while a subscription is held, `heldSubscription` in `lib/iap.ts`; what stays parked is the SERVER half) as a stored deadline (the BILLING_ISSUE grace end in `current_period_end`, read at request time), and whether Play's EXPIRATION(BILLING_ERROR) arrives at the START or the END of hold. Trigger: PREM-59 on a licence tester, which must also record the v1 body of a held subscription and whether the v1 cancel accepts it. (4) ~~**RevenueCat's HMAC webhook signature**~~ **DONE 2026-10-04** in code (`verifyRcSignature`), live once Melroy turns signing on in RevenueCat and sets `RC_WEBHOOK_HMAC` (order in `docs/operations.md`). (5) Keep `SANDBOX_GRANT_UIDS` out of the pulse and Analytics counts. Tier 3. (6) Client, in slices 2 and 3: `refresh()` after a 409 `already`/`billing_issue`; a Google line on the deletion screen; source-aware wording for a store subscriber on the web (never 'update your card'). (7) PRODUCT_CHANGE as a grant rolls the period end back to the old product's (cosmetic, pre-existing). Google's PRODUCT_CHANGE is now ignored (2026-10-04, informational per RevenueCat); Apple's still applies.
- **The Menu's doors (Settings and Premium), in design.** A real user (2026-09-30) could not find Settings: a small grey link top right that the illustrated rooms pull the eye away from, and Premium sits below the fold on a phone. The brief is [`docs/design-source/menu-doors-design-prompt.md`](docs/design-source/menu-doors-design-prompt.md), with its attachments in `docs/design-source/menu-current/`. **Carry into that build, found while writing the brief:** (1) a Stripe member whose card is failing reads premium false, so the Menu's spoken Premium hint pitches Premium to someone who pays (rooms.tsx ~198); (2) the Premium hint flashes free copy while the entitlement loads, and so does Chart's ✦; (3) the Menu pill's spoken label lists Settings last in all five languages, but it is second on the page; (4) 'Keepsakes' in the free hint is stale in all five languages; (5) ~~no `menu.settings_open` telemetry~~ **BUILT 2026-10-04**: `rooms.opened` now leaves the device for Settings only and the Worker folds it to `menu.settings.sign` or `menu.settings.shelf`, read by the rule in the decision log; (6) the `accent` back-link colour is under 4.5:1 in six of seven light themes, app-wide, so it is its own fix, not the Menu's. **Trigger:** Melroy's zip from Claude Design.
- **Path A: BUILT, leaving the Backlog (2026-10-01).** Slices 1 and 2 are live (Worker `fe14028b`, main `eb40ff1`); slice 3, the Android paywall, is built on `premium`; the release is the numbered steps 4 to 11 in "Now and next". *(The original entry follows for the record.)* **Path A: GREEN-LIT by Melroy 2026-09-27, overriding the trigger below ("I need to be elegant"). The runbook is [`docs/path-a-runbook.md`](docs/path-a-runbook.md). Its deciding question is not code: it is what a selling Play account shows publicly, so that check comes first (runbook M1). Nothing goes to Play until Path C 1.6.0 is approved.** **Path A: Google Play Billing via RevenueCat, parity-priced like iOS (absorbing Google's 15%).** The elegant end state: each store sells through its own checkout, and Play supplies prices in each buyer's currency, which is the exact thing 1.5.1 was rejected for. Most of it exists (the iOS RevenueCat path, the `/rc-webhook`, the shared D1 entitlements). **Trigger:** Path C approved and live on Play, AND Android worth the week: read the D1 entitlements by source and the Android share of new signups first. When it lands, prices must come ONLY from Play Billing's localised strings, never hard-coded.
- ~~**The one unlinked "Premium is available at doubledone.app" line on Android.**~~ **KILLED 2026-10-01 (Path A).** The Payments FAQ allows unlinked purchasing information only while an app sells nothing. Once Android sells through Google Play it would point a Play buyer at another biller, so it is never shipped. The discipline of stopping. *(The original entry: The Payments FAQ allows unlinked purchasing information in a consumption-only app, and it would soften Path C's dead end for a free Android user. Held back from the resubmission on purpose: a reviewer who has just rejected the Premium screen reads it least generously, and repeated rejections risk suspension. **Trigger:** the first ordinary Android update after Path C is approved. **It must be DELETED in the same commit that adds Play Billing** (the FAQ allows it only while the app sells nothing).)*
- ~~**A real es-419 (Latin American Spanish) Play listing.**~~ **DONE 2026-10-19 (`store-1.9`, slice 8):** the Spanish
  listing is neutral now, one checked text for es-ES and es-419, and the gate fails on vosotros or ustedes. *(The
  original entry follows.)* The repo has only es-ES (vosotros), and Play has an es-419 slot. For Path C the run sheet pastes the checked es-ES copy there, which is a copy nicety, not a policy problem. **Trigger:** the next listing refresh after Path C is approved.
- **Bump `client/public/version.json` `android` once the Path C build is live on Play**, by hand, per the version rule. That is what moves old installs off the 1.5.0 build that still links out to Stripe. **Trigger:** Play approves and the release reaches 100%.
- ~~**Three live bugs in the broken-down and tiny-step paths**~~ **FIXED 2026-10-04 (client-only; decision log, same day).** Every finish walks up; stuck big tasks are repaired on open; sync carries every local-only field; the pull is paged; Combine never loses or falsely finishes a task. **Still parked, each with its trigger:** (1) ~~the `open_parent`, `parent_title` and `combined_from` columns~~ **landed 2026-10-04** with the notes build (`tasks-left-off.sql`, probed by `check-migrations.py`). Only **`decomposition_id` / `decomposition_steps`** (the moat across devices) are still parked: an additive Supabase migration applied live BEFORE any build writes them, the fields then leave `LOCAL_ONLY_FIELDS`, and `check-migrations.py` gains them. Trigger: the stepped-tasks entry's (1) above, the 5% MCP share, or Melroy's word. (2) Removing a held task does not release the Hold-me-to-it contract (the hold effect finds tombstoned tasks; pre-existing). Trigger: the next Hold change, or a report. (3) The Ours settle retirement can mark a broken-down "· Ours" copy done while its steps stay open. Trigger: the first report, or the notes build's Ours pass. (4) A parent left stuck by Remove waits for the next open to be repaired (deliberate, so Undo always finds it as it left it).
- **Parked by the telemetry review (2026-10-04).** (1) **The `/outcome` undercount: two causes found and fixed 2026-10-04** (only a row tick ever reported a step's outcome, and the second sync wiped `decompositionId`, so later ticks reported nothing). `tiny.stepDone` and `parent.completed` stay device-only. Trigger: re-read the completion rate a month after the fix is live on all three surfaces, before any decision reads it. (2) **`iap.offers_empty`**, a bare count when the Android paywall gets no offers from Play (`loadOffers` returns an empty list silently, so a storefront that cannot sell would go unnoticed). Needs one policy clause. Trigger: the first report of an Android paywall with no price, or the next telemetry pass. (3) **The `hold.*` beacon's reading date:** fewer than 10 `hold.started` by 4 January 2027 means retire the `hold.*` beacon and say so in the policy (my date, Melroy to challenge). (4) **The verdict reads** for `offplan.logged`, `card.opened` and the Settings doors, each with its query and its trigger, are in the decision log; each verdict commit retires its own count. (5) ~~**Two missing privacy sections.**~~ **DONE (25 October and 1 November 2026):** the privacy page has "The daily reminder on the website" and "A note to us".

The single home for consciously parked work. Nothing here is dropped; each item has a trigger for when it earns a place in the sequence. Premium-gated ideas live in [`docs/premium.md`](docs/premium.md).

- **Register the EAS upload key in Android developer verification** (Play Console → Android
  developer verification → the app.doubledone row → add the upload-key certificate's SHA-256,
  copied from Setup → App signing). The package name and Melroy's identity were both verified
  DONE on 2026-08-30; the one leftover is that sideloaded EAS test APKs are signed with the
  upload key, which is not the registered Play App Signing key, and Google's unregistered-key
  install block rolls out country by country (Australia not in the first wave). **Trigger:** a
  sideloaded APK refuses to install on a certified device, or Google announces enforcement
  reaching Australia.
- **iOS share (D11): FOUND and fixed in code, ships with the 1.5.1 iOS build.** Not a
  regression: iOS share was never tested before 2026-09-25, and the extension's default
  activation rule was URL-only (the CLAUDE.md gotcha has the full story). `app.json` now passes
  `iosActivationRules` with text plus the two URL rules. Nothing on a phone changes until the
  next iOS build, so the device re-test is: on the 1.5.1 TestFlight build, Notes → select text →
  Share → DoubleDone appears and the capture is prefilled. Until then, sharing a PAGE from
  Safari's share button should already list DoubleDone on 1.5.0, which proves the extension
  itself is present. **Trigger:** the 1.5.1 iOS build lands on TestFlight.
- **R8 shrinking, optimisation and obfuscation on the Android release build.** Play Console
  flagged it 2026-09-25 ("DEX code optimization: Low", 1% obfuscation, 54.2 MB uncompressed DEX)
  with a Google deadline in February 2027. **Still open on 1.9.0 (versionCode 36), seen by Melroy 2026-10-25:**
  "below our threshold", Obfuscation 2% against Google's 25% floor, "Fix by Feb 2027", the only flagged
  category; the Memory usage and Bad behavior chips are labels on this one issue, not two more. Expo ships release builds un-minified by default. The
  switch is one line in `expo-build-properties` (`android.enableMinifyInReleaseBuilds`, plus
  `enableShrinkResourcesInReleaseBuilds`), and that is the danger: R8 strips code it cannot see
  being used, and on React Native the casualties are the reflective parts (the home-screen widget,
  the share extension, RevenueCat, native modules), which never show in the web preview. Needs its
  own build, a closed-track device pass of widget, share, IAP, reminders and Ours, and the mapping
  file uploaded so crash reports stay readable. The console's "upgrade to AGP 9.0" half arrives with
  the SDK upgrade, not by hand. **From the 2026-11-01 review:** turn on minify only and leave resource shrinking OFF, because the widget library looks its images up by name at runtime (`getIdentifier`) and resource shrinking can strip them without an error; check with `unzip -l` whether the mapping file already rides inside the AAB before planning an upload step; and do not promote unless the widget renders and refreshes, the widget offer still appears on a phone with no widget (its check reads an error as "already placed"), shares from Chrome and Notes land, a Play purchase and a restore work, Ours syncs, a fixed-time Rhythm fires with the app swiped away and after a reboot, a Hold knock arrives, AND-10 passes, and a nudge set on the live build still fires after the update. If anything fails, ship without minify and retry R8 alone in January. **Trigger:** the SDK 57 upgrade (which also brings expo-share-intent
  8.x), or 2026-12-01, whichever comes first, so it is done and device-proven well before February.
  **SHIPPED: code shrinking has been live on Google Play since 1.10.7 (versionCode 41, 2026-11-16), with resource shrinking left off.**
- **A tri-state bearer verifier (rejected vs unavailable).** `server/src/verify.ts` returns null for a
  forged or expired token AND for a JWKS fetch failure, so a Supabase auth blip on a cold isolate
  reads as "re-copy your token" on the pasted-token path and as a 401 (folded to FREE by the client
  until the next refresh) on `/entitlement`. The OAuth custody path already answers the transient
  line instead. Fix: the verifier distinguishes a claim or signature rejection from a fetch or
  timeout error; the header path says "try again in a moment", `/entitlement` answers 503, and the
  client keeps its last-known entitlement on an unknown. **Trigger:** one support report, or one
  monitor pulse, showing a same-minute cluster of 401s across users (the CLAUDE.md gotcha).
- ~~**The break_down per-user cap could be passed by a burst.**~~ **DONE 2026-11-01** (`6b9f52d`, Worker `7139f696`): the
  count is one atomic D1 upsert in `breakdown_counts`.
- **An open web tab never learns about a same-version deploy.** The HTML is served
  `max-age=0` and `sw.js` caches nothing, so a reload always gets the new bundle, but a tab left
  open across a push keeps running the old one, and `version.json` cannot nudge because the
  version number did not move (found 2026-09-22: Melroy's D5 and D6 "fails" on the flow audit
  matched the pre-merge behaviour exactly, and D6 was real, D5 was the old bundle). Cheapest
  fix: `scripts/stamp-version.mjs` also stamps a build id (the git SHA) into `version.json`
  and into the bundle, and `update-check.ts` treats a differing build id on web as "a newer
  DoubleDone is ready" with the existing calm reload nudge. **Trigger:** a second field report
  or device pass that turns out to be a stale tab, or the first time a web hotfix has to land
  in people's open tabs the same day.

### Parked from the 2026-08-19 billing investigation

Five things the adversarial panel deliberately did NOT build, each with the trigger that would earn
it a place. See the decision log entries of that date for the full reasoning.

- **Verify Apple receipts ourselves** (App Store Server API), making an anonymous purchase
  resolvable without RevenueCat at all. Technically sound; a whole verification stack plus a
  key-rotation story at today's scale. **Trigger:** more than roughly 20 anonymous iOS subscribers.
- **Pull the Apple subscriber count from RevenueCat's REST API into the analytics card**, now that
  `RC_SECRET_KEY` exists. The interim is the honest label plus `docs/operations.md` naming RevenueCat
  as the authority on the Apple count. **Trigger:** the analytics centre is used to make a pricing
  or churn decision.
- **An `rc_events` strip on the token-gated `/admin/analytics` page.** At today's scale a
  `wrangler d1 execute` one-liner is enough. **Trigger:** another Apple subscriber, or a second
  billing question that takes more than an hour.
- **The iOS mid-trial dead end** (`premium-ui.ts`, `premiumPrimaryAction('trial', true) === 'none'`):
  an iOS user on the card-free trial gets no control at all, so no in-app route to Apple's manage
  sheet. Not fixed alongside the rest because changing it risks rendering an Apple buy button that
  the pre-purchase entitlement re-read would silently swallow. **Trigger:** the first iOS user who
  starts the card-free trial. Note for whoever picks it up: the current comment blames StoreKit
  refusing a second purchase, which is FALSE for a card-free trial, because that Premium is our
  server's grant and StoreKit cannot see it.
- ~~**The `/checkout` guard missed an Apple-only subscriber.**~~ **DONE 2026-09-30** (`1183cf4`): checkout refuses anyone
  with a live Apple or Google subscription too, and a failed read refuses as well.

### NEXT: changing WHEN on a shared row (design prompt written)

Melroy, 2026-08-13: "I can't change the date for a task in the Ours room once I set a date... and
[can't change] a repeating task back into a normal task or vice versa."

A shared row's date and rhythm can each be set ONCE. Neither can be changed, neither can be cleared,
and there is no route back to a plain dateless row. The only escape is remove-and-recreate, which on
a repeat is the action that ends the series for both people.

**Why it happened, and the reason it is worth a design pass rather than a patch:** dated shared rows
are two days old. Before Tier 1 a shared row had no date, so nothing was missing. The FIELD grew and
the EDITING SURFACE did not follow it. The design should make that class harder to repeat.

Not blocking 1.3.0. The workaround exists, nothing is lost or corrupted, and the failure mode is
"clumsy" rather than "loses your work" or "lies to you", which were the two bars everything else
tonight had to clear.

**DESIGN SETTLED 2026-08-16, after three rounds and two adversarial reviews.** Build from
`docs/design/ours-when-round3-delta.md` (its ACCEPTED section carries the three build notes) plus the
v3 boards. The earlier prompts are kept as the record of how a brief written from memory produces a
confidently wrong pack: `ours-when-prompt.md` (v1, superseded, its errors named) and
`ours-when-prompt-v2.md`.

**Build order, and the first two are pure logic with no UI:**
1. `releaseCompletions(log, now)` in `ours-merge.ts`, alone, with its test. Without it, ending a
   rhythm marks the row DONE for both people forever, because `reconcile` re-reads a repeat's
   completion log as a one-off's tick the moment the row stops repeating. Fires on all three forms
   (`{kind:'none'}`, `undefined`, AND the dated one), and the dated one is the easiest to miss
   because it does not feel like an ending.
2. A `whenFields(choice, today)` returning `{due?, recurrence?}`, where Today produces a REAL ISO
   date on Ours. Assert never-both, Anytime writes neither, a rhythm clears due.
3. The fragment builder. Reuse `repeat.fromDate`, never `describeRecurrence` (build note 1).
4. `CadenceSheet`: the three new props, the relabel, the release-tap, a scroll host.
5. The room's `setCadence` widened; the door renamed; A4 keeps Bring.
6. Five catalogs, E2E cases, decision log.

**BUILT 2026-08-17, steps 1 to 6.** Not pushed: the new half of the sheet has never been seen on a
screen, because it renders only under `allowNone` and that needs a signed-in pair. Melroy looks
first, at the largest text size, which is also where the `ModalCard` overflow question gets settled
(the sheet passes neither `scroll` nor `maxHeight` and has gained several rows). E2E cases OUR-112
to OUR-117 cover it.

### Parked: a per-person toggle for the Ours door count

Melroy asked (2026-08-12) whether the door's "since you looked" count could be a setting, so each
person picks. Deliberately not built, and the reason is the product's own law: **remove friction,
never add a setting.**

The count as shipped is bounded by your own attention and CLEARS when you open the room, so "on" and
"off" barely differ in practice: the thing a toggle would protect you from is a standing tally, and
this is not one. A setting here buys a decision for almost no behavioural difference, on a screen
whose whole job is to ask nothing of you. Adding one later is cheap; removing one breaks the muscle
memory of whoever found it.

**Trigger:** if either person on a real list reports the count actually bothering them in real use,
build it then, with their words as the reason. Real friction beats a hypothetical preference.

### Parked: a due date on shared rows (Ours)

`shared_tasks.due` is LIVE on the table (`supabase/ours-due.sql`, applied 2026-08-11) and nothing
reads or writes it: not the `SharedTask` type, not the sync, not the room. Parked deliberately when
the Ours capture bar was built, rather than bolted onto it.

It is a real feature. A household list absolutely has "by Friday", and Ours already carries
repeating, so "a shared list has no time in it" is not true. What it is NOT is a capture-bar job: a
date turns a flat, always-visible list into a scheduled one, which needs a Later grouping, a rule for
what a dated row does when its day arrives, and an answer for two people whose devices are in
different timezones.

**RESOLVED 2026-08-12, one day later.** Melroy asked for exactly the thing this was waiting on, and
it was built whole as Tier 1: dated and repeating shared rows now surface on both Todays, the room
shows a row's day on the row, and the capture rests on Anytime with Today / Tomorrow / a date behind
the door. The column is load-bearing rather than dead. Left here as a record of the call.

### Parked: a "Finished" fold on the shared list (Ours)

Melroy asked (2026-11-20) when finished items leave a shared list. They don't: a ticked row stays
on the list, ticked, until one of you removes it. `stillOnList` in `client/src/lib/ours-merge.ts` makes
removal the only way off, and that is deliberate. Finished rows used to drop at midnight, for parity
with Today, and dogfooding killed it inside an hour: a row ticked on one phone vanished from the
other with no trace, which on a list two people share reads as "did they delete it?" Today's shared
strip is a different question and already answers it: a finished dated row stays, ticked, for the
rest of its day and leaves Today the next.

The cost is clutter. A list worked through for weeks (the shopping) gathers ticked rows, and
clearing them is by hand: long-press, Select several, Remove, with seven days in Recently removed.
The answer the code already names is a collapsed "Finished" fold at the foot of the room, never a
disappearance. What it must keep: every row in it can be seen on request, unticked and removed, it
names nobody, and both phones fold the same rows. Repeats stay in the working list, because their
tick counts for one day only. Open for then: closed or open by default, and whether the fold's label
carries a count.

**Trigger:** a shared list gets cluttered with finished items in real use (Melroy's own list, a
tester or a support note). Not before: a fold is one more thing to learn on a screen whose job is to
ask nothing of you.

**BUILT 2026-11-20, the same night.** Melroy's own list was the trigger ("I see items from a week+ ago. It irks
me."). Closed by default, no count, newest finish first. A row folds once its day has passed and THIS phone has shown
it finished, decided once per visit, so the August lesson holds. One must-keep above changed in the building: the fold
is per phone, not shared, because "this phone has shown it" is a fact about a device and a shared fold would hide a
row on a phone that never showed it (decision log 2026-11-20). Left here as a record of the call.

### Parked: finished rows still pile up on the shared list itself

The Finished fold keeps old finishes out of sight, not off the list. Only a removal takes a row off, so a household
that shops every week and never removes anything adds hundreds of rows a year, every one pulled on each 15-second poll
and drawn when the fold opens. Fine at today's scale. **Trigger:** a shared list passes a few hundred rows, a poll is
noticeably slow, or opening Finished means a long scroll. Clearing old finishes from inside the fold (as
tombstones, so Recently removed still holds them) would shorten the scroll but not the poll, because the pull keeps
every tombstone on purpose (`pullPair`). A slow poll needs a merge that can take a delta (the `pullPair` comment says
how) or a server-side purge of old tombstones.

### Parked: a sync under another screen marks the shared list looked-at

The room's reconcile marks the list looked-at (`markOursSeen`) on every successful sync, including one that runs
while the room sits under another screen (the hourly session refresh re-runs it) or with the app in the background.
Your person's changes merged then are never washed and never count toward Today's "!". Pre-existing, found by the
2026-11-20 review of the Finished fold, which no longer depends on the last look. Gating the mark on focus was tried
and reverted the same night: it left your own writes in `oursMine` whenever you left within a reconcile, which
silenced the "!" for your person's later changes to them. The proper fix stores each `oursMine` id with the stamp it
was written at, so a later change by your person still counts, and only then gates the mark. **Trigger:** a report of
a change by the other person that never lit the "!" or the wash.


### The tiering (re-cut 2026-07-25, evening)

*Second re-cut of the day, because the morning's Tier 1 finished by the afternoon. Two constraints frame it. **Hours are the scarce resource**, not ideas. And **the product is now production-ready**: web is live and taking money, both store builds are cut and sitting in queues, and nothing on this list blocks a launch. That changes the Tier 1 test from "what should we build next" to something narrower and more honest: **does the app currently tell the user something that is not true?** Everything else, however good, is a want.*

**Tier 1, must.**
1. ~~**Scheduling gets hands:** tap a future day on the Calendar to add to it.~~ **BUILT 2026-07-25** ("Add for this day" on any future Calendar day, reusing the capture path and the existing `due` field). The other half, set / clear a date on an EXISTING task, already lives on the held card's "Move to…"; the Backlog line claiming capture-only dating was stale.
2. ~~**Finish the "app comes to you" pass.**~~ **BUILT 2026-07-25** (part two: the onboarding hand-off now offers the daily reminder directly and mentions the widget where supported, sharing the one-ask-ever budget; the Repeating drawer says plainly that a repeating task is not a notification).
3. **Execute the two store launches** when the queues clear (promote the AAB on Google production access; the manual-release ritual on Apple approval). Not a build, and not in Melroy's hands, but it is the only genuinely time-sensitive thing here.

**Tier 2, should.**
4a. **Settle, the breathing room** — **SHIPPED 2026-08-01** (with What's New riding along): web live on doubledone.app, Android v22 (1.1.0) rolling to Play production, iOS 1.1.0 (build 16) through TestFlight to App Store review, the beacon counting from zero. Round-two device findings (TestFlight, same day) landed on `main` immediately after: an affirmation now FREEZES its colour for its whole display (it borrowed the live accent index and flipped mid-fade, Melroy caught it twice), the unguided cadence halved to 30-60s ("60-90 is too far apart... needs more kind stuff so people can relax"), and the affirmation set grew from four lines to seven, all four locales. Web carries these already; **the stores inherit them at the NEXT scheduled build — never burn a build for them** (Melroy's call). Originally: a regulation surface for the flooded-nervous-system moment that precedes every other tool. Decided: a blob that BREATHES (never bounces), a haptic breath, a toggleable paced breathing guide, sparse RSD-safe affirmations, silent v1 (no music), and **the room never locks** (the core free unlimited per the Rhythms self-care-is-accessibility principle; premium later buys scenes/soundscapes/a Lookback trace, never the door; the original 3-minute cut and the 3-5/month meter were both argued out on never-shame grounds). Design prompt ready at [`docs/design-source/breathing-room-design-prompt.md`](docs/design-source/breathing-room-design-prompt.md); next step is Melroy running it through Claude Design, then the build on the zip, the capture-door ritual.
4. ~~**Nudge expiry while the app is CLOSED.**~~ **BUILT 2026-07-26, rides v19 for device proof.** Not a config plugin in the end: `expo-notifications` exposes no `timeoutAfter` at any layer, so a `patch-package` patch (applied by the root `postinstall`, so EAS and CI get it automatically, and a failed apply fails the install loudly) teaches the native builder to honour a `timeoutAfterMs` field in the JS data payload. Each swept-class nudge now carries its own shelf life from `slotTimeoutsMs`: a Rhythm slot expires no later than the moment its next slot fires, everything else within 12 hours, and per-task nudges deliberately never expire (they are actionable, not come-back invitations). E2E AND-10. **Unverifiable off-device: the v19 build is the proof.**

**Tier 3, defer (each still has its trigger below).** The **Ailurcode studio LinkedIn post** (queued 2026-08-01): a studio-voice launch piece, deliberately NOT the personal-triumph angle of Melroy's own post; needs a smorgasbord of screenshots (scripts/screenshots.mjs regenerates the full set, both themes, plus the Settle room once merged). Trigger: Melroy's next content sitting, ideally after Settle ships so the room stars in it. Held-card refinements (tap-outside-to-dismiss, the wash fade); Close-the-day placement; custom lists and the someday inbox; extending Quiet past Today; calendar read; honouring an explicit step count in Break-it-down (a one-line prompt fix, take it opportunistically during any prompt pass); the comp-a-month-for-feedback grant path; exact-alarm reach beyond Rhythms; R8/ProGuard; the adversarial copy audit; the analytics centre; the Spanish native review landing back into `es.ts`; **premium Settle depth** (extensions only, never the door; full shape under Growth and monetisation).

**Tier 4, skip unless a trigger fires hard.** **"Sit with me"** (demoted from Tier 2, see below); weather-aware suggestions; web-push delivery for Rhythms (Phase W); realtime sync, Google one-tap and the web magic-link; **sharing a list with another person** (FIELD SIGNAL 2026-08-01: an early adopter asked for one list shared by two people, the strongest concrete use case yet: two tired people, one finite set of must-happens, never-shame by necessity. Still Tier 4 on cost: shared state means invites, permissions, conflict semantics and a second person's privacy, all before value lands. Trigger raised to: a SECOND independent request, or Melroy deciding that story is the wedge; if built, start as ONE shared list alongside the personal Today, never a merge of two people's whole days); over-the-air updates; the Tier-2 comfort settings (high contrast, font choice); the two MCP OAuth hardening follow-ups (both rated low). These are not bad ideas, they are ideas whose cost lands before their value does.

**"Sit with me" was killed on 2026-07-25, not deferred for time.** It sat at the top of Tier 2 as "the most differentiated thing left." A full thirteen-agent design pass ran and produced [`docs/design-source/ways-through-design.md`](docs/design-source/ways-through-design.md); Melroy then read the flows written out plainly and asked the question that ended it: *"this doesn't.....do anything though? what am I missing?"* He was right. Every door the companion offered (Break it down, Make it tiny, Move it, Let it go) already existed one tap away on the held card, and the single new one, "ask someone to sit with you", drafts a message for the user to send a friend. Body doubling is a real ADHD strategy and the insight was sound, but **an app cannot body-double you**, and what had been designed was a share sheet with a caring label. Full reasoning in the decision-log. The design pass still earned its keep: it found the Focus-picker scroll bug on the way past. Trigger to revisit: a real user saying the aloneness itself is the blocker in a way the existing doors do not address, which is a much higher bar than "this is a named strategy we do not cover."

**The one rule for the new constraint:** with limited hours, prefer the change that makes an EXISTING feature findable, or that stops the app promising something it cannot do, over the change that adds a new one. All three Tier 1 items obey that; most of Tier 4 breaks it.

**Quiet interface (Premium)**
- **Extend Quiet beyond the Today surface.** Quiet ships covering the whole Today experience (at-rest, capture, the held-state, the coachmark, the close-the-day wrap) plus the Settings toggle, which is where a user lives. Deliberately left on the Standard treatment for now: the transient focused overlays (Break-it-down, Strategise, the repeating / "Add to…" drawers, all built on the shared `ModalCard` card+scrim scaffold), the multi-select bar (now reached in BOTH appearances via the held card's "Select more" door, a brief non-quiet surface for an occasional bulk action, and a stronger judgment now that the bar is bulk-only), and the Lookback, Premium and Sign-in screens. Judgment call: a momentary "choose the steps" overlay arguably *should* stay a distinct focused card even in a borderless app, and the design handoff only covered Today + close-day + Settings. Trigger: Melroy tests Quiet and wants the modals / other screens quieted too, at which point give `ModalCard` a quiet variant (page-colour backdrop, borderless card) in one high-leverage change and do a dedicated quiet pass on Lookback.
- **Held-card refinements.** **Free manual reorder BUILT 2026-08-04** (the second "how do I re-order?" field report fired the trigger Melroy set the day before): a Move up | Move down split row on the held card, free for everyone since Pin is premium and a free user had NO ordering control; stamps the whole visible order through setSequence; deliberately not act-and-dismiss; the pin keeps the very top. E2E ORD-01, full reasoning in the decision-log. The held card appears instantly with the wash + inline actions. Deferred: the 120ms wash fade-in (an `Animated` value, needs a real foreground tab / device to verify, and instant is already the reduce-motion behaviour) and a tap-outside-to-dismiss overlay (dismiss is via Close, holding another row, or acting). RAISED 2026-07-17: tap-outside mattered less when the card was Quiet-only; it is now the ONLY single-task surface in both appearances, so it carries more weight. Trigger: the next on-device polish pass.

**Rhythms (recurring nudges)**
- **Exact-alarm reach beyond Rhythms.** The "Allow alarms & reminders" door lives in the Routines nudge-health block, which only renders when a Rhythm exists; a user whose only nudges are the daily reminder or per-task nudges never sees it. And per-task one-off nudges sit outside the resilience sweep (single-shot by design), so one armed inexactly before the grant stays inexact for its firing. Both accepted in the 2026-07-12 exact-alarm review. Trigger: a non-Rhythm user reports late nudges (add the door beside the Settings daily-reminder control), or task-nudge lateness reports (wire pending task nudges into the sweep from the tasks store).
- **Web-push delivery for Rhythms (Phase W).** Native local notifications ship at launch; cross-device web-push delivery is deferred. When built: a `rhythm_pushes` D1 table (endpoint + preset id + interval + window + tz, never task text), `sendRhythmNudges` on the existing hourly cron reusing the pure `rhythmDueAtHour`, and RFC 8291 payload encryption sending only the preset id (sw.js maps it to a canned string). Constraints to carry in: an hourly cron can only honour hour-level truth, and the native schedule (`rhythmFireTimes`, now minutes-granular) fires off the hour too, so a push either rides `rhythmSlotHours` (hour-level, accepting the coarser cadence) or the cron gets finer; the stored tz offset drifts across DST (store an IANA name or refresh on app-open); and the cron needs a per-hour idempotency key so a double-invoke never double-nudges. Trigger: native Rhythms have real usage AND web users ask for them.

**Growth and monetisation**
- **PHASE 1 BUILT on `premium` 2026-10-25 (see Now and next). Phase 2, the payer shift, is still to build. "A month on us", a free month of Premium for real feedback. DESIGN PROMPT WRITTEN 2026-10-25:** [`docs/design-source/feedback-month-design-prompt.md`](docs/design-source/feedback-month-design-prompt.md), with screenshots in `docs/design-source/feedback-month/`; waits for Melroy's Claude Design zip. **Decided the same day (decision log):** one rule on every platform, iPhone included, through the same server rail as the card-free month (Apple 3.2.2(x) allows rewarding in-app actions, and the card-free month is the 3.1.1 precedent; no code box ever); once per 180 days per signed-in account that is not Premium from any source, and every offer surface shows only when the server says the account can get one now (nobody is shown a promise that is not kept); a visible floor on Send (about three words) while a month is on offer, then a Claude check that stops only spam or a mash, passes anything borderline and any error, and with AI off the floor alone, nothing sent to Claude; every note reaches Melroy; a note that fails reads exactly like one that passed; the store rating card held off until the month ends (a stored date, not a session); the offer is a thank-you, never "real" or "earn" in its copy; a once-only card on Today a week after first open (needs a new first-seen stamp; nothing stores one today), free users only, never beside another one-time card, plus a permanent line in Settings; one calm line when the month ends (the app's first end-of-month message, for the card-free month too). **Phase 2, after:** people already paying get their next payment moved 30 days (Apple renewal extension, Play defer, a Stripe shift). **Pre-decided escalation:** a line in the next iOS build's review notes; if App Review rejects under 3.1.1, reply once; if they hold, switch iOS to an Apple Free offer code with auto-renew off (set up and sandbox-tested in advance). Never a second round, because the card-free month is worth more. **Paperwork with the build:** a privacy-policy line that Claude reads feedback (Melroy's OK first). **The brief, not the paragraph below, is the spec:** it carries the Today card's state table, the per-state lines above Send, the keyboard rule and eleven iron rules. **Decided 2026-10-25, the calls:** a "Want to talk for 20 minutes?" line in the thank-you links to Melroy's Google Calendar booking page (made the same day: Tue and Thu evenings plus Saturday morning, one a day, a 10-minute buffer, 24 hours' notice, 21 days ahead, Google Meet). The URL comes from build config, never a literal, and the privacy policy gains a line that the booking page is Google's. Gift cards: a A$30 Prezzee card emailed after each call. *(Superseded, kept for the trail: its "genuinely useful", "get a month free", one-time code and A$30-call wording are all replaced by the decided shape above.)* **Shape first agreed (Melroy, 2026-10-25: "I'm down"): comp a month of premium for feedback.** **The shape is decided (decision log 2026-10-25):** anyone who sends genuinely useful feedback gets a free month of Premium, a thank-you and never a contest; once a month, two or three of them are offered a 20-minute call with a A$30 gift card (paid user research). **Never tied to a store review, in words or links:** the grant says "thanks for the feedback", nothing about it opens a rating page, and reviews come only from the store's own card. About half a day: the 30-day grant below, a calm "Send feedback, get a month free" line in Settings beside the feedback form, and an owner way to grant it. Android needs its own look: the grant must never read as a price or a purchase there. *Owner path DONE (2026-06-26):* an email allowlist (the `COMP_EMAILS` Worker secret) makes listed emails always-premium with no Stripe charge, checked on the verified money gate, so the owner can sign in and exercise the live app for free. What remains is the per-feedback-giver grant: a 30-day comp entitlement (premium with a 30-day current_period_end, marked so it does not auto-renew and reverts to free cleanly) via a grant path (a one-time redeemable code, or an owner action keyed to a user_id) plus a calm place to ask for the feedback. ~~Trigger: when the feedback loop is wanted.~~ Triggered 2026-10-25.

- **Premium Settle depth (parked 2026-08-01, the day the free room was finished).** The settled law first, because it is the whole design constraint: **the free room never locks and never shrinks.** The breath, the guide words, the haptics, unlimited, forever; "Free, always" ships in the What's New card and the E2E suite carries it as a never-rule. Any premium Settle is an EXTENSION beside that room, never a meter on it, because a person mid-flood hitting friction on the calm-down tool is the app switching sides. What premium could honestly buy: more breath patterns (box 4-4-4-4, the 4-7-8, the physiological sigh), an optional soundscape (the original royalty-free-music idea, cut from v1 for silence on purpose), maybe longer guided arcs or scenes. The one hard design rule for any of it: **choice lives in Settings, set once on a calm day, never a menu inside the room**, because a flooded brain choosing between breathing techniques is a failed design. Also decided against right now on discipline grounds: Settle is the free tier's love letter (premium's honest logic stays "pay for what costs money to run or lands deep", the AI suite and the Scrapbook; Settle costs nothing per use and earns trust, retention and reviews instead), and there is zero usage signal yet. **Honesty note (caught by Melroy, 2026-08-01):** `settle.opened` / `settle.guide` / `settle.left` fire in the client, but the client `track()` sink is still structured console output with no network, so nothing off-device collects them; Settle never touches the Worker, so unlike the AI features it is INVISIBLE to the Analytics Centre. Reading this signal needed the small pseudonymous event beacon — **BUILT 2026-08-01, same day, on Melroy's "yeah build it"** (client sink swap behind a two-name allowlist + Worker `POST /event` with a closed server-side allowlist → D1 `app_events`, no user id, no IP, no content, settle.left deliberately uncollected so durations can never be derived; "The room" section on the Analytics Centre; a Feature-usage-counts section on the privacy policy; full reasoning in the decision-log). Ships with the Settle merge + the next Worker deploy. Trigger for the premium depth itself: real users asking for MORE of Settle (a second breath pattern, sound, "can I stay longer"); if it fires, the shape is "more rooms", free room untouched.

**AI, beyond the core**
- ~~**Meter the breakdown allowance.**~~ **DROPPED 2026-07-25, and the claim it was enforcing was deleted with it.** The plan had said for months that a "~10 a month" fair-use cap on Break-it-down was policy with no meter behind it, so the job was to build the meter. Checking before building found there was no policy: the number appears in **no** user-facing copy, not in `docs/premium.md`, not in the Terms, and nowhere in the code. It existed only in this document. So the work was never "enforce a promise", it was "introduce a restriction on something that has always been unlimited" on a live product with paying subscribers, for an audience where a takeaway lands especially hard. Melroy's call: delete the claim, keep the feature uncapped. Break-it-down remains protected against actual abuse by the `/decompose` origin gate, the per-IP rate limiter and the 100KB body cap, which is what the $25 Anthropic budget was ever exposed to. If cost genuinely becomes a concern, the first move is an alert on the D1 spend telemetry we already collect, so we would know before it mattered, not a limit nobody was told about.
- **Honour an explicit step count in Break-it-down.** When the user says "just 3 parts", the breakdown ignores it. The spine-friendly fix is a one-line prompt instruction ("if the person names a number of steps, use exactly that many"), not a new control. Trigger: the next prompt-tuning pass.
- ~~**"Plan my day."**~~ **SHIPPED.** Arranges today's tasks into a calm suggested order, propose-then-accept, distinct from Strategise and Break-it-down.
  - ~~**Ask how the day FEELS before sorting it (Melroy, 2026-07-25).**~~ **SHIPPED the same day.** One calm sheet asks three optional questions before the sort: energy (reusing the shipped chips), work-day-or-day-off, and indoors / out and about / either. Every answer optional, and tapping a chosen answer again clears it. An unanswered question sends nothing, because a default would be an assumption the model then plans a whole day around. Investigating first paid off: `/sequence` had **always** accepted an energy level and its prompt had always used it, while the client passed `undefined`, so a third of the fix was one argument. The prompt also gained a line forbidding it from remarking on how the person feels: it may use the context, never comment on it.
  - **The weather was decided AGAINST, and the reasoning is worth keeping.** "Let the AI figure it out" cannot work: a language model has no live weather data. Real weather means a weather API plus a location permission, a new data source and a new permission on an app whose spine is remove-friction, which is exactly why it sits at Tier 4. "Where are you?" is one tap, needs no API and no location, and the person knows their own sky better than a forecast for their postcode. **Indoor/outdoor was what the sort actually needed; the weather was only ever a proxy for it.**
  - Also shipped alongside: the proposed order can be **edited before it is used** (up / down / x per row, buttons never drag, because dragging is unusable with a screen reader and hard with shaky hands). Removing a row takes the task out of that plan only, never off Today.
- **Calendar read, then two-way calendar sync.** See the day's meetings to size Today, later sync tasks to Google / phone calendar (needs OAuth). Trigger: time-blindness needs calendar context (Melroy confirmed the two-way as wanted).

**Lists and collections**
- **Custom lists** (reference / someday collections that live outside Today, pulled in only when you act). Trigger: after the core loop, designed so it never turns Today into an everything-bucket.
- **A "someday" inbox** that demands no decision at capture. Trigger: with Custom lists.
- **Keep + expose Slices, with discretionary splitting** (decided 2026-06-27, see decision-log; built in the Tier 3 "actions 1-9" batch). Slices stays (a progress counter on ONE task; distinct from AI Break-it-down, which makes separate sub-tasks), but is taught and the capture hint sharpened, AND the slice count can be grown / edited on an EXISTING task. Governing rule: the split is entirely at the user's discretion (a 2-part task can become a 20-part task as they discover the parts), never auto-decomposed by the app, the manual counterpart to Break-it-down.

**Scheduling and deferral**
- ~~**Set / clear a date on an existing task**~~ Covered: the held card's "Move to…" (presets + a full date picker) re-dates any existing task; this line predated it and went stale. CLEARING a date back to undated has no dedicated control; trigger: someone reaches for it.
- ~~**Tap a future day on the Calendar to add a task to it.**~~ **BUILT 2026-07-25** ("Add for this day" on any future Calendar day, a one-off dated task via the capture path + the existing `due` field, never a drag-and-drop calendar).
- **Open question: an "outstanding" section of Today** (how persistent multi-day tasks relate to must-happen-today ones). Deferred on purpose in the decision-log.

**Sync, beyond v1** (v1 is tasks-only)
- Realtime updates, Google one-tap sign-in, a web magic-link, and syncing the moat completion-data to its own anonymised store. Triggers: the respective friction shows up, or volume makes the aggregate worth mining.
- **Sync `manualOrder` across devices.** DONE for `big` (2026-07-12: column applied by Melroy, sync.ts mapping + the merge's tie-seed shipped; the trigger fired when his reinstall lost the marks). `manualOrder` ("Plan my order") is now the one remaining local-only field: on-device it survives sync (the merge carries it), but the order does not follow the account. Same recipe if wanted: a `manual_order integer` column first, then the sync.ts mapping. Trigger: a multi-device user reports their plan-my-order arrangement not carrying over, weighed against per-device order arguably being fine.
- Sharing a list with another person. Trigger: a real second-user case, weighed hard against the team-tool trap the spec warns against.

**Post-launch user feedback (2026-07)**
Signal from early users in the exact target audience, captured so it does not evaporate in chat. Ranked, with triggers. Nothing here builds while the stores review; it batches into the first feature build after launch clears.
- ~~**Lookback becomes the calm forward view (Path C).**~~ **SHIPPED 2026-07-24** (both halves: the rested-screen count, and planned tasks on the Calendar). Original entry kept for the reasoning: Closing the day used to hide ALL future tasks (verified on device: a day closed with tasks due tomorrow and in three days shows neither), so a user cannot confirm a capture is safe and hits the "did I even add that?" anxiety the app exists to remove. The fix must NOT dump the Later list onto the goodnight screen: that re-loads tomorrow's weight at the moment of setting it down, breaking the close (the discipline of stopping). Instead: (1) a quiet COUNT on the rested screen ("3 things are waiting for the days ahead", a number, never a list, reassurance without carrying), tappable, opening Lookback; (2) extend Lookback's calendar to show PLANNED (future-due) tasks alongside completed ones, so the door has a payoff. This is the THIRD request pointing the same way (a tester wanted recurring tasks visible in a calendar; the "Calendar read / two-way sync" item above is the same instinct), so treat it as one workstream, not three patches. `upcomingTasks` already computes the data, this is presentation. Tier 2. Trigger: first feature build post-launch.
- ~~**Missed nudges must expire, never stack into guilt (SPINE).**~~ **SHIPPED 2026-07-24**: delivered Rhythm / daily / routine notifications are swept from the tray the moment the app opens (per-task nudges deliberately kept, they stay actionable). STILL OPEN, the harder half: expiring them while the app stays CLOSED needs a native `timeoutAfter` config plugin (see Platform and build). Original entry: Somebody came back to a backlog of missed reminders and felt guilty rather than helped, a direct never-shame violation, in the wild. Missed Rhythm / reminder notifications should collapse or expire quietly, never pile up and scold. Tier 2 (spine). Trigger: the next reminders pass, and do not let it wait long, it breaks the one rule that cannot break.
- **The "app comes to you" pass (delivery and discovery). PART ONE SHIPPED 2026-07-25**, the rest is Tier 1 above. The deepest finding: a churned-and-returned user asked for FOUR things that mostly already exist (a start-of-routine nudge [#49], the daily reminder, the Today home-screen widget [was disabled for a month on a misdiagnosis; **fixed and CONFIRMED rendering on device 2026-07-25**, so it is now a real lifeline to surface rather than a broken one], and morning task suggestions via Plan-my-day + energy matching) because the app is so calm its own lifelines are invisible, all opt-in, none surfaced. The increment is not features, it is defaults and an onboarding that explicitly OFFERS the daily reminder and the widget, plus clearer naming (a repeating TASK is not a NOTIFICATION; two things called "reminder" behaving differently is our problem). Spine-aligned (remove friction), and the honest answer to the week-six retention bar. Tier 2. Trigger: first feature build post-launch.
- ~~**Day-type context in "Plan my day."**~~ **SHIPPED 2026-07-25** as one of the three questions on the pre-sort sheet. A user wanted a morning "is today a work day or a weekend?" prompt that shortlists tasks; it folded in as a prompt input exactly as planned, alongside energy and setting.
- **Close-the-day placement.** On a long day the Close-the-day control sits far below the list and feels buried. A small layout consideration for the next Today polish. Tier 3.
- ~~**"Sit with me" (stuck-task companion; body doubling). HIGH VALUE, a tester's idea (2026-07-24).**~~ **NOT BUILT, killed 2026-07-25 on value grounds after a full design pass** (see the Tier 4 note above and the decision-log). The premise below still reads well, which is precisely the trap: written out as user flows rather than as a premise, every door already existed one tap away on the held card, and the one new door was a share sheet suggesting the user go find a human. Kept in full because the reasoning for stopping is the valuable part. Original entry: The founding insight extended: Break-it-down and Make-it-tiny change a stuck task's SHAPE, but sometimes the shape is fine and the ALONENESS is the blocker. Body doubling (someone present while you do it, not doing it for you) is a real, named ADHD strategy the app has zero coverage of. The design: a rare, quiet, dismissible offer on a long-lingering task ("Want a hand starting this one?", linger already computed via createdAt for celebrations), opening a small never-shame menu of doors: Too big? -> Break it down / Make it tiny (existing, re-offered at the moment of stuckness); Hard to start alone? -> "Ask someone to sit with you" with a pre-drafted share message (the app NORMALISES asking for a buddy, it never provides one, dodging the two-sided-marketplace trap on the not-building list); Not needed any more? -> Let it go, guilt-free; Just not now? -> Move it / Someday. THE SPINE RISK, written down so it cannot be fumbled: "what's stopping you?" pointed at an old task is one wording away from shame. Never show the task's age pre-completion (linger is celebration-only today and stays that way), one task at most, rare cadence, never on a heavy day, "don't ask about this one again" always available. Invitation, never interrogation. Moat: which door was chosen and whether completion followed extends the completion flywheel to human strategies. Tier 2, its own increment with a dedicated copy pass. Trigger: the increment after the Tier 1+2 feedback wave.
- **Weather-aware suggestions.** Charming (sunny → laundry, rainy → indoor jobs) but a new data source and permission against the remove-friction rule. Tier 4, or one day a single context line inside the Plan-my-day prompt, never a standalone feature. Parked.

**Payer feedback (2026-11-10): see today without opening the app, a weekly list, reminders you chose**
One payer answered six questions at length. Conclusions only, since the repo is public. Their principle: don't nag, but do remind, and some things are more urgent than others. That is "Hold me to it"'s founding line (the app never nags uninvited, it keeps agreements you made), reached independently.
- **Already exists, no build:** Remind me and Hold me to it cover their urgent things, and Move to → Next week parks a general one. Both went in the reply. This is the third time users asked for doors that already exist (see "The app comes to you" above): per-task reminders were rarely set in the 60 days to 10 Nov, against far more held-card opens.
- **Gap 1, a silent "today" notification (Android).** **MERGED 2026-11-11 (PR #15, `be86580`) as "Today in your notifications" (Android 8 and later), with the Worker deployed for its counters (`ed39471d`, rollback `5389bfa1`). Nothing changes on the web but the privacy pages' counter line. Built 2026-11-10 on branch `feat/today-glance`, reviewed and fixed the same night, then a skeptic pass and two verifiers before the merge (the app now forgets its own take-downs rather than stamping them). Built 2026-11-15 into Android 1.10.7 versionCode 41, the first build carrying its patch (versionCode 40 linked expo-notifications prebuilt), and awaiting the device pass: AND-12 to AND-22, SET-19 to SET-23, DEL-11, TEL-04 and PRV-05 (decision log, the same day). The new privacy lines and the Worker deploy for the counters are Melroy's. One call waits on Melroy after the device pass: whether a phone restarted before the hour and first unlocked after it should lose that day's list (the decided rule read literally, AND-22). Settled before the PR: from 9 pm Settings says "Pick a time before 9:00 pm for this one.", and the glance comes back the same day after Reopen, an untick or a new task, because only a swipe keeps it away.** Wanted: visible whenever they pick up the phone (shade, status bar, lock screen), never a sound or vibration (an app that buzzes gets all its notifications silenced), and on only by choice. The shape after a read-only feasibility pass and two skeptics:
  - a third choice on the daily-reminder row: Off, a nudge at your hour, or stays from your hour until done;
  - daytime only, gone by 21:30, nothing overnight;
  - titles in Today's own order, then "and more", never a count;
  - DEFAULT importance with no sound, vibration or badge, plus only-alert-once (LOW is hidden from the lock screen by default);
  - it leaves on Goodnight, when all is done, or on an empty day, and a swipe means not today.

  About 4 days: a few more lines in the existing expo-notifications patch, no foreground service, no new permission. It ships with the widget truth fixes below and with on/off and widget-placed counters. Lock screens: Samsung allows no other apps' lock screen widgets (Good Lock's LockStar may, untested) and shows notification icons only by default. A Pixel on Android 16 QPR2 or later has a lock screen widget page our widget should qualify for (untested). Trigger: Melroy's word. Then one production-profile Android build on its own closed track for the payer (never Internal, where our own test builds land), a week after the R8 release reaches 100%, promoted unchanged to everyone after 14 days switched on.
- **Gap 2, a weekly list for things with no day** (their examples were errands with a soft horizon). Wanted: a this-week list kept apart from urgent things, rolling over to next week, with an end-of-week recap. Direction: "This week" and "Next week" inside Later, off Today's count, rolling over silently. The recap happens in the app on the first open after the week ends, leads with what got done and never lists what didn't. Not a scheduled push, which cannot check the week when it fires (why the Saturday keepsake line was killed). Touches Today, Later, Move to and the add panel, all frozen until 3 Jan. Trigger: a December picture shown to the payer as options. Build only if three independent asks or a counted signal open the gate. Proposed counters: undated tasks still on Today after 7 days, and Move to by preset (not counted today).
- **Gap 3, a reminder chosen at capture, at a time** ("an hour before", like a calendar). Remind me offers only relative times, and only from the held card. A time choice, plus a Remind me door in the add panel, would cover it without giving tasks a time of day. Frozen screens, so after 3 Jan. Trigger: with Gap 2's design pass.
- **Truth bugs found on the way** (fixes the freeze allows): ~~the widget lists tasks in saved order, not Today's pin, drag and hold order; Goodnight, Reopen and sync never refresh the widget (only `stampAndSave` does), so it can show an open day after Goodnight until its 30-minute tick~~ **both BUILT 2026-11-10 on branch `feat/today-glance` with Gap 1, awaiting the same review, Android build and device pass (AND-18): the widget lists open tasks in Today's own order, and the storage change notice refreshes it after every save.** Still open: on a Sunday, Move to → This weekend lands on the following Saturday (`nextWeekday` in `client/src/lib/day.ts`, read from the code, not seen on a phone). Its trigger was "with Gap 1", which was built without it, so it waits on Melroy's call. The same helper's other edge, read from the code on 2026-12-01: on a Saturday This weekend resolves to today, so a task already on Today does not move while the sheet says it will. And the move sheet's "{count} tasks move to the day you pick." counts selected repeats, which the move skips without a word (`moveIds` in `client/src/app/today.tsx`).
- **The widget's "+{count} more" line is a count in view all day** (`widget.more` in the five catalogs, drawn by `client/src/widget/TodayWidget.tsx`), against the rule Today in your notifications was built on: a number sitting there all day reads as a debt on a bad day. The glance says "and more" instead. Not changed with Gap 1, which fixed only the widget's order and freshness, and the decision log names it as the known exception. Trigger: the next widget pass, or Melroy's word. The change: the same "and more" words as the glance, in all five catalogs, with AND-05's expected text.

**Payer ask (2026-11-28): keep work tasks apart from home tasks**
A payer asked for a way to keep work tasks apart from home tasks, with search by tag as their fallback. Their moment: at work with a few spare minutes, they want to clear the work tasks without reading past every home one. Conclusions only, since the repo is public. A review on 2026-12-01 (five readers, eight workaround checks, five designs, three judges) read the code behind everything below.
- **What works today, and only partly:** drag the work tasks to the top by the six-dot grip. It is free, kept on that phone, and the glance and widget follow it. It orders and never hides, and every new task lands at the bottom and needs its own drag (so do new steps, and a repeat that was not on Today when the order was last set). A word at the start of work titles makes the boundary easy to scan, though Break it down's steps drop it. Plan my day's Work day is NOT a workaround: its prompt puts work tasks "in the working hours and personal ones around them" and sends no time of day, so a home task can still come first.
- **The tally:** the second recorded outside ask of this shape. The first, in July ("work day or weekend?"), shipped as an ordering input to Plan my day, and its record is mixed (this plan credits a user, the decision log Melroy's own feedback). Below the three-asks bar.
- **Direction if the gate opens (proposed, Melroy's call):** a Work view. One fixed mark per task and two words above Today's list, Everything and Work, one tap between them. What is added while Work shows is work, and steps take their big task's side. The view goes back to Everything each morning and at Goodnight. It only changes what is drawn, the way Tuck does, so the weight words, Lighten, Close the day, the glance and the widget keep reading the whole day. Free, by the Quiet ruling. The first version keeps the mark on the phone, a local-only field like `manualOrder`: no migration, no Worker deploy, no API change, and fully reversible. A synced column only once the view has earned it.
- **Before any build:** a decision-log entry that excepts one fixed Work mark from "No folders, tags, projects" (the stopping list below), or Melroy's no. Then the review's must-fixes. The Right now slot stays clock-only. The switch never removes itself. The Add button says where a task will land. Every reorder writes through one splice, so a drag inside Work cannot wipe the hidden rows' order (`setSequence` clears `manualOrder` off every task it is not given). Select all acts only on what is on screen. The pin, the held task and an open card show in both views.
- **Decided against:** places you name (a naming sheet is the user-managed structure the decision log rules out), hashtags in titles as the key (a typo, a rename or an AI-written title silently drops a task out of the view), and a fold hung on Plan my day's Work day (Premium and AI only, a daily ritual, and it would change a shipped answer for everyone). Runner-up: a Find room on the Menu, a search over open task names. Cheapest, touches no frozen screen, and fills the real gap that the app has no search, but it answers the fallback rather than the ask and needs a word typed into every title.
- **Trigger:** a third independent ask, or a counted signal (the Work day answer could be counted on `/sequence`, which logs only count and energy today). The December picture goes to the payer with the deciding question: home tasks out of sight at work, or just below the work ones? If just below, the drag answers it and nothing is built.

**Legal**
- **The lawyer's list** (started 2026-12-06, so the questions waiting on a lawyer live in one place). The questions are in the private notes. Trigger: hiring a lawyer, or a question from a user or a regulator.

**Platform and build**
- **Four more writes stamp a task nobody edited** (found 2026-12-01 by the review of the reorder fix, decision log the same day). Each can undo an edit made elsewhere that this phone has not pulled yet, and each is narrower than a reorder was. (1) The Ours settle closes a linked copy at the current time on a visit or a warm resume, where a stamp from the row (`updatedAt + 1`) would do. (2) setPin stamps the task whose pin it displaces: stamp it from its row instead, and decide what a leftover older pin should do. (3) Multi-select's Mark as a lot and Move to stamp selected rows whose value does not change: return those rows untouched. (4) The held card's editor writes back the title it opened with when a sync landed mid-edit: write only a field whose draft changed. The rule each would follow: a write that changes nothing the server keeps never stamps. Trigger: a report of a tick, a removal or a rename coming back, or the next pass on sync.
- **Settings still says AI where apps now count too** (2026-12-27): "AI agent access (MCP)", and "Disconnect AI
  connectors", which ends apps as well. The guide and the privacy copies say so in words. New labels need five
  languages and reach the phones with a store build. Trigger: the next copy pass on Settings.
- **A smaller permission for apps, and ending one app at a time** (2026-12-27). Every sign-in can do everything the API
  can, deleting included, and Disconnect ends them all at once. Fine for an app somebody writes for themselves. Trigger:
  an app somebody makes for other people, or a second person asking.
- **A Supabase blip still tells an AI connector its sign-in is over** (2026-12-27). The task API now answers "try again in a
  moment" when custody can't reach Supabase, but `/mcp` still answers the `401` that makes Claude or ChatGPT ask the
  person to sign in again. `resolveAccess` already knows the difference, so the fix is the calm line `/mcp` uses when a
  check fails. Trigger: a connector that asks somebody to reconnect out of nowhere, or the next change to `mcp.ts`.
- **MCP OAuth hardening follow-ups (from the 2026-07-07 security pass, both rated low).** (a) `/register` (dynamic client registration) is unauthenticated by design so real connectors can self-register, but has no per-IP rate limit, throwaway-client registration spam is possible (KV cost only, no access gained); add an OTP_LIMITER-style cap if it is ever abused. (b) ~~Orphaned `mcp_grants` custody rows.~~ **DONE 2026-12-27** (`2aeec85`): the :00 tick deletes a row 31 days after its sign-in. Trigger for (a): real registration abuse.
- **iOS via TestFlight (started 2026-07-05; first build UPLOADED 2026-07-12).** Apple Developer enrolment DONE; iPhone 16e set up (AppleCare+ transfer declined by seller, accepted); ios config DONE; EAS iOS credentials DONE (app + share-extension targets, no APNs key, local notifications only); first production build (v1.0.0 build 2) submitted to App Store Connect 2026-07-12 (ASC App ID 6790136615, the EAS Submit API key on EAS servers so later submits run headless); TestFlight internal invite received. The staged path: (1) device arrives -> the day-one checks (fresh Hello screen, Parts & Service history, iOS update, screen protector; ask the seller about the prepaid AppleCare+ transfer, if it transfers, an ~A$45 Apple screen swap makes it mint). (2) `eas build -p ios --profile preview` + `eas submit` -> TestFlight internal (no 12-tester gate). (3) The platform pass: safe areas, notification permission flow, the living background, share-intent (the expo-share-intent iOS extension is the likely first-build snag: it may need an appGroup), gestures. (4) THE PREMIUM DECISION: **MADE 2026-07-15, and it went the other way.** Apple IAP ships from iOS v1 via RevenueCat, parity-priced, absorbing the 15% ("15% of 0 is 0"). The old plan on this line (hide every purchase path under Apple 3.1.3(b), IAP only once iOS revenue justifies the cut) is SUPERSEDED, see `decision-log.md` 2026-07-15. The build work is outstanding and gates the listing. Trigger for the public App Store push: Android production access granted (the closed-test clock), never both launches in flight at once.
- **R8/ProGuard + the deobfuscation mapping.** Enable `enableProguardInReleaseBuilds` via expo-build-properties, add the React Native keep rules, smoke-test every flow on device (R8's failure mode is a feature silently dying at runtime), and upload the generated mapping file with each AAB. Prize: a few MB off the app plus readable crash traces if we ever obfuscate; also silences the Play Console's "no deobfuscation file" nag, which is cosmetic today because Expo doesn't obfuscate by default. Deliberately NOT done mid-closed-test (code-stripping risk for a cosmetic warning is the wrong trade). Trigger: app size starts to matter for listing conversion, or production-launch prep begins.

**Internationalisation**
- The full sweep SHIPPED 2026-07-04 (721 keys, en/it/es/fr catalogs, every screen wired, region-aware dates, the Android 13+ per-app language picker). Remaining: the Spanish native review lands back into `es.ts` (spreadsheet with the reviewer); an Italian and a French native pass someday (drafts ship behind per-key English fallback meanwhile); localised store listings if those markets are ever pursued deliberately. Trigger: each reviewer's availability; store listings only with a real market push.

**Platform and distribution**
- Over-the-air updates (refresh without a reinstall). Trigger: reinstalling per change gets old.
- (Play Store and the transactional email sender are tracked under "Now and next".)

**Settings and personalisation**
- Tier-2 settings: high-contrast mode, a reminder-time picker, a serif-vs-plain font choice, a deeper low-stimulation mode. Each adds surface, so each waits for a real ask. Trigger: a user asks.

**Polish and tech debt**
- B1 follow-on, a Lookback "a big one" tag on finished rows; an `onAccent` token for the white accent-fill literals; a real italic foot-phrase variant; relocating or contextualising the Routines entry (a morning card on Today); investigating the expo-router "multiple renderers" dev warning. Each is defensible as-is; trigger is a reason to touch the surface.
- Feedback follow-ups: optionally log notes to D1 as a durable backup, and swap the sender to Resend if support@ needs to be the literal To. Trigger: feedback volume or deliverability matters.

---

## The discipline of stopping (deliberately not built)

The restraint is the product. These are not gaps; they are guardrails to defend.

- **No streaks, points, or leaderboards.** Rejection-sensitive dysphoria makes a broken streak a reason to quit.
- **No folders, tags, projects, or deep customisation.** It feeds OCD perfecting and ADHD organising-as-avoidance; the no-settings spine is the feature.
- **No social or sharing by default** (sensory load and RSD).
- **No variable or surprise rewards** (autism needs predictability).
- **No AI that silently reorganises.** Always propose-then-accept; demand avoidance is real.
- **No feature whose every door already exists elsewhere.** If writing out the user flow produces a menu of actions the app already offers one tap away, it is a re-packaging with a new name, and it costs a surface, a copy pass and a set of new failure modes to buy nothing. Learned the expensive way on "Sit with me" (2026-07-25), which reached a full design pass before the flows were written out plainly and the answer became obvious. **Write the flows before the design, not after.**

The one deliberate exception is the Settings page, scoped strictly to comfort and access (theme, text size, motion), never open-ended configuration.

---

## Principles (carry into every session)

- **Today is finite and achievable** is the spine. The home is Today, sized to be doable.
- **Never shame the backlog.** Celebrate closing old tasks, never punish their existence.
- **Near-zero maintenance.** Remove friction, never add a setting. The retention bar is week six.
- **Telemetry before traffic.** Instrument completion outcomes from the first AI feature; the moat depends on it.
- **Solo, direct to main, Claude handles git, never `--no-verify`.**

---

## Privacy

Privacy by architecture, not by policy promises. The app runs fully without an account; the only PII it ever holds is an email, and only if you choose to sync or add yours to a note because you want a reply.

- **Local-first, anonymous-first.** Every feature works on-device; nothing leaves unless you sync or use an AI feature.
- **The only PII is an email**, for a passwordless one-time sign-in code, or for our reply when somebody adds theirs to a note. No name, phone, location, contacts, ads, third-party trackers, or data selling.
- **Isolated by RLS.** Supabase scopes every row to its owner.
- **Secrets stay server-side.** The Anthropic key lives only in the Worker; the client ships only the public Supabase key; the service_role key is never used.
- **AI egress is disclosed.** Break-it-down, Combine, Strategise, and Sort send the typed text to Anthropic and the Worker keeps a pseudonymous copy (no identity) to improve the features. Stated plainly in the policy and at the point of use.

Remaining triggers: remote-clear a device whose account was deleted elsewhere; enforce aggregation when telemetry graduates to a real sink; keep the policy in step with Anthropic's current data terms. Full posture in the in-app policy and the decision-log.
