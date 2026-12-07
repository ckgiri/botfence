<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/ckgiri/botfence/main/assets/logo-dark.svg">
  <img src="https://raw.githubusercontent.com/ckgiri/botfence/main/assets/logo.svg" alt="botfence logo" width="96" height="96">
</picture>

# botfence

### Choose which bots can read your site

Allow search engines, block AI crawlers and scrapers, and catch fake Googlebots.<br>
One set of rules for your robots.txt and for the bots that ignore it.

[![npm version](https://img.shields.io/npm/v/botfence?color=cb3837&logo=npm)](https://www.npmjs.com/package/botfence)
[![npm downloads](https://img.shields.io/npm/dm/botfence?color=blue)](https://www.npmjs.com/package/botfence)
[![CI](https://github.com/ckgiri/botfence/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/botfence/actions/workflows/ci.yml)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**107 bots** · **9 categories** · **robots.txt** · **middleware** · **fake-bot check** · **log report** · **CLI** · **0 dependencies**

[Quick start](#-quick-start) · [Categories](#-categories) · [Rules](#-rules) · [Frameworks](#-frameworks) · [Fake bots](#-catch-fake-bots) · [CLI](#-command-line) · [API](#-api) · [FAQ](#-faq)

⭐ **Star this repo** if it helps &nbsp;·&nbsp; 🕵️ **[Report a missing bot](https://github.com/ckgiri/botfence/issues/new?template=bot.yml)** &nbsp;·&nbsp; 💖 **[Sponsor](https://github.com/sponsors/ckgiri)**

</div>

---

## 💡 What is botfence?

Bots make up a large share of the traffic to most sites. Some you want (Google, Bing, link previews in Slack), some you may not (AI training crawlers, SEO tools, scrapers). robots.txt asks bots to stay out, but only polite bots read it.

botfence gives you **one list of rules** and uses it two ways:

1. **robots.txt**, so polite bots know what they may crawl.
2. **Middleware** that returns `403` to the bots that ignore robots.txt, and to fake bots that pretend to be Googlebot.

```js
import { botfence } from 'botfence';

const fence = botfence({ block: ['ai-training', 'scraper'] });

fence.check('Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)');
// { bot: { name: 'GPTBot', operator: 'OpenAI', category: 'ai-training', ... }, blocked: true, reason: '"ai-training" is blocked' }

fence.check('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)');
// { bot: { name: 'Googlebot', ... }, blocked: false, reason: 'not in the block list' }

fence.check('Mozilla/5.0 (Windows NT 10.0; Win64; x64) ... Chrome/131.0 Safari/537.36');
// { bot: null, blocked: false, reason: 'not a bot' }
```

## 🚀 Quick start

```sh
npm install botfence
```

**Express** (also Connect, Polka and plain `node:http`):

```js
import express from 'express';
import { botfence } from 'botfence';

const app = express();
app.use(botfence({ block: ['ai-training', 'scraper'], robotsTxt: true }).middleware());
```

That is all. `robotsTxt: true` serves a matching `/robots.txt`, and blocked bots get a `403`. People are never affected.

**Just want a robots.txt?** No install needed:

```sh
npx botfence robots --block ai-training --sitemap https://example.com/sitemap.xml > public/robots.txt
```

**Want to see who is crawling you first?**

```sh
npx botfence logs /var/log/nginx/access.log
```

```
48210 requests, 17402 from bots (36%), 23 different bots

Bot                 Category     Requests  Your rules
Googlebot           search       6120      allowed
GPTBot              ai-training  3304      blocked
meta-externalagent  ai-training  2210      blocked
bingbot             search       1985      allowed
AhrefsBot           seo          1140      allowed
...

Your rules would block 6122 of these 48210 requests.
```

## 🗂️ Categories

| Category       | What it is                                                      | Examples                                                                  |
| -------------- | --------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `search`       | Search engines                                                  | Googlebot, bingbot, Applebot, DuckDuckBot, YandexBot, Baiduspider         |
| `ai-training`  | Collect pages to train AI models                                | GPTBot, ClaudeBot, Google-Extended, CCBot, Bytespider, meta-externalagent |
| `ai-search`    | Build the index behind AI answers                               | OAI-SearchBot, Claude-SearchBot, PerplexityBot                            |
| `ai-assistant` | Fetch a page when a person asks an AI assistant about it        | ChatGPT-User, Claude-User, Perplexity-User                                |
| `seo`          | SEO and marketing crawlers                                      | AhrefsBot, SemrushBot, MJ12bot, DotBot                                    |
| `social`       | Link previews in social networks and chat apps                  | facebookexternalhit, Twitterbot, Slackbot, Discordbot, WhatsApp           |
| `monitoring`   | Uptime and health checks                                        | UptimeRobot, Pingdom, kube-probe, ELB-HealthChecker                       |
| `archive`      | Web archives                                                    | archive.org_bot, ia_archiver                                              |
| `scraper`      | HTTP libraries, command-line tools, headless browsers           | curl, python-requests, Scrapy, HeadlessChrome, Go-http-client             |
| `unknown`      | Looks like a bot but is not in the list, or sends no User-Agent | `SomeNewBot/1.0`, an empty User-Agent                                     |

Two **groups** cover several categories: `ai` (all three AI categories) and `all` (everything).

See the full list with `npx botfence list`, or in [src/bots.ts](src/bots.ts).

> **AI search vs AI training.** Blocking `ai-training` keeps your content out of future models. Blocking `ai-search` or `ai-assistant` also removes you from ChatGPT, Claude and Perplexity answers, which send visitors. Most sites block only `ai-training`, which is the default.

## 📏 Rules

```js
botfence({
  block: ['ai', 'seo', 'scraper'], // categories, groups or bot names
  allow: ['ai-search', 'ChatGPT-User'], // exceptions
});
```

- **`block`** defaults to `['ai-training']`.
- **`allow`** makes exceptions. A bot name beats a category, and a category beats a group, so the rules above block AI training and AI assistants, but let AI search and ChatGPT-User in.
- Bot names match the name, id or robots.txt token, in any case: `'GPTBot'`, `'gptbot'`.
- **Typos throw at startup** (`unknown bot or category "ai-trainig"`), and so do contradictions (`"GPTBot" is in both block and allow`). A typo never quietly lets bots in.
- Blocking `unknown` blocks bots botfence doesn't recognise, and closes the `User-agent: *` group in robots.txt. The allowed bots then get their own groups, so they still get in.

Your robots.txt and your middleware always agree, because both come from the same rules:

```js
fence.robotsTxt({
  sitemap: 'https://example.com/sitemap.xml',
  disallow: ['/admin/', '/cart'], // closed to every bot
  allow: ['/admin/help'], // open inside a closed path
});
```

```
# Made with botfence: https://github.com/ckgiri/botfence

# Blocked: AI training
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
...
Disallow: /

# Blocked: scrapers
User-agent: Scrapy
User-agent: Nutch
Disallow: /

# Everyone else
User-agent: *
Allow: /admin/help
Disallow: /admin/
Disallow: /cart

Sitemap: https://example.com/sitemap.xml
```

## 🧩 Frameworks

`fence.handle(request)` works with anything built on `Request` and `Response`. It returns a response to send (the robots.txt or the block page), or `null` to carry on.

<details open>
<summary><b>Hono</b></summary>

```js
import { Hono } from 'hono';
import { botfence } from 'botfence';

const fence = botfence({ block: ['ai-training', 'scraper'], robotsTxt: true });
const app = new Hono();
app.use(async (c, next) => (await fence.handle(c.req.raw)) ?? next());
```

</details>

<details>
<summary><b>Next.js</b> (middleware)</summary>

```js
// middleware.js
import { NextResponse } from 'next/server';
import { botfence } from 'botfence';

const fence = botfence({ block: ['ai-training', 'scraper'], robotsTxt: true });

export async function middleware(request) {
  return (await fence.handle(request)) ?? NextResponse.next();
}
```

Or keep Next.js's own `app/robots.txt` route and return `fence.robotsTxt()` from it.

</details>

<details>
<summary><b>Cloudflare Workers</b></summary>

```js
import { botfence } from 'botfence';

const fence = botfence({ block: ['ai-training', 'scraper'], robotsTxt: true, verify: true });

export default {
  async fetch(request, env, ctx) {
    const ip = request.headers.get('cf-connecting-ip') ?? undefined;
    return (await fence.handle(request, ip)) ?? fetch(request);
  },
};
```

</details>

<details>
<summary><b>Bun</b> and <b>Deno</b></summary>

```js
// Bun
Bun.serve({
  async fetch(request, server) {
    return (await fence.handle(request, server.requestIP(request)?.address)) ?? new Response('Hello');
  },
});

// Deno
Deno.serve(async (request, info) => (await fence.handle(request, info.remoteAddr.hostname)) ?? new Response('Hello'));
```

</details>

<details>
<summary><b>Fastify</b></summary>

```js
const fence = botfence({ block: ['ai-training', 'scraper'], verify: true });

fastify.get('/robots.txt', (request, reply) => reply.type('text/plain').send(fence.robotsTxt()));
fastify.addHook('onRequest', async (request, reply) => {
  const { blocked } = await fence.checkRequest(request.headers['user-agent'], request.ip);
  if (blocked) return reply.code(403).send('Forbidden');
});
```

</details>

<details>
<summary><b>Anything else</b></summary>

```js
const { blocked, bot } = fence.check(userAgentHeader);
if (blocked) return sendStatus(403);
```

</details>

**Middleware options:**

| Option       | Default       | What it does                                                                                   |
| ------------ | ------------- | ---------------------------------------------------------------------------------------------- |
| `robotsTxt`  | `false`       | Serve `/robots.txt` from the same rules. Pass `{ sitemap, disallow, allow }` to add to it.     |
| `verify`     | `false`       | Block clients that claim to be an allowed bot but don't come from its official IPs. See below. |
| `monitor`    | `false`       | Never block; only call `onBot`. Try your rules on real traffic first.                          |
| `onBot`      |               | `(result, { ip, path }) => {}` for every request from a bot. Log it, count it.                 |
| `trustProxy` | `false`       | Read the client IP from `CF-Connecting-IP`, `X-Real-IP` or `X-Forwarded-For`.                  |
| `status`     | `403`         | Status code for blocked requests.                                                              |
| `message`    | `'Forbidden'` | Body for blocked requests.                                                                     |

The Node middleware also sets `req.bot` to the result, so your routes can see which bot is asking.

## 🕵️ Catch fake bots

Anyone can send `User-Agent: Googlebot`. Scrapers do it to get past blocklists. With `verify: true`, botfence checks the client IP against the ranges the operator publishes, and blocks the request if it doesn't match:

```js
app.set('trust proxy', true); // behind a proxy or load balancer? Then req.ip is the real client IP.
app.use(botfence({ verify: true }).middleware());
```

Bots with published ranges: **Googlebot**, Google-InspectionTool, AdsBot-Google, Mediapartners-Google, **bingbot**, **Applebot**, **GPTBot**, **OAI-SearchBot**, **ChatGPT-User**, **ClaudeBot**, Claude-SearchBot, Claude-User, **PerplexityBot**, Perplexity-User and MistralAI-User.

- Lists are downloaded from the operators on first use and kept for a day. A failed download is retried after 5 minutes.
- botfence **never blocks when it can't tell**: bots without published ranges, private IPs (`10.x`, `127.0.0.1`), a missing IP or a failed download all count as unverifiable.
- Only allowed bots are checked; blocked ones are blocked anyway.

On its own:

```js
import { verifyBot } from 'botfence';

await verifyBot('66.249.66.1', 'Googlebot'); // 'verified'
await verifyBot('203.0.113.9', request.headers.get('user-agent')); // 'spoofed' for a fake Googlebot
await verifyBot('203.0.113.9', 'CCBot'); // 'unverifiable': Common Crawl publishes no ranges
```

Offline, or in tests: `createVerifier({ ranges: { google: ['66.249.64.0/19'] } })`.

## ⌨️ Command line

```sh
npx botfence <command>
```

| Command                 | What it does                                                   |
| ----------------------- | -------------------------------------------------------------- |
| `robots`                | Print a robots.txt for your rules                              |
| `check <site\|file>`    | Show which bots a site's robots.txt lets in                    |
| `logs <file...>`        | Count the bots in access logs, and what your rules would block |
| `detect "<user-agent>"` | Say which bot a User-Agent belongs to                          |
| `verify <ip> <bot\|ua>` | Check an IP against a bot's official ranges                    |
| `list`                  | List the known bots (`--category ai-training`)                 |

Every command takes `--json`. `robots` and `logs` take `--block` and `--allow`.

**Check any site:**

```
$ npx botfence check nytimes.com
robots.txt: https://www.nytimes.com/robots.txt

Search engines: 0 of 17 blocked
  allowed: Googlebot, Google-InspectionTool, Storebot-Google, AdsBot-Google, ...

AI training crawlers: 14 of 22 blocked
  blocked: GPTBot, ClaudeBot, anthropic-ai, Google-Extended, Applebot-Extended, CCBot, ...
  allowed: TikTokSpider, Amazonbot, cohere-training-data-crawler, AI2Bot, ...
```

**Guard your robots.txt in CI.** Fail the build if a deploy ever lets AI training back in:

```sh
npx botfence check https://example.com --require-blocked ai-training
```

**Logs** can be nginx or Apache (combined format), or JSON lines with a `user_agent`, `userAgent` or `http_user_agent` field (Caddy's JSON logs work too). Use `-` to read stdin:

```sh
zcat /var/log/nginx/access.log.*.gz | npx botfence logs - --block ai,seo
```

## 📚 API

```ts
import {
  botfence, // (options) => Fence
  detectBot, // (userAgent) => Bot | UNKNOWN_BOT | null
  isBot, // (userAgent) => boolean
  findBot, // (nameOrId) => Bot | undefined
  verifyBot, // (ip, botOrUserAgent) => Promise<'verified' | 'spoofed' | 'unverifiable'>
  createVerifier, // ({ fetch, ttl, timeout, ranges }) => { verify, preload }
  parseRobots, // (text) => { groups, sitemaps }
  isAllowed, // (robotsTxt, agent, path = '/') => boolean, RFC 9309 matching
  auditRobots, // (robotsTxt, path = '/') => [{ bot, allowed, matched }]
  BOTS, // every known bot
  CATEGORIES,
  GROUPS,
} from 'botfence';
```

**`Fence`**: `check(ua)`, `checkRequest(ua, ip)` (also verifies), `robotsTxt(options)`, `handle(request, ip?)`, `middleware()`, and `rules`, a `Map` from each bot to `{ blocked, reason }`.

**`Bot`**: `{ id, name, operator, category, robots?, ua, ranges? }`. `robots` is the robots.txt token; it is missing for clients that never read robots.txt (curl, python-requests…).

**robots.txt matching** follows [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) and Google's parser: a bot uses the groups that name it, or else `*`; the longest matching rule wins, and `Allow` wins a tie; `*` and `$` wildcards work; `/robots.txt` is always allowed.

**Runs anywhere:** Node 20+, Bun, Deno, Cloudflare Workers, Vercel Edge and browsers. The library uses no Node APIs (only the CLI does). ESM, with TypeScript types. No dependencies.

## ❓ FAQ

<details>
<summary><b>Does this block real people?</b></summary>

No. A normal browser User-Agent is never a bot, whatever your rules. Only blocking `unknown` affects clients that send no User-Agent or an odd one, which real browsers don't.

</details>

<details>
<summary><b>Bots can lie about their User-Agent. Does this still help?</b></summary>

Most big crawlers are honest about who they are, because they want site owners to be able to block them. That covers the bulk of bot traffic. For the ones that pretend to be Googlebot or another trusted bot, turn on `verify`. For scrapers that pretend to be Chrome, you need rate limiting or a WAF; no User-Agent rule can see them.

</details>

<details>
<summary><b>Will blocking AI training hurt my Google ranking?</b></summary>

No. `Google-Extended` only controls whether Google uses your pages for its Gemini models. Googlebot and search are separate, and botfence keeps them allowed unless you block `search`.

</details>

<details>
<summary><b>Why is `scraper` not blocked by default?</b></summary>

It includes `curl`, `python-requests`, `node` and other HTTP libraries. Blocking them on an API, or on a site your own scripts call, breaks things. Block it when you know nothing legitimate calls you that way.

</details>

<details>
<summary><b>A bot is missing or in the wrong category.</b></summary>

Please [open an issue](https://github.com/ckgiri/botfence/issues/new?template=bot.yml) with the User-Agent and a link to the operator's documentation, or send a pull request to [src/bots.ts](src/bots.ts).

</details>

## 🤝 Contributing

New bots, fixes and framework recipes are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## 💖 Sponsors

botfence is free and MIT-licensed. If it saves you time or bandwidth, please consider [sponsoring](https://github.com/sponsors/ckgiri).

## 📄 License

[MIT](LICENSE)
