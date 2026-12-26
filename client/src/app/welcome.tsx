import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton } from '@/components/PrimaryButton';
import { radioDoor } from '@/components/radio-door';
import { border, fonts, radius, spacing, type Theme } from '@/constants/theme';
import { triage } from '@/lib/ai';
import { useSessionState } from '@/lib/auth';
import { t } from '@/lib/locale';
import { welcomeFineKey } from '@/lib/premium-ui';
import { IAP_AVAILABLE } from '@/lib/purchases';
import { STRIPE_HERE } from '@/lib/storefront';
import { enableDailyReminder } from '@/lib/reminders';
import { reminderReasonLine } from '@/lib/reminders-types';
import { inSafariTab } from '@/lib/safari-storage';
import { loadReminderHour, loadReminderOfferMade, loadTasks, saveOnboarded, saveReminderOfferMade, saveReminderOn, saveTasks, saveWhatsNewSeen } from '@/lib/storage';
import { WHATS_NEW } from '@/lib/whats-new';
import { makeId, type Task } from '@/lib/tasks';
import { isSyncConfigured } from '@/lib/supabase';
import { track } from '@/lib/telemetry';
import { useSettings, useTheme, useThemedStyles } from '@/lib/theme-provider';
import { allOnToday, triageToTasks } from '@/lib/triage';
import { welcomePrivacyKeys } from '@/lib/welcome-privacy';
import { WIDGETS_SUPPORTED } from '@/widget/presence';

import closeDayArt from '../../assets/images/closeday.jpg';
import emptyArt from '../../assets/images/empty.jpg';

// The six onboarding screens, in order (the "Dusk, evolved" Introduction). It teaches the
// core loop by DOING it (the user's own dump runs through the real triage), then makes one
// calm pass at the AI safety net and what-you-keep, then hands off to Today. Skippable on
// every screen but the last; the rest of the app's features are left for in-context discovery
// (curate, don't catalogue). The Today screen redirects here once, when onboarded is unset.
// 'shared' sits between 'keep' and 'premium' DELIBERATELY: Ours is free, and a free feature read
// immediately before the premium screen would be mistaken for part of the paid list.
const STEPS = ['welcome', 'capture', 'reveal', 'safetynet', 'keep', 'finished', 'shared', 'premium', 'handoff'] as const;
type Step = (typeof STEPS)[number];

const PRIMARY: Record<Step, string> = {
  welcome: t('common.begin'),
  capture: t('actions.sortForMe'),
  reveal: t('welcome.primaryLooksGood'),
  safetynet: t('common.gotIt'),
  keep: t('common.continue'),
  finished: t('common.continue'),
  shared: t('common.continue'),
  premium: t('common.continue'),
  handoff: t('welcome.primaryOpenToday'),
};

const TRIAGE_TIMEOUT_MS = 8000;

// The safety-net pass: the three "you're not alone with a hard task" tools, introduced once
// here and discovered in context thereafter.
const SAFETY_NET: { name: string; what: string }[] = [
  { name: t('actions.breakItDown'), what: t('welcome.safetyNetBreakWhat') },
  { name: t('actions.makeItTiny'), what: t('welcome.safetyNetTinyWhat') },
  { name: t('actions.lightenToday'), what: t('welcome.safetyNetLightenWhat') },
];

// With AI off, the safety net swaps the AI tools (Make it tiny, Lighten today) for the on-device ones that serve
// the same "you're not alone when it feels too big" purpose, so the screen stays full and all three really work.
const SAFETY_NET_NOAI: { name: string; what: string }[] = [
  { name: t('actions.breakItDown'), what: t('welcome.safetyNetNoAiBreakWhat') },
  { name: t('today.focusOne'), what: t('welcome.safetyNetFocusWhat') },
  { name: t('welcome.safetyNetLowDayName'), what: t('welcome.safetyNetLowDayWhat') },
];

