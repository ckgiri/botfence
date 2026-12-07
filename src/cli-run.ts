import { createReadStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { BOTS } from './bots.js';
import { detectBot, findBot } from './detect.js';
import { botfence, type Fence } from './fence.js';
import { auditRobots, parseRobots } from './robots.js';
import { CATEGORIES, CATEGORY_LABELS, GROUPS, type Bot, type Category } from './types.js';
import { createVerifier } from './verify.js';

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
  stdin?: NodeJS.ReadableStream;
  fetch?: typeof fetch;
}

const HELP = `botfence: choose which bots can read your site

Usage: botfence <command> [options]

Commands:
  robots                    Print a robots.txt for your rules
  check <site|file>         Show which bots a robots.txt lets in
  logs <file...>            Count the bots in access logs (use - for stdin)
  detect <user-agent>       Say which bot a User-Agent belongs to
  verify <ip> <bot|ua>      Check an IP against a bot's official IP ranges
  list                      List the known bots

Rules (robots, logs):
  --block <list>            Bots, categories or groups to block (default: ai-training)
  --allow <list>            Exceptions to --block
                            Lists are comma-separated. Categories: ${CATEGORIES.join(', ')}.
                            Groups: ${Object.keys(GROUPS).join(', ')}.

robots:
  --sitemap <url>           Add a Sitemap line (repeatable)
  --disallow <path>         A path no bot may crawl (repeatable)
  --no-comments             Leave out the comments
  -o, --output <file>       Write to a file instead of printing

check:
  --path <path>             Check this path instead of /
  --require-blocked <list>  Exit with 1 if any of these bots or categories is allowed

list:
  --category <name>         Only this category

  --json                    Print JSON
  -h, --help                Show this help
  -v, --version             Show the version

Examples:
  botfence robots --block ai-training,scraper --sitemap https://example.com/sitemap.xml > robots.txt
  botfence check example.com --require-blocked ai-training
  botfence logs /var/log/nginx/access.log
  botfence verify 66.249.66.1 Googlebot
`;

class UsageError extends Error {}

function list(values: string[] | undefined): string[] | undefined {
  if (!values?.length) return undefined;
  return values
    .flatMap((v) => v.split(','))
    .map((v) => v.trim())
    .filter(Boolean);
}

function version(): string {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  return pkg.version;
}

function pad(text: string, width: number): string {
  return text.length >= width ? text + ' ' : text.padEnd(width);
}

function table(rows: string[][]): string {
  const widths = rows[0]!.map((_, i) => Math.max(...rows.map((r) => r[i]!.length)) + 2);
  return rows
    .map((r) =>
      r
        .map((c, i) => (i === r.length - 1 ? c : pad(c, widths[i]!)))
        .join('')
        .trimEnd(),
    )
    .join('\n');
}

