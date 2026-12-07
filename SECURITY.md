# Security

botfence has no dependencies. The library makes network requests only when you turn on `verify`: it then downloads the official IP range lists listed in `RANGE_URLS` ([src/verify.ts](src/verify.ts)). The CLI's `check` command downloads the robots.txt you ask for.

## What botfence does and does not promise

- It identifies bots by their User-Agent. A scraper that pretends to be a normal browser is not a bot to botfence. Use rate limiting or a WAF for those.
- `verify` catches clients that pretend to be a bot with published IP ranges. It never blocks when it cannot tell (no ranges, private IP, failed download), so it fails open.
- With `trustProxy: true`, the client IP comes from headers that clients can set themselves. Only turn it on behind a proxy that overwrites them.

## Reporting a vulnerability

Please report security problems privately through [GitHub's private vulnerability reporting](https://github.com/ckgiri/botfence/security/advisories/new), not in a public issue. You will get a reply within a few days.

A missing or misclassified bot is not a security problem: please [open a normal issue](https://github.com/ckgiri/botfence/issues/new?template=bot.yml).

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅        |
