import { BOTS, UNKNOWN_BOT } from './bots.js';
import type { Bot } from './types.js';

/** Words that give away a bot that is not in the list. `cubot` is a phone brand. */
const GENERIC = /bot\b|crawl|spider|scrape|fetcher|slurp|headless|\bpreview\b|^[\w.-]+\/[\d.]+$/i;
const NOT_GENERIC = /cubot/i;

/**
 * Find which bot a User-Agent belongs to.
 *
 * Returns the known bot, `UNKNOWN_BOT` for a client that looks like a bot (or sends no
 * User-Agent at all), and `null` for a normal browser.
 */
export function detectBot(userAgent: string | null | undefined): Bot | null {
  const ua = (userAgent ?? '').trim();
  if (!ua) return UNKNOWN_BOT;
  const lower = ua.toLowerCase();
  for (const bot of BOTS) {
    for (const pattern of bot.ua) {
      if (typeof pattern === 'string' ? lower.includes(pattern) : pattern.test(lower)) return bot;
    }
  }
  if (GENERIC.test(ua) && !NOT_GENERIC.test(ua)) return UNKNOWN_BOT;
  return null;
}

/** True when the User-Agent belongs to any bot, known or not. */
export function isBot(userAgent: string | null | undefined): boolean {
  return detectBot(userAgent) !== null;
}

/** Look a bot up by id, name or robots.txt token, ignoring case. */
export function findBot(nameOrId: string): Bot | undefined {
  const key = nameOrId.trim().toLowerCase();
  if (key === UNKNOWN_BOT.id) return UNKNOWN_BOT;
  return BOTS.find((b) => b.id === key || b.name.toLowerCase() === key || b.robots?.toLowerCase() === key);
}
