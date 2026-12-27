# Contributing to DoubleDone

Thank you for looking. DoubleDone is built and run by one person, so this page is short and says plainly what helps.

## Building something on top of it

You don't need this repo for that. The [task API](docs/api.md) lets your own app, script or board work with your own tasks, with a browser sign-in or a pasted token. The [MCP server](docs/mcp.md) does the same for AI assistants. If something in either guide is wrong or missing, please [open an issue](https://github.com/melroyds/doubledone/issues/new/choose).

## Reporting a bug

[Open an issue](https://github.com/melroyds/doubledone/issues/new/choose) with what you did, what you expected and what happened, plus the version (at the foot of Settings) and whether you were on the web, an iPhone or Android.

Issues are public. Please leave out your email address, your tokens and anything private from your list. If the problem involves your account, your data or a payment, use **Send feedback** in Settings or email support@doubledone.app instead.

**A security problem never goes in an issue.** [SECURITY.md](SECURITY.md) says how to report one privately.

## Suggesting a feature

Ideas are welcome as issues, and the most useful ones describe the moment you got stuck rather than the button you want. Two things are fixed, because the people DoubleDone is for depend on them:

- **Never shame the backlog.** No red, no "overdue", no streaks, no guilt.
- **Today stays finite and calm.** An idea that adds upkeep or settings usually loses to one that removes a step.

[docs/product-spec.md](docs/product-spec.md) explains why, and [decision-log.md](decision-log.md) records what was considered and turned down.

## Sending a change

Please open an issue before writing code for anything bigger than a small fix, so you don't spend an evening on something that won't be merged. For a small fix:

1. Set the project up as [the README describes](README.md#running-it-locally), including `npm run setup`, which turns on the git hooks. The web app is the quickest way in. The phone builds need Android Studio, or a Mac with Xcode.
2. Add or update tests beside the code you change. A change people can see also needs its manual case in [`scripts/gen-test-suite.py`](scripts/gen-test-suite.py).
3. Run `npm run lint`, `npm run typecheck` and `npm test` from the repo root.
4. Write the commit message as a [Conventional Commit](https://www.conventionalcommits.org/), with the reason in the body.
5. Open a pull request into `main`. CI runs the same checks and a build of the web app.

Merging to `main` puts the change live on doubledone.app, so every merge waits for Melroy. By contributing you agree that your work is released under the [MIT licence](LICENSE).
