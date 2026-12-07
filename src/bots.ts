import type { Bot, Category, RangeSource } from './types.js';

interface Extra {
  /** robots.txt token. Defaults to the name; `null` for clients that never read robots.txt. */
  robots?: string | null;
  ranges?: RangeSource;
}

/**
 * `ua` defaults to the lowercased name. Pass `[]` for tokens that only exist in robots.txt
 * (Google-Extended, Applebot-Extended): they never appear in a User-Agent header.
 */
function bot(name: string, operator: string, category: Category, ua?: (string | RegExp)[], extra: Extra = {}): Bot {
  const robots = extra.robots === undefined ? name : extra.robots;
  return {
    id: name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, ''),
    name,
    operator,
    category,
    ...(robots === null ? {} : { robots }),
    ua: ua ?? [name.toLowerCase()],
    ...(extra.ranges ? { ranges: extra.ranges } : {}),
  };
}

/** A client that never reads robots.txt. */
const tool = (name: string, operator: string, ua: (string | RegExp)[], category: Category = 'scraper') =>
  bot(name, operator, category, ua, { robots: null });

/**
 * Known bots. Order matters for detection: the first match wins, so more specific
 * user agents come before ones whose token they contain, and generic HTTP tools come last.
 */
export const BOTS: readonly Bot[] = [
  // AI assistants: fetch a page when a person asks an assistant about it.
  bot('ChatGPT-User', 'OpenAI', 'ai-assistant', undefined, { ranges: 'openai-chatgpt-user' }),
  bot('Claude-User', 'Anthropic', 'ai-assistant', undefined, { ranges: 'anthropic' }),
  bot('Claude-Web', 'Anthropic', 'ai-assistant'),
  bot('Perplexity-User', 'Perplexity', 'ai-assistant', undefined, { ranges: 'perplexity-user' }),
  bot('MistralAI-User', 'Mistral AI', 'ai-assistant', undefined, { ranges: 'mistral-user' }),
  bot('Meta-ExternalFetcher', 'Meta', 'ai-assistant'),

  // AI search: build the index behind AI answers. Blocking them removes you from those answers.
  bot('OAI-SearchBot', 'OpenAI', 'ai-search', undefined, { ranges: 'openai-searchbot' }),
  bot('Claude-SearchBot', 'Anthropic', 'ai-search', undefined, { ranges: 'anthropic' }),
  bot('PerplexityBot', 'Perplexity', 'ai-search', undefined, { ranges: 'perplexity-bot' }),
  bot('DuckAssistBot', 'DuckDuckGo', 'ai-search'),
  bot('YouBot', 'You.com', 'ai-search'),

  // AI training: collect pages to train models.
  bot('GPTBot', 'OpenAI', 'ai-training', undefined, { ranges: 'openai-gptbot' }),
  bot('ClaudeBot', 'Anthropic', 'ai-training', undefined, { ranges: 'anthropic' }),
  bot('anthropic-ai', 'Anthropic', 'ai-training'),
  bot('Google-Extended', 'Google', 'ai-training', []),
  bot('Applebot-Extended', 'Apple', 'ai-training', []),
  bot('CCBot', 'Common Crawl', 'ai-training'),
  bot('Bytespider', 'ByteDance', 'ai-training'),
  bot('TikTokSpider', 'ByteDance', 'ai-training'),
  bot('meta-externalagent', 'Meta', 'ai-training'),
  bot('FacebookBot', 'Meta', 'ai-training'),
  bot('Amazonbot', 'Amazon', 'ai-training'),
  bot('cohere-training-data-crawler', 'Cohere', 'ai-training'),
  bot('cohere-ai', 'Cohere', 'ai-training'),
  bot('Diffbot', 'Diffbot', 'ai-training'),
  bot('AI2Bot', 'Allen Institute for AI', 'ai-training'),
  bot('Omgilibot', 'Webz.io', 'ai-training', ['omgilibot', 'omgili/']),
  bot('Webzio-Extended', 'Webz.io', 'ai-training', []),
  bot('Timpibot', 'Timpi', 'ai-training'),
  bot('PanguBot', 'Huawei', 'ai-training'),
  bot('ImagesiftBot', 'ImageSift', 'ai-training'),
  bot('img2dataset', 'img2dataset', 'ai-training'),
  bot('Kangaroo Bot', 'Kangaroo LLM', 'ai-training'),

  // Search engines.
  bot('Googlebot', 'Google', 'search', undefined, { ranges: 'google' }),
  bot('Google-InspectionTool', 'Google', 'search', undefined, { ranges: 'google' }),
  bot('Storebot-Google', 'Google', 'search'),
  bot('AdsBot-Google', 'Google', 'search', undefined, { ranges: 'google-special' }),
  bot('Mediapartners-Google', 'Google', 'search', undefined, { ranges: 'google-special' }),
  bot('bingbot', 'Microsoft', 'search', undefined, { ranges: 'bing' }),
  bot('Applebot', 'Apple', 'search', undefined, { ranges: 'apple' }),
  bot('DuckDuckBot', 'DuckDuckGo', 'search'),
  bot('YandexBot', 'Yandex', 'search', ['yandexbot', 'yandeximages', 'yandexmobilebot'], { robots: 'Yandex' }),
  bot('Baiduspider', 'Baidu', 'search'),
  bot('Slurp', 'Yahoo', 'search'),
  bot('PetalBot', 'Huawei', 'search'),
  bot('SeznamBot', 'Seznam', 'search'),
  bot('Yeti', 'Naver', 'search', ['yeti/']),
  bot('Qwantbot', 'Qwant', 'search'),
  bot('MojeekBot', 'Mojeek', 'search'),
  bot('coccocbot', 'Coc Coc', 'search'),

  // SEO and marketing tools.
  bot('AhrefsBot', 'Ahrefs', 'seo', ['ahrefsbot', 'ahrefssiteaudit']),
  bot('SemrushBot', 'Semrush', 'seo', ['semrushbot', 'siteauditbot']),
  bot('MJ12bot', 'Majestic', 'seo'),
  bot('DotBot', 'Moz', 'seo'),
  bot('rogerbot', 'Moz', 'seo'),
  bot('BLEXBot', 'WebMeUp', 'seo'),
  bot('DataForSeoBot', 'DataForSEO', 'seo'),
  bot('serpstatbot', 'Serpstat', 'seo'),
  bot('Barkrowler', 'Babbar', 'seo'),
  bot('Screaming Frog SEO Spider', 'Screaming Frog', 'seo', ['screaming frog']),

  // Link previews in social networks and chat apps.
  bot('facebookexternalhit', 'Meta', 'social'),
  // Telegram's user agent says "like TwitterBot", so it must come first.
  bot('TelegramBot', 'Telegram', 'social'),
  bot('Twitterbot', 'X', 'social'),
  bot('LinkedInBot', 'LinkedIn', 'social'),
  bot('Slackbot', 'Slack', 'social'),
  bot('Discordbot', 'Discord', 'social'),
  bot('WhatsApp', 'Meta', 'social', ['whatsapp/']),
  bot('Pinterestbot', 'Pinterest', 'social', ['pinterestbot', 'pinterest/0.']),
  bot('redditbot', 'Reddit', 'social'),
  bot('SkypeUriPreview', 'Microsoft', 'social'),
  bot('Embedly', 'Embedly', 'social'),
  bot('Iframely', 'Iframely', 'social'),
  bot('Mastodon', 'Mastodon', 'social', ['mastodon/']),

  // Uptime and health checks.
  bot('UptimeRobot', 'UptimeRobot', 'monitoring'),
  bot('Pingdom.com_bot', 'SolarWinds Pingdom', 'monitoring'),
  bot('StatusCake', 'StatusCake', 'monitoring'),
  bot('Better Uptime Bot', 'Better Stack', 'monitoring'),
  bot('Site24x7', 'Zoho', 'monitoring'),
  bot('Uptime-Kuma', 'Uptime Kuma', 'monitoring', ['uptime-kuma/']),
  bot('DatadogSynthetics', 'Datadog', 'monitoring'),
  tool('kube-probe', 'Kubernetes', ['kube-probe/'], 'monitoring'),
  tool('ELB-HealthChecker', 'Amazon Web Services', ['elb-healthchecker'], 'monitoring'),
  tool('GoogleHC', 'Google Cloud', ['googlehc/'], 'monitoring'),

  // Web archives.
  bot('archive.org_bot', 'Internet Archive', 'archive'),
  bot('ia_archiver', 'Internet Archive', 'archive'),
  bot('Heritrix', 'Internet Archive', 'archive'),

  // Scrapers, HTTP libraries and headless browsers. Most never read robots.txt.
  bot('Scrapy', 'Scrapy', 'scraper', ['scrapy/']),
  bot('Nutch', 'Apache', 'scraper'),
  tool('HeadlessChrome', 'Chromium', ['headlesschrome']),
  tool('PhantomJS', 'PhantomJS', ['phantomjs']),
  tool('Colly', 'Colly', ['gocolly']),
  tool('curl', 'curl', ['curl/']),
  tool('Wget', 'GNU', ['wget/']),
  tool('python-requests', 'Python', ['python-requests/']),
  tool('python-urllib', 'Python', ['python-urllib/']),
  tool('python-httpx', 'Python', ['python-httpx/']),
  tool('aiohttp', 'Python', ['aiohttp/']),
  tool('Go-http-client', 'Go', ['go-http-client/']),
  tool('axios', 'axios', ['axios/']),
  tool('node-fetch', 'node-fetch', ['node-fetch']),
  tool('Node.js fetch', 'Node.js', [/^node$/, 'undici']),
  tool('Bun fetch', 'Bun', [/^bun\//]),
  tool('okhttp', 'Square', ['okhttp/']),
  tool('Java HttpClient', 'Java', [/^java\//, 'java-http-client/']),
  tool('Apache-HttpClient', 'Apache', ['apache-httpclient/']),
  tool('libwww-perl', 'Perl', ['libwww-perl/']),
  tool('PostmanRuntime', 'Postman', ['postmanruntime/']),
];

/**
 * Stands for any client that looks like a bot (or sends no User-Agent at all) but is not in the list.
 * In robots.txt it is the `User-agent: *` group.
 */
export const UNKNOWN_BOT: Bot = {
  id: 'unknown',
  name: 'Unknown bot',
  operator: 'Unknown',
  category: 'unknown',
  robots: '*',
  ua: [],
};
