// Go's net/url.Parse, as uri.parse and uri.is_valid see it: a
// scheme (lowercased), an optional authority with userinfo, host
// and port, an opaque part or a path with its raw form, a raw
// query and a decoded fragment. Errors are Go's words, wrapped by
// the caller as `parse "<url>": <error>`, with the fragment cut
// from the quoted URL unless the fragment itself is at fault.
// The text pieces live in text.js, the IP-literal pieces in ip.js.

import { isIPv4, isIPv6, parseAddrError } from './ip.js';
import { escapePath, goQuote, unescape, utf8String } from './text.js';

const validPort = (colonPort) => colonPort === ''
  || /^:[0-9]*$/.test(colonPort);

function parseHost(hostPort) {
  if (hostPort.startsWith('[')) {
    const close = hostPort.lastIndexOf(']');
    if (close < 0) throw new Error("missing ']' in host");
    const colonPort = hostPort.slice(close + 1);
    if (!validPort(colonPort)) {
      throw new Error(`invalid port ${goQuote(colonPort)} after host`);
    }
    const inside = hostPort.slice(1, close);
    if (inside.includes('[')) throw new Error('invalid IP-literal');
    const zoneAt = inside.indexOf('%25');
    let hostname;
    if (zoneAt >= 0) {
      hostname = `${utf8String(unescape(inside.slice(0, zoneAt), 'host'))}%${
        utf8String(unescape(inside.slice(zoneAt + 3), 'zone'))}`;
    } else {
      hostname = utf8String(unescape(inside, 'host'));
    }
    const addr = hostname.includes('%')
      ? hostname.slice(0, hostname.indexOf('%')) : hostname;
    const zoneEmpty = hostname.endsWith('%');
    if (zoneEmpty || (!isIPv6(addr) && !isIPv4(addr))) {
      throw new Error(
        `invalid host: ParseAddr(${goQuote(hostname)}): ${parseAddrError(hostname)}`,
      );
    }
    if (isIPv4(addr)) throw new Error('invalid IP-literal');
    for (const ch of hostname) {
      if (' \\^`{|}'.includes(ch)) {
        throw new Error(`invalid character ${goQuote(ch)} in host name`);
      }
    }
    return { hostname, port: colonPort.slice(1) };
  }
  if (hostPort.includes('[')) throw new Error('invalid IP-literal');
  let host = hostPort;
  let port = '';
  const colon = hostPort.indexOf(':');
  if (colon >= 0) {
    const colonPort = hostPort.slice(colon);
    if (!validPort(colonPort)) {
      throw new Error(`invalid port ${goQuote(colonPort)} after host`);
    }
    host = hostPort.slice(0, colon);
    port = colonPort.slice(1);
  }
  const hostname = utf8String(unescape(host, 'host'));
  for (const ch of host) {
    if (' \\^`{|}'.includes(ch)) {
      throw new Error(`invalid character ${goQuote(ch)} in host name`);
    }
  }
  return { hostname, port };
}

function parseAuthority(authority) {
  const at = authority.lastIndexOf('@');
  const hostPort = at >= 0 ? authority.slice(at + 1) : authority;
  const host = parseHost(hostPort);
  if (at >= 0) {
    const userinfo = authority.slice(0, at);
    unescape(userinfo, 'userinfo');
    if (!/^[A-Za-z0-9\-_.~!$&'()*+,;=:%@]*$/.test(userinfo)) {
      throw new Error('net/url: invalid userinfo');
    }
  }
  return host;
}

function getScheme(s) {
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (/^[A-Za-z]$/.test(ch)) continue;
    if (/^[0-9+\-.]$/.test(ch)) {
      if (i === 0) return ['', s];
      continue;
    }
    if (ch === ':') {
      if (i === 0) throw new Error('missing protocol scheme');
      return [s.slice(0, i).toLowerCase(), s.slice(i + 1)];
    }
    return ['', s];
  }
  return ['', s];
}

function parseBefore(s) {
  const [scheme, afterScheme] = getScheme(s);
  let rest = afterScheme;
  let rawQuery = '';
  const queryAt = rest.indexOf('?');
  if (queryAt >= 0) {
    rawQuery = rest.slice(queryAt + 1);
    rest = rest.slice(0, queryAt);
  }
  const out = { scheme, hostname: '', port: '', path: '', rawPath: '', rawQuery };
  if (rest.startsWith('//')) {
    const after = rest.slice(2);
    const slash = after.indexOf('/');
    const authority = slash >= 0 ? after.slice(0, slash) : after;
    if (scheme !== '' || authority !== '' || rest === '//') {
      const host = parseAuthority(authority);
      out.hostname = host.hostname;
      out.port = host.port;
      rest = slash >= 0 ? after.slice(slash) : '';
    }
  } else if (scheme !== '' && !rest.startsWith('/')) {
    return out;
  }
  if (scheme === '' && !rest.startsWith('/')) {
    const segment = rest.split('/')[0];
    if (segment.includes(':')) {
      throw new Error('first path segment in URL cannot contain colon');
    }
  }
  if (rest !== '') {
    const bytes = unescape(rest, 'path');
    out.path = utf8String(bytes);
    out.rawPath = escapePath(bytes) === rest ? out.path : rest;
  }
  return out;
}

/**
 * Parse a URL the Go way. Returns the fields uri.parse reports, or
 * throws an Error whose message is Go's `parse "<url>": <error>`.
 */
export function parseURL(raw) {
  for (const ch of raw) {
    const cp = ch.codePointAt(0);
    if (cp < 32 || cp === 127) {
      throw new Error(
        `parse ${goQuote(raw)}: net/url: invalid control character in URL`,
      );
    }
  }
  const hashAt = raw.indexOf('#');
  const before = hashAt >= 0 ? raw.slice(0, hashAt) : raw;
  const frag = hashAt >= 0 ? raw.slice(hashAt + 1) : null;
  let out;
  try {
    out = parseBefore(before);
  } catch (e) {
    throw new Error(`parse ${goQuote(before)}: ${e.message}`, { cause: e });
  }
  out.fragment = '';
  if (frag !== null && frag !== '') {
    try {
      out.fragment = utf8String(unescape(frag, 'fragment'));
    } catch (e) {
      throw new Error(`parse ${goQuote(raw)}: ${e.message}`, { cause: e });
    }
  }
  return out;
}
