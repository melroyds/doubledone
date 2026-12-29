# DoubleDone, Google Play submission pack (2026)

Assembled June 2026 from a readiness audit (Data Safety form, current 2026 Play policy verified by web
search, refreshed listing). This is the current source of truth. It **supersedes
[play-store-release.md](play-store-release.md) section 6**, which wrongly marks closed testing as optional.
Work the "Before you can submit" list during the 14-day closed-test window, nothing here blocks starting
the test.

**Updated 2026-07-12** for the versionCode 11 release (the production AAB cut from git tag `android-v11`):
the "Before you can submit" items are done and dated below, the What's-new copy is current for v11, and the
exact-alarm posture changed (see the standing checklist). The listing copy itself is live and unchanged.

---

## The timeline reality (read first)

Google requires a closed test before a **new personal account** can publish to production:

- **12 testers, opted in for 14 consecutive days**, before you can apply for production access. (Was 20;
  cut to 12 on 11 Dec 2024.) Keep 12+ opted in throughout: per Google an uninstall does NOT drop an opted-in
  tester, but falling below 12 stalls you, so recruit a buffer. Google now measures **engagement**, so testers
  should actually open and use the app over the two weeks, not just install once.
- The `$25` individual signup is a **personal** account, so this applies. Budget **~3 to 4 weeks** to
  production, then a 1 to 3 day review. It is uncompressible and is the dominant launch-date driver.
- Organisation accounts are exempt but need a D-U-N-S number (up to 30 days), so that is not faster for you.

**What to do now, in parallel: line up your people.** Collect ~14-15 Gmail addresses (a buffer, since some
never follow through). That is just a list, no Console action yet. Your partner, friends, and the ADHD / OCD
people you built this for are perfect, and engaged daily users by nature.

**The opt-in itself happens only AFTER the app and the closed-testing track exist** (you cannot opt testers
into a track that does not exist yet). Order: create the app, upload the AAB to a Closed-testing track, add
testers or share the opt-in link, then each tester clicks "Become a tester" and installs. That click is what
counts and starts the 14-day clock. Full sequence in "Who does what" below.

**How the 12-for-14-days is verified:** not manually. Testers join through Google's own system, so the Play
Console counts and timestamps every opt-in for you. The dashboard shows your live count, the production-access
flow checks the criteria itself, and you just describe your testing in a short questionnaire. No screenshots,
no evidence to submit.

Avoid the "12 testers fast / tester farm" services that flood search results. With Google now measuring
engagement, paid fake testers are a flag risk, and you do not need them.

---

## Before you can submit (the real to-do list)

### 1. Privacy policy: disclose the rate-limit IP. *Done 2026-06-28: the line is live in both policy copies, the 24h purge is real.*
The audit found the **only** Data-Safety-vs-policy gap: the premium scrapbook route briefly logs the request
IP (24h) for abuse rate-limiting (`server/d1/schema.sql` scrapbook_log, write in `server/src/index.ts`), but
the policy leans hard on "no IP". The specific "no IP" claims it makes are true, but this log is never
mentioned, and a mismatch is an automatic rejection. Fix: add one line to **both** `client/src/app/privacy.tsx`
and `client/public/privacy.html` (kept in sync), under "Keeping the service running":

> To stop abuse of the AI image keepsake, our systems briefly note the network address a request came from,
> for no more than 24 hours, never tied to your account.

Then also **prune scrapbook_log rows older than 24h** (currently they are only filtered by query, not
deleted) so retention matches the claim. Belt-and-braces: widen the policy's AI-features list to "such as
Break it down, Sort, Combine, and the photo scan" so no reviewer thinks an undisclosed feature sends data.

### 2. Pin target API 36. *Done 2026-06-28, pinned via expo-build-properties, riding every build since.*
`app.json` pinned no `targetSdkVersion`, so it inherited the Expo SDK 56 default (API 35). From **31 Aug 2026**
new apps must target Android 16 (API 36). Pin it now via `expo-build-properties` (SDK 56 supports it) so the
launch build is already on the soon-mandatory level and no forced mid-launch rebuild can happen. About half a
day plus a device smoke-test. (Android 16 also brings the 16 KB page-size requirement, the smoke-test covers it.)

