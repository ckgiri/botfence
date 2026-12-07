import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { BOTS, CATEGORIES, UNKNOWN_BOT, detectBot, findBot, isBot } from '../dist/index.js';

const name = (ua) => detectBot(ua)?.name ?? null;

// Real User-Agent strings, as the operators document them.
const KNOWN = {
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)': 'GPTBot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot':
    'ChatGPT-User',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot':
    'OAI-SearchBot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)':
    'ClaudeBot',
  'Mozilla/5.0 (compatible; Claude-SearchBot/1.0; +https://www.anthropic.com)': 'Claude-SearchBot',
  'Mozilla/5.0 (compatible; Claude-User/1.0; +Claude-User@anthropic.com)': 'Claude-User',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)':
    'PerplexityBot',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Perplexity-User/1.0; +https://perplexity.ai/perplexity-user)':
    'Perplexity-User',
  'CCBot/2.0 (https://commoncrawl.org/faq/)': 'CCBot',
  'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)':
    'Bytespider',
  'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)': 'meta-externalagent',
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)': 'facebookexternalhit',
  'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)': 'Googlebot',
  'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.6778.69 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)':
    'Googlebot',
  'Googlebot-Image/1.0': 'Googlebot',
  'Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)': 'Google-InspectionTool',
  'AdsBot-Google (+http://www.google.com/adsbot.html)': 'AdsBot-Google',
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0.1938.76 Safari/537.36':
    'bingbot',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/13.1.1 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)':
    'Applebot',
  'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)': 'DuckDuckBot',
  'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)': 'YandexBot',
  'Mozilla/5.0 (compatible; Baiduspider/2.0; +http://www.baidu.com/search/spider.html)': 'Baiduspider',
  'Mozilla/5.0 (compatible; Yahoo! Slurp; http://help.yahoo.com/help/us/ysearch/slurp)': 'Slurp',
  'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)': 'AhrefsBot',
  'Mozilla/5.0 (compatible; SemrushBot/7~bl; +http://www.semrush.com/bot.html)': 'SemrushBot',
  'Mozilla/5.0 (compatible; MJ12bot/v1.4.8; http://mj12bot.com/)': 'MJ12bot',
  'Twitterbot/1.0': 'Twitterbot',
  'LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)': 'LinkedInBot',
  'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)': 'Slackbot',
  'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)': 'Discordbot',
  'WhatsApp/2.23.20.0': 'WhatsApp',
  'TelegramBot (like TwitterBot)': 'TelegramBot',
  'Mozilla/5.0+(compatible; UptimeRobot/2.0; http://www.uptimerobot.com/)': 'UptimeRobot',
  'kube-probe/1.30': 'kube-probe',
  'ELB-HealthChecker/2.0': 'ELB-HealthChecker',
  'Mozilla/5.0 (compatible; archive.org_bot +http://archive.org/details/archive.org_bot)': 'archive.org_bot',
  'Scrapy/2.11.0 (+https://scrapy.org)': 'Scrapy',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36':
    'HeadlessChrome',
  'curl/8.5.0': 'curl',
  'Wget/1.21.4': 'Wget',
  'python-requests/2.32.3': 'python-requests',
  'Python-urllib/3.12': 'python-urllib',
  'Go-http-client/2.0': 'Go-http-client',
  'axios/1.7.7': 'axios',
  node: 'Node.js fetch',
  'Bun/1.1.30': 'Bun fetch',
  'okhttp/4.12.0': 'okhttp',
  'Java/17.0.2': 'Java HttpClient',
  'PostmanRuntime/7.42.0': 'PostmanRuntime',
};

const BROWSERS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
];

describe('detectBot', () => {
  for (const [ua, expected] of Object.entries(KNOWN)) {
    it(`finds ${expected} in ${ua.slice(0, 60)}`, () => assert.equal(name(ua), expected));
  }
  it('leaves browsers alone', () => {
    for (const ua of BROWSERS) assert.equal(detectBot(ua), null, ua);
    for (const ua of BROWSERS) assert.equal(isBot(ua), false);
  });
  it('treats unlisted bots and a missing User-Agent as unknown bots', () => {
    for (const ua of [
      '',
      '   ',
      undefined,
      null,
      'Mozilla/5.0 (compatible; SomeNewBot/1.0; +https://example.com/bot)',
      'FooCrawler 2.0',
      'MyApp/1.2.3',
      'acme-link-preview',
    ]) {
      assert.equal(detectBot(ua), UNKNOWN_BOT, String(ua));
      assert.equal(isBot(ua), true);
    }
  });
});

describe('bot list', () => {
  it('has unique ids, names and robots.txt tokens', () => {
    const unique = (values) => assert.equal(new Set(values).size, values.length, values.join());
    unique(BOTS.map((b) => b.id));
    unique(BOTS.map((b) => b.name.toLowerCase()));
    unique(BOTS.filter((b) => b.robots).map((b) => b.robots.toLowerCase()));
  });
  it('gives every bot a known category and a way to be found', () => {
    for (const bot of BOTS) {
      assert.ok(CATEGORIES.includes(bot.category), bot.name);
      assert.notEqual(bot.category, 'unknown');
      assert.ok(bot.ua.length || bot.robots, `${bot.name} can be neither detected nor named in robots.txt`);
      assert.match(bot.id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      for (const p of bot.ua) if (typeof p === 'string') assert.equal(p, p.toLowerCase(), bot.name);
    }
  });
  it('detects each bot as itself, so no earlier entry shadows it', () => {
    for (const bot of BOTS) {
      for (const p of bot.ua) {
        if (typeof p !== 'string') continue;
        assert.equal(detectBot(`Mozilla/5.0 (compatible; ${p}1.0)`), bot, `"${p}" is caught by another bot first`);
      }
    }
  });
  it('findBot looks up by id, name or robots token, ignoring case', () => {
    assert.equal(findBot('gptbot').name, 'GPTBot');
    assert.equal(findBot(' GPTBOT ').name, 'GPTBot');
    assert.equal(findBot('Yandex').name, 'YandexBot');
    assert.equal(findBot('google-extended').name, 'Google-Extended');
    assert.equal(findBot('unknown'), UNKNOWN_BOT);
    assert.equal(findBot('nope'), undefined);
  });
});
