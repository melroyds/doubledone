// Whether this page is a Safari browser tab, where a signed-out list can be cleared by the browser itself.
//
// The rule, from https://webkit.org/tracking-prevention/ (read 2026-12-25): Safari deletes everything a site's
// scripts have stored, localStorage and IndexedDB included, after 7 days with no user interaction with the site. A
// click, a tap or typing counts, scrolling does not. On the web a signed-out list lives only in localStorage, so it
// goes too. Home Screen web apps are exempt, and their storage is apart from Safari's, so adding the site there would
// NOT carry a list across: never suggest it as the fix. The phone apps and signed-in lists are not affected.
//
// Only Safari itself, because whether the rule also reaches Chrome, Firefox and Edge on an iPhone is not confirmed,
// and a line that names Safari would be wrong there anyway. So this matches Safari's whole user agent, start to end,
// rather than listing the others: any browser or in-app view that adds, swaps or drops a token stays quiet, new ones
// included. An iPad in desktop mode reads as a Mac, which is fine here. A browser that copies Safari's user agent
// exactly cannot be told apart.
//
// No react-native import, so vitest runs this in node. The call sites check Platform.OS === 'web'.

const SAFARI =
  /^Mozilla\/5\.0 \((?:iPhone|iPad|iPod|Macintosh)[^)]*\) AppleWebKit\/[\d.]+ \(KHTML, like Gecko\) Version\/[\d.]+ (?:Mobile\/\w+ )?Safari\/[\d.]+$/;

/** Whether this is Safari itself in a browser tab, on an iPhone, iPad or Mac. */
export function isSafariTab(userAgent: string, standalone: boolean): boolean {
  return !standalone && SAFARI.test(userAgent);
}

/** The same, asked of the page this runs in. False wherever there is no browser to ask. */
export function inSafariTab(): boolean {
  if (typeof navigator === 'undefined' || typeof window === 'undefined') return false;
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
  return isSafariTab(navigator.userAgent ?? '', standalone);
}
