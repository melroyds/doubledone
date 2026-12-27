import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import {
  BADGES,
  buildLanding,
  esc,
  FAQ,
  FILM,
  LANDING_LOCALES,
  landingBoot,
  landingCampaign,
  landingCss,
  landingFilm,
  landingLocalise,
  ONBOARDED_STORAGE_KEY,
  PICTURES,
  pickLocale,
  pictureSize,
  pickPlatform,
  renderPage,
  structuredData,
  TOKENS,
} from './landing-page';
import { translate } from './i18n';
import { APP_STORE_URL, appStoreUrl, CHANNELS, PLAY_URL, playUrl } from './store-links';

const PUBLIC = join(__dirname, '..', '..', 'public');

/** The words printed on Apple's and Google's official localised badges (the files in client/public/img/badges). */
const BADGE_WORDS: Record<string, { appStore: string; play: string }> = {
  en: { appStore: 'Download on the App Store', play: 'Get it on Google Play' },
  de: { appStore: 'Laden im App Store', play: 'Jetzt bei Google Play' },
  es: { appStore: 'Consíguelo en el App Store', play: 'Disponible en Google Play' },
  fr: { appStore: "Télécharger dans l'App Store", play: 'Disponible sur Google Play' },
  it: { appStore: 'Scarica su App Store', play: 'Disponibile su Google Play' },
};

/** Width and height of a WebP file from its header (simple lossy VP8, lossless VP8L, or extended VP8X). */
function webpSize(file: string): [number, number] {
  const b = readFileSync(file);
  const kind = b.toString('ascii', 12, 16);
  if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
  if (kind === 'VP8L') {
    const bits = b.readUInt32LE(21);
    return [(bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1];
  }
  if (kind === 'VP8X') return [1 + b.readUIntLE(24, 3), 1 + b.readUIntLE(27, 3)];
  throw new Error(`not a WebP: ${file}`);
}

// A window just big enough for the head boot: the classes and attributes it sets on <html>.
function fakeWindow(opts: {
  path?: string;
  stored?: string | null;
  throws?: boolean;
  languages?: string[];
  language?: string;
  userAgent?: string;
}) {
  const classes = new Set<string>();
  const attrs: Record<string, string> = {};
  const w = {
    document: {
      documentElement: {
        classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c) },
        setAttribute: (k: string, v: string) => (attrs[k] = v),
        getAttribute: (k: string) => attrs[k] ?? null,
      },
    },
    localStorage: {
      getItem: (k: string) => {
        if (opts.throws) throw new Error('blocked');
        return k === ONBOARDED_STORAGE_KEY ? (opts.stored ?? null) : null;
      },
    },
    navigator: { languages: opts.languages ?? [], language: opts.language, userAgent: opts.userAgent },
    location: { pathname: opts.path ?? '/' },
  };
  return { w, classes, attrs };
}

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15',
  pixel: 'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36',
  tablet: 'Mozilla/5.0 (Linux; Android 15; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
  laptop: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Safari/537.36',
};

describe('pickLocale: the app’s own rule, first preferred language or English', () => {
  it('takes the first language when it is one of ours, whatever the region', () => {
    expect(pickLocale(['de-AT', 'en-GB'])).toBe('de');
    expect(pickLocale(['es-419'])).toBe('es');
    expect(pickLocale(['FR-ca'])).toBe('fr');
  });
  it('never looks past the first: a Portuguese first choice reads English, as the app does', () => {
    expect(pickLocale(['pt-BR', 'it-IT'])).toBe('en');
    expect(pickLocale([])).toBe('en');
    expect(pickLocale([undefined, null])).toBe('en');
  });
});

describe('pickPlatform: one primary action, the phone’s own store or Begin', () => {
  it('sends an iPhone to the App Store and an Android phone to Google Play', () => {
    expect(pickPlatform(UA.iphone)).toBe('ios');
    expect(pickPlatform(UA.pixel)).toBe('android');
  });
  it('gives a laptop, an iPad, an Android tablet and an unknown browser Begin', () => {
    expect(pickPlatform(UA.laptop)).toBe('desktop');
    expect(pickPlatform(UA.ipad)).toBe('desktop');
    expect(pickPlatform(UA.tablet)).toBe('desktop');
    expect(pickPlatform('')).toBe('desktop');
    expect(pickPlatform(undefined)).toBe('desktop');
  });
  it('is exactly what the inlined boot decides, for every case', () => {
    for (const ua of Object.values(UA)) {
      const { w, attrs } = fakeWindow({ userAgent: ua });
      landingBoot(w);
      expect(attrs['data-platform']).toBe(pickPlatform(ua));
    }
  });
});

