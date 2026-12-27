# Design

The DoubleDone visual system, **Dusk**: calm and warm, low-arousal, never gamified. Light-first, with a warm-charcoal dark that follows the system unless you choose in Settings. Newsreader (serif) for headings, Atkinson Hyperlegible (the Braille Institute's legibility face) for body.

| File | What it is |
|---|---|
| [`design-system.html`](design-system.html) | The full design-system reference (A0): tokens, type, components. Open in a browser. |
| [`components.html`](components.html) | Component states (A6): rows, buttons, chips, the capture send button, per-task dots, the date picker. |
| [`lookback.html`](lookback.html) | The Lookback calendar (A4): completion dots, big-win marks, the day detail. |
| [`today-dusk-light-dark.png`](today-dusk-light-dark.png) | The Today screen, light and dark. |
| [`dusk-light-and-dark.png`](dusk-light-and-dark.png) | The Dusk light/dark philosophy. |
| [`hero.jpg`](hero.jpg) | An early hero illustration from June 2026: a short, calm list in the Dusk palette. The front-page README no longer uses it. |
| [`redesign/`](redesign/README.md) | The "Dusk, evolved" handoff: the living background, the motion and the completion moments. |
| [`ours-when-prompt-v2.md`](ours-when-prompt-v2.md), [`ours-when-round3-delta.md`](ours-when-round3-delta.md) | The August 2026 design prompts for giving a shared row a day or a rhythm. [`ours-when-prompt.md`](ours-when-prompt.md) is the superseded first one. |

**In-app illustrations** (the calm "moments"): the empty-Today scene and the close-the-day card art live in [`client/assets/images/`](../../client/assets/images/) as `empty.jpg` and `closeday.jpg`; the app icon, splash, and favicon are the sage-and-mauve double-check. All generated to the Dusk palette.

**Where it's implemented:** the palettes (Dusk and the six Premium themes, each light and dark) live in [`client/src/constants/palette.ts`](../../client/src/constants/palette.ts), which [`theme.ts`](../../client/src/constants/theme.ts) builds on. The typography is wired in [`client/src/global.css`](../../client/src/global.css). The three HTML pages above are the June 2026 design, kept as drawn, so where a colour differs (the accent and the secondary text were deepened for contrast since) `palette.ts` is right. See the "Design overhaul (Dusk)" entry in [`decision-log.md`](../../decision-log.md) for the why.