### 3. One-time AI consent before the first call. *Resolved 2026-06-29: a point-of-use line, not a modal.*
You are 90% there: capture names Claude, the handoff line is honest, AI-off stops every call before it fires,
and the app is fully usable AI-free. The gap Google's late-2025 third-party-AI guidance prefers: AI is **on by
default**, so the first call can fire on a tap to "Sort for me" rather than a dedicated tap-to-accept. Cheap
insurance (~a day): a one-time card naming Anthropic / Claude before the first AI call, with "Use AI" and
"Stay offline". Debatable, the tap on "Sort for me" with the disclosure right above it arguably already
counts as the affirmative action. Worth a decision, not urgent.

*Resolution (2026-06-29): Melroy chose the point-of-use line. A faint line above the AI actions reads "Sort
and Break it down send what you type to Anthropic's Claude", shown only when AI is on and there is text.
Escalate to a modal only if a reviewer ever flags it.*

### 4. The standing checklist
- Privacy URL returns HTTP 200 in an incognito browser (it is static HTML, just confirm after the deploy).
- Update the policy "Last updated" date to the submission date.
- Account verification complete (done).
- Exact alarms, current posture (versionCode 11, 2026-07-12): the app declares **`SCHEDULE_EXACT_ALARM`
  only**. `USE_EXACT_ALARM` stays out, it blocked the 2026-06-29 release because Play reserves it for
  alarm-clock and calendar apps. If the console asks for an exact-alarm declaration, the answer is
  **user-set reminders as core functionality**. POST_NOTIFICATIONS declared as before. Full text and the
  why-trail in play-store-release.md 5a/5b.

---

## Good news (no action needed)

- **The generative-AI content policy does NOT apply.** It targets apps whose purpose is generating content;
  DoubleDone uses AI to improve existing features, which is excluded. (Updated 2026-07-12: the keepsake
  gained a share action on 2026-07-11 and now shares as a captioned page, so "keep it private" no longer
  describes the app. The exclusion still holds, a user sharing their own week's record does not make image
  generation the app's purpose. The listing guidance stands: never market DoubleDone as an AI image
  generator.)
- **Correction (2026-09-27): the external Stripe checkout was never fine on Android.** This bullet used to
  say it was. Play rejected 1.5.1 on 2026-09-26, and the Payments policy (sections 2 and 4) forbids leading
  an Android user to any payment method but Play Billing, in the app **or in the store listing**. The
  Android app is now consumption-only (Path C): no price, no purchase, no outside-purchase line anywhere,
  in the app or the listing. Premium bought on the web or an iPhone still works after sign-in, and the
  card-free month is still offered. Full reasoning in [play-store-release.md](play-store-release.md) 5d,
  the resubmission steps in its section 10.
- **The data footprint is small and clean** and matches the privacy policy on everything except the one IP
  line above.

---

## Data Safety form, exact answers

Encrypted in transit: **YES** for everything (TLS to Supabase, the Worker, Anthropic, Stripe). Data deletion:
**YES**, in-app (Settings, the `delete_account` RPC cascades) and by email; use `doubledone.app/privacy` as the
data-deletion URL. No ads, no third-party analytics/trackers, no advertising ID.

> **ACTION REQUIRED before the next AAB ships (added 2026-08-01):** the app-event beacon (Settle usage
> counts) is the app's first opt-in-free collection, and the live Data Safety form does not declare it.
> Add the **App activity > App interactions** row below in the Play Console BEFORE promoting any build
> containing the beacon (v22+). Google cross-checks the form against the policy URL and app behaviour;
> the policy already discloses it (doubledone.app/privacy, "Feature-usage counts"). **Corrected 2026-10-19:**
> this line used to say Apple's label needed no change because ASC already declared Usage Data > Product
> Interaction. It did not: the App Privacy page, published in July, listed five types and no Product
> Interaction, so 1.7.0 and 1.8.0 shipped the counts undeclared on iOS. It was added at the 1.9.0 console run
> (Analytics, not linked), with Photos or Videos, Customer Support and Name. Never trust this doc over the console.

> **Compared with the console line by line on 2026-12-28.** Three answers were changed that evening, and Google
> had them live by the next morning: Photos (not processed ephemerally), Other user-generated content (Analytics added) and Device or other
> IDs (required, as the 1.7.0 plan had it). Google hides anything answered as "processed ephemerally" from the public
> store page, so a row missing there can still be on the form: read step 4, Data usage and handling.

