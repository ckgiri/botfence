import { BOTS, UNKNOWN_BOT } from './bots.js';
import { detectBot } from './detect.js';
import { buildRobots, type RobotsOptions } from './robots.js';
import { CATEGORIES, GROUPS, type Bot, type Category, type CheckResult } from './types.js';
import { createVerifier, type Verifier, type VerifierOptions } from './verify.js';

export interface FenceOptions {
  /**
   * Bots to block: categories (`'ai-training'`), groups (`'ai'`, `'all'`) or bot names (`'GPTBot'`).
   * Default: `['ai-training']`.
   */
  block?: readonly string[];
  /** Exceptions to `block`, in the same form. A bot name beats a category, and a category beats a group. */
  allow?: readonly string[];
  /** Serve `/robots.txt` from the middleware, built from the same rules. Pass options to add sitemaps and paths. */
  robotsTxt?: boolean | RobotsOptions;
  /** Block clients that claim to be an allowed bot but don't come from its official IP ranges. Default: false. */
  verify?: boolean | VerifierOptions;
  /** Report what would happen without blocking anything. */
  monitor?: boolean;
  /** Read the client IP from `X-Forwarded-For` and similar headers. Only enable behind a proxy you trust. */
  trustProxy?: boolean;
  /** Status for blocked requests. Default: 403. */
  status?: number;
  /** Body for blocked requests. Default: `Forbidden`. */
  message?: string;
  /** Called for every request from a bot, blocked or not. */
  onBot?: (result: CheckResult, info: { ip: string | undefined; path: string }) => void;
}

/** The minimum of Node's `IncomingMessage` that botfence reads. Express, Connect and Polka requests fit. */
export interface NodeRequest {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined>;
  socket?: { remoteAddress?: string };
  ip?: string;
  bot?: CheckResult;
}

/** The minimum of Node's `ServerResponse` that botfence uses. */
export interface NodeResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

export interface Fence {
  /** Decide for a User-Agent without verifying the IP. */
  check(userAgent: string | null | undefined): CheckResult;
  /** Like `check`, and also verifies the IP when `verify` is on. */
  checkRequest(userAgent: string | null | undefined, ip: string | undefined): Promise<CheckResult>;
  /** robots.txt for these rules. Options here are merged over the `robotsTxt` option. */
  robotsTxt(options?: RobotsOptions): string;
  /**
   * For any framework built on `Request`/`Response`: Hono, Next.js middleware, Cloudflare Workers, Deno, Bun.
   * Returns a response to send (robots.txt or the block page), or `null` to carry on.
   */
  handle(request: Request, ip?: string): Promise<Response | null>;
  /** Express/Connect/`node:http` middleware. Sets `req.bot` to the result. */
  middleware(): (req: NodeRequest, res: NodeResponse, next: (err?: unknown) => void) => Promise<void>;
  /** The decision for each known bot. */
  readonly rules: ReadonlyMap<Bot, { blocked: boolean; reason: string }>;
}

interface Entry {
  kind: 'block' | 'allow';
  level: 1 | 2 | 3;
  label: string;
  categories?: ReadonlySet<Category>;
  bots?: ReadonlySet<Bot>;
}

function parseEntry(raw: string, kind: Entry['kind']): Entry {
  const key = raw.trim().toLowerCase();
  const group = GROUPS[key];
  if (group) return { kind, level: 1, label: key, categories: new Set(group) };
  if ((CATEGORIES as readonly string[]).includes(key))
    return { kind, level: 2, label: key, categories: new Set([key as Category]) };
  const bots = [...BOTS, UNKNOWN_BOT].filter(
    (b) => b.id === key || b.name.toLowerCase() === key || (b.robots !== undefined && b.robots.toLowerCase() === key),
  );
  if (bots.length) return { kind, level: 3, label: bots[0]!.name, bots: new Set(bots) };
  throw new Error(
    `botfence: unknown bot or category "${raw}" in ${kind}. Categories: ${CATEGORIES.join(', ')}. Groups: ${Object.keys(GROUPS).join(', ')}.`,
  );
}

function applies(entry: Entry, bot: Bot): boolean {
  return entry.bots ? entry.bots.has(bot) : entry.categories!.has(bot.category);
}

function decide(entries: Entry[], bot: Bot): { blocked: boolean; reason: string } {
  const hits = entries.filter((e) => applies(e, bot));
  if (!hits.length) return { blocked: false, reason: 'not in the block list' };
  const top = Math.max(...hits.map((e) => e.level));
  const best = hits.filter((e) => e.level === top);
  const kinds = new Set(best.map((e) => e.kind));
  if (kinds.size > 1) {
    const labels = [...new Set(best.map((e) => `"${e.label}"`))];
    throw new Error(
      labels.length === 1
        ? `botfence: ${labels[0]} is in both block and allow.`
        : `botfence: ${bot.name} is both blocked and allowed, by ${labels.join(' and ')}.`,
    );
  }
  const winner = best[0]!;
  const what = winner.level === 3 ? winner.label : `"${winner.label}"`;
  return winner.kind === 'block'
    ? { blocked: true, reason: `${what} is blocked` }
    : { blocked: false, reason: `${what} is allowed` };
}