describe('landingBoot: who sees the static page, decided before first paint', () => {
  it('shows it to a fresh visitor at the root, in their language', () => {
    const { w, classes, attrs } = fakeWindow({ languages: ['it-IT'] });
    landingBoot(w);
    expect([...classes]).toEqual(['dd-landing']);
    expect(attrs['data-dd-lang']).toBe('it');
    expect(attrs.lang).toBe('it');
  });

  it('hides it from a returning visitor, who goes straight to the app with no flash', () => {
    const { w, classes, attrs } = fakeWindow({ stored: 'yes', languages: ['de'] });
    landingBoot(w);
    expect([...classes]).toEqual(['dd-app']);
    // The app shows them German, so the page says German. Until 2026-11-01 only the landing set it, and a returning
    // visitor kept the export's lang="en": a screen reader read the German app in an English voice.
    expect(attrs.lang).toBe('de');
  });

  it('names the language the app will show on every route, and English when the browser asks for none of ours', () => {
    for (const path of ['/today', '/settings', '/welcome']) {
      const { w, attrs } = fakeWindow({ path, languages: ['fr-CA', 'en-GB'] });
      landingBoot(w);
      expect(attrs.lang).toBe('fr');
    }
    const blocked = fakeWindow({ throws: true, languages: ['it-IT'] });
    landingBoot(blocked.w);
    expect(blocked.attrs.lang).toBe('it');
    const other = fakeWindow({ stored: 'yes', languages: ['pt-BR', 'es-ES'] });
    landingBoot(other.w);
    expect(other.attrs.lang).toBe('en');
  });

  it('hides it on every app route, which the SPA fallback serves this same HTML for', () => {
    for (const path of ['/today', '/settings', '/share-target', '/welcome']) {
      const { w, classes } = fakeWindow({ path });
      landingBoot(w);
      expect([...classes]).toEqual(['dd-app']);
    }
  });

  it('treats unreadable storage as onboarded, exactly as loadOnboarded does', () => {
    const { w, classes } = fakeWindow({ throws: true });
    landingBoot(w);
    expect([...classes]).toEqual(['dd-app']);
  });

  it('falls back to navigator.language, then English', () => {
    const a = fakeWindow({ languages: [], language: 'fr-FR' });
    landingBoot(a.w);
    expect(a.attrs['data-dd-lang']).toBe('fr');
    const b = fakeWindow({ languages: ['ja-JP'] });
    landingBoot(b.w);
    expect(b.attrs['data-dd-lang']).toBe('en');
  });

  it('survives being inlined: the toString() that ships runs on its own', () => {
    const { w, classes, attrs } = fakeWindow({ languages: ['es-ES'], userAgent: UA.pixel });
    new Function('window', `(${landingBoot.toString()})(window);`)(w);
    expect(classes.has('dd-landing')).toBe(true);
    expect(attrs['data-platform']).toBe('android');
  });

  it('reads the same storage key and value the app writes', () => {
    const storage = readFileSync(join(__dirname, 'storage.ts'), 'utf8');
    expect(storage).toContain(`const ONBOARDED_KEY = '${ONBOARDED_STORAGE_KEY}';`);
    expect(storage).toContain("AsyncStorage.setItem(ONBOARDED_KEY, 'yes')");
    // The compiled source may carry either quote style. What matters is the exact key, compared to 'yes'.
    const src = landingBoot.toString().replace(/"/g, "'");
    expect(src).toContain(`getItem('${ONBOARDED_STORAGE_KEY}') === 'yes'`);
  });
});

describe('landingCampaign: a channel link labels the store badges, and nothing else does', () => {
  // A fake page holding the two badge links exactly as renderPage writes them.
  const page = (search: string) => {
    const anchors = [APP_STORE_URL, PLAY_URL, '/today'].map((href) => {
      const a = { href, getAttribute: (k: string) => (k === 'href' ? a.href : null), setAttribute: (k: string, v: string) => { if (k === 'href') a.href = v; } };
      return a;
    });
    const w = {
      URLSearchParams,
      location: { search },
      document: { querySelectorAll: () => anchors.filter((a) => a.href.includes('ct=website') || a.href.includes('utm_campaign%3Dwebsite')) },
    };
    return { w, anchors };
  };

  it('repeats the channel list exactly as lib/store-links CHANNELS has it', () => {
    const src = landingCampaign.toString().replace(/"/g, "'");
    expect(src).toContain(`[${CHANNELS.map((c) => `'${c}'`).join(', ')}]`);
  });

  it.each(CHANNELS)('?ref=%s gives both badges that channel, as the store-links builders would', (channel) => {
    const { w, anchors } = page(`?ref=${channel}`);
    landingCampaign(w);
    expect(anchors[0].href).toBe(appStoreUrl(channel));
    expect(anchors[1].href).toBe(playUrl(channel));
    expect(anchors[2].href).toBe('/today');
  });

  it('anything off the list, or nothing, leaves the website label alone', () => {
    for (const search of ['', '?ref=', '?ref=tiktok', '?ref=instagram%20x', '?ref=<b>', '?x=instagram']) {
      const { w, anchors } = page(search);
      landingCampaign(w);
      expect(anchors[0].href).toBe(APP_STORE_URL);
      expect(anchors[1].href).toBe(PLAY_URL);
    }
  });

  it('survives being inlined: the toString() that ships runs on its own', () => {
    const { w, anchors } = page('?ref=Facebook');
    new Function('window', `(${landingCampaign.toString()})(window);`)(w);
    expect(anchors[0].href).toBe(appStoreUrl('facebook'));
  });

  it('ships in the page, after the localiser has put the right language in place', () => {
    const { body } = buildLanding();
    const campaign = body.indexOf('<script id="dd-landing-campaign">');
    expect(campaign).toBeGreaterThan(-1);
    expect(campaign).toBeGreaterThan(body.lastIndexOf('ddl-ready'));
  });
});

describe('renderPage: one whole page per language, from the catalogues', () => {
  for (const loc of LANDING_LOCALES) {
    it(`${loc}: every string resolves, nothing raw, no dashes`, () => {
      const html = renderPage(loc);
      expect(html).toContain(`lang="${loc}"`);
      expect(html).not.toMatch(/(landing|welcome|common|widget|today|phase|estimate)\.[a-zA-Z]+[.a-zA-Z]*/);
      expect(html).not.toMatch(/[–—]/);
      // No control characters (a botched regex once turned French "?" into U+0001 across seventeen lines).
      expect(html).not.toMatch(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/);
      expect(html.match(/<details>/g)).toHaveLength(FAQ.length);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html).toContain('href="/today" data-dd-begin');
    });

    it(`${loc}: the headings run h1, then h2s, with h3s only under steps and moments`, () => {
      const html = renderPage(loc);
      const order = [...html.matchAll(/<(h[123])[ >]/g)].map((m) => m[1]).join(',');
      expect(order).toBe('h1,h2,h2,h2,h3,h3,h3,h2,h3,h3,h3,h3,h2,h2,h2,h2,h2');
    });

    it(`${loc}: one action per screen, three versions in the HTML, the trust line only in the hero`, () => {
      const html = renderPage(loc);
      for (const k of ['act-ios', 'act-android', 'act-desktop']) expect(html.match(new RegExp(`class="${k}"`, 'g'))).toHaveLength(3);
      expect(html.match(/class="ddl-trust"/g)).toHaveLength(3);
      expect(html.match(/class="ddl-also"/g)).toHaveLength(1);
      // Three places (hero, under the film, closing), each with Begin and the browser link of both phone versions.
      expect(html.match(/data-dd-begin/g)).toHaveLength(9);
    });

    it(`${loc}: every picture is this language’s own screen, lazy, with words for a screen reader`, () => {
      const html = renderPage(loc);
      for (const name of Object.keys(PICTURES)) {
        expect(html).toContain(`/landing/${name}-light-${loc}.webp`);
        expect(html).toContain(`/landing/${name}-dark-${loc}.webp`);
      }
      const imgs = [...html.matchAll(/<img src="\/landing\/[^"/]+" width="\d+" height="\d+" alt="([^"]*)" loading="lazy"/g)];
      expect(imgs).toHaveLength(Object.keys(PICTURES).length);
      for (const m of imgs) expect(m[1].length).toBeGreaterThan(10);
    });

    it(`${loc}: the trademark lines stay English, as legal statements (decision 2026-08-01)`, () => {
      expect(renderPage(loc)).toMatch(/<p class="ddl-tm" lang="en">Apple, the Apple logo and iPhone are trademarks of Apple Inc\.[^<]*Google LLC\.<\/p>/);
    });
  }

  it('names the audience inside the one heading, before the belief', () => {
    const html = renderPage('en');
    expect(html).toContain(
      '<h1 id="ddl-h1"><span class="ddl-kicker">A calm to-do list for adults with ADHD, autism, OCD and overwhelm.</span> <span class="ddl-belief">Today is finite and achievable.</span></h1>',
    );
  });

  it('never says "Private by default": the app keeps that phrase for AI-off, and AI starts on', () => {
    const html = renderPage('en');
    expect(html).not.toMatch(/Private by default/i);
    expect(html).toContain('On your device by default');
  });

  it('draws the card the way the app does: done rows not struck through, one step of eight filled', () => {
    const css = landingCss();
    expect(css).not.toContain('line-through');
    expect(css).toContain('width:12.5%');
  });

  it('escapes catalogue text, so an apostrophe or ampersand can never break the markup', () => {
    expect(esc(`Don't <b>&</b> "x"`)).toBe('Don&#39;t &lt;b&gt;&amp;&lt;/b&gt; &quot;x&quot;');
    expect(renderPage('en')).toContain('It&#39;s there for when your brain says you did nothing.');
  });

  it('keeps French typography: a no-break space before ? : ! ; » and after «, in the visible text', () => {
    const text = renderPage('fr')
      .replace(/<([a-z0-9]+)\b[^>]*\blang="en"[^>]*>[\s\S]*?<\/\1>/g, ' ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&#39;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')
      // The film's length, 1:50, is a clock and not a colon.
      .replace(/\b\d:\d\d\b/g, ' ');
    // Never [^...\s]: \s would swallow the plain space this test exists to reject.
    expect(text).not.toMatch(/[^\u00a0\u202f][?:!;\u00bb]/);
    expect(text).not.toMatch(/\u00ab[^\u00a0\u202f]/);
  });

  for (const loc of LANDING_LOCALES) {
    it(`${loc}: every list outside the drawn card keeps its list role (WebKit drops it under list-style:none)`, () => {
      const html = renderPage(loc).replace(/<div class="ddl-card"[\s\S]*?<\/ul>/, '');
      const lists = [...html.matchAll(/<(ol|ul)\b[^>]*>/g)].map((m) => m[0]);
      expect(lists.length).toBeGreaterThanOrEqual(3);
      for (const l of lists) expect(l).toContain('role="list"');
    });

    it(`${loc}: each badge's spoken name starts with the words printed on that badge (WCAG 2.5.3)`, () => {
      const html = renderPage(loc);
      const alts = [...html.matchAll(/<a class="ddl-badge" href="([^"]+)"><img src="[^"]+" alt="([^"]+)"/g)];
      // Hero: one per phone version plus both on the laptop row. Under the film and in the closing: Android's only
      // (on an iPhone those two are links).
      expect(alts.length).toBe(6);
      for (const [, href, alt] of alts) {
        const printed = href.includes('apps.apple.com') ? BADGE_WORDS[loc].appStore : BADGE_WORDS[loc].play;
        // A spoken name is the same words whichever apostrophe it is typed with (French uses the typographic one).
        expect(alt.replace(/&#39;/g, "'").replace(/’/g, "'").toLowerCase().startsWith(printed.toLowerCase())).toBe(true);
      }
    });

    it(`${loc}: one App Store badge per layout (Apple's rule): the iPhone closing is a plain link`, () => {
      const html = renderPage(loc);
      expect(html.match(/src="\/img\/badges\/app-store-/g)).toHaveLength(2);
    });

    it(`${loc}: without JavaScript, the hero says the browser version needs it (Begin would loop back here)`, () => {
      const html = renderPage(loc);
      expect(html.match(/<noscript>/g)).toHaveLength(1);
      expect(html.indexOf('<noscript>')).toBeLessThan(html.indexOf('id="ddl-promise-h"'));
    });
  }

  it('marks the English-only developer docs as English for the other four languages', () => {
    expect(renderPage('en')).not.toContain('hreflang');
    for (const l of ['de', 'es', 'fr', 'it'] as const) expect(renderPage(l)).toContain('/api/v1/docs" hreflang="en"');
  });
});

describe('the files the page points at are really there', () => {
  it('every picture, both themes, all five languages', () => {
    const missing: string[] = [];
    for (const loc of LANDING_LOCALES)
      for (const name of Object.keys(PICTURES))
        for (const theme of ['light', 'dark'])
          if (!existsSync(join(PUBLIC, 'landing', `${name}-${theme}-${loc}.webp`))) missing.push(`${name}-${theme}-${loc}`);
    expect(missing).toEqual([]);
  });
  it('every picture box is the size of its real file (read from the WebP header), so nothing jumps as it loads', () => {
    const off: string[] = [];
    for (const loc of LANDING_LOCALES)
      for (const name of Object.keys(PICTURES) as (keyof typeof PICTURES)[]) {
        const [w, h] = webpSize(join(PUBLIC, 'landing', `${name}-light-${loc}.webp`));
        const [bw, bh] = pictureSize(name, loc);
        if (Math.abs(bh - Math.round((bw * h) / w)) > 1) off.push(`${name}-${loc}: box ${bw}x${bh}, file ${w}x${h}`);
      }
    expect(off).toEqual([]);
  });
  it('every badge', () => {
    for (const b of Object.values(BADGES)) {
      expect(existsSync(join(PUBLIC, b.appStore)), b.appStore).toBe(true);
      expect(existsSync(join(PUBLIC, b.play)), b.play).toBe(true);
    }
  });
});

/** What an MP4's own header says: how long it runs, and whether that header comes before the picture data. */
function mp4(file: string): { seconds: number; startsAtOnce: boolean } {
  const b = readFileSync(file);
  const at = b.indexOf('mvhd', 0, 'latin1') + 4;
  const long = b[at] === 1; // version 1 keeps its times in 64 bits
  const scale = b.readUInt32BE(at + (long ? 20 : 12));
  const length = long ? Number(b.readBigUInt64BE(at + 24)) : b.readUInt32BE(at + 16);
  return { seconds: length / scale, startsAtOnce: b.indexOf('moov', 0, 'latin1') < b.indexOf('mdat', 0, 'latin1') };
}

/** The lines of a subtitle file, with their times in seconds. */
function lines(loc: string): { from: number; to: number; text: string }[] {
  const s = (v: string) => v.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  return readFileSync(join(PUBLIC, 'landing', 'film', `${loc}.vtt`), 'utf8')
    .split('\n\n')
    .slice(1)
    .filter((c) => c.includes('-->'))
    .map((c) => {
      const [time, ...text] = c.trim().split('\n');
      const [from, to] = time.split(' --> ').map(s);
      return { from, to, text: text.join('\n') };
    });
}

describe('the film: a picture until somebody asks for it (2026-12-27)', () => {
  const film = join(PUBLIC, 'landing', 'film');

  it('is as long as its button says, starts before it has all arrived, and stays light', () => {
    expect(FILM.clock).toBe(`${Math.floor(FILM.seconds / 60)}:${String(FILM.seconds % 60).padStart(2, '0')}`);
    for (const shape of ['wide', 'tall']) {
      const f = mp4(join(film, `${shape}.mp4`));
      expect(Math.round(f.seconds), shape).toBe(FILM.seconds);
      expect(f.startsAtOnce, `${shape}: header first`).toBe(true);
      expect(statSync(join(film, `${shape}.mp4`)).size, shape).toBeLessThan(8_000_000);
      expect(statSync(join(film, `${shape}.webp`)).size, shape).toBeLessThan(80_000);
    }
    expect(webpSize(join(film, 'wide.webp'))).toEqual([...FILM.wide]);
    expect(webpSize(join(film, 'tall.webp'))).toEqual([...FILM.tall]);
  });

  for (const loc of LANDING_LOCALES) {
    it(`${loc}: loads only its picture, never plays by itself, and is two plain links without JavaScript`, () => {
      const html = renderPage(loc);
      expect(html).not.toMatch(/<video|<track|autoplay/i);
      expect(html.match(/\.mp4/g)).toHaveLength(1);
      expect(html).toContain('<a href="/landing/film/wide.mp4" data-ddl-film');
      expect(html).toContain('<a href="#ddl-film-h" data-ddl-film>');
      expect(html).toContain('<h2 id="ddl-film-h">');
      expect(html).toMatch(/<img src="\/landing\/film\/wide\.webp"[^>]*alt="" loading="lazy"/);
    });

    it(`${loc}: the button's spoken name starts with the words on it, and gives the length in words (WCAG 2.5.3)`, () => {
      const label = translate(loc, 'landing.filmPlayA11y');
      expect(label.startsWith(translate(loc, 'landing.filmPlay'))).toBe(true);
      expect(label).toMatch(new RegExp(`\\b${Math.floor(FILM.seconds / 60)}\\b.*\\b${FILM.seconds % 60}\\b`));
    });
  }

  it('is never cropped, full screen included', () => {
    expect(landingCss()).toContain('.ddl-film video{object-fit:contain}');
    expect(landingCss()).not.toMatch(/video[^{]*\{[^}]*object-fit:cover/);
  });

  for (const loc of ['de', 'es', 'fr', 'it'] as const) {
    it(`${loc}: every spoken line has a subtitle, in order, inside the film, quoting the app's own words`, () => {
      const ls = lines(loc);
      expect(ls).toHaveLength(33);
      for (const [i, l] of ls.entries()) {
        expect(l.to - l.from, l.text).toBeGreaterThanOrEqual(0.8);
        expect(l.from, l.text).toBeGreaterThanOrEqual(i ? ls[i - 1].to : 0);
        expect(l.to, l.text).toBeLessThanOrEqual(FILM.seconds + 0.5);
        expect(l.text).not.toMatch(/[–—]|[\u0000-\u0009\u000b-\u001f]/);
        // The page keeps three lines for it on a phone and two from 640 up: a longer one would push the page about.
        expect(l.text.length, l.text).toBeLessThanOrEqual(90);
      }
      const all = ls.map((l) => l.text).join('\n');
      for (const k of ['today.focusOne', 'actions.makeItTiny', 'closeDay.goodnight', 'landing.castTaxes']) expect(all, k).toContain(translate(loc, k));
      expect(all).toContain(translate(loc, 'closeDay.finishedWithBigOne').replace('{count}', '1').replace(/\.$/, ''));
      if (loc === 'fr') {
        expect(all).not.toMatch(/[^\u00a0\u202f][?:!;\u00bb]/);
        expect(all).not.toMatch(/\u00ab[^\u00a0\u202f]/);
      }
    });
  }

  it('en: the captions name who speaks and the sounds that matter, for anyone who turns them on', () => {
    const all = lines('en').map((l) => l.text).join('\n');
    expect(all).toMatch(/^WOMAN: /);
    expect(all).toContain('MAN: ');
    expect(all).toContain('[four low notes climb]');
  });
});

// A page just real enough for the film: its box, the picture's link, and whatever landingFilm builds.
function filmPage(opts: { lang?: string; phone?: boolean } = {}) {
  type Fake = Record<string, any>;
  const events = () => {
    const on: Record<string, ((e?: any) => void)[]> = {};
    return { on, addEventListener: (k: string, fn: (e?: any) => void) => void (on[k] ??= []).push(fn) };
  };
  const make = (tag: string): Fake => {
    const attrs: Record<string, string> = {};
    const el: Fake = {
      tag, attrs, children: [] as Fake[], ...events(),
      setAttribute: (k: string, v: string) => (attrs[k] = v),
      getAttribute: (k: string) => attrs[k] ?? null,
      appendChild: (c: Fake) => void el.children.push(c),
      querySelector: (sel: string) => el.children.find((c: Fake) => c.tag === sel) ?? null,
      scrollIntoView: vi.fn(),
      play: vi.fn(() => Promise.resolve()),
      focus: vi.fn(),
    };
    Object.defineProperty(el, 'innerHTML', { set: () => (el.children.length = 0) });
    if (tag === 'track') el.track = { mode: 'disabled', activeCues: null, ...events() };
    return el;
  };
  const box = make('div');
  Object.assign(box.attrs, { 'data-lang': opts.lang ?? 'en', 'data-label': 'Deutsch', 'data-title': 'Watch how it all works' });
  const doc: Fake = { ...events(), fullscreenElement: null, createElement: make, getElementById: (id: string) => (id === 'ddl-film' ? box : null) };
  const w = { document: doc, matchMedia: () => ({ matches: !!opts.phone }) };
  const click = (over: Fake = {}, onFilm = true) => {
    const e = { button: 0, preventDefault: vi.fn(), target: { closest: () => (onFilm ? {} : null) }, ...over };
    for (const fn of doc.on.click ?? []) fn(e);
    return e;
  };
  return { w, doc, box, click, video: () => box.querySelector('video') as Fake };
}

describe('landingFilm: the picture turns into a player, only when asked', () => {
  it('does nothing until a click, then plays the wide film with its captions waiting behind the CC button', () => {
    const p = filmPage();
    landingFilm(p.w);
    expect(p.video()).toBeNull();
    const e = p.click();
    expect(e.preventDefault).toHaveBeenCalled();
    const v = p.video();
    expect(v.src).toBe('/landing/film/wide.mp4');
    expect(v.poster).toBe('/landing/film/wide.webp');
    expect(v.controls).toBe(true);
    expect(v.attrs).toHaveProperty('playsinline');
    expect(v.play).toHaveBeenCalledTimes(1);
    expect(v.focus).toHaveBeenCalledWith({ preventScroll: true });
    expect(v.children[0]).toMatchObject({ kind: 'captions', srclang: 'en', src: '/landing/film/en.vtt' });
    expect(v.children[0].track.mode).toBe('disabled');
    expect(p.box.children).toHaveLength(1);
  });

  it('gives a phone the tall film', () => {
    const p = filmPage({ phone: true });
    landingFilm(p.w);
    p.click();
    expect(p.video().src).toBe('/landing/film/tall.mp4');
    expect(p.video().className).toBe('ddl-film-tall');
  });

  it('writes another language’s subtitles under the film, and moves them onto it only while it fills the screen', () => {
    const p = filmPage({ lang: 'de' });
    landingFilm(p.w);
    p.click();
    const [v, line] = p.box.children;
    const words = v.children[0].track;
    expect(v.children[0]).toMatchObject({ kind: 'subtitles', srclang: 'de', label: 'Deutsch' });
    expect(words.mode).toBe('hidden');
    words.activeCues = [{ text: 'Nur der Zahnarzt.' }];
    words.on.cuechange[0]();
    expect(line.textContent).toBe('Nur der Zahnarzt.');
    words.activeCues = [];
    words.on.cuechange[0]();
    expect(line.textContent).toBe('');
    p.doc.fullscreenElement = v;
    p.doc.on.fullscreenchange[0]();
    expect(words.mode).toBe('showing');
    p.doc.fullscreenElement = null;
    p.doc.on.fullscreenchange[0]();
    expect(words.mode).toBe('hidden');
    v.on.webkitbeginfullscreen[0]();
    expect(words.mode).toBe('showing');
    v.on.webkitendfullscreen[0]();
    expect(words.mode).toBe('hidden');
  });

  it('plays the same player again on a second click, never a second one', () => {
    const p = filmPage();
    landingFilm(p.w);
    p.click();
    p.click();
    expect(p.box.children).toHaveLength(1);
    expect(p.video().play).toHaveBeenCalledTimes(2);
  });

  it('leaves a new-tab click, and every other click on the page, to the browser', () => {
    const p = filmPage();
    landingFilm(p.w);
    for (const e of [p.click({ metaKey: true }), p.click({ ctrlKey: true }), p.click({ shiftKey: true }), p.click({ button: 1 }), p.click({}, false)]) {
      expect(e.preventDefault).not.toHaveBeenCalled();
    }
    expect(p.video()).toBeNull();
  });

  it('survives a browser that refuses to start it: the player is there with its controls', async () => {
    const p = filmPage();
    const make = p.doc.createElement;
    p.doc.createElement = (tag: string) => Object.assign(make(tag), { play: () => Promise.reject(new Error('NotAllowedError')) });
    landingFilm(p.w);
    p.click();
    await Promise.resolve();
    expect(p.video().controls).toBe(true);
  });

  it('survives being inlined: the toString() that ships runs on its own', () => {
    const p = filmPage({ lang: 'it' });
    new Function('window', `(${landingFilm.toString()})(window);`)(p.w);
    p.click();
    expect(p.video().children[0].src).toBe('/landing/film/it.vtt');
    expect(buildLanding().body).toContain('<script id="dd-landing-film">');
  });
});

describe('structuredData: the site’s name, and nothing Google would flag', () => {
  it('is one valid WebSite object, with no app, FAQ or ratings markup', () => {
    const data = JSON.parse(structuredData());
    expect(data['@type']).toBe('WebSite');
    expect(data.name).toBe('DoubleDone');
    expect(data.url).toBe('https://doubledone.app/');
    expect(JSON.stringify(data)).not.toMatch(/SoftwareApplication|FAQPage|aggregateRating|review/i);
  });
  it('can never close its own <script> early', () => {
    expect(structuredData()).not.toContain('<');
  });
});

describe('the page without JavaScript, and by voice', () => {
  it('scrolls and hides the app shell unless the boot said "app" (a no-JS visitor gets neither class)', () => {
    const css = landingCss();
    expect(css).toContain('html:not(.dd-app) #root{display:none!important}');
    expect(css).toContain('html:not(.dd-app),html:not(.dd-app) body{height:auto!important');
    expect(css).not.toMatch(/html\.dd-landing[ ,]/);
  });
  it('resets the body margin itself, so the page does not paint with 8px more and jump when the app loads', () => {
    expect(landingCss()).toMatch(/html:not\(\.dd-app\),html:not\(\.dd-app\) body\{[^}]*margin:0/);
  });
  it('shows the laptop version unless the boot named a phone, so a no-JS visitor still gets Begin', () => {
    const css = landingCss();
    expect(css).toContain('#dd-landing .act-ios,#dd-landing .act-android{display:none}');
    // Begin is hidden ONLY under a phone's data-platform, never by a rule of its own.
    expect(css).toContain('html[data-platform="ios"] #dd-landing .act-desktop,html[data-platform="android"] #dd-landing .act-desktop{display:none}');
    expect(css).not.toMatch(/(^|\})#dd-landing \.act-desktop\{display:none\}/);
  });
  for (const loc of LANDING_LOCALES) {
    it(`${loc}: Begin's spoken name starts with the word on the button (WCAG 2.5.3)`, () => {
      const html = renderPage(loc);
      const m = html.match(/aria-label="([^"]+)">([^<]+)<\/a>/);
      expect(m).not.toBeNull();
      expect(m![1].toLowerCase().startsWith(m![2].toLowerCase())).toBe(true);
    });
  }
});

describe('buildLanding: what the build writes into index.html', () => {
  const { head, body } = buildLanding();
  it('puts the canonical, the data, the style and the boot in the head', () => {
    expect(head).toContain('<link rel="canonical" href="https://doubledone.app/" />');
    expect(head).toContain('application/ld+json');
    expect(head).toContain('id="dd-landing-css"');
    expect(head).toContain('id="dd-landing-boot"');
    expect(head).toContain('href="/fonts/newsreader-600.woff2" as="font"');
  });
  it('loads nothing from Google: the fonts are self-hosted', () => {
    expect(head + body).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    const css = readFileSync(join(__dirname, '..', 'global.css'), 'utf8');
    expect(css).not.toMatch(/fonts\.(googleapis|gstatic)\.com/);
    expect(css).toContain("url('/fonts/newsreader-600.woff2')");
  });
  it('ships English as the page and the other four as inert templates', () => {
    expect(body.startsWith('<div id="dd-landing">')).toBe(true);
    const outside = body.replace(/<template[\s\S]*?<\/template>/g, '');
    expect(outside.match(/id="ddl-page"/g)).toHaveLength(1);
    expect(outside).toContain('lang="en"');
    for (const l of ['de', 'es', 'fr', 'it']) expect(body).toContain(`<template id="ddl-t-${l}" lang="${l}">`);
  });
});

describe('no email collection on the landing page (email is only ever used to sign in)', () => {
  for (const loc of LANDING_LOCALES) {
    it(`${loc}: no form, no email field, nothing posted anywhere`, () => {
      const html = renderPage(loc);
      expect(html).not.toMatch(/<form|type="email"|\/subscribe/);
    });
  }
});

describe('landingLocalise: the visitor’s language swapped in before the page shows', () => {
  function fakeDoc(lang: string | null, withTemplate = true) {
    const classes = new Set<string>();
    let current = 'en-page';
    const page = { parentNode: { replaceChild: (next: string) => (current = next) } };
    const doc = {
      documentElement: {
        getAttribute: () => lang,
        classList: { add: (c: string) => classes.add(c) },
      },
      getElementById: (id: string) => {
        if (id === 'ddl-page') return page;
        if (withTemplate && id === `ddl-t-${lang}`) return { content: { cloneNode: () => `${lang}-page` } };
        return null;
      },
    };
    return { w: { document: doc }, classes, now: () => current };
  }
  it('swaps German in for a German browser, then marks the page ready', () => {
    const f = fakeDoc('de');
    landingLocalise(f.w);
    expect(f.now()).toBe('de-page');
    expect(f.classes.has('ddl-ready')).toBe(true);
  });
  it('leaves English alone, and still reveals the page if a template is missing', () => {
    const en = fakeDoc('en');
    landingLocalise(en.w);
    expect(en.now()).toBe('en-page');
    const missing = fakeDoc('it', false);
    landingLocalise(missing.w);
    expect(missing.now()).toBe('en-page');
    expect(missing.classes.has('ddl-ready')).toBe(true);
  });
});

// WCAG 2 contrast, so no text on the page can ever quietly fall below AA.
function lum(hex: string): number {
  const c = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

describe('contrast: every text colour clears WCAG AA (4.5:1), light and dark', () => {
  for (const theme of ['light', 'dark'] as const) {
    const p = TOKENS[theme];
    it(`${theme}: page text, links and the button`, () => {
      for (const fg of [p.ink, p.body, p.soft, p.mauve]) {
        expect(ratio(fg, p.paper)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(fg, p.surface)).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(p.onMauve, p.mauve), 'Begin label').toBeGreaterThanOrEqual(4.5);
    });
    it(`${theme}: the drawn card, on every stop of its sky and on its rows`, () => {
      for (const bg of [p.skyTop, p.skyMid, p.skyEnd]) {
        expect(ratio(p.ink, bg)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(p.cardSoft, bg)).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(p.mauve, p.tint), 'the selected Energy word').toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.ink, p.row)).toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.cardSoft, p.row), 'done rows').toBeGreaterThanOrEqual(4.5);
    });
  }
  it('the stylesheet uses exactly these tokens', () => {
    const css = landingCss();
    expect(css).toContain(`--mauve:${TOKENS.light.mauve}`);
    expect(css).toContain(`--mauve:${TOKENS.dark.mauve}`);
  });
});
