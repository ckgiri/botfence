/** What a bot does. Every known bot belongs to exactly one category. */
export const CATEGORIES = [
  'search',
  'ai-training',
  'ai-search',
  'ai-assistant',
  'seo',
  'social',
  'monitoring',
  'archive',
  'scraper',
  'unknown',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** Short descriptions, used in robots.txt comments and CLI output. */
export const CATEGORY_LABELS: Record<Category, string> = {
  search: 'Search engines',
  'ai-training': 'AI training crawlers',
  'ai-search': 'AI search crawlers',
  'ai-assistant': 'AI assistants fetching pages for a user',
  seo: 'SEO and marketing crawlers',
  social: 'Link previews',
  monitoring: 'Uptime and health checks',
  archive: 'Web archives',
  scraper: 'Scrapers, HTTP libraries and headless browsers',
  unknown: 'Other bots',
};

/** Names that stand for several categories at once. */
export const GROUPS: Record<string, readonly Category[]> = {
  ai: ['ai-training', 'ai-search', 'ai-assistant'],
  all: CATEGORIES,
};

/** Official IP range lists that botfence can check a bot's address against. */
export type RangeSource =
  | 'google'
  | 'google-special'
  | 'bing'
  | 'apple'
  | 'openai-gptbot'
  | 'openai-searchbot'
  | 'openai-chatgpt-user'
  | 'perplexity-bot'
  | 'perplexity-user'
  | 'anthropic'
  | 'mistral-user';

export interface Bot {
  /** Stable lowercase id, e.g. `gptbot`. */
  readonly id: string;
  /** Display name, e.g. `GPTBot`. */
  readonly name: string;
  /** Company or project that runs it. */
  readonly operator: string;
  readonly category: Category;
  /** The token to use in robots.txt. Missing when the bot does not read robots.txt. */
  readonly robots?: string;
  /** Lowercase substrings (or patterns) that identify it in a User-Agent header. Empty for robots.txt-only tokens. */
  readonly ua: readonly (string | RegExp)[];
  /** Official IP range list, when the operator publishes one. */
  readonly ranges?: RangeSource;
}

export interface CheckResult {
  /** The bot, or `null` for a normal visitor. */
  bot: Bot | null;
  blocked: boolean;
  /** Why, in plain words. */
  reason: string;
  /** True when the client claimed to be a bot but its IP is not in that bot's official ranges. */
  spoofed?: boolean;
}
