/** An IP address as a number, so ranges can be compared without any Node APIs. */
export interface Ip {
  v: 4 | 6;
  n: bigint;
}

export interface Cidr extends Ip {
  bits: number;
}

function parseV4(s: string): bigint | null {
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  let n = 0n;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part) || Number(part) > 255) return null;
    n = (n << 8n) | BigInt(part);
  }
  return n;
}

function parseV6(s: string): bigint | null {
  let tail: bigint | null = null;
  const lastColon = s.lastIndexOf(':');
  if (s.includes('.', lastColon)) {
    // An IPv4 address in the last 32 bits, e.g. ::ffff:192.0.2.1
    tail = parseV4(s.slice(lastColon + 1));
    if (tail === null) return null;
    s = s.slice(0, lastColon + 1) + '0:0';
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill('0'), ...rest];
  let n = 0n;
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/i.test(g)) return null;
    n = (n << 16n) | BigInt(parseInt(g, 16));
  }
  if (tail !== null) n = (n & ~0xffffffffn) | tail;
  return n;
}

const MAPPED_V4 = 0xffff00000000n;

/**
 * Parse an IPv4 or IPv6 address. IPv4-mapped IPv6 addresses (`::ffff:192.0.2.1`, as Node reports
 * IPv4 clients on a dual-stack socket) become plain IPv4. Brackets and zone ids are ignored.
 */
export function parseIp(input: string): Ip | null {
  const s = input
    .trim()
    .replace(/^\[|\]$/g, '')
    .replace(/%.*$/, '');
  if (!s) return null;
  if (!s.includes(':')) {
    const n = parseV4(s);
    return n === null ? null : { v: 4, n };
  }
  const n = parseV6(s);
  if (n === null) return null;
  if (n >> 32n === MAPPED_V4 >> 32n) return { v: 4, n: n & 0xffffffffn };
  return { v: 6, n };
}

export function parseCidr(input: string): Cidr | null {
  const [addr = '', len] = input.trim().split('/');
  const ip = parseIp(addr);
  if (!ip) return null;
  const max = ip.v === 4 ? 32 : 128;
  const bits = len === undefined ? max : Number(len);
  if (!Number.isInteger(bits) || bits < 0 || bits > max || (len !== undefined && !/^\d+$/.test(len))) return null;
  return { ...ip, bits };
}

export function inCidr(ip: Ip, cidr: Cidr): boolean {
  if (ip.v !== cidr.v) return false;
  const shift = BigInt((ip.v === 4 ? 32 : 128) - cidr.bits);
  return ip.n >> shift === cidr.n >> shift;
}

const PRIVATE = [
  '0.0.0.0/8',
  '10.0.0.0/8',
  '100.64.0.0/10',
  '127.0.0.0/8',
  '169.254.0.0/16',
  '172.16.0.0/12',
  '192.168.0.0/16',
  '::/128',
  '::1/128',
  'fc00::/7',
  'fe80::/10',
].map((c) => parseCidr(c)!);

/** Loopback, private, link-local and carrier-grade NAT addresses: never a crawler's real address. */
export function isPrivateIp(ip: Ip): boolean {
  return PRIVATE.some((c) => inCidr(ip, c));
}
