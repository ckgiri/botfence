# Contributing to botfence

Thanks for helping. Small, focused pull requests are the easiest to review.

## Good first contributions

- **A new bot.** Add it to `BOTS` in [src/bots.ts](src/bots.ts), in the right category. Include a link to the operator's documentation in the pull request, and add its real User-Agent to `KNOWN` in [test/detect.test.js](test/detect.test.js).
  - Put it **before** any bot whose token appears in its User-Agent (the first match wins). The tests check that no entry shadows another.
  - Set `robots` only if the bot reads robots.txt; use `tool()` for clients that don't.
  - If the operator publishes IP ranges in the usual `{ "prefixes": [...] }` JSON, add the URL to `RANGE_URLS` in [src/verify.ts](src/verify.ts).
- **A wrong detection.** A browser counted as a bot, or a bot that is missed. Add the User-Agent to the tests, then fix the pattern.
- **Framework recipes** for the README.

## Project layout

- `src/bots.ts`: the bot list.
- `src/detect.ts`: User-Agent detection.
- `src/fence.ts`: rules, `check`, `handle` and `middleware`.
- `src/robots.ts`: robots.txt parsing (RFC 9309), matching and generation.
- `src/verify.ts` and `src/ip.ts`: IP range lists and CIDR matching, without Node APIs.
- `src/cli-run.ts`: the command line. It is the only file that may import `node:*` modules.

## Setup

```sh
git clone https://github.com/ckgiri/botfence.git
cd botfence
npm install
npm test
```

Node 22 or newer is recommended for development. The package itself supports Node 20+.

## Checks

`npm run check` runs everything CI runs: lint, formatting, types, tests with coverage, and package checks. Run `npm run format` to fix formatting.

Tests live in `test/` and run against the built `dist/`.

## Releasing

1. Update the version in `package.json` and add a section to `CHANGELOG.md`.
2. Commit, then push a tag such as `v1.0.1`. The release workflow publishes to npm and creates the GitHub release.