// The Premium suite, introduced once at the end of onboarding. The calm loop is free; this is the
// "when you want more" close. Lead with the scrapbook (the emotional payoff), and never a hard sell:
// it plants the idea and points to Settings, rather than interrupting first use with a paywall.
const PREMIUM_FEATURES: { name: string; what: string }[] = [
  { name: t('welcome.premiumScrapbookName'), what: t('welcome.premiumScrapbookWhat') },
  { name: t('actions.chartACourse'), what: t('welcome.premiumChartWhat') },
  { name: t('actions.planMyDay'), what: t('welcome.premiumPlanWhat') },
  { name: t('welcome.premiumPatternsName'), what: t('welcome.premiumPatternsWhat') },
  { name: t('welcome.premiumScanName'), what: t('welcome.premiumScanWhat') },
];

// With AI off, the premium pitch drops the AI features (scrapbook, Chart, Plan my day, patterns, Scan) and shows
// only the non-AI premium value, so a user who just opted out is never sold what they have turned off.
const PREMIUM_FEATURES_NOAI: { name: string; what: string }[] = [
  { name: t('welcome.premiumColourName'), what: t('welcome.premiumColourWhat') },
  { name: t('welcome.premiumPinName'), what: t('welcome.premiumPinWhat') },
];

export default function WelcomeScreen() {
  const router = useRouter();
  // Replayable from Settings (?replay=1). A replay must never overwrite an existing list, so
  // its capture merges in rather than replacing, and it leaves the onboarded flag alone.
  const { replay } = useLocalSearchParams<{ replay?: string }>();
  const isReplay = replay === '1';
  const insets = useSafeAreaInsets();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { settings, setSettings } = useSettings();
  const aiEnabled = settings.aiEnabled;
  // A replay from Settings can be signed in, where "keeps everything on this device" and "Sign in to sync" are
  // both false. Only someone KNOWN to be signed out reads those. Everyone else, including the moment before the
  // session is known, reads lines that make no device or account claim (lib/welcome-privacy).
  const { session, known } = useSessionState();
  const privacy = welcomePrivacyKeys(aiEnabled, known && !session);
  // Safari can clear a signed-out list after 7 days (lib/safari-storage), so the last screen says so once, there only.
  const [safariTab] = useState(() => Platform.OS === 'web' && inSafariTab());
  const safariNote = safariTab && isSyncConfigured && known && !session;
  const [step, setStep] = useState<Step>('welcome');
  const [dump, setDump] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<Task[]>([]);
  const committed = useRef(false); // save the triaged tasks exactly once, on exit

  // The daily-reminder offer, made HERE on the last screen rather than as a new onboarding step.
  //
  // The finding behind it (post-launch feedback): a returning user asked for four things the app
  // already had, because every lifeline is opt-in and none is ever surfaced. The reminder is the
  // named lever against the week-three cliff, and until now it was only offered on a rested screen
  // after the first close-the-day, which a person who never gets that far never sees.
  //
  // Why not its own step: this screen's heading is "That's it. No setup." An eighth step asking the
  // user to configure something would make the app contradict itself on the way out the door. One
  // line on a screen that already says "tomorrow it opens ready" is the same offer without the lie.
  //
  // `offerMade` starts TRUE so the offer cannot flash before the stored flag is read (the same
  // default Today uses); the effect below relaxes it only if the offer is genuinely still owed.
  const [reminderOfferMade, setReminderOfferMade] = useState(true);
  const [reminderJustOn, setReminderJustOn] = useState(false);
  const [reminderNote, setReminderNote] = useState<string | null>(null);

  const stepIndex = STEPS.indexOf(step);

  // Read the one-time flag once. A replay from Settings must NOT re-offer something already
  // answered, and someone who reached the rested-screen offer first has already spent it.
  useEffect(() => {
    void loadReminderOfferMade().then((made) => setReminderOfferMade(made));
  }, []);

  /**
   * Turn the daily reminder on from here. Spends the one-time offer either way, exactly as the
   * rested-screen offer does, so the two surfaces share one budget and nobody is asked twice.
   * A refusal at the OS permission prompt is reported plainly and still spends the offer: asking
   * again later would be nagging someone who has already said no once, to the system dialog.
   */
  async function acceptReminder() {
    setReminderOfferMade(true);
    void saveReminderOfferMade();
    const result = await enableDailyReminder(await loadReminderHour());
    void saveReminderOn(result.ok);
    setReminderJustOn(result.ok);
    setReminderNote(result.ok ? null : reminderReasonLine(result.reason));
    track('reminder.enabled', { granted: result.ok, via: 'onboarding_offer' });
  }

  function declineReminder() {
    setReminderOfferMade(true);
    void saveReminderOfferMade();
    track('reminder.offer_declined', { via: 'onboarding_offer' });
  }

  // Persist what was captured exactly once, then leave. Replay merges (never overwrites);
  // first-run replaces and sets onboarded. Idempotent, so going back then forward, or
  // skipping after the reveal, never double-saves.
  async function commit() {
    if (committed.current) return;
    committed.current = true;
    if (isReplay) {
      const existing = await loadTasks();
      await saveTasks([...existing, ...revealed]);
    } else {
      await saveTasks(revealed);
      await saveOnboarded(true);
      // A fresh install's whole app is new: stamp the current What's New id so the card
      // only ever greets devices that predate an announcement, never a first-run.
      await saveWhatsNewSeen(WHATS_NEW.id);
    }
    track('welcome.completed', { total: revealed.length, replay: isReplay });
  }

  async function leave() {
    await commit();
    router.replace('/today');
  }

  async function skip() {
    track('welcome.skipped', { step });
    await leave();
  }

  function back() {
    if (stepIndex > 0) setStep(STEPS[stepIndex - 1]);
  }

  // "Sort it for me": run the captured lines through the real triage (the same one the app's
  // Sort for me uses), then reveal. A timeout AND a catch both fall back to "everything on
  // today", so a slow or failed call never stalls or breaks the first impression.
  async function makeDay(useAi: boolean) {
    if (busy) return;
    const lines = dump
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return; // nothing to sort; the hidden primary makes this just a guard
    setBusy(true);
    const today = new Date();
    const now = Date.now();
    let tasks: Task[];
    if (!useAi) {
      // AI off: skip the triage call entirely; everything lands on today, no server call.
      tasks = triageToTasks(lines, [], today, now, makeId);
    } else {
      try {
        const items = await Promise.race([
          triage(lines),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('triage timeout')), TRIAGE_TIMEOUT_MS)),
        ]);
        // The AI's ordering and break-down flags are kept, but EVERYTHING lands on Today:
        // before trust exists, a line vanishing into Later reads as data loss (Melroy,
        // 2026-07-05). The reveal teaches the move-it-later affordance instead.
        tasks = allOnToday(triageToTasks(lines, items, today, now, makeId));
      } catch {
        tasks = triageToTasks(lines, [], today, now, makeId); // all on today, nothing lost
      }
    }
    setRevealed(tasks);
    setBusy(false);
    setStep('reveal');
    track('welcome.triaged', { total: lines.length });
  }

  // The onboarding opt-out: choose AI-free BEFORE any triage runs. Writes the same aiEnabled flag the
  // whole app reads, logs where in the funnel the choice was made, then sorts locally. We pass the chosen
  // value straight into makeDay rather than reading the just-set hook value (stale within the same tick).
  // The reverse direction (back to AI) is deliberately NOT inline; it goes through Settings' consent card.
  function sortItMyself() {
    setSettings({ aiEnabled: false });
    track('ai.disabled', { from: 'welcome' });
    void makeDay(false);
  }

  /**
   * Advance, DRIVEN BY `STEPS` ORDER rather than a hand-written map of transitions.
   *
   * The map is how the shared-list step shipped unreachable. It was added to `STEPS`, to the label
   * map and to the render, typecheck passed, and the one place that decides what comes next still
   * said `case 'keep': setStep('premium')`. So the screen existed, was translated into five
   * languages, and no person could ever arrive at it. `back()` was already order-driven and was
   * therefore always correct; only this half could drift.
   *
   * Two steps keep their own behaviour because they do something other than advance: capture runs
   * the triage, and handoff leaves the flow. Everything else is "the next one", which is a fact
   * `STEPS` already states.
   */
  function onPrimary() {
    if (step === 'capture') return void makeDay(aiEnabled);
    if (step === 'handoff') return void leave();
    const next = STEPS[stepIndex + 1];
    if (next) setStep(next);
  }

  // Every path now lands the whole dump on Today (allOnToday), so this filter is a
  // belt-and-braces guard rather than a bucket split, and there is no Later count.
  const todayTasks = revealed.filter((t) => !t.due);
  // On capture, hold back the primary until there's something to sort, so an empty tap can
  // never bail out of onboarding. Skip (top-right) stays the deliberate way to leave.
  const captureEmpty = step === 'capture' && dump.trim().length === 0;
  // The capture primary's label tracks the AI choice, so a user who opted out never sees a button that
  // still says "Sort for me". Derived from the same aiEnabled read that makeDay branches on, so they can't desync.
  const primaryLabel = step === 'capture' ? (aiEnabled ? t('actions.sortForMe') : t('welcome.primaryPutOnToday')) : PRIMARY[step];

  return (
    <View style={[styles.screen, { paddingTop: insets.top + spacing.three, paddingBottom: insets.bottom + spacing.four }]}>
      <View style={styles.topBar}>
        {stepIndex > 0 ? (
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={t('welcome.backA11y')} hitSlop={10}>
            <Text style={styles.back}>{t('welcome.back')}</Text>
          </Pressable>
        ) : (
          <View />
        )}
        {step !== 'handoff' ? (
          <Pressable onPress={skip} accessibilityRole="button" accessibilityLabel={t('welcome.skipA11y')} hitSlop={10}>
            <Text style={styles.skip}>{t('common.skip')}</Text>
          </Pressable>
        ) : (
          <View />
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {step === 'welcome' && (
          <View style={styles.block}>
            <View style={styles.banner}>
              <Image
                source={emptyArt}
                style={styles.bannerImg}
                resizeMode="cover"
                accessible
                accessibilityIgnoresInvertColors
                accessibilityLabel={t('today.emptyArtAlt')}
              />
            </View>
            <Text style={styles.brand}>DoubleDone</Text>
            <Text style={styles.tagline}>{t('welcome.tagline')}</Text>
            <Text style={styles.lead}>{t('welcome.lead1')}</Text>
            <Text style={styles.lead}>{t('welcome.lead2')}</Text>
            <Text style={styles.lead}>{t('welcome.lead3')}</Text>
          </View>
        )}

        {step === 'capture' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.captureHeading')}</Text>
            <Text style={styles.lead}>
              {t('welcome.captureLead')}
            </Text>
            <TextInput
              value={dump}
              onChangeText={setDump}
              editable={!busy}
              placeholder={t('welcome.capturePlaceholder')}
              placeholderTextColor={theme.colors.inkSoft}
              style={styles.input}
              multiline
              autoFocus
              accessibilityLabel={t('welcome.captureInputA11y')}
            />
            <Text style={styles.speak}>
              {t(privacy.capture)}
            </Text>
          </View>
        )}

        {step === 'reveal' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.revealHeading')}</Text>
            <Text style={styles.lead}>
              {t('welcome.revealCount', { count: todayTasks.length })}
            </Text>
            <Text style={styles.lead}>
              {aiEnabled ? t('welcome.revealAllTodayNote') : t('welcome.revealNoAiNote')}
            </Text>
            <View style={styles.revealList}>
              {todayTasks.map((task) => (
                <View key={task.id} style={styles.revealRow}>
                  <View style={styles.revealCheck} />
                  <View style={styles.revealText}>
                    <Text style={styles.revealTitle}>{task.title}</Text>
                    {task.suggestBreakdown ? <Text style={styles.revealHint}>{t('welcome.revealBreakdownHint')}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
            <Text style={styles.speak}>{t('welcome.revealCombineHint')}</Text>
          </View>
        )}

        {step === 'safetynet' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.safetyNetHeading')}</Text>
            <Text style={styles.lead}>{t('welcome.safetyNetLead')}</Text>
            <View style={styles.netList}>
              {(aiEnabled ? SAFETY_NET : SAFETY_NET_NOAI).map((row) => (
                <View key={row.name} style={styles.netRow}>
                  <Text style={styles.netName}>{row.name}</Text>
                  <Text style={styles.netWhat}>{row.what}</Text>
                </View>
              ))}
            </View>
            <View style={styles.inscriptionRule} />
            <Text style={styles.inscription}>{t('welcome.safetyNetInscription')}</Text>
          </View>
        )}

        {step === 'keep' && (
          <View style={styles.block}>
            <View style={styles.banner}>
              <Image
                source={closeDayArt}
                style={styles.bannerImg}
                resizeMode="cover"
                accessible
                accessibilityIgnoresInvertColors
                accessibilityLabel={t('closeDay.artAlt')}
              />
            </View>
            <Text style={styles.h1}>{t('welcome.keepHeading')}</Text>
            <Text style={styles.lead}>
              {t('welcome.keepLead1')}
            </Text>
            <Text style={styles.lead}>{t('welcome.keepLead2')}</Text>
            <Text style={styles.lead}>{t('welcome.keepLead3')}</Text>
            {/* The free monthly scrapbook, mentioned where the payoff is being promised (it was
                advertised nowhere but the premium page). AI-off users never hear about an AI feature. */}
            {aiEnabled && <Text style={styles.lead}>{t('welcome.keepScrapbook')}</Text>}
          </View>
        )}

        {/* FINISHED TASKS: the one choice the welcome asks for, right after "what you finish, you keep",
            because it is a real split between the people this app is for. Keep is chosen already, so
            Continue without touching anything changes nothing; a tap applies at once and Settings holds it. */}
        {step === 'finished' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.finishedHeading')}</Text>
            <Text style={styles.lead}>{t('welcome.finishedLead')}</Text>
            {/* Named by the heading above it, so a screen reader says what the two radios choose. */}
            <View style={styles.choiceList} accessibilityRole="radiogroup" accessibilityLabel={t('welcome.finishedHeading')}>
              {(['keep', 'tuck'] as const).map((opt, i, opts) => {
                const on = settings.finishedTasks === opt;
                const name = opt === 'keep' ? t('settings.finishedKeep') : t('settings.finishedTuck');
                const what = opt === 'keep' ? t('welcome.finishedKeepWhat') : t('welcome.finishedTuckWhat');
                const choose = (pick: 'keep' | 'tuck') => {
                  setSettings({ finishedTasks: pick });
                  track('finished_tasks.set', { value: pick, via: 'welcome' });
                };
                return (
                  <Pressable
                    key={opt}
                    onPress={() => choose(opt)}
                    accessibilityRole="radio"
                    aria-checked={on}
                    accessibilityLabel={`${name}. ${what}`}
                    // The web's radio group, as Energy's (#37's review): one tab stop, the chosen card; Space picks, the
                    // arrows move the choice. Safe as one tab stop, because a choice is always made (Keep by default).
                    {...radioDoor(i, opts.length, on, (n) => choose(opts[n]))}
                    style={({ pressed }) => [styles.choiceCard, on && styles.choiceCardOn, pressed && styles.choicePressed]}
                  >
                    {/* A small picture of each, drawn from the app's own marks rather than words. */}
                    <View style={styles.choicePreview} accessible={false} importantForAccessibility="no-hide-descendants">
                      {opt === 'keep' ? (
                        <View style={styles.previewRow}>
                          <View style={styles.previewTick}>
                            <Text style={styles.previewTickMark}>✓</Text>
                          </View>
                          <View style={styles.previewBar} />
                        </View>
                      ) : (
                        <View style={styles.previewTuck}>
                          <Text style={[styles.previewTuckText, on && styles.onTint]}>{t('today.doneTodayLine', { count: '3' })}</Text>
                          <Text style={[styles.previewTuckText, on && styles.onTint]}>˅</Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.choiceName, on && styles.choiceNameOn]}>{name}</Text>
                    <Text style={[styles.choiceWhat, on && styles.onTint]}>{what}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.fine}>{t('welcome.finishedFine')}</Text>
          </View>
        )}

        {/* OURS, the one free feature that was advertised nowhere. Its own step rather than a line,
            because Melroy asked for one and because the objection that carried most weight against it
            (a screen teaching a feature whose door most accounts could not see) died when the
            allowlist was dropped for launch.

            The four leads are ordered so that stopping early still leaves you with something true:
            what it is, what arrives by itself, what deliberately does NOT, and the rule that makes it
            safe. The third is the one that matters most to a person hearing "shared" and bracing:
            everything undated stays on the list, however long it gets, so your day stays yours. (It
            used to promise "nobody can make your morning heavier", which was false: your person CAN date a
            row for today. Corrected 2026-10-18.) */}
        {step === 'shared' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.sharedHeading')}</Text>
            <Text style={styles.lead}>{t('welcome.sharedLead1')}</Text>
            <Text style={styles.lead}>{t('welcome.sharedLead2')}</Text>
            <Text style={styles.lead}>{t('welcome.sharedLead3')}</Text>
            <Text style={styles.lead}>{t('welcome.sharedLead4')}</Text>
          </View>
        )}

        {step === 'premium' && (
          <View style={styles.block}>
            <Text style={styles.h1}>{t('welcome.premiumHeading')}</Text>
            <Text style={styles.lead}>
              {t('welcome.premiumLead')}
            </Text>
            <View style={styles.netList}>
              {(aiEnabled ? PREMIUM_FEATURES : PREMIUM_FEATURES_NOAI).map((row) => (
                <View key={row.name} style={styles.netRow}>
                  <Text style={styles.netName}>{row.name}</Text>
                  <Text style={styles.netWhat}>{row.what}</Text>
                </View>
              ))}
            </View>
            {/* Only the web shows our own price (A$5, the Stripe one). A store build, iOS or Android, shows
                the store's own price on the Premium screen, in the buyer's currency, so its fine print
                carries none (lib/premium-ui welcomeFineKey). */}
            <Text style={styles.fine}>{t(welcomeFineKey(IAP_AVAILABLE, STRIPE_HERE))}</Text>
          </View>
        )}

        {step === 'handoff' && (
          <View style={styles.block}>
            <View style={styles.check}>
              <Text style={styles.checkMark}>✓</Text>
            </View>
            <Text style={styles.h1}>{t('welcome.handoffHeading')}</Text>
            <Text style={styles.lead}>
              {t('welcome.handoffLead1')}
            </Text>
            <Text style={styles.lead}>{t('welcome.handoffLead2')}</Text>

            {/* The one lifeline worth surfacing before the app goes quiet. Offered once, ever,
                sharing its budget with the rested-screen offer via the same stored flag. */}
            {!reminderOfferMade ? (
              <View style={styles.lifeline}>
                <Text style={styles.lifelineAsk}>{t('welcome.reminderOffer')}</Text>
                <View style={styles.lifelineRow}>
                  <Pressable
                    onPress={acceptReminder}
                    accessibilityRole="button"
                    accessibilityLabel={t('reminders.offerYesA11y')}
                    hitSlop={8}
                  >
                    <Text style={styles.lifelineYes}>{t('reminders.offerYes')}</Text>
                  </Pressable>
                  <Pressable
                    onPress={declineReminder}
                    accessibilityRole="button"
                    accessibilityLabel={t('welcome.reminderNoThanks')}
                    hitSlop={8}
                  >
                    <Text style={styles.lifelineNo}>{t('welcome.reminderNoThanks')}</Text>
                  </Pressable>
                </View>
              </View>
            ) : reminderJustOn ? (
              <Text style={styles.lifelineDone}>{t('welcome.reminderOn')}</Text>
            ) : null}
            {reminderNote != null && <Text style={styles.lifelineDone}>{reminderNote}</Text>}
            {/* The note says "then try again", so there has to be something to try again WITH
                (the 2026-09-21 flow audit found the buttons gone and the offer spent). */}
            {reminderNote != null && (
              <Pressable onPress={() => void acceptReminder()} accessibilityRole="button" accessibilityLabel={t('reminders.tryAgain')} hitSlop={8}>
                <Text style={styles.tryAgain}>{t('reminders.tryAgain')}</Text>
              </Pressable>
            )}

            {/* Android only, and deliberately a MENTION rather than an offer: the widget offer is
                NOT spent here. An empty widget on day one sells nothing, so the real ask waits for
                the rested screen, by which point there is a day in it worth looking at. This line
                exists only so nobody reaches week three not knowing the widget is there at all. */}
            {WIDGETS_SUPPORTED && <Text style={styles.fine}>{t('welcome.widgetMention')}</Text>}

            <Text style={styles.ethos}>{t('welcome.handoffEthos')}</Text>
            <Text style={styles.fine}>
              {t(privacy.handoff)}
            </Text>
            {safariNote && <Text style={styles.fine}>{t('settings.safariKeepHint')}</Text>}
          </View>
        )}

        <View style={styles.footer}>
          <View style={styles.dots}>
            {STEPS.map((s, i) => (
              <View key={s} style={[styles.dot, i === stepIndex && styles.dotOn]} />
            ))}
          </View>
          {/* testID for the screenshot harness only. The welcome flow's steps are internal state
              rather than routes, so the only way to photograph the shared-list screen is to walk
              there, and the primary's LABEL changes every step and every locale. */}
          {!captureEmpty && (
            <PrimaryButton
              label={primaryLabel}
              onPress={onPrimary}
              loading={busy}
              accessibilityLabel={primaryLabel}
              testID="welcome-primary"
            />
          )}
          {step === 'capture' && !captureEmpty && !busy ? (
            aiEnabled ? (
              <Pressable onPress={sortItMyself} accessibilityRole="button" accessibilityLabel={t('welcome.sortMyselfA11y')} hitSlop={8}>
                <Text style={styles.optOut}>{t('welcome.sortMyself')}</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => router.push({ pathname: '/settings', params: { from: 'welcome' } })} accessibilityRole="button" accessibilityLabel={t('welcome.changeInSettingsA11y')} hitSlop={8}>
                <Text style={styles.optOut}>{t('welcome.changeInSettings')}</Text>
              </Pressable>
            )
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.bg, paddingHorizontal: spacing.five },
    topBar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 26 },
    back: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    skip: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.body },
    content: { flexGrow: 1, justifyContent: 'space-between', maxWidth: 480, width: '100%', alignSelf: 'center', paddingVertical: spacing.four },
    block: { gap: spacing.three },
    banner: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.lg, overflow: 'hidden', marginBottom: spacing.two },
    bannerImg: { position: 'absolute', width: '100%', height: '100%' },
    brand: { ...t.type.display, color: t.colors.ink, letterSpacing: -0.5 },
    tagline: { color: t.colors.accentText, fontSize: 20 * t.scale, fontFamily: fonts.sans, fontWeight: '400' },
    h1: { color: t.colors.ink, fontSize: 30 * t.scale, fontFamily: fonts.sans, fontWeight: '400', letterSpacing: -0.3, lineHeight: 36 * t.scale },
    lead: { color: t.colors.inkSoft, fontSize: 17 * t.scale, fontFamily: fonts.body, lineHeight: 26 * t.scale },
    speak: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, marginTop: spacing.one },
    optOut: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', textAlign: 'center' },
    fine: { color: t.colors.inkSoft, fontSize: 17 * t.scale, fontFamily: fonts.body, lineHeight: 26 * t.scale, marginTop: spacing.two },
    input: {
      minHeight: 150,
      backgroundColor: t.colors.surface,
      borderWidth: border.hair,
      borderColor: t.colors.line,
      borderRadius: radius.md,
      padding: spacing.four,
      fontSize: 17 * t.scale,
      fontFamily: fonts.body,
      color: t.colors.ink,
      textAlignVertical: 'top',
      lineHeight: 26 * t.scale,
      marginTop: spacing.two,
    },
    revealList: { gap: spacing.three, marginTop: spacing.two },
    revealRow: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: spacing.three,
      borderWidth: border.thin,
      borderColor: t.colors.repeat,
      borderRadius: radius.md,
      paddingVertical: spacing.three,
      paddingHorizontal: spacing.four,
      backgroundColor: t.colors.surface,
    },
    // A list marker, not a tick box: the ring was a near-replica of Today's checkbox on rows that
    // ignore taps (the 2026-09-21 flow audit). A dot says "here is what you wrote", nothing more.
    revealCheck: { width: 8, height: 8, borderRadius: radius.pill, backgroundColor: t.colors.inkFaint, marginTop: 9, marginLeft: 7, marginRight: 7 },
    tryAgain: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', marginTop: spacing.two },
    revealText: { flexShrink: 1 },
    revealTitle: { color: t.colors.ink, fontSize: 17 * t.scale, fontFamily: fonts.body, lineHeight: 24 * t.scale },
    revealHint: { color: t.colors.accentText, fontSize: 14 * t.scale, fontFamily: fonts.body, marginTop: spacing.half },
    laterLine: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', marginTop: spacing.three },
    netList: { marginTop: spacing.two },
    // The finished-tasks choice: two cards, the chosen one wearing the accent edge and tint.
    choiceList: { gap: spacing.three, marginTop: spacing.two },
    choiceCard: {
      borderWidth: border.thin,
      borderColor: t.colors.line,
      backgroundColor: t.colors.surface,
      borderRadius: radius.lg,
      padding: spacing.four,
      gap: spacing.one,
    },
    choiceCardOn: { borderColor: t.colors.accent, backgroundColor: t.colors.accentSoft },
    choicePressed: { opacity: 0.8 },
    choicePreview: { marginBottom: spacing.two },
    previewRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.three },
    previewTick: { width: 22, height: 22, borderRadius: 11, backgroundColor: t.colors.accent, alignItems: 'center', justifyContent: 'center' },
    previewTickMark: { color: t.colors.onAccent, fontSize: 12, fontFamily: fonts.bodyBold, fontWeight: '700' },
    previewBar: { height: 10, width: 120, borderRadius: 5, backgroundColor: t.colors.inkFaint, opacity: 0.5 }, // `line` vanished on the selected card's tint in dark
    previewTuck: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderTopWidth: border.hair, borderTopColor: t.colors.line, paddingTop: spacing.two },
    previewTuckText: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600' },
    choiceName: { color: t.colors.ink, fontSize: 17 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    choiceNameOn: { color: t.scheme === 'dark' ? t.colors.accentText : t.colors.ink },
    choiceWhat: { color: t.colors.inkSoft, fontSize: 15 * t.scale, lineHeight: 21 * t.scale, fontFamily: fonts.body },
    onTint: { color: t.colors.ink }, // on the chosen card's accent tint, soft ink falls under AA in light
    netRow: {
      // Column, not a wrapping row: the name on its own line, the description beneath, so every item is
      // laid out identically (no "this one fits on the line, that one wraps" asymmetry). Used by the
      // safety-net list and the Premium-suite list.
      gap: spacing.one,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.colors.line,
      paddingVertical: spacing.three,
    },
    netName: { color: t.colors.accentText, fontSize: 17 * t.scale, fontFamily: fonts.sans, fontStyle: 'italic' },
    netWhat: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.body, flexShrink: 1 },
    // The closing benediction: lifted out of the list with real breathing room and a small centred accent
    // rule, then the line itself centred and at the tagline's 20px (no longer the smallest thing on the page).
    inscriptionRule: { width: 32, height: 2, borderRadius: radius.pill, backgroundColor: t.colors.accent, opacity: 0.5, alignSelf: 'center', marginTop: spacing.six },
    inscription: {
      color: t.colors.accentText,
      fontSize: 20 * t.scale,
      lineHeight: 28 * t.scale,
      fontFamily: fonts.sans,
      fontStyle: 'italic',
      textAlign: 'center',
      alignSelf: 'center',
      marginBottom: spacing.two,
    },
    check: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: t.colors.done, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.one },
    checkMark: { color: t.colors.onDone, fontSize: 24 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    ethos: { color: t.colors.accentText, fontSize: 17 * t.scale, fontFamily: fonts.sans, fontStyle: 'italic', marginTop: spacing.two },
    // The lifeline offer: an aside on the handoff screen, not a form. Deliberately quieter than the
    // Begin button, because the way out of onboarding must stay the loudest thing here.
    lifeline: { marginTop: spacing.four, gap: spacing.two },
    lifelineAsk: { color: t.colors.ink, fontSize: 17 * t.scale, fontFamily: fonts.body, lineHeight: 26 * t.scale },
    lifelineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.five },
    lifelineYes: { color: t.colors.accentText, fontSize: 17 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600' },
    lifelineNo: { color: t.colors.inkSoft, fontSize: 17 * t.scale, fontFamily: fonts.body },
    lifelineDone: { color: t.colors.inkSoft, fontSize: 16 * t.scale, fontFamily: fonts.body, marginTop: spacing.three },
    footer: { marginTop: spacing.five, gap: spacing.four },
    dots: { flexDirection: 'row', justifyContent: 'center', gap: spacing.two },
    dot: { width: 7, height: 7, borderRadius: radius.pill, backgroundColor: t.scheme === 'dark' ? '#4A443C' : '#D8CFC4' },
    dotOn: { backgroundColor: t.colors.accent },
  });
