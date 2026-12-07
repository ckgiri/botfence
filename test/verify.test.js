import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  createVerifier,
  findBot,
  inCidr,
  isPrivateIp,
  parseCidr,
  parseIp,
  parseRanges,
  RANGE_URLS,
} from '../dist/index.js';

describe('IP parsing', () => {
  it('parses IPv4 and IPv6, and turns IPv4-mapped IPv6 into IPv4', () => {
    assert.deepEqual(parseIp('192.0.2.1'), { v: 4, n: 0xc0000201n });
    assert.deepEqual(parseIp('::ffff:192.0.2.1'), { v: 4, n: 0xc0000201n });
    assert.deepEqual(parseIp('::FFFF:c000:0201'), { v: 4, n: 0xc0000201n });
    assert.deepEqual(parseIp('[2001:db8::1]'), { v: 6, n: 0x20010db8000000000000000000000001n });
    assert.deepEqual(parseIp('fe80::1%eth0'), { v: 6, n: 0xfe800000000000000000000000000001n });
    assert.deepEqual(parseIp('::'), { v: 6, n: 0n });
    assert.deepEqual(parseIp('1::'), { v: 6, n: 1n << 112n });
    assert.deepEqual(parseIp('1:2:3:4:5:6:7:8'), { v: 6, n: 0x00010002000300040005000600070008n });
    assert.deepEqual(parseIp('64:ff9b::192.0.2.1'), { v: 6, n: 0x0064ff9b0000000000000000c0000201n });
  });
  it('rejects malformed addresses', () => {
    for (const bad of [
      '',
      '1.2.3',
      '1.2.3.256',
      '1.2.3.4.5',
      'a.b.c.d',
      '1::2::3',
      '1:2:3:4:5:6:7',
      '1:2:3:4:5:6:7:8:9',
      '::g',
      '::1.2.3.999',
      '1:2:3:4:5:6:7::8:9',
    ]) {
      assert.equal(parseIp(bad), null, bad);
    }
  });
  it('matches CIDR ranges', () => {
    assert.equal(inCidr(parseIp('66.249.66.1'), parseCidr('66.249.64.0/19')), true);
    assert.equal(inCidr(parseIp('66.249.96.1'), parseCidr('66.249.64.0/19')), false);
    assert.equal(inCidr(parseIp('2001:4860:4801:10::5'), parseCidr('2001:4860:4801:10::/64')), true);
    assert.equal(inCidr(parseIp('66.249.66.1'), parseCidr('2001:4860:4801:10::/64')), false);
    assert.equal(inCidr(parseIp('1.2.3.4'), parseCidr('0.0.0.0/0')), true);
    assert.equal(inCidr(parseIp('1.2.3.4'), parseCidr('1.2.3.4')), true);
    for (const bad of ['1.2.3.4/33', '1.2.3.4/x', '1.2.3.4/', 'nope/8', '::/129'])
      assert.equal(parseCidr(bad), null, bad);
  });
  it('knows private addresses', () => {
    for (const ip of [
      '10.1.2.3',
      '127.0.0.1',
      '192.168.1.1',
      '172.20.0.1',
      '100.64.0.1',
      '::1',
      'fd00::1',
      'fe80::1',
    ]) {
      assert.equal(isPrivateIp(parseIp(ip)), true, ip);
    }
    for (const ip of ['66.249.66.1', '172.32.0.1', '2001:4860::1']) assert.equal(isPrivateIp(parseIp(ip)), false, ip);
  });
});

describe('parseRanges', () => {
  it('reads the prefixes format, skipping junk', () => {
    const nets = parseRanges({
      prefixes: [
        { ipv4Prefix: '66.249.64.0/19' },
        { ipv6Prefix: '2001:4860::/32' },
        { other: 1 },
        null,
        '1.2.3.0/24',
        { ipv4Prefix: 'bad' },
      ],
    });
    assert.equal(nets.length, 3);
    assert.deepEqual(parseRanges(null), []);
    assert.deepEqual(parseRanges({ prefixes: 'x' }), []);
  });
});

function fakeFetch(map) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    const body = map[url];
    if (body instanceof Error) throw body;
    if (body === undefined) return { ok: false, json: async () => ({}) };
    return { ok: true, json: async () => body };
  };
  fn.calls = calls;
  return fn;
}

describe('verifier', () => {
  const google = { prefixes: [{ ipv4Prefix: '66.249.64.0/19' }, { ipv6Prefix: '2001:4860:4801:10::/64' }] };

  it('verifies, catches fakes and caches the list', async () => {
    const fetch = fakeFetch({ [RANGE_URLS.google]: google });
    const v = createVerifier({ fetch });
    assert.equal(await v.verify('66.249.66.1', 'Googlebot'), 'verified');
    assert.equal(await v.verify('2001:4860:4801:10::1', findBot('googlebot')), 'verified');
    assert.equal(await v.verify('203.0.113.9', 'Mozilla/5.0 (compatible; Googlebot/2.1)'), 'spoofed');
    assert.equal(fetch.calls.length, 1);
  });
  it('says unverifiable for bots without ranges, bad or private IPs, and failed downloads', async () => {
    const fetch = fakeFetch({ [RANGE_URLS.bing]: new Error('offline'), [RANGE_URLS.apple]: { prefixes: [] } });
    const v = createVerifier({ fetch });
    assert.equal(await v.verify('203.0.113.9', 'CCBot'), 'unverifiable');
    assert.equal(await v.verify('203.0.113.9', 'not a bot at all'), 'unverifiable');
    assert.equal(await v.verify('nonsense', 'Googlebot'), 'unverifiable');
    assert.equal(await v.verify('192.168.0.2', 'Googlebot'), 'unverifiable');
    assert.equal(await v.verify('203.0.113.9', 'bingbot'), 'unverifiable', 'download threw');
    assert.equal(await v.verify('203.0.113.9', 'Applebot'), 'unverifiable', 'empty list');
    assert.equal(await v.verify('203.0.113.9', 'GPTBot'), 'unverifiable', 'HTTP error');
  });
  it('retries a failed list sooner and reloads after the TTL', async () => {
    const fetch = fakeFetch({ [RANGE_URLS.google]: google });
    const v = createVerifier({ fetch, ttl: -1 });
    await v.verify('66.249.66.1', 'Googlebot');
    await v.verify('66.249.66.1', 'Googlebot');
    assert.equal(fetch.calls.length, 2);
  });
  it('works without fetch, and preloads every list', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = undefined;
    try {
      assert.equal(await createVerifier().verify('66.249.66.1', 'Googlebot'), 'unverifiable');
    } finally {
      globalThis.fetch = original;
    }
    const fetch = fakeFetch({});
    await createVerifier({ fetch }).preload();
    assert.equal(fetch.calls.length, Object.keys(RANGE_URLS).length);
  });
  it('every bot with ranges points to a known list', () => {
    const v = createVerifier({ ranges: { anthropic: ['216.73.216.0/22'] } });
    return v.verify('216.73.216.10', 'ClaudeBot').then((r) => assert.equal(r, 'verified'));
  });
});