/** `example.com`, `https://example.com/blog` and a robots.txt URL all lead to the site's robots.txt. */
export function robotsUrl(target: string): string {
  const url = new URL(/^https?:\/\//i.test(target) ? target : `https://${target}`);
  return url.pathname.endsWith('/robots.txt') ? url.href : `${url.origin}/robots.txt`;
}

async function loadRobots(target: string, io: Io): Promise<{ source: string; text: string; missing: boolean }> {
  if (existsSync(target)) return { source: target, text: readFileSync(target, 'utf8'), missing: false };
  const url = robotsUrl(target);
  const doFetch = io.fetch ?? fetch;
  const res = await doFetch(url, {
    headers: { 'user-agent': 'botfence (+https://github.com/ckgiri/botfence)' },
    redirect: 'follow',
  });
  // RFC 9309: a 4xx means there are no rules, so everything is allowed.
  if (res.status >= 400 && res.status < 500) return { source: url, text: '', missing: true };
  if (!res.ok) throw new Error(`${url} answered ${res.status}; crawlers treat that as "keep out" until it recovers.`);
  return { source: res.url || url, text: await res.text(), missing: false };
}

function categoriesOrBots(values: string[]): (bot: Bot) => boolean {
  const tests = values.map((v) => {
    const key = v.toLowerCase();
    const group = GROUPS[key];
    if (group) return (b: Bot) => group.includes(b.category);
    if ((CATEGORIES as readonly string[]).includes(key)) return (b: Bot) => b.category === key;
    const bot = findBot(v);
    if (bot) return (b: Bot) => b === bot;
    throw new UsageError(`Unknown bot or category: ${v}`);
  });
  return (bot) => tests.some((t) => t(bot));
}

async function check(target: string, values: Record<string, unknown>, io: Io): Promise<number> {
  const { source, text, missing } = await loadRobots(target, io);
  const audit = auditRobots(parseRobots(text), (values.path as string | undefined) ?? '/');
  const required = list(values['require-blocked'] as string[] | undefined);
  const mustBlock = required ? categoriesOrBots(required) : null;
  const failures = mustBlock ? audit.filter((a) => a.allowed && mustBlock(a.bot)) : [];

  if (values.json) {
    io.out(
      JSON.stringify(
        {
          source,
          missing,
          bots: audit.map((a) => ({
            name: a.bot.name,
            category: a.bot.category,
            allowed: a.allowed,
            matched: a.matched,
          })),
          ...(required ? { requireBlocked: required, failures: failures.map((f) => f.bot.name) } : {}),
        },
        null,
        2,
      ),
    );
  } else {
    const lines = [`robots.txt: ${source}${missing ? ' (none found, so every bot is allowed)' : ''}`, ''];
    for (const category of CATEGORIES) {
      const inCategory = audit.filter((a) => a.bot.category === category);
      if (!inCategory.length) continue;
      const blocked = inCategory.filter((a) => !a.allowed).map((a) => a.bot.name);
      const allowed = inCategory.filter((a) => a.allowed).map((a) => a.bot.name);
      lines.push(`${CATEGORY_LABELS[category]}: ${blocked.length} of ${inCategory.length} blocked`);
      if (blocked.length) lines.push(`  blocked: ${blocked.join(', ')}`);
      if (allowed.length) lines.push(`  allowed: ${allowed.join(', ')}`);
      lines.push('');
    }
    if (required) {
      lines.push(
        failures.length
          ? `FAIL: should be blocked but are allowed: ${failures.map((f) => f.bot.name).join(', ')}`
          : `OK: everything in "${required.join(', ')}" is blocked.`,
      );
    }
    io.out(lines.join('\n').trimEnd());
  }
  return failures.length ? 1 : 0;
}

/** The User-Agent in a log line: a JSON field, or the last quoted string (combined log format). */
export function userAgentFromLog(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      for (const key of ['user_agent', 'userAgent', 'http_user_agent', 'user-agent', 'ua', 'agent']) {
        if (typeof obj[key] === 'string') return obj[key];
      }
      const headers = (obj.request as { headers?: Record<string, unknown> } | undefined)?.headers;
      const fromHeaders = headers?.['user-agent'] ?? headers?.['User-Agent'];
      if (Array.isArray(fromHeaders) && typeof fromHeaders[0] === 'string') return fromHeaders[0];
      if (typeof fromHeaders === 'string') return fromHeaders;
      return null;
    } catch {
      // Not JSON after all; fall through.
    }
  }
  const quoted = [...trimmed.matchAll(/"((?:[^"\\]|\\.)*)"/g)];
  if (!quoted.length) return null;
  const ua = quoted[quoted.length - 1]![1]!;
  return ua === '-' ? '' : ua;
}

async function logs(files: string[], fence: Fence, json: boolean, io: Io): Promise<number> {
  let total = 0;
  let fromBots = 0;
  const counts = new Map<Bot, number>();
  for (const file of files) {
    const input = file === '-' ? (io.stdin ?? process.stdin) : createReadStream(file);
    const lines = createInterface({ input, crlfDelay: Infinity });
    for await (const line of lines) {
      const ua = userAgentFromLog(line);
      if (ua === null) continue;
      total++;
      const bot = detectBot(ua);
      if (!bot) continue;
      fromBots++;
      counts.set(bot, (counts.get(bot) ?? 0) + 1);
    }
  }
  const rows = [...counts].sort((a, b) => b[1] - a[1]);
  if (json) {
    io.out(
      JSON.stringify(
        {
          requests: total,
          fromBots,
          bots: rows.map(([bot, n]) => ({
            name: bot.name,
            category: bot.category,
            requests: n,
            blocked: fence.rules.get(bot)!.blocked,
          })),
        },
        null,
        2,
      ),
    );
    return 0;
  }
  const share = total ? Math.round((fromBots / total) * 100) : 0;
  const lines = [`${total} requests, ${fromBots} from bots (${share}%), ${counts.size} different bots`];
  if (rows.length) {
    const blockedHits = rows.filter(([b]) => fence.rules.get(b)!.blocked).reduce((s, [, n]) => s + n, 0);
    lines.push(
      '',
      table([
        ['Bot', 'Category', 'Requests', 'Your rules'],
        ...rows.map(([bot, n]) => [
          bot.name,
          bot.category,
          String(n),
          fence.rules.get(bot)!.blocked ? 'blocked' : 'allowed',
        ]),
      ]),
      '',
      `Your rules would block ${blockedHits} of these ${total} requests.`,
    );
  }
  io.out(lines.join('\n'));
  return 0;
}

function describe(bot: Bot | null): Record<string, unknown> {
  if (!bot) return { bot: null };
  return {
    bot: bot.name,
    category: bot.category,
    operator: bot.operator,
    robots: bot.robots ?? null,
    verifiable: Boolean(bot.ranges),
  };
}