| Data type | Collected | Shared | Optional? | Purpose | Note |
|---|---|---|---|---|---|
| Personal info > Name | Yes | No | Optional | App functionality | Added 2026-10-19: the name a person gives themselves on a shared list (Ours, `pair_members.label`, at most 40 characters, "me" by default), stored with the account and shown to their partner. Not processed ephemerally. |
| App activity > App interactions | Yes | No | **No** | Analytics | The feature-usage beacon (2026-08-01): opening Settle sends the feature's name (plus the guide's on/off) to our Worker, stored as an event name + the DAY only. No user_id, no IP stored, no content, closed server-side allowlist, not optional (no setting, by design). Disclosed in the policy's "Feature-usage counts". The active-device counts (2026-11-27: the app was opened today, this week, on a new install, in its sixth week) are the same type and purpose, so the form needs no change. |
| Personal info > Email address | Yes | No | Optional | Account management | Only if the user turns on sync. OTP sign-in, no password. Supabase (Sydney). Deletable in-app. |
| App activity > Other user content (task text) | Yes | No | Optional | App functionality, Analytics | Two opt-in flows: sync (to Supabase) and AI (to Anthropic). Not "shared": Google does not count a company that processes data for us and on our instructions. AI off = nothing sent. Analytics since 2026-12-28, for the pseudonymous AI-call copy in D1 that improves the app (no user_id, no IP). Since 2026-07-12 the weekly scrapbook keepsake (a short caption derived from finished tasks, plus its image link) also syncs to Supabase under the same sync opt-in. |
| Photos > Photos | Yes | No | Optional | App functionality (OCR scan) | Premium photo-to-tasks. Sent to Anthropic (vision), and we never store the image. Only on explicit action, AI on. **Not processed ephemerally** (corrected 2026-12-28): Anthropic deletes what it gets within 30 days and can hold flagged content for up to two years, as the policy says. |
| Financial info > Payment info | **No** | No | n/a | n/a | Not collected: since 1.7.0 (Path A) the Android app sells through Google Play Billing, and Google takes the card. Changed 2026-09-27 with Path C from "collected and shared" (the Stripe link-out era); it stays No under Path A. |
| Financial info > Purchase history | Yes (from 1.7.0) | No | Optional (nobody has to buy) | App functionality, Account management | Path A: the store's record of a Premium purchase, held by RevenueCat and our D1 entitlement row, kept after an account is deleted for tax and refunds (disclosed in the policy's "Payment events"). Declare it in the SAME batch as the 1.7.0 release, not before. |
| Personal info > User IDs | Yes (from 1.7.0) | No | Optional | Account management, App functionality | Path A: the DoubleDone account id goes to RevenueCat on every sign-in, so a purchase belongs to the account. |
| Device or other IDs (RevenueCat install id; push endpoint; rate-limit IP) | Yes | No | **Required** (from 1.7.0) | App functionality; deliver reminders; **security/anti-fraud** | From 1.7.0, RevenueCat is configured at launch for EVERY user, so its anonymous install id makes this row Required (it was Optional when it was only the push subscription). Push subscription only if reminders enabled (no user_id, no task text). The scrapbook rate-limit IP is the item in to-do #1. Declare the security use, not silence. |
| Location / Contacts / Health / Messages / Calendar / Audio / Files / Web history / Installed apps / Crash logs | **No** | No | n/a | n/a | Explicitly NOT collected. The audience is ADHD/autism/OCD, but the app collects no health data. **Location stays No with the assistant's time zone (2026-11-02, #24):** an account that connects an AI assistant keeps the NAME of the device's time zone (such as Australia/Melbourne, in Supabase `user_metadata.tz`) so the agent works on the same day as Today. It is read from the device's clock settings, not from any location permission or service, it is kept only for people who connect an assistant, and it goes on disconnect or account deletion. A time-zone name from the clock settings is not a position, so it is not Approximate location. Disclosed in the policy's "Connecting an AI assistant". |

> **One answer changes with the first Android build after 1.10.9 (2026-12-28).** From that build the note screen says
> "Want a reply? Add your email to your note." On **Personal info > Email address** add the purpose **App
> functionality** beside Account management, and keep it **Optional**, since the person chooses each time. The note
> itself is Other user-generated content, already declared. Nothing changes on the form before that build is out.

