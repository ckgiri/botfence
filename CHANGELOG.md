# Changelog

## 1.0.0 (2026-12-07)

First release.

- `botfence({ block, allow })`: one set of rules for 107 known bots in 9 categories (search, AI training, AI search, AI assistants, SEO, link previews, monitoring, archives, scrapers), plus unknown bots.
- `robotsTxt()` builds a robots.txt that matches the rules.
- `middleware()` for Express, Connect, Polka and `node:http`; `handle(request)` for Hono, Next.js, Cloudflare Workers, Bun and Deno.
- `verify`: blocks fake bots by checking the IP against official ranges published by Google, Bing, Apple, OpenAI, Anthropic, Perplexity and Mistral.
- `detectBot`, `isBot`, `verifyBot`, and an RFC 9309 robots.txt parser (`parseRobots`, `isAllowed`, `auditRobots`).
- CLI: `robots`, `check` (with `--require-blocked` for CI), `logs`, `detect`, `verify` and `list`.
- No dependencies. The library uses no Node APIs, so it runs on edge runtimes and in browsers.
