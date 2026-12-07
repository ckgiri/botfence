import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { describe, it } from 'node:test';
import { robotsUrl, run, userAgentFromLog } from '../dist/cli-run.js';
import { RANGE_URLS } from '../dist/index.js';

async function cli(args, extra = {}) {
  const out = [];
  const err = [];
  const code = await run(args, { out: (t) => out.push(t), err: (t) => err.push(t), ...extra });
  return { code, out: out.join('\n'), err: err.join('\n') };
}

const dir = mkdtempSync(join(tmpdir(), 'botfence-'));

function siteFetch(routes) {
  return async (url) => {
    const r = routes[url];
    if (r === undefined) return new Response('not found', { status: 404 });
    if (typeof r === 'number') return new Response('', { status: r });
    return new Response(typeof r === 'string' ? r : JSON.stringify(r), { status: 200 });
  };
}

describe('cli basics', () => {
  it('prints help, version and usage errors', async () => {
    assert.match((await cli(['--help'])).out, /^botfence: choose which bots/);
    const none = await cli([]);
    assert.equal(none.code, 2);
    assert.match(none.err, /Usage: botfence <command>/);
    assert.match((await cli(['-v'])).out, /^\d+\.\d+\.\d+/);
    assert.equal((await cli(['--nope'])).code, 2);
    const unknown = await cli(['dance']);
    assert.equal(unknown.code, 2);
    assert.match(unknown.err, /Unknown command: dance/);
    for (const cmd of [['check'], ['logs'], ['detect'], ['verify', '1.2.3.4']])
      assert.equal((await cli(cmd)).code, 2, cmd.join(' '));
  });
});