export async function run(argv: string[], io: Io): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        block: { type: 'string', multiple: true },
        allow: { type: 'string', multiple: true },
        sitemap: { type: 'string', multiple: true },
        disallow: { type: 'string', multiple: true },
        'no-comments': { type: 'boolean' },
        output: { type: 'string', short: 'o' },
        path: { type: 'string' },
        'require-blocked': { type: 'string', multiple: true },
        category: { type: 'string' },
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    });
  } catch (e) {
    io.err(`${(e as Error).message}\nRun "botfence --help" for usage.`);
    return 2;
  }
  const { values, positionals } = parsed;
  const [command, ...args] = positionals;
  if (values.version) {
    io.out(version());
    return 0;
  }
  if (values.help || !command) {
    (command || values.help ? io.out : io.err)(HELP.trimEnd());
    return values.help ? 0 : 2;
  }

  try {
    const fence = () => botfence({ block: list(values.block) ?? ['ai-training'], allow: list(values.allow) ?? [] });
    switch (command) {
      case 'robots': {
        const text = fence().robotsTxt({
          sitemap: values.sitemap ?? [],
          disallow: values.disallow ?? [],
          comments: !values['no-comments'],
        });
        if (values.output) {
          writeFileSync(values.output, text);
          io.err(`Wrote ${values.output}`);
        } else io.out(text.trimEnd());
        return 0;
      }
      case 'check':
        if (!args[0]) throw new UsageError('Usage: botfence check <site|file>');
        return await check(args[0], values, io);
      case 'logs':
        if (!args.length) throw new UsageError('Usage: botfence logs <file...> (use - for stdin)');
        return await logs(args, fence(), Boolean(values.json), io);
      case 'detect': {
        if (!args.length) throw new UsageError('Usage: botfence detect "<user-agent>"');
        const bot = detectBot(args.join(' '));
        if (values.json) io.out(JSON.stringify(describe(bot), null, 2));
        else if (!bot) io.out('Not a bot: looks like a normal browser.');
        else
          io.out(
            `${bot.name} (${CATEGORY_LABELS[bot.category]}${bot.operator !== 'Unknown' ? `, ${bot.operator}` : ''})` +
              (bot.robots && bot.robots !== '*' ? `\nrobots.txt token: ${bot.robots}` : '') +
              (bot.ranges ? `\nIts IP can be verified: botfence verify <ip> "${bot.name}"` : ''),
          );
        return 0;
      }
      case 'verify': {
        const [ip, ...rest] = args;
        if (!ip || !rest.length) throw new UsageError('Usage: botfence verify <ip> <bot|user-agent>');
        const name = rest.join(' ');
        const bot = findBot(name) ?? detectBot(name);
        if (!bot || bot.id === 'unknown') throw new UsageError(`Not a known bot: ${name}`);
        const verdict = await createVerifier(io.fetch ? { fetch: io.fetch } : {}).verify(ip, bot);
        if (values.json) io.out(JSON.stringify({ ip, bot: bot.name, verdict }, null, 2));
        else
          io.out(
            verdict === 'verified'
              ? `verified: ${ip} is one of ${bot.name}'s official IP addresses.`
              : verdict === 'spoofed'
                ? `spoofed: ${ip} is not in ${bot.name}'s official IP ranges.`
                : bot.ranges
                  ? `unverifiable: could not load ${bot.name}'s IP ranges, or ${ip} is not a public address.`
                  : `unverifiable: ${bot.operator} does not publish IP ranges for ${bot.name}.`,
          );
        return verdict === 'spoofed' ? 1 : 0;
      }
      case 'list': {
        const category = values.category?.toLowerCase();
        if (category && !(CATEGORIES as readonly string[]).includes(category)) {
          throw new UsageError(`Unknown category: ${values.category}. Categories: ${CATEGORIES.join(', ')}`);
        }
        const bots = BOTS.filter((b) => !category || b.category === (category as Category));
        if (values.json) io.out(JSON.stringify(bots.map(describe), null, 2));
        else
          io.out(
            table([
              ['Bot', 'Category', 'Operator', 'robots.txt', 'Verifiable'],
              ...bots.map((b) => [b.name, b.category, b.operator, b.robots ?? '-', b.ranges ? 'yes' : '-']),
            ]) + `\n\n${bots.length} bots`,
          );
        return 0;
      }
      default:
        throw new UsageError(`Unknown command: ${command}\nRun "botfence --help" for usage.`);
    }
  } catch (e) {
    io.err(
      e instanceof UsageError || e instanceof Error
        ? e.message.startsWith('botfence: ')
          ? e.message.slice(10)
          : e.message
        : String(e),
    );
    return e instanceof UsageError ? 2 : 1;
  }
}