function firstHeader(value: string | string[] | null | undefined): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return v ?? undefined;
}

function forwardedIp(get: (name: string) => string | undefined): string | undefined {
  const direct = get('cf-connecting-ip') ?? get('x-real-ip');
  if (direct) return direct.trim();
  return get('x-forwarded-for')?.split(',')[0]?.trim() || undefined;
}

const HUMAN: CheckResult = Object.freeze({ bot: null, blocked: false, reason: 'not a bot' });

/**
 * Create a fence: one set of rules for your robots.txt and for blocking bots that ignore it.
 *
 * ```js
 * const fence = botfence({ block: ['ai-training', 'scraper'], allow: ['ChatGPT-User'] });
 * fence.check('Mozilla/5.0 (compatible; GPTBot/1.2)'); // { blocked: true, ... }
 * fence.robotsTxt({ sitemap: 'https://example.com/sitemap.xml' });
 * ```
 */
export function botfence(options: FenceOptions = {}): Fence {
  const entries = [
    ...(options.block ?? ['ai-training']).map((e) => parseEntry(e, 'block')),
    ...(options.allow ?? []).map((e) => parseEntry(e, 'allow')),
  ];
  // Decide for every bot now, so a typo or a contradiction throws at startup instead of on some later request.
  const rules = new Map<Bot, { blocked: boolean; reason: string }>();
  for (const bot of [...BOTS, UNKNOWN_BOT]) rules.set(bot, decide(entries, bot));

  const robotsDefaults = typeof options.robotsTxt === 'object' ? options.robotsTxt : {};
  const robotsTxt = (extra?: RobotsOptions) =>
    buildRobots((b) => rules.get(b)!.blocked, rules.get(UNKNOWN_BOT)!.blocked, { ...robotsDefaults, ...extra });
  const servedRobots = options.robotsTxt ? robotsTxt() : null;

  const verifier: Verifier | null = options.verify
    ? createVerifier(typeof options.verify === 'object' ? options.verify : {})
    : null;

  const status = options.status ?? 403;
  const message = options.message ?? 'Forbidden';

  function check(userAgent: string | null | undefined): CheckResult {
    const bot = detectBot(userAgent);
    if (!bot) return HUMAN;
    const rule = rules.get(bot)!;
    return { bot, blocked: rule.blocked, reason: rule.reason };
  }

  async function checkRequest(userAgent: string | null | undefined, ip: string | undefined): Promise<CheckResult> {
    const result = check(userAgent);
    if (!verifier || !result.bot || result.blocked || !result.bot.ranges || !ip) return result;
    if ((await verifier.verify(ip, result.bot)) !== 'spoofed') return result;
    return {
      bot: result.bot,
      blocked: true,
      spoofed: true,
      reason: `claims to be ${result.bot.name}, but ${ip} is not in its official IP ranges`,
    };
  }

  /** Shared by both adapters. Returns what to send, or null to carry on. */
  async function decideRequest(
    method: string,
    path: string,
    userAgent: string | undefined,
    ip: string | undefined,
  ): Promise<{ result: CheckResult; send: 'robots' | 'block' | null }> {
    if (servedRobots && path === '/robots.txt' && (method === 'GET' || method === 'HEAD')) {
      return { result: check(userAgent), send: 'robots' };
    }
    const result = await checkRequest(userAgent, ip);
    if (result.bot) options.onBot?.(result, { ip, path });
    return { result, send: result.blocked && !options.monitor ? 'block' : null };
  }

  const robotsHeaders = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' };
  const blockHeaders = { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' };

  return {
    check,
    checkRequest,
    robotsTxt,
    rules,

    async handle(request, ip) {
      const url = new URL(request.url);
      const get = (name: string) => request.headers.get(name) ?? undefined;
      const clientIp = ip ?? (options.trustProxy ? forwardedIp(get) : undefined);
      const { send } = await decideRequest(request.method, url.pathname, get('user-agent'), clientIp);
      if (send === 'robots') {
        return new Response(request.method === 'HEAD' ? null : servedRobots, { headers: robotsHeaders });
      }
      if (send === 'block') return new Response(message, { status, headers: blockHeaders });
      return null;
    },

    middleware() {
      return async (req, res, next) => {
        try {
          const get = (name: string) => firstHeader(req.headers[name]);
          const clientIp = (options.trustProxy ? forwardedIp(get) : undefined) ?? req.ip ?? req.socket?.remoteAddress;
          const path = (req.url ?? '/').split('?')[0]!;
          const { result, send } = await decideRequest(req.method ?? 'GET', path, get('user-agent'), clientIp);
          req.bot = result;
          if (!send) return next();
          const headers = send === 'robots' ? robotsHeaders : blockHeaders;
          res.statusCode = send === 'robots' ? 200 : status;
          for (const [name, value] of Object.entries(headers)) res.setHeader(name, value);
          res.end(send === 'robots' ? (req.method === 'HEAD' ? undefined : servedRobots!) : message);
        } catch (err) {
          next(err);
        }
      };
    },
  };
}
