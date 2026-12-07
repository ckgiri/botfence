import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { auditRobots, botfence, isAllowed, parseRobots, rulesFor } from '../dist/index.js';

describe('parseRobots', () => {
  it('groups consecutive user-agents, skips comments and unknown lines, collects sitemaps', () => {
    const parsed = parseRobots(
      '﻿# comment\r\nUser-agent: GPTBot/1.0\nUser-Agent: CCBot # inline\nDisallow: /\n\nSitemap: https://a.test/s.xml\nuser-agent: *\nCrawl-delay: 5\nAllow: /\nDisallow:\nnonsense\nDisallow: /private\n',
    );
    assert.deepEqual(parsed.groups, [
      { agents: ['gptbot', 'ccbot'], rules: [{ allow: false, path: '/' }] },
      {
        agents: ['*'],
        rules: [
          { allow: true, path: '/' },
          { allow: false, path: '/private' },
        ],
      },
    ]);
    assert.deepEqual(parsed.sitemaps, ['https://a.test/s.xml']);
  });
  it('ignores rules before any user-agent and empty user-agent values', () => {
    assert.deepEqual(parseRobots('Disallow: /\nUser-agent:\nDisallow: /x').groups, [
      { agents: [], rules: [{ allow: false, path: '/x' }] },
    ]);
  });
});

describe('isAllowed', () => {
  const robots = `
User-agent: *
Disallow: /private/
Allow: /private/public
Disallow: /*.pdf$
Disallow: /search?q=

User-agent: GPTBot
Disallow: /

User-agent: googlebot
Disallow: /no-google
User-agent: Googlebot
Allow: /no-google/except
`;
  it('applies the longest match, with Allow winning ties', () => {
    assert.equal(isAllowed(robots, 'SomeBot', '/'), true);
    assert.equal(isAllowed(robots, 'SomeBot', '/private/x'), false);
    assert.equal(isAllowed(robots, 'SomeBot', '/private/public/page'), true);
    assert.equal(isAllowed('User-agent: *\nDisallow: /a\nAllow: /a', 'x', '/a'), true);
  });
  it('supports * and $ wildcards and query strings', () => {
    assert.equal(isAllowed(robots, 'SomeBot', '/files/report.pdf'), false);
    assert.equal(isAllowed(robots, 'SomeBot', '/files/report.pdf?x=1'), true);
    assert.equal(isAllowed(robots, 'SomeBot', '/search?q=cats'), false);
    assert.equal(isAllowed(robots, 'SomeBot', '/search'), true);
  });
  it('uses a bot’s own groups instead of *, merging groups with the same name', () => {
    assert.equal(isAllowed(robots, 'GPTBot', '/'), false);
    assert.equal(isAllowed(robots, 'GPTBot/1.2', '/anything'), false);
    assert.equal(isAllowed(robots, 'Googlebot', '/private/x'), true, '* rules do not apply to Googlebot');
    assert.equal(isAllowed(robots, 'Googlebot', '/no-google/page'), false);
    assert.equal(isAllowed(robots, 'Googlebot', '/no-google/except/page'), true);
  });
  it('always allows /robots.txt, and everything when there are no rules', () => {
    assert.equal(isAllowed(robots, 'GPTBot', '/robots.txt'), true);
    assert.equal(isAllowed('', 'GPTBot', '/'), true);
    assert.equal(isAllowed('User-agent: other\nDisallow: /', 'GPTBot'), true);
    assert.equal(isAllowed(robots, 'SomeBot', ''), true);
  });
  it('compares percent-encoded paths the same way', () => {
    assert.equal(isAllowed('User-agent: *\nDisallow: /café', 'x', '/caf%C3%A9'), false);
    assert.equal(
      isAllowed('User-agent: *\nDisallow: /%E0%A4%A', 'x', '/%E0%A4%A'),
      false,
      'invalid encoding is compared as is',
    );
  });
  it('rulesFor reports which group matched', () => {
    const parsed = parseRobots(robots);
    assert.equal(rulesFor(parsed, 'GPTBot').matched, 'agent');
    assert.equal(rulesFor(parsed, 'Other').matched, '*');
    assert.equal(rulesFor(parseRobots('User-agent: a\nDisallow: /'), 'b').matched, null);
  });
});

describe('auditRobots', () => {
  it('reports every bot that reads robots.txt', () => {
    const audit = auditRobots('User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n');
    const by = Object.fromEntries(audit.map((a) => [a.bot.name, a]));
    assert.equal(by.GPTBot.allowed, false);
    assert.equal(by.GPTBot.matched, 'agent');
    assert.equal(by.CCBot.allowed, false);
    assert.equal(by.Googlebot.allowed, true);
    assert.equal(by.Googlebot.matched, null);
    assert.equal(by.curl, undefined, 'tools that never read robots.txt are left out');
  });
});

describe('robotsTxt', () => {
  it('blocks AI training by default and leaves the rest open', () => {
    const text = botfence().robotsTxt({ sitemap: 'https://example.com/sitemap.xml' });
    assert.match(text, /^# Made with botfence/);
    assert.match(text, /# Blocked: AI training\nUser-agent: GPTBot\nUser-agent: ClaudeBot\n/);
    assert.match(text, /User-agent: Google-Extended\n/);
    assert.match(text, /# Everyone else\nUser-agent: \*\nAllow: \/\n\nSitemap: https:\/\/example.com\/sitemap.xml\n$/);
    assert.equal(isAllowed(text, 'GPTBot'), false);
    assert.equal(isAllowed(text, 'Googlebot'), true);
    assert.equal(isAllowed(text, 'OAI-SearchBot'), true);
  });
  it('agrees with the fence for every bot', () => {
    const fence = botfence({ block: ['ai', 'seo', 'scraper'], allow: ['ChatGPT-User', 'ai-search'] });
    const text = fence.robotsTxt();
    for (const { bot, allowed } of auditRobots(text)) assert.equal(allowed, !fence.rules.get(bot).blocked, bot.name);
  });
  it('closes the * group and lists allowed bots when unknown bots are blocked', () => {
    const fence = botfence({ block: ['all'], allow: ['search', 'social', 'Slackbot'] });
    const text = fence.robotsTxt({ disallow: ['/admin/'], allow: ['/admin/help'], comments: false });
    assert.doesNotMatch(text, /#/);
    assert.match(text, /User-agent: \*\nDisallow: \/\n$/);
    assert.equal(isAllowed(text, 'Googlebot', '/'), true);
    assert.equal(isAllowed(text, 'Googlebot', '/admin/x'), false);
    assert.equal(isAllowed(text, 'Googlebot', '/admin/help'), true);
    assert.equal(isAllowed(text, 'Twitterbot', '/'), true);
    assert.equal(isAllowed(text, 'GPTBot', '/'), false);
    assert.equal(isAllowed(text, 'BrandNewBot', '/'), false);
    for (const { bot, allowed } of auditRobots(text)) assert.equal(allowed, !fence.rules.get(bot).blocked, bot.name);
  });
  it('adds paths, extra text and several sitemaps', () => {
    const text = botfence({ robotsTxt: { disallow: ['/cart'], sitemap: ['https://a.test/1.xml'] } }).robotsTxt({
      sitemap: ['https://a.test/1.xml', 'https://a.test/2.xml'],
      extra: '  Crawl-delay: 2  ',
    });
    assert.match(
      text,
      /User-agent: \*\nDisallow: \/cart\n\nCrawl-delay: 2\n\nSitemap: https:\/\/a.test\/1.xml\nSitemap: https:\/\/a.test\/2.xml\n$/,
    );
  });
});
