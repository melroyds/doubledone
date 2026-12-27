# DoubleDone growth plan

> **Status, 27 December 2026: this is the August plan, kept as written, not the current one.** Only the review ask below is marked as built. The channel that ran instead was Instagram and Facebook, Reels included, from 10 November 2026. What is current is "Now and next" in [`BUILD-PLAN.md`](../BUILD-PLAN.md).

*Written 2026-08-03, the week after full launch (web + Play + App Store, v1.1.0). The operating
constraint: the scarce resource is hours. The operating principle: ONE
channel at a time, measured by timing, pulled until it stops giving. The brand constraint: nothing
that shames, nags, or manufactures urgency, ever. A growth mechanic that betrays the calm spine
costs more users than it acquires in this community.*

*The immediate next action is always at the top of the current week.*

---

## The engine (why these and not others)

Three parts, assembled from what already exists:

1. **Findable**: app-store search is the #1 organic channel for a niche utility, and reviews are
   its biggest input. Both listings are days old with near-zero reviews.
2. **Spreadable**: the keepsake share is a built-in artifact people already send to friends; it
   must carry the app's name and address. Settle is a free hook people tell each other about.
3. **Seeded**: the ADHD/AuDHD/OCD audience gathers in named places (subreddits, newsletters,
   coaches, ADDitude) and actively swaps tool recommendations. Personal, honest seeding beats
   any ad spend at this scale.

**Decided against up front:** paid ads (LTV cannot feed the machine yet; revisit only with
retention proven and a known LTV), TikTok/Reels as a channel (a content grind in a medium that
is not Melroy's), referral give-a-month mechanics (needs infra and volume), and any streak,
badge, invite-nag, or FOMO mechanic (forever, not just for now).

---

## Week 0 (this week): product levers + baseline — Claude builds, Melroy approves

- [x] **The calm review ask** (native, rides the 1.9.0 build, never burns one). **BUILT
  2026-10-19 on branch `store-1.9`, and CORRECTED from the line first planned here** (decision
  log, same day). The store's own rating card (expo-store-review) and nothing else: **zero words
  of ours**, before the card or after it. Asked about 1.2s after Goodnight lands the rested
  screen, only when every gate in `client/src/lib/review.ts` holds: five closed days over 14 or
  more, something finished tonight, not a Low, Settle, Lighten or return-after-time-away day,
  no other goodnight offer, not a heavy day, 17:00 to 01:59, once per app version and 180 days
  apart. Never on the web, never on launch.
  *What changed, and why:* the 2026-08-03 plan had a house-voice line before the sheet ("If
  DoubleDone is helping, a review helps others like you find it"). That is a custom pre-prompt,
  which Apple 5.6.1 disallows and Google bans before its card, and "if it is helping" is the
  sentiment filtering Apple's Section 3 calls "filtered". "Dismiss is forever" cannot be built,
  because neither store reports a dismiss (or whether the card appeared at all). The keepsake
  and Calendar triggers lost to the rested screen: the keepsake is AI-only and collides with
  the share sheet, and a Calendar visit is often mid-task. With no copy, there are no catalogue
  keys either: the OS localises its own card.
- [ ] **Keepsake attribution.** Audit the share path; ensure the shared page/image carries
  "made with DoubleDone · doubledone.app" quietly. Every share becomes a poster with an address.
- [ ] **Comp codes, the missing half.** The owner allowlist exists server-side; outreach needs
  the per-person 30-day grant (a one-time redeemable code). Small backend piece; unblocks Week 2.
- [ ] **Baseline snapshot** (so every later channel effect is visible by timing): Play installs,
  App Store units, Cloudflare web analytics uniques, premium count, Settle opens, AI calls/day.
  Recorded in the private log, never in this repo, and updated Sundays.

## Week 1: the Reddit story — Melroy posts, Claude drafts

- [ ] One honest post in ONE community (first pick: r/adhdwomen if the rules allow builder
  posts that week, else r/ADHD's recommendation threads). The story: built it for people I
  work with and love; it never shames the backlog; the breathing room is free forever. No
  launch-speak, no feature list, no link spam; the link goes wherever the sub's rules put it.
- [ ] The REAL work: 48 hours of replying to every comment like a person.
- **Pre-decided calls:** >100 installs in the following 72h = repeat monthly, rotating
  communities (r/AutisticAdults, r/OCD, ADHD Discords, the big Facebook groups). <20 = the
  story needs rework before it is repeated anywhere; do not spray a weak story.

## Week 2: outreach — Claude researches, Melroy sends

- [ ] Claude researches ~10 CURRENTLY ACTIVE ADHD micro-influencers, newsletters, podcasts
  (the How to ADHD orbit, Extra Focus / Jesse J. Anderson, Dani Donovan, ADDitude's app
  coverage, ADHD coach networks), each with contact, angle, and why-them.
- [ ] Melroy sends 3-4 PERSONAL emails a week (15 minutes each, no template smell), comp code
  attached. One yes moves hundreds of installs.
- **Pre-decided call:** silence is normal; a 10-20% reply rate is good. Follow up once, gently,
  after a week. Never twice.

## Weeks 3-4: Product Hunt — prepared together, launched once

- [ ] Gate first (see The bucket check below). If retention holds:
- [ ] Claude preps the whole kit: tagline, gallery (the screenshot set exists), first-comment
  founder story, FAQ answers. Hook: Settle + never-shame, not the feature list.
- [ ] Melroy picks a weekday, launches, and spends 2-3 hours that evening replying.
- **Why PH at all:** one-shot spike, permanent backlink, "featured on" credibility for the
  store listings and the coach one-pager.

## Month 2 (Tier 2, in order, still one at a time)

1. **The coach channel.** ADHD coaches recommend tools to clients weekly. A calm one-pager +
   comp codes makes DoubleDone recommendable. Could quietly become the best channel; it is
   the only one with a compounding human in the loop.
2. **Show HN.** The ENGINEERING story (privacy architecture, the MCP server, the beacon's
   day-coarse timestamps): HN's exact taste, and a different audience than Reddit's.
3. **SEO comparison pages.** "DoubleDone vs Todoist for ADHD" is a real search with buying
   intent. Two or three honest pages on doubledone.app; the long game.

---

## The bucket check (the gate on all of it)

Before scaling ANY channel past its first test, and always before Product Hunt: look at
whether people who arrived are still opening the app in week two (Settle opens, AI calls/day,
Play's returning-user stats). **If the bucket leaks, acquisition is a treadmill: pause the
plan, find the leak, fix it, then resume.** Don't fight that signal.

## Measurement ritual

Sunday, five minutes, the same six numbers appended to the private log, never to this file, because this
repo is public: Play installs, App Store units, web uniques, premium count, Settle opens (7d) and AI
calls/day (7d avg). One channel live at a time means timing IS attribution, so there is no UTM
archaeology to do at this scale.
