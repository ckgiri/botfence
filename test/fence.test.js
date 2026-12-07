import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import botfenceDefault, { botfence, findBot, UNKNOWN_BOT } from '../dist/index.js';

const UA = {
  gptbot: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
  chatgpt: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot',
  googlebot: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  ahrefs: 'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
  curl: 'curl/8.5.0',
  chrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};

const blocked = (fence, ua) => fence.check(ua).blocked;

describe('rules', () => {
  it('blocks AI training by default and nothing else', () => {
    const fence = botfence();
    assert.equal(botfenceDefault, botfence);
    assert.deepEqual(fence.check(UA.chrome), { bot: null, blocked: false, reason: 'not a bot' });
    assert.equal(blocked(fence, UA.gptbot), true);
    assert.equal(fence.check(UA.gptbot).reason, '"ai-training" is blocked');
    assert.equal(blocked(fence, UA.chatgpt), false);
    assert.equal(blocked(fence, UA.googlebot), false);
    assert.equal(fence.check(UA.googlebot).reason, 'not in the block list');
    assert.equal(blocked(fence, UA.curl), false);
    assert.equal(blocked(fence, ''), false);
  });
  it('lets a bot name beat a category, and a category beat a group', () => {
    const fence = botfence({ block: ['ai', 'scraper', 'ChatGPT-User'], allow: ['ai-assistant', 'GPTBot'] });
    assert.equal(blocked(fence, UA.gptbot), false);
    assert.equal(fence.check(UA.gptbot).reason, 'GPTBot is allowed');
    assert.equal(blocked(fence, UA.chatgpt), true, 'a name beats the allowed category');
    assert.equal(blocked(fence, 'Mozilla/5.0 (compatible; Claude-User/1.0)'), false, 'category beats group');
    assert.equal(blocked(fence, 'CCBot/2.0'), true);
    assert.equal(blocked(fence, UA.curl), true);
  });
  it('accepts ids, names and robots tokens in any case, and unknown bots', () => {
    const fence = botfence({ block: ['gptbot', 'YANDEX', 'unknown'] });
    assert.equal(blocked(fence, UA.gptbot), true);
    assert.equal(blocked(fence, 'Mozilla/5.0 (compatible; YandexBot/3.0)'), true);
    assert.equal(blocked(fence, 'SomethingBot/1.0'), true);
    assert.equal(blocked(fence, ''), true);
    assert.equal(blocked(fence, 'CCBot/2.0'), false);
    assert.equal(fence.rules.get(UNKNOWN_BOT).blocked, true);
    assert.equal(fence.rules.get(findBot('CCBot')).blocked, false);
  });
  it('throws at startup on typos and contradictions', () => {
    assert.throws(() => botfence({ block: ['ai-trainig'] }), /unknown bot or category "ai-trainig" in block/);
    assert.throws(() => botfence({ allow: ['nope'] }), /in allow/);
    assert.throws(() => botfence({ block: ['GPTBot'], allow: ['gptbot'] }), /"GPTBot" is in both block and allow/);
    assert.throws(
      () => botfence({ block: ['ai-training', 'seo'], allow: ['ai-training'] }),
      /"ai-training" is in both/,
    );
    assert.throws(() => botfence({ block: ['GPTBot'], allow: ['gptbot', 'GPTBot'] }), /both/);
    assert.throws(() => botfence({ block: ['ai'], allow: ['all'] }), /both blocked and allowed, by "ai" and "all"/);
  });
});

const GOOGLE = { google: ['66.249.64.0/19'], 'openai-gptbot': ['20.15.240.64/28'] };

