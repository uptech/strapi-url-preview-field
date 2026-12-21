import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import fetch, { type Response } from 'node-fetch';

const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 10_000;
const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;

const BLOCKED_URL_CODE = 'ERR_URL_NOT_ALLOWED';

export class BlockedUrlError extends Error {
  code = BLOCKED_URL_CODE;

  constructor(message = 'URL is not allowed') {
    super(message);
    this.name = 'BlockedUrlError';
  }
}

// Errors raised from the DNS lookup reach callers wrapped in node-fetch's FetchError,
// which keeps the original error's `code`.
export const isBlockedUrlError = (err: unknown) =>
  err instanceof BlockedUrlError || (err as { code?: string })?.code === BLOCKED_URL_CODE;

// Loopback, private, link-local, CGNAT, multicast, reserved and documentation
// ranges. Anything in here is never a legitimate public web page, and letting
// the server reach it turns the metadata endpoint into a proxy into its own
// network (including cloud metadata services at 169.254.169.254).
const blockList = new net.BlockList();
[
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
].forEach(([address, prefix]) => blockList.addSubnet(address as string, prefix as number, 'ipv4'));
[
  ['::', 96], // unspecified, loopback and deprecated IPv4-compatible addresses
  ['64:ff9b::', 96], // NAT64, can map onto internal IPv4 addresses
  ['64:ff9b:1::', 48],
  ['100::', 64],
  ['2001::', 32], // Teredo, embeds an IPv4 address
  ['2001:db8::', 32],
  ['2002::', 16], // 6to4, embeds an IPv4 address
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
].forEach(([address, prefix]) => blockList.addSubnet(address as string, prefix as number, 'ipv6'));

// IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) are matched against the IPv4 rules by BlockList.
export const isBlockedAddress = (address: string) => {
  const family = net.isIP(address);
  if (family === 0) return true;
  return blockList.check(address, family === 4 ? 'ipv4' : 'ipv6');
};

// Validate every address a hostname resolves to at connect time, so a DNS
// record can't pass a pre-check and then rebind to an internal address.
const safeLookup: net.LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, '', 4);
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0 || list.some(({ address }) => isBlockedAddress(address))) {
      return callback(new BlockedUrlError(), '', 4);
    }
    if ((options as dns.LookupOptions).all) {
      return (callback as unknown as (e: null, a: dns.LookupAddress[]) => void)(null, list);
    }
    callback(null, list[0].address, list[0].family);
  });
};

const httpAgent = new http.Agent({ lookup: safeLookup });
const httpsAgent = new https.Agent({ lookup: safeLookup });

export const assertAllowedUrl = (input: string) => {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new BlockedUrlError('Invalid URL');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new BlockedUrlError('Only http and https URLs are allowed');
  }
  if (parsed.username || parsed.password) {
    throw new BlockedUrlError('URLs with credentials are not allowed');
  }

  // Node skips DNS lookup for IP literals, so those must be checked here.
  const hostname = parsed.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) && isBlockedAddress(hostname)) {
    throw new BlockedUrlError();
  }
  if (hostname === 'localhost' || hostname.endsWith('.localhost')) {
    throw new BlockedUrlError();
  }

  return parsed;
};

/**
 * Fetch a user-supplied URL, refusing non-http(s) schemes and any target that
 * resolves to a loopback, private, link-local or otherwise reserved address.
 * Redirects are followed manually so every hop is checked the same way.
 */
export const safeFetch = async (input: string): Promise<Response> => {
  let current = assertAllowedUrl(input);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const response = await fetch(current.href, {
      redirect: 'manual',
      timeout: TIMEOUT_MS,
      size: MAX_RESPONSE_BYTES,
      agent: (url) => (url.protocol === 'http:' ? httpAgent : httpsAgent),
      headers: { accept: 'text/html,application/xhtml+xml' },
    });

    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      current = assertAllowedUrl(new URL(location, current).href);
      continue;
    }

    return response;
  }

  throw new BlockedUrlError('Too many redirects');
};
