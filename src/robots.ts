import { BOTS } from './bots.js';
import type { Bot, Category } from './types.js';

export interface RobotsRule {
  allow: boolean;
  path: string;
}

export interface RobotsGroup {
  /** Lowercase user-agent tokens of the group, `*` included. */
  agents: string[];
  rules: RobotsRule[];
}

export interface ParsedRobots {
  groups: RobotsGroup[];
  sitemaps: string[];
}

/** Turn a `User-agent:` value into the product token it names: `Googlebot/2.1` → `googlebot`. */
function token(value: string): string {
  return value.trim().split(/[\s/]/)[0]!.toLowerCase();
}

/**
 * Parse robots.txt the way RFC 9309 describes: consecutive `User-agent` lines share one group,
 * unknown lines are skipped, and `Sitemap` lines can appear anywhere.
 */
export function parseRobots(text: string): ParsedRobots {
  const groups: RobotsGroup[] = [];
  const sitemaps: string[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const raw of (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n|\r|\n/)) {
    const line = raw.replace(/#.*/, '').trim();
    const colon = line.indexOf(':');
    if (colon < 1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!lastWasAgent || !current) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      if (value) current.agents.push(token(value));
      lastWasAgent = true;
    } else if (key === 'allow' || key === 'disallow') {
      lastWasAgent = false;
      // An empty Disallow allows everything, so it adds no rule.
      if (current && value) current.rules.push({ allow: key === 'allow', path: value });
    } else if (key === 'sitemap') {
      if (value) sitemaps.push(value);
    } else {
      lastWasAgent = false;
    }
  }
  return { groups, sitemaps };
}

function ruleMatches(pattern: string, path: string): boolean {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('.*');
  return new RegExp('^' + body + (anchored ? '$' : '')).test(path);
}

function normalizePath(path: string): string {
  try {
    // Percent-encode the same way crawlers do before comparing.
    return encodeURI(decodeURI(path));
  } catch {
    return path;
  }
}

/** The rules that apply to a crawler: every group naming its token, or else the `*` groups. */
export function rulesFor(robots: ParsedRobots, agent: string): { rules: RobotsRule[]; matched: 'agent' | '*' | null } {
  const name = token(agent);
  const own = robots.groups.filter((g) => g.agents.includes(name));
  if (own.length) return { rules: own.flatMap((g) => g.rules), matched: 'agent' };
  const any = robots.groups.filter((g) => g.agents.includes('*'));
  if (any.length) return { rules: any.flatMap((g) => g.rules), matched: '*' };
  return { rules: [], matched: null };
}

/**
 * May this crawler fetch the path? The longest matching rule wins and Allow wins a tie,
 * as in RFC 9309 and Google's parser. `/robots.txt` itself is always allowed.
 */
export function isAllowed(robots: ParsedRobots | string, agent: string, path = '/'): boolean {
  const parsed = typeof robots === 'string' ? parseRobots(robots) : robots;
  const target = normalizePath(path || '/');
  if (target === '/robots.txt') return true;
  let best: RobotsRule | null = null;
  for (const rule of rulesFor(parsed, agent).rules) {
    if (!ruleMatches(normalizePath(rule.path), target)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow))
      best = rule;
  }
  return best ? best.allow : true;
}

export interface AuditEntry {
  bot: Bot;
  /** Whether the bot may fetch the path (default `/`). */
  allowed: boolean;
  /** `agent` when the site names this bot, `*` when only the catch-all group applies, `null` when neither does. */
  matched: 'agent' | '*' | null;
}

/** Check a robots.txt against every known bot that reads robots.txt. */
export function auditRobots(robots: ParsedRobots | string, path = '/'): AuditEntry[] {
  const parsed = typeof robots === 'string' ? parseRobots(robots) : robots;
  return BOTS.filter((b) => b.robots).map((bot) => ({
    bot,
    allowed: isAllowed(parsed, bot.robots!, path),
    matched: rulesFor(parsed, bot.robots!).matched,
  }));
}

export interface RobotsOptions {
  /** Sitemap URLs to list. */
  sitemap?: string | readonly string[];
  /** Paths that no bot may crawl, e.g. `['/admin/', '/cart']`. */
  disallow?: readonly string[];
  /** Paths to allow inside a disallowed one, e.g. `['/admin/public/']`. */
  allow?: readonly string[];
  /** Write a comment above each group. Default: true. */
  comments?: boolean;
  /** Text to add as it is, before the sitemaps. */
  extra?: string;
}

const HEADER = '# Made with botfence: https://github.com/ckgiri/botfence';

/** @internal Build robots.txt from a decision for each bot. Used by `botfence().robotsTxt()`. */
export function buildRobots(
  isBlocked: (bot: Bot) => boolean,
  unknownBlocked: boolean,
  options: RobotsOptions = {},
): string {
  const comments = options.comments ?? true;
  const disallow = options.disallow ?? [];
  const allow = options.allow ?? [];
  const openRules = [...allow.map((p) => `Allow: ${p}`), ...disallow.map((p) => `Disallow: ${p}`)];
  if (!disallow.length) openRules.push('Allow: /');

  const blocks: string[] = [];
  const addGroup = (label: string, agents: string[], rules: string[]) => {
    const lines = comments ? [`# ${label}`] : [];
    blocks.push([...lines, ...agents.map((a) => `User-agent: ${a}`), ...rules].join('\n'));
  };

  const byCategory = (blocked: boolean) => {
    const out = new Map<Category, string[]>();
    for (const bot of BOTS) {
      if (!bot.robots || isBlocked(bot) !== blocked) continue;
      const list = out.get(bot.category) ?? [];
      list.push(bot.robots);
      out.set(bot.category, list);
    }
    return out;
  };

  for (const [category, agents] of byCategory(true)) addGroup(`Blocked: ${label(category)}`, agents, ['Disallow: /']);
  // With the catch-all group closed, allowed bots need their own groups or they would be shut out too.
  if (unknownBlocked) {
    for (const [category, agents] of byCategory(false)) addGroup(`Allowed: ${label(category)}`, agents, openRules);
  }
  addGroup(
    unknownBlocked ? 'Everyone else: blocked' : 'Everyone else',
    ['*'],
    unknownBlocked ? ['Disallow: /'] : openRules,
  );

  if (options.extra?.trim()) blocks.push(options.extra.trim());
  const sitemaps = typeof options.sitemap === 'string' ? [options.sitemap] : (options.sitemap ?? []);
  if (sitemaps.length) blocks.push(sitemaps.map((s) => `Sitemap: ${s}`).join('\n'));

  return (comments ? HEADER + '\n\n' : '') + blocks.join('\n\n') + '\n';
}

const LABELS: Record<Category, string> = {
  search: 'search engines',
  'ai-training': 'AI training',
  'ai-search': 'AI search',
  'ai-assistant': 'AI assistants',
  seo: 'SEO tools',
  social: 'link previews',
  monitoring: 'monitoring',
  archive: 'web archives',
  scraper: 'scrapers',
  unknown: 'other bots',
};

function label(category: Category): string {
  return LABELS[category];
}