> **Android's own backup is not collection by us (2026-11-27).** The app leaves `allowBackup` at Expo's default
> (true) with no backup rules, so Android's backup copies its local data, tasks included, into the user's own Google
> account backup. Our code sends nothing for it and we never receive it, and from Android 9 with a screen lock set it
> is end-to-end encrypted. Play defines collection as transmitting data from your app off the device, exempts data
> that is end-to-end encrypted, and its help page does not mention OS backup at all, so nothing is declared for it.
> That is our reading, not Google's ruling. The privacy policy names the backup in "On your device by default".

---

## Store listing, paste-ready

**Title** (<=30): `DoubleDone: ADHD To-Do List`

*Changed 2026-10-19 (Melroy's call 6): the same name as the App Store, so one name serves both stores. Play
searches the title hardest, and `DoubleDone` alone named nothing anybody searches yet. Pre-decided fallback
if Play flags it: `DoubleDone: Calm To-Do List`, with ADHD kept in the short description. At the console,
also confirm App content, Health apps still fits: the title names an audience, not a condition being
treated.*

**Short description** (<=80): `A calm to-do list for ADHD, autism, OCD and overwhelm. Nothing is ever overdue.`

**Full description** (<=4000). *Rewritten 2026-08-16 for 1.3.1. The previous copy is in git history; it
was two months stale in five ways, and the audit that found them is worth repeating before any future
release. **Ours was absent entirely**, so a listing for a release about a shared list never mentioned
one. The **scrapbook was listed as Premium-only** when there is a free monthly one, which under-sold
the free tier. The **Premium list named six of nine** features (no Pin, Quiet, Plan my day, or energy
matching). **Settle and repeating tasks** were missing from the free list. And the trial read "30
days" where the app says "a month" everywhere. Rule for next time: diff this against
[premium.md](premium.md)'s wall and the live paywall catalog before shipping, not after.*

*Cut 2026-09-27 for Path C (the Android app sells nothing, see
[play-store-release.md](play-store-release.md) 5d). The whole PREMIUM section went: its heading, the
nine feature bullets, the trial and A$ price line, and the "billed through Stripe web checkout, not
Google Play" line. So did the one paid-only feature named elsewhere, photo scan in the AI paragraph.
The listing now names no price, no paid-only feature and no outside way to pay, and
`node scripts/check-listings.mjs` fails if any of that comes back. That retires the rule above about
diffing against the Premium wall: diff the FREE list against the app instead.*

3,918 characters of 4,000. *2026-10-19, rewritten for 1.9.0 (store 1.9, slice 8). The 2026-08-16 rewrite
never reached Play: the live short description was still the older "Shows only today. AI optional." line.
Out, because the code proved them false: "your person cannot make your morning heavier" (your person can
give a shared row today's date), "nothing you type is sent anywhere" and "entirely on your device" with AI
off (sync, Ours, a feedback note and the usage counts still run), "PRIVATE BY DEFAULT" (AI starts on), "No
third-party trackers" (RevenueCat gets an install id, which Data Safety declares), "Export your data" (it
exports tasks and what you finished), and "unlike every shared list" (a comparison nobody can check). In:
the audience in the opening line, a Premium paragraph (Android sells through Google Play since Path A; no
price, no other biller and no free month, which matches Google's own example of a violation), Where you
left off, Hold me to it, routines and rhythms, a low day, Focus, the widget, the founder line, the scrapbook
named as AI (it is hidden with AI off), and a second medical sentence (Melroy's call 9). The paste source
for every other language is [play-store-listings-localised.md](play-store-listings-localised.md). Later the
same day (Melroy's call), the Claude bullet gained the copy we keep without your name or account, in the
landing's `faqAiA` words, as the privacy policy and the Spanish listing already said.*
*2026-10-14: the not-a-medical-device line added (Google Play's Health apps policy asks for it in the
description of any app touching wellbeing).*

```
Today is finite and achievable.

DoubleDone is a calm to-do list for adults with ADHD, autism, OCD and overwhelm. It shows you only what today needs, sized to be doable, and quietly keeps everything you finish. Nothing is ever overdue here. It just waits.

Most to-do apps hand you the whole list and call it motivation. For a lot of us, that is the overwhelm. DoubleDone gives you a calm home screen, a small day, and a to-do list that never shames you for a task simply existing.

MADE FOR
People with ADHD, autism, the AuDHD overlap, OCD, and anyone whose list has ever felt like too much. No streaks to break, no red, no guilt mechanics. DoubleDone is made in Melbourne by Melroy, who built it for friends with ADHD and OCD.

THE CALM CORE, FREE FOREVER
- Capture anything in seconds, and Sort for me shapes it into a doable day.
- See only today. Anything for another day waits calmly in Later.
- Break it down: a dreaded task in small steps. Tick the last one and the real task is done too.
- Make it tiny: a two-minute version, just to begin.
- A low day: tap Low, and what counts as enough gently shrinks.
- Lighten today: on a packed day it suggests moving a few things. Nothing moves until you say yes.
- Focus on one thing: one task on the screen, the rest out of sight.
- Where you left off: one short line on any task, for next time.
- Repeating tasks, routines and rhythms, with no streak to keep up.
- Gentle reminders, only the ones you ask for, and Hold me to it for a firmer nudge.
- Settle: a quiet room with a breathing guide, for when the day is loud.
- Close the day kindly. It honours what you did, never what you didn't.
- Calendar: everything you have actually finished, including the old task you dreaded for weeks. Your brain can't tell you that you did nothing.
- A free monthly AI scrapbook: a keepsake picture of what you finished.
- Today on your home screen, with the DoubleDone widget.

OURS: ONE SHARED LIST, WITH ONE OTHER PERSON
Free. Nothing on it says who did what, and nothing counts or compares, so it cannot become a scoreboard.

A shared thing with a day on it, bin night on Tuesday, arrives on both your Todays by itself. Everything else stays on the shared list however long it gets, so your day stays yours. Tick it from either phone and it closes for both.

You start it by reading somebody a six-character code, which only works for the email you invited. There is no feed, and nobody can reach you without that code. Either of you can leave whenever you like. Like sync, Ours needs only the email sign-in.

AI THAT HELPS, FULLY OPTIONAL
The AI features are on to start, and only send what you use them on: Sort for me shapes a brain-dump into your day, and Break it down turns a hard task into steps. One tap in Settings turns them off, and the rest of the app keeps working.

PREMIUM, IF YOU EVER WANT MORE
Optional extras through Google Play: Scan a list from a photo, Pin today's one thing, Plan my day, Chart a course, six more colour themes, a weekly scrapbook, Your patterns, and unlimited picks in What fits right now.

ON YOUR DEVICE BY DEFAULT
- Your tasks live on your device. No account needed to use the app.
- Optional sync across devices: an email and a one-time code, no password.
- What you use an AI feature on goes to Anthropic's Claude, which does not train on it. Scrapbook pictures are made with Cloudflare's AI models. We keep a copy without your name or account, to improve how tasks get broken down.
- No ads. No advertising identifiers or cross-app tracking. Nothing sold.
- Export your tasks and what you've finished, or delete your account, any time.

you're allowed to go slowly

DoubleDone is not a medical device. It does not diagnose, treat, cure or prevent any condition, and it is not a substitute for professional care. For medical advice, talk to a health professional.

Read the plain-English privacy policy at doubledone.app/privacy.
```

> **Adding Ours to the listing raises the stakes on the content rating.** Google's UGC policy keys off
> what the app does, not what the listing says, so the rating answers were already owed. But a listing
> that advertises a shared list next to a content rating claiming no user interaction is the kind of
> contradiction a reviewer notices. Do the rating first, or at the same time. Exact answers in
> [ours-store-compliance.md](ours-store-compliance.md).

**What's new (versionCode 11, 2026-07-12):** `Keepsakes now follow your account across devices, and they share as a proper page with their caption on the picture. Rhythms can nudge every 30 or 90 minutes and arrive on time once 'Alarms & reminders' is allowed. Plus calmer details and small fixes throughout.`

*(Earlier release note, kept for the record: "New: AI is now fully optional. One tap turns it off and nothing you type is ever sent anywhere, the whole app still works on your device. Plus a calmer onboarding and small fixes.")*

**Category:** Productivity. **Tags:** Play takes at most five, picked from Google's own list under Store settings,
then Manage tags, never free-form words (this line used to list twelve). Pick to-do list, task management and
planner types. Never a habit tracker tag: it brings the streak seekers this app refuses to serve.

---

## Screenshots (8, regenerated 2026-08-16)

> **Stale for the Path C resubmission (2026-09-27).** This set predates Today v3, and the
> `settings-light` slide shows "Colour theme PREMIUM". The resubmission needs a regenerated set with no
> Premium surface in any shot (no Premium badge, no Menu Premium row). See
> [play-store-release.md](play-store-release.md) section 10, step 2.

> **1.9.0 (2026-10-19): two slides regenerated, the rest of the live set stays.** `capture.png` now reads
> "Empty your head in one go." (the old "One tap to add" stretched it: the + opens the box and Add is a second
> tap), and its panel no longer shows the Speak button, which no phone has. `ours-room.png` now shows a joined
> room ("Kept with Sam"), not "Waiting for your person · Get a new code". Play holds a copy of the English set in
> EACH listing, so replace both files in all six (en-AU, de-DE, es-ES, es-419, fr-FR, it-IT), in each of Phone,
> 7-inch and 10-inch, keeping each slide's place in the order. Regenerate with
> `NAMES=capture,ours-room node scripts/play-assets.mjs`.

**Which folder: `docs/play-store/`, NOT `docs/screenshots/`.** This repo has two screenshot sets with
overlapping filenames and they are easy to confuse (a ship checklist already sent Melroy to the wrong
one). `docs/screenshots/` is the RAW app at 780x1688, for the README and review packs.
`docs/play-store/` is the STORE set: each screen framed in a phone body on a dusk slide with a
one-line caption, which is what the live listing uses.

Generate with `node scripts/play-assets.mjs` (needs `npm run dev` on :8081 and Chrome). It writes all
three sizes plus the icon and feature graphic. **Upload in this order**, which is the order the SHOTS
array is written in:

| # | File | Caption | Why here |
|---|---|---|---|
| 1 | `welcome` | Today is finite and achievable. | The promise. Best first impression. |
| 2 | `today-light` | Only today, sized to feel possible. | The core idea, in one look. |
| 3 | `capture` | Empty your head in one go. | Today v3's headline: the + and the panel it raises, with no Speak. |
| 4 | `ours-room` | One shared list. Never a scoreboard. | A joined room ("Kept with Sam"). Play weights the early ones. |
| 5 | `lookback-light` | Everything you finish, you keep. | The emotional payoff. |
| 6 | `ours-when` | A shared day, set from either phone. | A shared row given a day. |
| 7 | `today-dark` | A calm home screen, day or night. | Proves the night face. |
| 8 | `settle-light` | A quiet room, for when today gets loud. | The most distinctive screen in the app. |

*Corrected 2026-10-19 to the order `PLAY_SHOTS` in `scripts/play-assets.mjs` has held since the Today v3 shots
(`36cf47a`): `capture` took slot 3, and `settings-light` left the set.*

Sizes, all well inside Play's limits (min 320px, max 3840px, 8MB): `phone/` 1080x1920,
`tablet7/` 1200x1920, `tablet10/` 1600x2560. Same eight names in each.

*Before 1.3.1 the set was five June slides and **none showed Ours**, so the listing for a release
about a shared list pictured no shared list. If a release adds a screen, add its slide in the same
commit.*

---

## Who does what

**You, in order:**
1. (Now, in parallel) Line up ~14-15 testers' Gmail addresses. Just a list, no Console action.
2. `eas build --profile production` (your EAS account, on a paid Expo plan since July 2026, so the old free-tier build cap no longer bites) -> the AAB.
3. Create the app in Play Console.
4. Upload the AAB to a **Closed-testing** track; complete Data Safety (answers above) + content rating; submit the track for review.
5. Add your testers or enable the opt-in link, and share it. Each tester clicks "Become a tester" and installs. **This starts the 14-day clock.**
6. Watch the count in the Console for 14 days (keep 12+ opted in). Capture the 5 screenshots from a tester's phone.
7. After 14 days: Publishing overview -> Production -> **Request production access**, fill the questionnaire honestly, and submit.

**Me (done this session):** privacy-policy line + 24h purge (committed and Worker deployed); target API 36 pinned; the point-of-use AI disclosure (the calm alternative to a consent modal). Screenshots are best captured from a tester's device at step 6, not synthesised.