describe('handle (Request/Response)', () => {
  const request = (path, ua, init = {}) =>
    new Request(`https://example.com${path}`, {
      ...init,
      headers: { ...(ua ? { 'user-agent': ua } : {}), ...init.headers },
    });

  it('blocks, lets through and serves robots.txt', async () => {
    const fence = botfence({ robotsTxt: { sitemap: 'https://example.com/s.xml' }, status: 451, message: 'No bots' });
    assert.equal(await fence.handle(request('/', UA.chrome)), null);
    assert.equal(await fence.handle(request('/', UA.googlebot)), null);
    const res = await fence.handle(request('/page', UA.gptbot));
    assert.equal(res.status, 451);
    assert.equal(await res.text(), 'No bots');
    assert.equal(res.headers.get('cache-control'), 'no-store');

    const robots = await fence.handle(request('/robots.txt', UA.gptbot));
    assert.equal(robots.status, 200, 'blocked bots can still read robots.txt');
    assert.match(robots.headers.get('content-type'), /^text\/plain/);
    assert.match(await robots.text(), /Sitemap: https:\/\/example.com\/s.xml/);
    const head = await fence.handle(request('/robots.txt', UA.chrome, { method: 'HEAD' }));
    assert.equal(head.status, 200);
    assert.equal(await head.text(), '');
    assert.notEqual(
      await fence.handle(request('/robots.txt', UA.gptbot, { method: 'POST' })),
      null,
      'POST is blocked, not served',
    );
  });
  it('does not serve robots.txt unless asked', async () => {
    assert.equal(await botfence().handle(request('/robots.txt', UA.chrome)), null);
  });
  it('monitor mode reports but never blocks', async () => {
    const seen = [];
    const fence = botfence({ monitor: true, onBot: (r, info) => seen.push([r.bot.name, r.blocked, info.path]) });
    assert.equal(await fence.handle(request('/a', UA.gptbot)), null);
    assert.equal(await fence.handle(request('/b', UA.chrome)), null);
    assert.deepEqual(seen, [['GPTBot', true, '/a']]);
  });
  it('blocks a fake Googlebot when verify is on, and only when the IP is known', async () => {
    const fence = botfence({ verify: { ranges: GOOGLE } });
    assert.equal(await fence.handle(request('/', UA.googlebot), '66.249.66.1'), null);
    assert.equal(await fence.handle(request('/', UA.googlebot)), null, 'no IP: not verified, not blocked');
    assert.equal(await fence.handle(request('/', UA.googlebot), '10.0.0.5'), null, 'private IPs are never called fake');
    const res = await fence.handle(request('/', UA.googlebot), '203.0.113.9');
    assert.equal(res.status, 403);
    const result = await fence.checkRequest(UA.googlebot, '203.0.113.9');
    assert.equal(result.spoofed, true);
    assert.match(result.reason, /claims to be Googlebot, but 203\.0\.113\.9 is not in its official IP ranges/);
    assert.equal(
      (await fence.checkRequest(UA.ahrefs, '203.0.113.9')).blocked,
      false,
      'no published ranges: unverifiable',
    );
  });
  it('reads the client IP from proxy headers only with trustProxy', async () => {
    const fake = (headers) => request('/', UA.googlebot, { headers });
    const trusting = botfence({ verify: { ranges: GOOGLE }, trustProxy: true });
    const plain = botfence({ verify: { ranges: GOOGLE } });
    assert.equal((await trusting.handle(fake({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' })))?.status, 403);
    assert.equal((await trusting.handle(fake({ 'cf-connecting-ip': '203.0.113.9' })))?.status, 403);
    assert.equal(await trusting.handle(fake({ 'x-real-ip': ' 66.249.66.1 ' })), null);
    assert.equal(await trusting.handle(fake({ 'x-forwarded-for': '' })), null);
    assert.equal(await plain.handle(fake({ 'x-forwarded-for': '203.0.113.9' })), null);
  });
});

function nodeCall(mw, { url = '/', method = 'GET', headers = {}, ip, remoteAddress } = {}) {
  const req = { url, method, headers, ...(ip ? { ip } : {}), socket: { remoteAddress } };
  const res = {
    statusCode: 200,
    headers: {},
    body: undefined,
    setHeader(k, v) {
      this.headers[k] = v;
    },
    end(b) {
      this.body = b;
    },
  };
  return new Promise((resolve) => {
    mw(req, res, (err) => resolve({ req, res, next: true, err })).then(() => resolve({ req, res, next: false }));
  });
}

describe('middleware (Express, Connect, node:http)', () => {
  it('blocks, passes through, sets req.bot and serves robots.txt', async () => {
    const mw = botfence({ robotsTxt: true }).middleware();
    const human = await nodeCall(mw, { headers: { 'user-agent': UA.chrome } });
    assert.equal(human.next, true);
    assert.equal(human.req.bot.bot, null);

    const bot = await nodeCall(mw, { url: '/x?y=1', headers: { 'user-agent': [UA.gptbot] } });
    assert.equal(bot.next, false);
    assert.equal(bot.res.statusCode, 403);
    assert.equal(bot.res.body, 'Forbidden');
    assert.equal(bot.req.bot.bot.name, 'GPTBot');

    const robots = await nodeCall(mw, { url: '/robots.txt?x', headers: {} });
    assert.equal(robots.res.statusCode, 200);
    assert.match(robots.res.body, /User-agent: GPTBot/);
    assert.equal(robots.res.headers['content-type'], 'text/plain; charset=utf-8');
    const head = await nodeCall(mw, { url: '/robots.txt', method: 'HEAD' });
    assert.equal(head.res.body, undefined);
  });
  it('uses req.ip, the socket address, or proxy headers for verification', async () => {
    const mw = botfence({ verify: { ranges: GOOGLE } }).middleware();
    const ua = { 'user-agent': UA.googlebot };
    assert.equal((await nodeCall(mw, { headers: ua, ip: '203.0.113.9' })).res.statusCode, 403);
    assert.equal((await nodeCall(mw, { headers: ua, remoteAddress: '::ffff:203.0.113.9' })).res.statusCode, 403);
    assert.equal((await nodeCall(mw, { headers: ua, remoteAddress: '::ffff:66.249.66.1' })).next, true);
    const proxied = botfence({ verify: { ranges: GOOGLE }, trustProxy: true }).middleware();
    const r = await nodeCall(proxied, {
      headers: { ...ua, 'x-forwarded-for': '203.0.113.9' },
      remoteAddress: '10.0.0.1',
    });
    assert.equal(r.res.statusCode, 403);
  });
  it('passes errors from hooks to next()', async () => {
    const mw = botfence({
      onBot: () => {
        throw new Error('hook failed');
      },
    }).middleware();
    const r = await nodeCall(mw, { headers: { 'user-agent': UA.gptbot }, url: undefined, method: undefined });
    assert.equal(r.err.message, 'hook failed');
  });
});
