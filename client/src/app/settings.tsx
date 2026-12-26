import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Animated, AppState, Linking, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RoomBackRow, useRoomOrigin } from '@/components/RoomTop';
import { Segmented } from '@/components/Segmented';
import { radioDoor } from '@/components/radio-door';
import { border, fonts, layout, PREMIUM_GRADIENT, PREMIUM_GRADIENT_LOCATIONS, PRESSED_OPACITY, radius, spacing, THEME_PRESETS, type Theme } from '@/constants/theme';
import { billedByStore, deleteAccount } from '@/lib/account';
import { forgetZone, tokenForAssistant } from '@/lib/account-zone';
import { dropAiConnectors, purgeScrapbookImages } from '@/lib/ai';
import { useSessionState } from '@/lib/auth';
import { copyWhenReady } from '@/lib/copy-later';
import { toISODate } from '@/lib/day';
import { buildExport } from '@/lib/export';
import { GLANCE_SETTLE_MS, type ReminderStyle } from '@/lib/glance';
import { dailyNudgeHour, type GlanceStatus } from '@/lib/glance-refresh';
import { spoken } from '@/lib/i18n';
import { deviceTimeZone, t } from '@/lib/locale';
import { fetchMonthAnswer, type NoteOutcome, takeLastNoteOutcome } from '@/lib/note';
import { answerSaysYes } from '@/lib/offer-card';
import { picked } from '@/lib/picked';
import { periodLabel } from '@/lib/premium-ui';
import { inSafariTab } from '@/lib/safari-storage';
import { accountKeepsakeImages } from '@/lib/scrapbook-sync';
import { SELLS_HERE } from '@/lib/storefront';
import { usePremium } from '@/lib/premium-provider';
import { STORE_SOURCE } from '@/lib/purchases';
import {
  applyReminderChoice,
  glanceSettingsLine,
  onePickAtATime,
  type ReminderChoice,
  reminderChoiceOf,
  type ReminderChoiceSteps,
  reminderOptions,
} from '@/lib/reminder-choice';
import { hourReapply } from '@/lib/reminder-hour';
import {
  disableDailyReminder,
  disableTodayGlance,
  enableDailyReminder,
  enableTodayGlance,
  GLANCE_AVAILABLE,
  openExactAlarmSettings,
  readGlanceStatus,
  refreshTodayGlance,
  rescheduleAllNudges,
} from '@/lib/reminders';
import { clampHour, formatReminderHour, reminderReasonLine } from '@/lib/reminders-types';
import { type Appearance, type FinishedTasks, type MotionPref, type TextSize, THEME_NAMES, type ThemePref } from '@/lib/settings';
import {
  loadGiftOffer,
  loadLastSyncOk,
  loadReminderHour,
  loadReminderOn,
  loadReminderStyle,
  loadRoutines,
  loadScrapbooks,
  loadTasks,
  saveGiftOffer,
  saveReminderHour,
  saveReminderOn,
  saveReminderStyle,
  wipeLocalData,
} from '@/lib/storage';
import { authHeader, isSyncConfigured, supabase } from '@/lib/supabase';
import { checkForUpdate, currentPlatform } from '@/lib/update-check';
import { runningVersion, type UpdateStatus, updateUrl } from '@/lib/updates';
import { track } from '@/lib/telemetry';
import { useSettings, useTheme, useThemedStyles } from '@/lib/theme-provider';

// The MCP server endpoint (the AI backend's /mcp route). Same origin as the AI
// Worker; falls back to the deployed Worker when EXPO_PUBLIC_AI_URL is unset.
const MCP_URL = `${process.env.EXPO_PUBLIC_AI_URL ?? 'https://api.doubledone.app'}/mcp`;

// The DoubleDone Premium gradient now lives in constants/theme (PREMIUM_GRADIENT), shared with the
// PremiumButton so the same glow signals "premium" on the Settings card and on every premium action.

// The dev premium override exposed as a 3-way Choice; 'auto' defers to the real entitlement.
type DevPremiumChoice = 'auto' | 'on' | 'off';

// What a pick of Android's three reminder choices touches (lib/reminder-choice decides the order): the stored switch
// and style, and the native seam. enableDailyReminder reads the stored style, which the pick saves first.
const REMINDER_STEPS: ReminderChoiceSteps = {
  saveOn: saveReminderOn,
  saveStyle: saveReminderStyle,
  enableNudge: enableDailyReminder,
  enableGlance: () => enableTodayGlance(),
  disableNudge: disableDailyReminder,
  disableGlance: disableTodayGlance,
};

