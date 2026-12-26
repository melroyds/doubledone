import { describe, expect, it } from 'vitest';

import { SUPPORTED, translate } from './i18n';
import { isSafariTab } from './safari-storage';

const IOS = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)';
const MAC_WEBKIT = `${MAC} AppleWebKit/605.1.15 (KHTML, like Gecko)`;

const SAFARI: Record<string, string> = {
  iPhone: `${IOS} Version/26.0 Mobile/15E148 Safari/604.1`,
  'iPad, mobile site': 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  'Mac, and an iPad in desktop mode': `${MAC_WEBKIT} Version/18.0 Safari/605.1.15`,
};

const OTHERS: Record<string, string> = {
  'Chrome on iPhone': `${IOS} CriOS/140.0.7339.101 Mobile/15E148 Safari/604.1`,
  'Firefox on iPhone': `${IOS} FxiOS/143.0 Mobile/15E148 Safari/605.1.15`,
  'Edge on iPhone': `${IOS} Version/18.0 EdgiOS/140.0.3485.54 Mobile/15E148 Safari/604.1`,
  'the Google app': `${IOS} GSA/386.0 Mobile/15E148 Safari/604.1`,
  'DuckDuckGo on iPhone': `${IOS} Version/18.6 Mobile/15E148 DuckDuckGo/7 Safari/605.1.15`,
  'a token after Safari': `${IOS} Version/18.6 Mobile/15E148 Safari/604.1 Ddg/18.6`,
  Instagram: `${IOS} Mobile/22G86 Instagram 398.0.0.31.75 (iPhone17,5; iOS 18_6; en_AU)`,
  'a bare web view': `${IOS} Mobile/15E148`,
  'Chrome on a Mac': `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36`,
  'Edge on a Mac': `${MAC} AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0`,
  'Firefox on a Mac': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:143.0) Gecko/20100101 Firefox/143.0',
  'WebKit on Linux': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  'Chrome on Android': 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
  nothing: '',
};

describe('isSafariTab: only the browser whose rule we know', () => {
  for (const [name, ua] of Object.entries(SAFARI)) {
    it(`yes in a tab, no from the Home Screen: ${name}`, () => {
      expect(isSafariTab(ua, false)).toBe(true);
      expect(isSafariTab(ua, true)).toBe(false);
    });
  }
  for (const [name, ua] of Object.entries(OTHERS)) {
    it(`no: ${name}`, () => expect(isSafariTab(ua, false)).toBe(false));
  }
});

describe('the words name Safari and the 7 days, in every language', () => {
  for (const loc of SUPPORTED) {
    it(loc, () => {
      for (const key of ['settings.safariKeepHint', 'landing.faqAccountA']) {
        const line = translate(loc, key);
        expect(line, key).toContain('Safari');
        expect(line, key).toMatch(/\b7\b/);
      }
    });
  }
});