describe('cli robots', () => {
  it('prints robots.txt for the rules', async () => {
    const r = await cli([
      'robots',
      '--block',
      'ai-training,seo',
      '--block',
      'scraper',
      '--allow',
      'AhrefsBot',
      '--sitemap',
      'https://a.test/s.xml',
      '--disallow',
      '/admin/',
    ]);
    assert.equal(r.code, 0);
    assert.match(r.out, /User-agent: GPTBot/);
    assert.match(r.out, /User-agent: SemrushBot/);
    assert.doesNotMatch(r.out, /AhrefsBot/);
    assert.match(r.out, /User-agent: \*\nDisallow: \/admin\/\n\nSitemap: https:\/\/a.test\/s.xml$/);
  });
  it('writes to a file without comments', async () => {
    const file = join(dir, 'robots.txt');
    const r = await cli(['robots', '--no-comments', '-o', file]);
    assert.match(r.err, /Wrote/);
    assert.doesNotMatch(readFileSync(file, 'utf8'), /#/);
  });
  it('reports bad rules', async () => {
    const r = await cli(['robots', '--block', 'ai-trainig']);
    assert.equal(r.code, 1);
    assert.match(r.err, /^unknown bot or category "ai-trainig"/);
  });
});

describe('cli check', () => {
  const robots = 'User-agent: GPTBot\nUser-agent: CCBot\nDisallow: /\n';
  it('reads a site, a URL or a file', async () => {
    const fetch = siteFetch({ 'https://example.com/robots.txt': robots });
    const r = await cli(['check', 'example.com'], { fetch });
    assert.equal(r.code, 0);
    assert.match(r.out, /robots.txt: https:\/\/example.com\/robots.txt/);
    assert.match(r.out, /AI training crawlers: 2 of \d+ blocked\n {2}blocked: GPTBot, CCBot\n {2}allowed: ClaudeBot/);
    assert.match(r.out, /Search engines: 0 of \d+ blocked\n {2}allowed: Googlebot/);

    const file = join(dir, 'site-robots.txt');
    writeFileSync(file, robots);
    const json = JSON.parse((await cli(['check', file, '--json'])).out);
    assert.equal(json.source, file);
    assert.equal(json.bots.find((b) => b.name === 'GPTBot').allowed, false);
    assert.equal(json.bots.find((b) => b.name === 'GPTBot').matched, 'agent');
  });
  it('fails CI when something that must be blocked is allowed', async () => {
    const fetch = siteFetch({ 'https://example.com/robots.txt': robots });
    const ok = await cli(['check', 'https://example.com/blog', '--require-blocked', 'GPTBot,CCBot'], { fetch });
    assert.equal(ok.code, 0);
    assert.match(ok.out, /OK: everything in "GPTBot, CCBot" is blocked/);
    const bad = await cli(['check', 'example.com', '--require-blocked', 'ai-training'], { fetch });
    assert.equal(bad.code, 1);
    assert.match(bad.out, /FAIL: should be blocked but are allowed: ClaudeBot/);
    const json = JSON.parse((await cli(['check', 'example.com', '--require-blocked', 'ai', '--json'], { fetch })).out);
    assert.ok(json.failures.includes('OAI-SearchBot'));
    assert.equal((await cli(['check', 'example.com', '--require-blocked', 'nope'], { fetch })).code, 2);
  });
  it('treats a missing robots.txt as allow-all, and a server error as a failure', async () => {
    const missing = await cli(['check', 'http://none.test/robots.txt', '--path', '/x'], { fetch: siteFetch({}) });
    assert.match(missing.out, /none found, so every bot is allowed/);
    const broken = await cli(['check', 'down.test'], { fetch: siteFetch({ 'https://down.test/robots.txt': 503 }) });
    assert.equal(broken.code, 1);
    assert.match(broken.err, /answered 503/);
  });
  it('builds the robots.txt URL', () => {
    assert.equal(robotsUrl('example.com'), 'https://example.com/robots.txt');
    assert.equal(robotsUrl('http://example.com:8080/a/b?c'), 'http://example.com:8080/robots.txt');
    assert.equal(robotsUrl('https://example.com/robots.txt'), 'https://example.com/robots.txt');
  });
});

describe('cli logs', () => {
  const lines = [
    '66.249.66.1 - - [07/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 512 "-" "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"',
    '66.249.66.1 - - [07/Dec/2026:10:00:01 +0000] "GET /a HTTP/1.1" 200 512 "-" "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"',
    '20.15.240.70 - - [07/Dec/2026:10:00:02 +0000] "GET / HTTP/1.1" 200 512 "-" "Mozilla/5.0 (compatible; GPTBot/1.2)"',
    '1.2.3.4 - - [07/Dec/2026:10:00:03 +0000] "GET / HTTP/1.1" 200 512 "https://ref.test/" "Mozilla/5.0 (Windows NT 10.0) Chrome/131.0 Safari/537.36"',
    '1.2.3.5 - - [07/Dec/2026:10:00:04 +0000] "GET / HTTP/1.1" 200 512 "-" "-"',
    '{"remote_addr":"1.2.3.6","http_user_agent":"curl/8.5.0"}',
    '',
    'garbage line without quotes',
  ];

  it('counts bots and shows what the rules would block', async () => {
    const file = join(dir, 'access.log');
    writeFileSync(file, lines.join('\n'));
    const r = await cli(['logs', file, '--block', 'ai-training,scraper']);
    assert.equal(r.code, 0);
    assert.match(r.out, /^6 requests, 5 from bots \(83%\), 4 different bots/);
    assert.match(r.out, /Googlebot\s+search\s+2\s+allowed/);
    assert.match(r.out, /GPTBot\s+ai-training\s+1\s+blocked/);
    assert.match(r.out, /curl\s+scraper\s+1\s+blocked/);
    assert.match(r.out, /Unknown bot\s+unknown\s+1\s+allowed/);
    assert.match(r.out, /would block 2 of these 6 requests/);
  });
  it('reads stdin and prints JSON', async () => {
    const r = await cli(['logs', '-', '--json'], { stdin: Readable.from([lines.slice(0, 3).join('\n')]) });
    const json = JSON.parse(r.out);
    assert.deepEqual(json, {
      requests: 3,
      fromBots: 3,
      bots: [
        { name: 'Googlebot', category: 'search', requests: 2, blocked: false },
        { name: 'GPTBot', category: 'ai-training', requests: 1, blocked: true },
      ],
    });
    const empty = await cli(['logs', '-'], { stdin: Readable.from(['']) });
    assert.equal(empty.out, '0 requests, 0 from bots (0%), 0 different bots');
  });
  it('finds the User-Agent in common log shapes', () => {
    assert.equal(userAgentFromLog('{"userAgent":"x"}'), 'x');
    assert.equal(userAgentFromLog('{"request":{"headers":{"user-agent":["Caddy/2"]}}}'), 'Caddy/2');
    assert.equal(userAgentFromLog('{"request":{"headers":{"User-Agent":"y"}}}'), 'y');
    assert.equal(userAgentFromLog('{"other":1}'), null);
    assert.equal(userAgentFromLog('{not json "but quoted"'), 'but quoted');
    assert.equal(userAgentFromLog('a "b \\"c\\" d"'), 'b \\"c\\" d');
    assert.equal(userAgentFromLog('   '), null);
  });
});

describe('cli detect, verify, list', () => {
  it('detects', async () => {
    const gpt = await cli(['detect', 'Mozilla/5.0', '(compatible;', 'GPTBot/1.2)']);
    assert.match(gpt.out, /^GPTBot \(AI training crawlers, OpenAI\)\nrobots.txt token: GPTBot\nIts IP can be verified/);
    assert.equal((await cli(['detect', 'curl/8'])).out, 'curl (Scrapers, HTTP libraries and headless browsers, curl)');
    assert.equal((await cli(['detect', 'SomeBot/1'])).out, 'Unknown bot (Other bots)');
    assert.match((await cli(['detect', 'Mozilla/5.0 (Windows NT 10.0) Chrome/131.0'])).out, /Not a bot/);
    assert.deepEqual(JSON.parse((await cli(['detect', 'CCBot/2.0', '--json'])).out), {
      bot: 'CCBot',
      category: 'ai-training',
      operator: 'Common Crawl',
      robots: 'CCBot',
      verifiable: false,
    });
    assert.deepEqual(JSON.parse((await cli(['detect', 'Chrome/1 Safari', '--json'])).out), { bot: null });
  });
  it('verifies', async () => {
    const fetch = siteFetch({ [RANGE_URLS.google]: { prefixes: [{ ipv4Prefix: '66.249.64.0/19' }] } });
    const ok = await cli(['verify', '66.249.66.1', 'Googlebot'], { fetch });
    assert.equal(ok.code, 0);
    assert.match(ok.out, /^verified/);
    const fake = await cli(['verify', '203.0.113.9', 'Mozilla/5.0', '(compatible;', 'Googlebot/2.1)'], { fetch });
    assert.equal(fake.code, 1);
    assert.match(fake.out, /^spoofed/);
    assert.match((await cli(['verify', '203.0.113.9', 'CCBot'])).out, /Common Crawl does not publish IP ranges/);
    assert.match(
      (await cli(['verify', '203.0.113.9', 'bingbot'], { fetch })).out,
      /could not load bingbot's IP ranges/,
    );
    assert.deepEqual(JSON.parse((await cli(['verify', '66.249.66.1', 'googlebot', '--json'], { fetch })).out), {
      ip: '66.249.66.1',
      bot: 'Googlebot',
      verdict: 'verified',
    });
    assert.equal((await cli(['verify', '1.2.3.4', 'Chrome'])).code, 2);
  });
  it('lists', async () => {
    const all = await cli(['list']);
    assert.match(all.out, /^Bot\s+Category\s+Operator\s+robots.txt\s+Verifiable\n/);
    assert.match(all.out, /\n\d+ bots$/);
    const seo = await cli(['list', '--category', 'SEO', '--json']);
    assert.ok(JSON.parse(seo.out).every((b) => b.category === 'seo'));
    assert.equal((await cli(['list', '--category', 'nope'])).code, 2);
  });
});