// The one deliberate Settings surface. Scoped to comfort and access (theme, text
// size, motion), never open-ended config: that is the line that keeps "remove
// friction, never add a setting" intact everywhere else. Calm by design: an
// editorial serif header, each control a small set of clear pills (the active one
// filled mauve), and the reassurance resting at the foot of the page. Matches the
// Dusk Settings mockup in docs/design.
export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { settings, setSettings } = useSettings();
  const styles = useThemedStyles(makeStyles);
  const theme = useTheme();
  const { session, known } = useSessionState();
  // Safari can clear a signed-out list after 7 days (lib/safari-storage), so Access & data opens with the free
  // sign-in there. Only once the session is known, so it never flashes for someone signed in.
  const [safariTab] = useState(() => Platform.OS === 'web' && inSafariTab());
  const offerKeepList = safariTab && isSyncConfigured && known && !session;
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [mcpCopied, setMcpCopied] = useState(false);
  // Null until the answer arrives, and null forever if it never does. Settings is the ONE place
  // this is always simply stated: a person here has come looking for facts about their app.
  const [update, setUpdate] = useState<UpdateStatus | null>(null);
  const [mcpExpired, setMcpExpired] = useState(false); // the access token couldn't be fetched (expired session)
  const [mcpCopying, setMcpCopying] = useState(false); // a Copy my token is waiting on the zone: more taps are ignored
  const [mcpDisconnecting, setMcpDisconnecting] = useState(false);
  const [mcpDisconnectNote, setMcpDisconnectNote] = useState<string | null>(null); // calm line after a disconnect
  const { premium, entitlement, devOverride, setDevOverride, devAllowed, refresh } = usePremium();
  // A free month (given for a note, or the card-free one) says when it ends on the Premium card, in words a screen
  // reader hears too: outside the Premium screen this card is the only place that date is said.
  const monthEnd = premium ? periodLabel(entitlement.currentPeriodEnd) : null;
  const freeMonthLine = !monthEnd
    ? null
    : entitlement.status === 'given'
      ? t('feedbackMonth.premiumCardGiven', { date: monthEnd })
      : entitlement.status === 'trial'
        ? t('feedbackMonth.premiumCardFreeMonth', { date: monthEnd })
        : null;
  const [exporting, setExporting] = useState(false);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [reminderOn, setReminderOn] = useState(false);
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const [reminderHour, setReminderHour] = useState(9); // the hour the daily nudge fires (free for all, an access need)
  // Android only: the nudge, or "Today in your notifications" (the glance). iOS and the web never read it.
  const [reminderStyle, setReminderStyle] = useState<ReminderStyle>('nudge');
  // One pick of the three at a time: a tap while one is going through is dropped (lib/reminder-choice).
  const [reminderPickLine] = useState(onePickAtATime);
  // The debounced re-subscribe on +/-, which the switch always lands after (lib/reminder-hour, #16). It follows the
  // reminder's style by itself: enableDailyReminder brings the glance, never the nudge, when the glance is chosen.
  const [hourReapplier] = useState(() => hourReapply((h) => enableDailyReminder(h)));
  const [syncOk, setSyncOk] = useState<boolean | null>(null); // last sync result; false = saved local-only
  // "A month on us": whether Help's row says a month is on offer (the last real answer, then a fresh one), and the
  // one-line receipt after a note sent from here, shown until Settings is left.
  const [monthOnOffer, setMonthOnOffer] = useState(false);
  const [noteReceipt, setNoteReceipt] = useState<NoteOutcome | null>(null);
  const [confirmingAi, setConfirmingAi] = useState(false); // showing the "turn AI on" informed-consent card
  const [aiNote, setAiNote] = useState<string | null>(null); // the calm line after turning AI off
  // (The Ours row is gone: it was phase 2's way in, and Ours now lives on Today's heading and on the
  // Menu's contents page.)
  const origin = useRoomOrigin();
  // AI agent access, folded behind one row; it opens downward in its card with a 160ms fade (90ms reduced).
  const [mcpOpen, setMcpOpen] = useState(false);
  const [mcpFade] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!mcpOpen) {
      mcpFade.setValue(0);
      return;
    }
    const a = Animated.timing(mcpFade, { toValue: 1, duration: theme.reduceMotion ? 90 : 160, useNativeDriver: Platform.OS !== 'web' });
    a.start();
    return () => a.stop();
  }, [mcpOpen, mcpFade, theme.reduceMotion]);

  // Re-check the entitlement on focus (e.g. after returning from checkout) so the Premium card's
  // "Active" marker is current, and reflect the persisted daily-reminder toggle. The premium flag
  // itself comes from usePremium (the provider), so the dev override is reflected here too.
  /**
   * Take the update. Web reloads onto assets the server already has; the stores are the only path
   * on iOS and Android (there is no in-app update API on iOS at all, and Play's needs a native
   * module we do not ship). Fails silent: a link that will not open is not worth an error line.
   */
  async function takeUpdate(route: UpdateStatus['route']) {
    if (route === 'reload') {
      if (typeof window !== 'undefined') window.location.reload();
      return;
    }
    const url = updateUrl(currentPlatform());
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      // nowhere to go, and nothing worth saying about it
    }
  }

  useFocusEffect(
    useCallback(() => {
      let active = true;
      refresh();
      if (GLANCE_AVAILABLE) {
        // The switch and the style land together, so the row never shows the nudge checked for a moment before the
        // glance it really is.
        void Promise.all([loadReminderOn(), loadReminderStyle()]).then(([on, style]) => {
          if (!active) return;
          setReminderOn(on);
          setReminderStyle(style);
        });
      } else {
        void loadReminderOn().then((on) => {
          if (active) setReminderOn(on);
        });
      }
      void loadReminderHour().then((h) => {
        if (active) setReminderHour(h);
      });
      void loadLastSyncOk().then((v) => {
        if (active) setSyncOk(v);
      });
      void checkForUpdate(runningVersion(Application.nativeApplicationVersion, Constants.expoConfig?.version)).then((status) => {
        if (active) setUpdate(status);
      });
      setNoteReceipt(takeLastNoteOutcome());
      void loadGiftOffer().then((cached) => {
        if (active) setMonthOnOffer(answerSaysYes(cached, Date.now()));
      });
      // Signed out counts as yes (decision log 2026-10-25): the note says the month follows sign-in.
      void fetchMonthAnswer().then((a) => {
        if (!active || a === 'unknown') return;
        const yes = a !== 'no';
        setMonthOnOffer(yes);
        void saveGiftOffer({ canGet: yes, at: Date.now() });
      });
      return () => {
        active = false;
        setNoteReceipt(null); // the receipt lasts until Settings is left
      };
    }, [refresh]),
  );

  // Toggle the opt-in daily reminder from Settings. Mirrors the Today footer and shares the
  // same lib + persisted flag, so the two stay in sync.
  async function setReminder(on: boolean) {
    // An hour change still waiting, or still being applied, lands BEFORE the switch, never after it: an Off within
    // 0.6 s of a +/- tap used to be undone by the re-apply that tap had queued, and the reminder came back on (#16).
    await hourReapplier.settle();
    if (on) {
      const result = await enableDailyReminder(reminderHour);
      setReminderOn(result.ok);
      void saveReminderOn(result.ok);
      track('reminder.enabled', { granted: result.ok });
      setReminderNote(result.ok ? null : reminderReasonLine(result.reason)); // never a silent bounce-back
    } else {
      await disableDailyReminder();
      setReminderOn(false);
      void saveReminderOn(false);
      setReminderNote(null);
      track('reminder.disabled');
    }
  }

  // Android's three choices (2026-11-10, "Today in your notifications"): Off, a nudge at the hour, or the glance, which
  // stays in the notifications from the hour until the day is done. The glance replaces the nudge, never both, and Off
  // cancels both. What a pick does, and in what order (what is stored first, the phone after), is lib/reminder-choice,
  // node-tested. iOS and the web keep the two-way switch above, untouched. A tap on the choice already made, or while
  // a pick is going through, changes nothing. A pick that cannot go through says why, as the switch always has.
  function pickReminder(next: ReminderChoice) {
    // The choice already made returns before anything else, above all before settle(), which would drop an hour
    // change still waiting to be applied: the nudge would then keep its old hour until the next cold open.
    if (next === reminderChoiceOf({ on: reminderOn, style: reminderStyle })) return;
    void reminderPickLine(async () => {
      // A waiting hour change lands first, as it does for the switch (#16).
      await hourReapplier.settle();
      const out = await applyReminderChoice({ on: reminderOn, style: reminderStyle }, next, reminderHour, REMINDER_STEPS);
      if (out === null) return;
      setReminderOn(out.on);
      setReminderStyle(out.style);
      setReminderNote(out.reason ? reminderReasonLine(out.reason) : null);
    });
  }

  // Change the hour the daily reminder fires. The displayed time and the saved value update instantly; the
  // actual re-subscribe (web push) / re-schedule (native) is debounced so a flurry of +/- taps makes ONE
  // re-apply at the final hour, never a burst, and the last write is the one that lands.
  function changeReminderHour(next: number) {
    const h = clampHour(next);
    if (h === reminderHour) return;
    setReminderHour(h);
    void saveReminderHour(h);
    hourReapplier.schedule(h);
  }

  // Android's three choices, in the order the row reads (Off, the nudge, the glance), with the hour in both labels.
  const reminderChoice = reminderChoiceOf({ on: reminderOn, style: reminderStyle });
  const glanceChosen = GLANCE_AVAILABLE && reminderChoice === 'glance';
  const reminderChoices = reminderOptions(reminderHour);

  // The glance's quiet status line (2026-11-12), so a glance that does not show is never silent: showing now, coming
  // at the hour, put away for today, resting, or turned off in Android's settings (lib/glance-refresh's glanceStatus,
  // read from the phone by lib/reminders' readGlanceStatus). Read only while the glance is the choice, again whenever
  // the choice or the hour changes, each time Settings gains focus, each time the app comes back to the foreground
  // (from Android's own settings, say), and each time the window gets focus back, which is all Android sends when the
  // shade is pulled down over Settings and let go (a swipe there sends no 'change'). Settings' own hour is passed, so a
  // +/- tap is read before its save lands. A read that answers after a newer one began is dropped, and moving away
  // from the glance clears the line. A read that says "Showing now." while today's is not in the shade yet
  // (`lookAgain`) is read once more after a post has had time to land, so a post that never landed does not keep
  // saying it shows. A read that does not change the words leaves TalkBack quiet.
  const [glanceStatusNow, setGlanceStatusNow] = useState<GlanceStatus | null>(null);
  const [glanceLook, setGlanceLook] = useState(0); // a new look: Settings focused, the app back, or the shade let go
  useFocusEffect(
    useCallback(() => {
      if (!GLANCE_AVAILABLE) return;
      setGlanceLook((n) => n + 1);
      const appState = AppState.addEventListener('change', (state) => {
        if (state === 'active') setGlanceLook((n) => n + 1);
      });
      const shade = AppState.addEventListener('focus', () => setGlanceLook((n) => n + 1));
      return () => {
        appState.remove();
        shade.remove();
      };
    }, []),
  );
  useEffect(() => {
    let current = true;
    let again: ReturnType<typeof setTimeout> | null = null;
    const read = () => (glanceChosen ? readGlanceStatus(reminderHour) : Promise.resolve<GlanceStatus | null>(null));
    void read().then((status) => {
      if (!current) return;
      setGlanceStatusNow(status);
      if (status?.lookAgain) {
        again = setTimeout(() => {
          void read().then((next) => {
            if (current) setGlanceStatusNow(next);
          });
        }, GLANCE_SETTLE_MS + 1500);
      }
    });
    return () => {
      current = false;
      if (again !== null) clearTimeout(again);
    };
  }, [glanceChosen, reminderHour, glanceLook]);

  // The "Alarms & reminders" door under the status line: the Routines screen's own door and re-arm (routines.tsx,
  // grantExactAlarms). Without that access Android arms every alarm inexactly and can hold the glance's arrival until
  // the app next wakes, so the hour passes with nothing in the shade. The grant cannot be read from JS, so the door
  // shows from Android 12 on, as on Routines (glanceStatus' alarmDoor). openExactAlarmSettings resolves when the person
  // comes back, and granting resumes this same process, so everything already armed is armed again, exact now if they
  // allowed it: every nudge from the stored Routines, the daily one only when it is the style (never beside the glance,
  // read from the choice this screen shows, which is what is stored), and the glance's next arrival through a refresh.
  // Then the line is read again.
  async function grantExactAlarmsForGlance() {
    await openExactAlarmSettings();
    try {
      await rescheduleAllNudges(await loadRoutines(), dailyNudgeHour(reminderOn, reminderStyle, reminderHour));
    } catch {
      // best effort: the cold-start sweep remains the backstop
    }
    refreshTodayGlance();
    setGlanceLook((n) => n + 1);
  }

  // "Your stuff is yours": download (web) or share (native) a JSON of the user's
  // tasks + completions. Works with no account, the data is local.
  async function runExport() {
    setExporting(true);
    setExportNote(null);
    try {
      const tasks = await loadTasks();
      const json = buildExport(tasks, Date.now());
      const name = `doubledone-export-${toISODate(new Date())}.json`;
      if (Platform.OS === 'web') {
        const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        setExportNote(t('settings.exportDone'));
      } else {
        await Share.share({ message: json, title: name });
      }
      track('data.exported', { count: tasks.length });
    } catch {
      setExportNote(t('settings.exportError'));
    } finally {
      setExporting(false);
    }
  }

  // Delete the account + all synced data, billing FIRST: lib/account stops every Stripe subscription
  // before the RPC removes the auth row (tasks cascade), and deletes nothing if it cannot. Then wipe
  // local tasks and reset to a clean, signed-out Today.
  async function runDelete() {
    if (!supabase || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    // On Android, or for anyone the device knows a Google Play subscription for, ask the server to look at
    // Play even if it has no record of one yet (a webhook can lag a purchase by minutes).
    // The token is captured BEFORE the delete, which signs out at its end: the image purge that follows has to
    // prove whose keepsakes they are (a deleted user's token still verifies until it expires).
    const purgeAuth = await authHeader();
    // The account's keepsake pictures as its rows name them, read now because the rows go with the account and this
    // device keeps only its newest weeks. Bounded and never throws, so it can never hold up the delete (#3).
    const accountImages = await accountKeepsakeImages(supabase);
    const res = await deleteAccount(supabase, fetch, { maybePlay: STORE_SOURCE === 'google' || billedByStore(entitlement) === 'google' });
    if (!res.ok) {
      setDeleteError(
        res.error === 'billing'
          ? t('settings.deleteBillingError')
          : res.error === 'sign_in'
            ? t('settings.deleteSignIn')
            : res.cancelled > 0
              ? billedByStore(entitlement) === 'google'
                ? t('settings.deleteAfterBillingGoogle')
                : t('settings.deleteAfterBilling')
              : t('settings.deleteError'),
      );
      // Billing may have stopped even when the delete did not happen (a cancel that landed before a lost
      // reply, or one of two subscriptions cancelled), so the Premium card re-reads rather than keep saying
      // Active.
      if (res.error === 'delete' || res.error === 'billing') refresh();
      setDeleting(false);
      return;
    }
    track('account.deleted');
    const books = await loadScrapbooks();
    // The R2 images (this device's and the account's) and any AI connector's custody first, both with the token
    // captured before the delete.
    await Promise.all([purgeScrapbookImages([...books.map((b) => b.image), ...accountImages], purgeAuth), dropAiConnectors(purgeAuth)]);
    await wipeLocalData(); // leave nothing of the account on this device
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.assign('/'); // a clean reload to an empty, signed-out Today
    } else {
      router.replace('/today');
    }
  }

  // Reveal (and on web, copy) the user's MCP token: their Supabase access token.
  // An AI agent pastes it into its MCP client to act on this account's tasks under
  // RLS. Selectable so native users can copy it too; the token refreshes ~hourly.
  // Copying it is connecting an assistant, so the account keeps this device's time zone first and the token handed
  // over carries it, which is what puts the agent on the same day as Today (#24). The wait is capped (TOKEN_WAIT_MS),
  // then the current token is copied anyway.
  async function revealMcpToken() {
    // One copy at a time, as Disconnect is. "Copied" only shows once the wait is over, and a second tap meanwhile
    // could copy the older token, without the zone in it, over the fresh one (#24).
    if (!supabase || mcpCopying) return;
    setMcpCopying(true);
    try {
      const ready = tokenForAssistant(supabase.auth, deviceTimeZone());
      // On the web the copy starts NOW, inside the tap, and takes the token when it is ready: Safari refuses a
      // clipboard write that comes after a network wait. The selectable field below is the fallback.
      const copied = Platform.OS === 'web' ? copyWhenReady(ready) : null;
      const token = await ready;
      if (!token) {
        // The access token expired and could not refresh: point at re-sign-in instead of dead-ending silently
        // (the footnote tells users to re-copy when their agent stops, so the expired case is the common one).
        setMcpExpired(true);
        return;
      }
      setMcpExpired(false);
      setMcpToken(token);
      if (copied && (await copied)) setMcpCopied(true);
    } finally {
      setMcpCopying(false);
    }
  }

  // The immediate kill switch for URL-connected (OAuth) agents: POST /mcp/disconnect with
  // the user's own verified token, which deletes the server's custody of this account's
  // session so the next tool call from any connector fails and it must sign in again. The
  // pasted-token path expires on its own, so this is about the OAuth connectors. Best
  // effort, always calm: a failure explains, never blames.
  async function disconnectMcp() {
    if (!supabase || mcpDisconnecting) return;
    setMcpDisconnecting(true);
    setMcpDisconnectNote(null);
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!token) {
        setMcpExpired(true);
        return;
      }
      const base = process.env.EXPO_PUBLIC_AI_URL ?? 'https://api.doubledone.app';
      const res = await fetch(`${base}/mcp/disconnect`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      setMcpDisconnectNote(res.ok ? t('settings.mcpDisconnectDone') : t('settings.mcpDisconnectError'));
      // The Worker cleared the time zone kept for the assistants (#24). Clear it from here too, every time: it is
      // idempotent, it covers a Worker clear that missed, and it updates this device's copy of the account at once.
      if (res.ok) void forgetZone(supabase.auth);
    } catch {
      setMcpDisconnectNote(t('settings.mcpDisconnectError'));
    } finally {
      setMcpDisconnecting(false);
    }
  }

  // AI on/off is asymmetric on purpose: turning it OFF is the safe, private direction, so it is
  // instant. Turning it ON is when text leaves the device, so it asks for a clear, informed tap first.
  function turnAiOff() {
    setSettings({ aiEnabled: false });
    setConfirmingAi(false);
    // The switch turns off the APP's AI features only. An AI assistant connected over MCP reads tasks server-side
    // and never sees this device setting, so a signed-in user (the only one who can have connected one) is told
    // plainly that it keeps its access until disconnected.
    setAiNote(session ? `${t('settings.aiOffNote')} ${t('settings.aiOffAgentNote')}` : t('settings.aiOffNote'));
    track('ai.disabled');
  }

  function confirmAiOn() {
    setSettings({ aiEnabled: true });
    setConfirmingAi(false);
    setAiNote(null);
    track('ai.enabled');
  }

  return (
    <View style={styles.screen}>
      {/* The back row stays put; everything else scrolls. "‹ Menu" from the contents page (the room-entry
          handoff's back-label rule), "‹ Today" from anywhere else. */}
      <View style={{ paddingTop: insets.top + spacing.two }}>
        <RoomBackRow origin={origin} />
      </View>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header" accessibilityLabel={spoken(t('settings.title'))} android_hyphenationFrequency="normal">
          {t('settings.title')}
        </Text>
        <Text style={styles.subtitle}>{t('settings.subtitle')}</Text>

        {/* FIVE CARDS under serif headings (the room-entry handoff, section 8). Every control and every string
            from the long single column is still here; they are only grouped. Rows split by hairlines, links
            become whole-row taps with a chevron, and the accent is kept for active choices. */}
        <Text style={styles.sectionHead} accessibilityRole="header">
          {t('settings.bandComfort')}
        </Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <Choice<ThemePref>
              label={t('settings.themeLabel')}
              hint={t('settings.themeHint')}
              value={settings.theme}
              options={[
                { value: 'system', label: t('settings.themeSystem') },
                { value: 'light', label: t('settings.themeLight') },
                { value: 'dark', label: t('settings.themeDark') },
              ]}
              onChange={(theme) => setSettings({ theme })}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Choice<TextSize>
              label={t('settings.textSizeLabel')}
              value={settings.textSize}
              options={[
                { value: 'small', label: t('settings.textSizeSmall') },
                { value: 'default', label: t('settings.textSizeDefault') },
                { value: 'large', label: t('settings.textSizeLarge') },
              ]}
              onChange={(textSize) => setSettings({ textSize })}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Choice<MotionPref>
              label={t('settings.motionLabel')}
              hint={t('settings.motionHint')}
              value={settings.motion}
              options={[
                { value: 'system', label: t('settings.motionFollowSystem') },
                { value: 'reduce', label: t('settings.motionReduce') },
              ]}
              onChange={(motion) => setSettings({ motion })}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            <Choice<FinishedTasks>
              label={t('settings.finishedLabel')}
              hint={t('settings.finishedHint')}
              value={settings.finishedTasks}
              options={[
                { value: 'keep', label: t('settings.finishedKeep') },
                { value: 'tuck', label: t('settings.finishedTuck') },
              ]}
              onChange={(finishedTasks) => {
                setSettings({ finishedTasks });
                track('finished_tasks.set', { value: finishedTasks, via: 'settings' });
              }}
            />
          </View>
          <View style={styles.divider} />
          <View style={styles.row}>
            {GLANCE_AVAILABLE ? (
              // Android: three radios, stacked because each says what it does. The row's old hint ("One gentle nudge
              // a day... Nothing more.") is not drawn here: each choice carries its own line, and that one would
              // contradict the glance.
              <View>
                <Text style={styles.rowLabel}>{t('settings.reminderLabel')}</Text>
                <View style={styles.reminderChoices} accessibilityRole="radiogroup" accessibilityLabel={t('settings.reminderLabel')}>
                  {reminderChoices.map((c, i, all) => {
                    const on = reminderChoice === c.value;
                    return (
                      <Pressable
                        key={c.value}
                        onPress={() => void pickReminder(c.value)}
                        accessibilityRole="radio"
                        aria-checked={on}
                        // The visible words first, then what the choice does (label in name, WCAG 2.5.3).
                        accessibilityLabel={c.sub ? `${c.label}. ${c.sub}` : c.label}
                        // The repo's radio group (components/radio-door): one tab stop and the arrow keys on the web. It
                        // adds nothing on a phone, where TalkBack already reads the radios, so it is inert while the
                        // glance is Android only, and kept so this stays a whole radio group anywhere it renders.
                        {...radioDoor(i, all.length, on, (n) => void pickReminder(all[n].value))}
                        style={({ pressed }) => [styles.reminderChoice, on && styles.reminderChoiceOn, pressed && styles.pressed]}
                      >
                        <Text style={[styles.reminderChoiceLabel, on && styles.reminderChoiceLabelOn]}>{c.label}</Text>
                        {c.sub ? <Text style={[styles.reminderChoiceSub, on && styles.reminderChoiceSubOn]}>{c.sub}</Text> : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : (
              <Choice<'off' | 'on'>
                label={t('settings.reminderLabel')}
                hint={t('settings.reminderHint')}
                value={reminderOn ? 'on' : 'off'}
                options={[
                  { value: 'off', label: t('common.off') },
                  { value: 'on', label: t('common.on') },
                ]}
                onChange={(v) => setReminder(v === 'on')}
              />
            )}
            {/* Polite on Android, where a pick refused with notifications blocked brings no system dialog and leaves the
                radio as it was, so TalkBack hears why. iOS and the web keep exactly what they had. */}
            {reminderNote && (
              <Text style={styles.rowHint} accessibilityLiveRegion={GLANCE_AVAILABLE ? 'polite' : undefined}>
                {reminderNote}
              </Text>
            )}
            {reminderOn && (
              <View style={styles.reminderTimeRow}>
                <Text style={styles.reminderTimeLabel}>{t('settings.remindMeAt')}</Text>
                <View style={styles.stepper}>
                  <Pressable
                    onPress={() => changeReminderHour(reminderHour - 1)}
                    disabled={reminderHour <= 0}
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.reminderEarlier')}
                    hitSlop={8}
                    style={({ pressed }) => [styles.stepBtn, reminderHour <= 0 && styles.stepBtnOff, pressed && styles.pressed]}
                  >
                    <Text style={styles.stepGlyph}>−</Text>
                  </Pressable>
                  <Text
                    style={styles.stepValue}
                    accessibilityLabel={t('settings.reminderAtA11y', { time: formatReminderHour(reminderHour) })}
                  >
                    {formatReminderHour(reminderHour)}
                  </Text>
                  <Pressable
                    onPress={() => changeReminderHour(reminderHour + 1)}
                    disabled={reminderHour >= 23}
                    accessibilityRole="button"
                    accessibilityLabel={t('today.laterHeading')}
                    hitSlop={8}
                    style={({ pressed }) => [styles.stepBtn, reminderHour >= 23 && styles.stepBtnOff, pressed && styles.pressed]}
                  >
                    <Text style={styles.stepGlyph}>+</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {/* The glance's own line, under the hour that shapes it: when it leaves, and that the lock screen is the
                phone's call, never a promise. From 9 pm it would have no window at all, so it asks, calmly, for an
                earlier time instead. Polite, so a screen reader hears the switch as the hour crosses 9 pm. */}
            {glanceChosen ? (
              <Text style={styles.reminderGlanceNote} accessibilityLiveRegion="polite">
                {glanceSettingsLine(reminderHour)}
              </Text>
            ) : null}
            {/* What the glance is doing now (glanceStatusNow, above), one quiet line that names a time, never a count.
                Polite, so TalkBack hears it change while it is up. When it first appears it is simply there in the
                reading order: Android reads a live region when it changes, not when it mounts, and an announcement on
                every visit to Settings would be noise. None while the hour leaves no window: the line above asks for
                an earlier time then. Under it, while the phone may hold the arrival, the Routines screen's door to
                "Alarms & reminders", with a line of its own, because Routines' names nudges. */}
            {glanceChosen && glanceStatusNow ? (
              <View style={styles.glanceStatus}>
                <Text style={styles.glanceStatusLine} accessibilityLiveRegion="polite">
                  {glanceStatusNow.line}
                </Text>
                {glanceStatusNow.alarmDoor ? (
                  <>
                    <Text style={styles.glanceStatusLine}>{t('glance.exactHint')}</Text>
                    <Pressable
                      onPress={() => void grantExactAlarmsForGlance()}
                      accessibilityRole="button"
                      accessibilityLabel={t('routines.exactOpen')}
                      hitSlop={6}
                      style={({ pressed }) => [pressed && styles.pressed]}
                    >
                      <Text style={styles.glanceDoor}>{t('routines.exactOpen')}</Text>
                    </Pressable>
                  </>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        <Text style={styles.sectionHead} accessibilityRole="header">
          {t('settings.bandLook')}
        </Text>
        <View style={styles.card}>
          <View style={styles.row}>
            <View style={styles.accentHead}>
              <Text style={styles.rowLabel}>{t('settings.colourThemeLabel')}</Text>
              {!premium && <PremiumTag />}
            </View>
            <Text style={styles.rowHint}>
              {premium ? t('settings.colourThemeHintPremium') : t('settings.colourThemeHintFree')}
            </Text>
            <View style={styles.swatchRow}>
              {THEME_NAMES.map((name) => {
                const selected = settings.themePreset === name;
                const preset = THEME_PRESETS[name];
                const presetLabel = t(`themes.${name}`);
                // The full "name, selected, Premium" reading lives in the catalog; the partial
                // combinations compose from the name + the localised suffix keys.
                // Dusk is always free, so it never carries the Premium suffix and never gates.
                const locked = !premium && name !== 'dusk';
                const swatchA11y =
                  selected && locked
                    ? t('settings.swatchA11y', { presetName: presetLabel })
                    : `${presetLabel}${selected ? t('settings.swatchSelectedSuffix') : ''}${locked ? t('settings.swatchPremiumSuffix') : ''}`;
                return (
                  <Pressable
                    key={name}
                    onPress={() => {
                      if (!locked) {
                        setSettings({ themePreset: name });
                        track('theme.set', { theme: name });
                      } else {
                        track('premium.gate_hit', { reason: 'theme' });
                        router.push({ pathname: '/premium', params: { from: 'theme' } });
                      }
                    }}
                    accessibilityRole="button"
                    {...picked(selected)}
                    accessibilityLabel={swatchA11y}
                    style={styles.swatchHit}
                    hitSlop={6}
                  >
                    <View style={[styles.swatchRing, selected && styles.swatchRingOn]}>
                      <View style={[styles.swatch, { backgroundColor: preset[theme.scheme].accent }]} />
                    </View>
                    <Text style={styles.swatchName}>{presetLabel}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={styles.divider} />
          {/* The Quiet interface appearance, beside the colour themes: free for everyone, the shared
              Segmented toggle. Switching re-paints the whole app live and layout-stable. It is never
              gated, in either direction, so nobody can be left stuck in a look they cannot leave. */}
          <View style={styles.row}>
            <View style={styles.accentHead}>
              <Text style={styles.rowLabel}>{t('settings.appearanceLabel')}</Text>
            </View>
            <Text style={styles.rowHint}>{t('settings.appearanceHint')}</Text>
            <View style={styles.segment}>
              <Segmented<Appearance>
                value={settings.appearance}
                options={[
                  { value: 'standard', label: t('settings.appearanceStandard') },
                  { value: 'quiet', label: t('settings.appearanceQuiet') },
                ]}
                onChange={(ap) => {
                  setSettings({ appearance: ap });
                  track('appearance.set', { appearance: ap });
                }}
                accessibilityLabel={t('settings.appearanceLabel')}
              />
            </View>
          </View>
        </View>

        <Text style={styles.sectionHead} accessibilityRole="header">
          {t('settings.bandAi')}
        </Text>
        <View style={styles.card}>
          <View style={styles.rowTight}>
            <Text style={styles.rowHint}>{settings.aiEnabled ? t('settings.aiStatusOn') : t('settings.aiStatusOff')}</Text>
          </View>
          <View style={styles.divider} />
          {settings.aiEnabled ? (
            <LinkRow label={t('settings.turnAiOffLink')} a11y={t('settings.turnAiOffA11y')} onPress={turnAiOff} />
          ) : confirmingAi ? (
            <View style={styles.row}>
              <View style={styles.confirmBox}>
                <Text style={styles.confirmText}>{t('settings.aiConsentBody')}</Text>
                <View style={styles.confirmRow}>
                  <Pressable onPress={() => setConfirmingAi(false)} accessibilityRole="button" accessibilityLabel={t('common.notNow')} hitSlop={6}>
                    <Text style={styles.keep}>{t('common.notNow')}</Text>
                  </Pressable>
                  <Pressable onPress={confirmAiOn} accessibilityRole="button" accessibilityLabel={t('settings.aiConsentTurnOn')} hitSlop={6}>
                    <Text style={styles.confirmYes}>{t('settings.aiConsentTurnOn')}</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : (
            <LinkRow label={t('settings.turnAiOnLink')} a11y={t('settings.turnAiOnA11y')} onPress={() => setConfirmingAi(true)} />
          )}
          {aiNote ? <Text style={styles.cardNote}>{aiNote}</Text> : null}
          {/* AI agent access: one collapsed row, opening downward in its card. Only when signed in, as before,
              and nothing that was in it is removed. */}
          {session ? (
            <>
              <View style={styles.divider} />
              <LinkRow
                label={t('settings.mcpLabel')}
                hint={t('settings.mcpRowHint')}
                a11y={t('settings.mcpLabel')}
                chevron={mcpOpen ? '˄' : '˅'}
                expanded={mcpOpen}
                onPress={() => setMcpOpen((v) => !v)}
              />
              {mcpOpen ? (
                <Animated.View style={[styles.mcpBody, { opacity: mcpFade }]}>
                  <Text style={styles.mcpHint}>{t('settings.mcpHint')}</Text>
                  <Text style={styles.mcpUrl} selectable>
                    {MCP_URL}
                  </Text>
                  <Pressable
                    onPress={revealMcpToken}
                    disabled={mcpCopying}
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.copyMcpTokenA11y')}
                    hitSlop={6}
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Text style={styles.mcpAction}>{mcpCopied ? t('settings.tokenCopied') : t('settings.copyMyToken')}</Text>
                  </Pressable>
                  {mcpToken ? (
                    <Text style={styles.mcpToken} selectable numberOfLines={3}>
                      {mcpToken}
                    </Text>
                  ) : null}
                  {mcpExpired && (
                    <Pressable
                      onPress={() => router.push('/sign-in')}
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.mcpExpiredA11y')}
                      hitSlop={6}
                    >
                      <Text style={styles.mcpExpired}>{t('settings.mcpExpired')}</Text>
                    </Pressable>
                  )}
                  <Text style={styles.mcpFoot}>{t('settings.mcpFootnote')}</Text>
                  {/* inkSoft, not the accent: it is a switch, not the next step. */}
                  <Pressable
                    onPress={disconnectMcp}
                    disabled={mcpDisconnecting}
                    accessibilityRole="button"
                    accessibilityLabel={t('settings.mcpDisconnectA11y')}
                    hitSlop={6}
                    style={({ pressed }) => [pressed && styles.pressed]}
                  >
                    <Text style={styles.mcpDisconnect}>{t('settings.mcpDisconnect')}</Text>
                  </Pressable>
                  {mcpDisconnectNote ? <Text style={styles.mcpFoot}>{mcpDisconnectNote}</Text> : null}
                </Animated.View>
              ) : null}
            </>
          ) : null}
        </View>

        <Text style={styles.sectionHead} accessibilityRole="header">
          {t('settings.bandAccessData')}
        </Text>
        <View style={styles.card}>
          {session ? (
            <>
              <View style={styles.valueRow} accessible accessibilityLabel={`${t('settings.accountLabel')}. ${session.user.email ?? t('today.syncedFallbackAccount')}`}>
                <Text style={styles.linkLabel}>{t('settings.accountLabel')}</Text>
                <Text style={styles.value} numberOfLines={1}>
                  {session.user.email ?? t('today.syncedFallbackAccount')}
                </Text>
              </View>
              {syncOk === false ? <Text style={styles.cardNote}>{t('today.syncPending')}</Text> : null}
              <View style={styles.divider} />
            </>
          ) : null}
          {offerKeepList ? (
            <>
              <LinkRow
                label={t('settings.safariKeepLabel')}
                hint={t('settings.safariKeepHint')}
                a11y={t('settings.safariKeepLabel')}
                onPress={() => router.push('/sign-in')}
              />
              <View style={styles.divider} />
            </>
          ) : null}
          <LinkRow
            label={exporting ? t('settings.exporting') : t('settings.exportAction')}
            hint={t('settings.exportHint')}
            a11y={t('settings.exportAction')}
            onPress={runExport}
            disabled={exporting}
          />
          {exportNote ? <Text style={styles.cardNote}>{exportNote}</Text> : null}
          <View style={styles.divider} />
          <LinkRow label={t('settings.privacyLink')} a11y={t('settings.privacyLinkA11y')} onPress={() => router.push('/privacy')} />
          <View style={styles.divider} />
          <LinkRow label={t('settings.termsLink')} a11y={t('settings.termsLinkA11y')} onPress={() => router.push('/terms')} />
          {/* Delete is LAST in its card, in the danger colour, and opens the existing confirmation in place:
              Keep my account on the left, where the thumb rests. */}
          {session ? (
            <>
              <View style={styles.divider} />
              {confirming ? (
                // Spaced like the old confirmation box, so Delete's reach never overlaps the words above it.
                <View style={[styles.row, styles.confirmStack]}>
                  <Text style={[styles.linkLabel, styles.dangerText]}>{t('settings.deleteAccountLink')}</Text>
                  <Text style={styles.confirmText}>{t('settings.deleteConfirmBody')}</Text>
                  {/* What else goes, said before the tap (bug sweep #14): a shared list closes and keeps what you added
                      for the other person (the server freezes the pair and deletes nothing of theirs), and this
                      device is cleared too (runDelete's wipe), so Export comes first if a copy is wanted. */}
                  <Text style={styles.confirmText}>{t('settings.deleteConfirmAlso')}</Text>
                  {/* Apple billing is out of our reach, so an Apple subscriber is told BEFORE they confirm. A
                      Google Play subscriber is told that deleting turns its renewal off. Plain text on every
                      platform, never a link: it asks nothing and sells nothing. */}
                  {billedByStore(entitlement) === 'apple' ? (
                    <Text style={styles.confirmText}>{t('settings.deleteAppleNote')}</Text>
                  ) : billedByStore(entitlement) === 'google' ? (
                    <Text style={styles.confirmText}>{t('settings.deleteGoogleNote')}</Text>
                  ) : null}
                  <View style={styles.confirmRow}>
                    <Pressable
                      onPress={() => setConfirming(false)}
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.keepMyAccount')}
                      hitSlop={6}
                    >
                      <Text style={styles.keep}>{t('settings.keepMyAccount')}</Text>
                    </Pressable>
                    <Pressable
                      onPress={runDelete}
                      disabled={deleting}
                      accessibilityRole="button"
                      accessibilityLabel={t('settings.confirmDeleteA11y')}
                      hitSlop={6}
                    >
                      <Text style={styles.deleteConfirm}>{deleting ? t('settings.deleting') : t('settings.deleteAction')}</Text>
                    </Pressable>
                  </View>
                  {deleteError ? <Text style={styles.deleteErr}>{deleteError}</Text> : null}
                </View>
              ) : (
                <LinkRow label={t('settings.deleteAccountLink')} a11y={t('settings.deleteAccountLink')} onPress={() => setConfirming(true)} tone="danger" chevron={null} />
              )}
            </>
          ) : null}
        </View>

        {/* The Premium card, unchanged, between Access & data and Help. */}
        <Pressable
          onPress={() => router.push('/premium')}
          accessibilityRole="button"
          accessibilityLabel={
            premium
              ? freeMonthLine
                ? `${t('premium.brandName')}. ${freeMonthLine}`
                : t('settings.premiumCardActiveA11y')
              : SELLS_HERE
                ? t('settings.premiumCardSeePlansA11y')
                : t('premium.brandName')
          }
          style={({ pressed }) => [styles.premiumCardWrap, pressed && styles.pressed]}
        >
          <LinearGradient colors={PREMIUM_GRADIENT} locations={PREMIUM_GRADIENT_LOCATIONS} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.premiumCard}>
            <View style={styles.premiumCardText}>
              <Text style={styles.premiumCardTitle}>{t('premium.brandName')}</Text>
              <Text style={styles.premiumCardSub}>
                {premium
                  ? (freeMonthLine ?? t('settings.premiumCardActiveSub'))
                  : settings.aiEnabled
                    ? t('settings.premiumCardSubAi')
                    : t('settings.premiumCardSubNoAi')}
              </Text>
            </View>
            <Text style={styles.premiumCardCue}>{premium ? t('settings.premiumCardActiveCue') : '›'}</Text>
          </LinearGradient>
        </Pressable>

        <Text style={styles.sectionHead} accessibilityRole="header">
          {t('settings.bandHelp')}
        </Text>
        <View style={styles.card}>
          {noteReceipt ? (
            <View style={styles.row} accessibilityLiveRegion="polite">
              <Text style={styles.feedbackThanks}>
                {noteReceipt.kind === 'given'
                  ? t('feedbackMonth.helpGiven', { date: periodLabel(noteReceipt.until) ?? '' })
                  : t('feedbackMonth.helpSent')}
              </Text>
            </View>
          ) : (
            // The note has its own screen now ("A month on us", 2026-10-25): the inline form it replaces sat
            // under the keyboard, and one screen means one keyboard answer and one saved draft.
            <LinkRow
              label={t('settings.sendFeedback')}
              hint={monthOnOffer && !premium ? t('feedbackMonth.helpOfferLine') : undefined}
              a11y={t('settings.sendFeedback')}
              onPress={() => router.push({ pathname: '/note', params: { from: 'settings' } })}
            />
          )}
          <View style={styles.divider} />
          <LinkRow
            label={t('settings.seeWelcomeAgain')}
            a11y={t('settings.seeWelcomeAgain')}
            onPress={() => router.push({ pathname: '/welcome', params: { replay: '1' } })}
          />
        </View>

        {devAllowed ? (
          <View>
            <Text style={styles.band}>{t('settings.bandDeveloper')}</Text>
            <View style={styles.rows}>
              <Choice<DevPremiumChoice>
                label={t('settings.devPremiumOverrideLabel')}
                hint={t('settings.devPremiumOverrideHint')}
                value={devOverride ?? 'auto'}
                options={[
                  { value: 'auto', label: t('settings.devOverrideAuto') },
                  { value: 'on', label: t('common.premium') },
                  { value: 'off', label: t('settings.devOverrideFree') },
                ]}
                onChange={(v) => setDevOverride(v === 'auto' ? null : v)}
              />
            </View>
          </View>
        ) : null}
        <Text style={styles.footnote}>{t('settings.footnote')}</Text>
        {/* The installed version, with the versionCode that Play never shows the user. Every
            store build shares the version NAME (1.0.0), so during the v19/v20 keyboard-fix
            confusion (2026-07-27) there was literally no way for a tester to say which build
            they held. This one quiet line ends that class of ambiguity. Not a catalog string:
            it is an identifier, identical in every locale. */}
        <Text style={styles.footnote}>
          {`v${runningVersion(Application.nativeApplicationVersion, Constants.expoConfig?.version)} (${Application.nativeBuildVersion ?? 'web'})`}
          {update && !update.behind ? `  ·  ${t('updates.upToDate')}` : ''}
        </Text>

        {/* Out of date, said ONCE, in the one place somebody has gone looking for facts about their
            app. A sage line and one control, never a badge and never a modal: this is a to-do app
            for people already carrying more demands than they can hold, and "you are out of date"
            is a demand. The reassurance is the load-bearing half, and both halves are literally
            true: web drafts do persist across a reload, and an update never touches stored lists. */}
        {update?.behind ? (
          <View style={styles.updateBlock}>
            <Text style={styles.updateLine}>{update.route === 'reload' ? t('updates.webReady') : t('updates.nativeOld')}</Text>
            <Pressable
              onPress={() => void takeUpdate(update.route)}
              accessibilityRole="button"
              accessibilityLabel={update.route === 'reload' ? t('updates.reload') : t('updates.openStore')}
              hitSlop={6}
            >
              <Text style={styles.updateAction}>{update.route === 'reload' ? t('updates.reload') : t('updates.openStore')}</Text>
            </Pressable>
            <Text style={styles.footnote}>{update.route === 'reload' ? t('updates.webKept') : t('updates.nativeKept')}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

type ChoiceProps<T extends string> = {
  label: string;
  hint?: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
};

// A calm settings row: the label and optional hint, then a shared Segmented toggle
// (the active option filled with the mauve tint and a bolder mauve border). No
// switch to find. The segmented row is the shared Segmented component, so the
// settings toggles and the breakdown gradual/same-day toggle stay one shape.
function Choice<T extends string>({ label, hint, value, options, onChange }: ChoiceProps<T>) {
  const styles = useThemedStyles(makeStyles);
  return (
    <View>
      <Text style={styles.rowLabel}>{label}</Text>
      {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      <View style={styles.segment}>
        <Segmented value={value} options={options} onChange={onChange} accessibilityLabel={label} />
      </View>
    </View>
  );
}

type LinkRowProps = {
  label: string;
  hint?: string;
  a11y: string;
  onPress: () => void;
  disabled?: boolean;
  chevron?: string | null; // the default ›; ˅ / ˄ for a row that opens in place; null for none (Delete)
  tone?: 'danger';
  expanded?: boolean;
};

// A link, as a row: at least 52pt tall, an ink label (and an optional hint), a chevron in inkSoft, and the
// whole row tappable. The accent stays for active choices and the back link, so it stops being the colour of
// every link on the page.
function LinkRow({ label, hint, a11y, onPress, disabled, chevron = '›', tone, expanded }: LinkRowProps) {
  const styles = useThemedStyles(makeStyles);
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      // The label replaces the row's text for a screen reader, so the hint rides in it (accessibilityHint
      // is not surfaced on web).
      accessibilityLabel={hint ? `${a11y}. ${hint}` : a11y}
      aria-expanded={expanded}
      aria-disabled={disabled}
      style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
    >
      <View style={styles.linkText}>
        <Text style={[styles.linkLabel, tone === 'danger' && styles.dangerText]}>{label}</Text>
        {hint ? <Text style={styles.linkHint}>{hint}</Text> : null}
      </View>
      {chevron ? (
        <Text style={styles.chevron} accessible={false} importantForAccessibility="no">
          {chevron}
        </Text>
      ) : null}
    </Pressable>
  );
}

// The house mark for a Premium option: a honey ✦ with "Premium" in inkSoft, in place of the mauve caps tag.
function PremiumTag() {
  const styles = useThemedStyles(makeStyles);
  return (
    <View style={styles.premiumTag}>
      <Text style={styles.premiumTagMark} accessible={false} importantForAccessibility="no">
        ✦
      </Text>
      <Text style={styles.premiumTagText}>{t('common.premium')}</Text>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: t.colors.bg },
    scroll: { flex: 1 },
    content: {
      paddingHorizontal: spacing.five,
      paddingBottom: spacing.six,
      maxWidth: layout.maxContentWidth,
      width: '100%',
      alignSelf: 'center',
      paddingTop: spacing.one,
    },
    // Editorial serif header at weight 400, the calm counterpoint to bold "Today".
    title: { ...t.type.title, color: t.colors.ink, marginTop: spacing.three },
    subtitle: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.body, lineHeight: 22 * t.scale, marginTop: spacing.two },
    band: {
      ...t.type.eyebrow,
      color: t.colors.inkSoft,
      textTransform: 'uppercase',
      marginTop: spacing.six,
      marginBottom: spacing.two,
    },
    rows: { marginTop: spacing.two, gap: spacing.six },
    // A section: a 22pt serif heading in ink (the old 12pt caps bands were inkFaint, 2.5:1), then one card.
    sectionHead: { color: t.colors.ink, fontSize: 22 * t.scale, lineHeight: 28 * t.scale, fontFamily: fonts.sans, fontWeight: '500', marginTop: 34, marginBottom: 10, marginHorizontal: 4 },
    // Quiet drops the card's fill and border; the serif headings, hairlines and whitespace do the separating.
    card:
      t.appearance === 'quiet'
        ? { paddingHorizontal: 4 }
        : { backgroundColor: t.colors.surface, borderWidth: border.hair, borderColor: t.colors.line, borderRadius: radius.lg, paddingHorizontal: 18, paddingVertical: 2 },
    row: { paddingVertical: spacing.four },
    rowTight: { paddingTop: spacing.four, paddingBottom: spacing.three },
    divider: { height: border.hair, backgroundColor: t.colors.line },
    linkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: spacing.three },
    linkText: { flex: 1 },
    linkLabel: { color: t.colors.ink, fontSize: 16 * t.scale, lineHeight: 22 * t.scale, fontFamily: fonts.body },
    linkHint: { color: t.colors.inkSoft, fontSize: 13.5 * t.scale, lineHeight: 19 * t.scale, fontFamily: fonts.body, marginTop: 2 },
    chevron: { color: t.colors.inkSoft, fontSize: 18 * t.scale, fontFamily: fonts.body },
    dangerText: { color: t.colors.danger },
    valueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.three, minHeight: 52, paddingVertical: spacing.three },
    value: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.body, flexShrink: 1, textAlign: 'right' },
    cardNote: { color: t.colors.inkSoft, fontSize: 13 * t.scale, lineHeight: 19 * t.scale, fontFamily: fonts.body, paddingBottom: spacing.three },
    mcpBody: { gap: spacing.two, paddingBottom: spacing.four },
    confirmStack: { gap: spacing.three },
    confirmYes: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    premiumTag: { flexDirection: 'row', alignItems: 'center', gap: 5 },
    premiumTagMark: { color: t.colors.accents[2], fontSize: 13 * t.scale, fontFamily: fonts.body },
    premiumTagText: { color: t.colors.inkSoft, fontSize: 13 * t.scale, fontFamily: fonts.body },
    rowLabel: { color: t.colors.ink, fontSize: 17 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    rowHint: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale, marginTop: spacing.one },
    accentHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.two },
    swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.four, marginTop: spacing.three },
    swatchHit: { alignItems: 'center', gap: spacing.one },
    swatchRing: { padding: 3, borderRadius: radius.pill, borderWidth: 2, borderColor: 'transparent' },
    swatchRingOn: { borderColor: t.colors.ink },
    swatch: { width: 30 * t.scale, height: 30 * t.scale, borderRadius: radius.pill },
    swatchName: { color: t.colors.inkSoft, fontSize: 12 * t.scale, fontFamily: fonts.sans },
    reminderTimeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.three, gap: spacing.three },
    reminderTimeLabel: { ...t.type.body, color: t.colors.ink },
    // Android's three reminder choices: the shared Segmented look (a hairline box, the chosen one with the mauve edge
    // and tint and its words in ink), stacked, because each choice says what it does under its name.
    reminderChoices: { gap: spacing.two, marginTop: spacing.three },
    reminderChoice: {
      borderWidth: border.hair,
      borderColor: t.colors.line,
      backgroundColor: t.colors.surface,
      borderRadius: radius.md,
      paddingVertical: spacing.three,
      paddingHorizontal: spacing.four,
      gap: spacing.half,
      minHeight: 48,
      justifyContent: 'center',
    },
    reminderChoiceOn: { borderWidth: border.thin, borderColor: t.colors.accent, backgroundColor: t.colors.accentSoft },
    reminderChoiceLabel: { ...t.type.label, color: t.colors.inkSoft },
    reminderChoiceLabelOn: { color: t.colors.ink },
    reminderChoiceSub: { color: t.colors.inkSoft, fontSize: 14 * t.scale, lineHeight: 20 * t.scale, fontFamily: fonts.body },
    reminderChoiceSubOn: { color: t.colors.ink }, // soft ink falls under AA on the chosen tint (as the welcome's cards)
    reminderGlanceNote: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale, marginTop: spacing.three },
    // The glance's status line and its "Alarms & reminders" door: the note's quiet look, and Settings' own text action.
    glanceStatus: { marginTop: spacing.two, gap: spacing.one },
    glanceStatusLine: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale },
    glanceDoor: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', marginTop: spacing.one },
    stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.two },
    stepBtn: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: border.hair, borderColor: t.colors.line, alignItems: 'center', justifyContent: 'center', backgroundColor: t.colors.surface },
    stepBtnOff: { opacity: 0.4 },
    stepGlyph: { fontSize: 22 * t.scale, lineHeight: 26 * t.scale, color: t.colors.accentText, fontFamily: fonts.body },
    stepValue: { ...t.type.bodyStrong, color: t.colors.ink, minWidth: 88, textAlign: 'center' },
    segment: { marginTop: spacing.three },
    pressed: { opacity: PRESSED_OPACITY },
    premiumCardWrap: { marginTop: spacing.six }, // between Access & data and Help (it used to pin to the page's foot)
    premiumCard: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.three,
      borderRadius: radius.lg,
      paddingVertical: spacing.five,
      paddingHorizontal: spacing.five,
      shadowColor: '#6E4A59',
      shadowOpacity: 0.3,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 5,
    },
    premiumCardText: { flex: 1, gap: spacing.one },
    premiumCardTitle: { ...t.type.heading, color: '#FFFFFF' },
    premiumCardSub: { color: '#FFFFFF', fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale }, // solid: 90% white failed AA across the gradient
    premiumCardCue: { color: '#FFFFFF', fontSize: 18 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    confirmBox: {
      marginTop: spacing.two,
      gap: spacing.three,
      padding: spacing.four,
      borderRadius: radius.md,
      borderWidth: border.hair,
      borderColor: t.colors.line,
      backgroundColor: t.colors.surface,
    },
    confirmText: { color: t.colors.ink, fontSize: 14 * t.scale, lineHeight: 20 * t.scale, fontFamily: fonts.body },
    confirmRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    keep: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600' },
    deleteConfirm: { color: t.colors.danger, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
    deleteErr: { color: t.colors.accentText, fontSize: 13 * t.scale, fontFamily: fonts.body },
    mcpHint: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale },
    mcpUrl: {
      color: t.colors.ink,
      fontSize: 13 * t.scale,
      fontFamily: fonts.body,
      backgroundColor: t.colors.surface,
      borderWidth: border.hair,
      borderColor: t.colors.line,
      borderRadius: radius.md,
      paddingVertical: spacing.two,
      paddingHorizontal: spacing.three,
      marginTop: spacing.one,
    },
    mcpAction: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', marginTop: spacing.one },
    mcpExpired: { color: t.colors.accentText, fontSize: 13 * t.scale, fontFamily: fonts.body, marginTop: spacing.two },
    mcpToken: {
      color: t.colors.inkSoft,
      fontSize: 12 * t.scale,
      fontFamily: fonts.body,
      backgroundColor: t.colors.accentSoft,
      borderRadius: radius.md,
      padding: spacing.three,
      marginTop: spacing.one,
    },
    mcpFoot: { color: t.colors.inkSoft, fontSize: 12 * t.scale, fontFamily: fonts.body, lineHeight: 18 * t.scale, marginTop: spacing.one },
    mcpDisconnect: { color: t.colors.inkSoft, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600', marginTop: spacing.three },
    feedbackThanks: { color: t.colors.doneText, fontSize: 15 * t.scale, lineHeight: 21 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '600' },
    // The update block: a fact and one control, never a badge. Sage, because nothing is wrong.
  updateBlock: { marginTop: spacing.four, gap: spacing.two },
  updateLine: { color: t.colors.inkSoft, fontSize: 14 * t.scale, fontFamily: fonts.body, lineHeight: 20 * t.scale },
  updateAction: { color: t.colors.accentText, fontSize: 15 * t.scale, fontFamily: fonts.bodyBold, fontWeight: '700' },
  footnote: {
      color: t.colors.inkSoft,
      fontSize: 13 * t.scale,
      fontFamily: fonts.body,
      lineHeight: 20 * t.scale,
      textAlign: 'center',
      paddingTop: spacing.four,
    },
  });
