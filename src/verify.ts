import { detectBot, findBot } from './detect.js';
import { inCidr, isPrivateIp, parseCidr, parseIp, type Cidr } from './ip.js';
import type { Bot, RangeSource } from './types.js';

/** Where each operator publishes the IP ranges its crawlers use. */
export const RANGE_URLS: Record<RangeSource, string> = {
  google: 'https://developers.google.com/static/search/apis/ipranges/googlebot.json',
  'google-special': 'https://developers.google.com/static/search/apis/ipranges/special-crawlers.json',
  bing: 'https://www.bing.com/toolbox/bingbot.json',
  apple: 'https://search.developer.apple.com/applebot.json',
  'openai-gptbot': 'https://openai.com/gptbot.json',
  'openai-searchbot': 'https://openai.com/searchbot.json',
  'openai-chatgpt-user': 'https://openai.com/chatgpt-user.json',
  'perplexity-bot': 'https://www.perplexity.com/perplexitybot.json',
  'perplexity-user': 'https://www.perplexity.com/perplexity-user.json',
  anthropic: 'https://claude.com/crawling/bots.json',
  'mistral-user': 'https://mistral.ai/mistralai-user-ips.json',
};

/**
 * - `verified`: the IP is in the bot's official ranges.
 * - `spoofed`: the bot publishes ranges and the IP is not in them.
 * - `unverifiable`: no ranges are published, the IP is private or invalid, or the list could not be loaded.
 *   botfence never blocks on this result.
 */
export type Verdict = 'verified' | 'spoofed' | 'unverifiable';

export interface VerifierOptions {
  /** `fetch` to load range lists with. Defaults to the global one. */
  fetch?: (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; json(): Promise<unknown> }>;
  /** How long to keep a loaded list, in milliseconds. Default: 24 hours. */
  ttl?: number;
  /** Give up on a list after this many milliseconds. Default: 5000. */
  timeout?: number;
  /** Ranges to use instead of downloading them, e.g. for tests or offline use. */
  ranges?: Partial<Record<RangeSource, readonly string[]>>;
}

export interface Verifier {
  verify(ip: string, bot: Bot | string): Promise<Verdict>;
  /** Download every list now instead of on first use. */
  preload(): Promise<void>;
}

/** Read the `{ prefixes: [{ ipv4Prefix }, { ipv6Prefix }] }` format every operator uses. */
export function parseRanges(json: unknown): Cidr[] {
  const prefixes = (json as { prefixes?: unknown } | null)?.prefixes;
  if (!Array.isArray(prefixes)) return [];
  const out: Cidr[] = [];
  for (const p of prefixes) {
    const value =
      typeof p === 'string'
        ? p
        : ((p as Record<string, unknown>)?.ipv4Prefix ?? (p as Record<string, unknown>)?.ipv6Prefix);
    const cidr = typeof value === 'string' ? parseCidr(value) : null;
    if (cidr) out.push(cidr);
  }
  return out;
}

const RETRY_AFTER_FAILURE = 5 * 60_000;

export function createVerifier(options: VerifierOptions = {}): Verifier {
  const ttl = options.ttl ?? 24 * 60 * 60_000;
  const timeout = options.timeout ?? 5000;
  const cache = new Map<RangeSource, { expires: number; nets: Promise<Cidr[] | null> }>();

  async function download(source: RangeSource): Promise<Cidr[] | null> {
    const doFetch = options.fetch ?? (globalThis.fetch as VerifierOptions['fetch']);
    if (!doFetch) return null;
    try {
      const signal = typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeout) : undefined;
      const res = await doFetch(RANGE_URLS[source], signal ? { signal } : {});
      if (!res.ok) return null;
      const nets = parseRanges(await res.json());
      return nets.length ? nets : null;
    } catch {
      return null;
    }
  }

  function load(source: RangeSource): Promise<Cidr[] | null> {
    const given = options.ranges?.[source];
    if (given) return Promise.resolve(given.map((c) => parseCidr(c)).filter((c): c is Cidr => c !== null));
    const hit = cache.get(source);
    if (hit && hit.expires > Date.now()) return hit.nets;
    const nets = download(source);
    const entry = { expires: Date.now() + ttl, nets };
    cache.set(source, entry);
    // A failed download is retried after a few minutes rather than a whole day.
    void nets.then((n) => {
      if (!n) entry.expires = Date.now() + RETRY_AFTER_FAILURE;
    });
    return nets;
  }

  return {
    async verify(ipText, botOrName) {
      const bot = typeof botOrName === 'string' ? (findBot(botOrName) ?? detectBot(botOrName)) : botOrName;
      const ip = parseIp(ipText);
      if (!bot?.ranges || !ip || isPrivateIp(ip)) return 'unverifiable';
      const nets = await load(bot.ranges);
      if (!nets) return 'unverifiable';
      return nets.some((c) => inCidr(ip, c)) ? 'verified' : 'spoofed';
    },
    async preload() {
      await Promise.all((Object.keys(RANGE_URLS) as RangeSource[]).map((s) => load(s)));
    },
  };
}

let shared: Verifier | undefined;

/**
 * Check whether a request that claims to be a bot really comes from it, using the
 * operator's published IP ranges. Lists are downloaded on first use and kept for a day.
 *
 * ```js
 * await verifyBot('66.249.66.1', 'Googlebot'); // 'verified'
 * await verifyBot('203.0.113.9', request.headers.get('user-agent')); // 'spoofed' for a fake Googlebot
 * ```
 */
export function verifyBot(ip: string, botOrUserAgent: Bot | string): Promise<Verdict> {
  shared ??= createVerifier();
  return shared.verify(ip, botOrUserAgent);
}
