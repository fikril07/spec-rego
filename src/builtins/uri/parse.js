// Go's net/url.Parse, as uri.parse and uri.is_valid see it: a
// scheme (lowercased), an optional authority with userinfo, host
// and port, an opaque part or a path with its raw form, a raw
// query and a decoded fragment. Errors are Go's words, wrapped by
// the caller as `parse "<url>": <error>`, with the fragment cut
// from the quoted URL unless the fragment itself is at fault.

function isIPv4(s) {
  const parts = s.split('.');
  return parts.length === 4 && parts.every(
    (p) => /^(0|[1-9][0-9]{0,2})$/.test(p) && Number(p) <= 255,
  );
}

function isIPv6(s) {
  if (!s.includes(':') || s.includes('%')) return false;
  let rest = s;
  if (rest.includes('.')) {
    const colon = rest.lastIndexOf(':');
    if (colon < 0 || !isIPv4(rest.slice(colon + 1))) return false;
    rest = `${rest.slice(0, colon + 1)}0:0`;
  }
  const halves = rest.split('::');
  if (halves.length > 2) return false;
  const groups = (text) => (text === '' ? [] : text.split(':'));
  const valid = (list) => list.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
  if (halves.length === 2) {
    const left = groups(halves[0]);
    const right = groups(halves[1]);
    return valid(left) && valid(right) && left.length + right.length <= 7;
  }
  const list = groups(rest);
  return list.length === 8 && valid(list);
}

/** Go's %q quoting of a string. */
export function goQuote(s) {
  const named = {
    '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n',
    '\r': '\\r', '\t': '\\t', '\v': '\\v', '"': '\\"', '\\': '\\\\',
  };
  let out = '"';
  for (const ch of s) {
    const cp = ch.codePointAt(0);
    if (named[ch] !== undefined) out += named[ch];
    else if (cp < 32 || cp === 127) out += `\\x${cp.toString(16).padStart(2, '0')}`;
    else if (cp === 0x2028 || cp === 0x2029 || cp === 0xfeff) {
      out += `\\u${cp.toString(16).padStart(4, '0')}`;
    } else out += ch;
  }
  return `${out}"`;
}

export function utf8Bytes(s) {
  const bytes = [];
  for (const ch of s) {
    let cp = ch.codePointAt(0);
    if (cp >= 0xd800 && cp <= 0xdfff) cp = 0xfffd;
    if (cp < 128) bytes.push(cp);
    else if (cp < 2048) bytes.push(192 | (cp >> 6), 128 | (cp & 63));
    else if (cp < 65536) {
      bytes.push(224 | (cp >> 12), 128 | ((cp >> 6) & 63), 128 | (cp & 63));
    } else {
      bytes.push(
        240 | (cp >> 18), 128 | ((cp >> 12) & 63),
        128 | ((cp >> 6) & 63), 128 | (cp & 63),
      );
    }
  }
  return bytes;
}

export function utf8String(bytes) {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b = bytes[i];
    let cp = null;
    let len = 0;
    if (b < 128) { cp = b; len = 1; }
    else if (b >= 194 && b <= 223) { cp = b & 31; len = 2; }
    else if (b >= 224 && b <= 239) { cp = b & 15; len = 3; }
    else if (b >= 240 && b <= 244) { cp = b & 7; len = 4; }
    if (cp !== null && i + len <= bytes.length) {
      for (let j = 1; j < len; j += 1) {
        const c = bytes[i + j];
        if (c < 128 || c > 191) { cp = null; break; }
        cp = cp * 64 + (c & 63);
      }
      const min = [0, 0, 128, 2048, 65536][len];
      if (cp !== null && (cp < min || cp > 0x10ffff
        || (cp >= 0xd800 && cp <= 0xdfff))) cp = null;
    } else cp = null;
    if (cp === null) {
      out += '\ufffd';
      i += 1;
    } else {
      out += String.fromCodePoint(cp);
      i += len;
    }
  }
  return out;
}

const HEX = '0123456789abcdefABCDEF';
const unhex = (ch) => parseInt(ch, 16);

// Percent-decode to bytes. `mode` is Go's unescape mode: host
// refuses escapes of ASCII bytes, zone refuses an escaped slash.
function unescape(s, mode) {
  const bytes = [];
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '%') {
      const esc = s.slice(i, i + 3);
      if (esc.length < 3 || !HEX.includes(esc[1]) || !HEX.includes(esc[2])) {
        throw new Error(`invalid URL escape ${goQuote(esc)}`);
      }
      const byte = unhex(esc[1]) * 16 + unhex(esc[2]);
      if ((mode === 'host' && byte < 128) || (mode === 'zone' && byte === 47)) {
        throw new Error(`invalid URL escape ${goQuote(esc)}`);
      }
      bytes.push(byte);
      i += 2;
    } else {
      bytes.push(...utf8Bytes(s[i]));
    }
  }
  return bytes;
}

function escapePath(bytes) {
  let out = '';
  for (const b of bytes) {
    const ch = String.fromCharCode(b);
    if (/^[A-Za-z0-9\-_.~$&+,/;=@]$/.test(ch)) out += ch;
    else out += `%${b.toString(16).toUpperCase().padStart(2, '0')}`;
  }
  return out;
}

function parseAddrError(s) {
  const at = (suffix) => ` (at ${goQuote(suffix)})`;
  const zoneAt = s.indexOf('%');
  const addr = zoneAt >= 0 ? s.slice(0, zoneAt) : s;
  if (zoneAt >= 0 && !addr.includes(':')) return 'missing IPv6 address';
  if (zoneAt >= 0 && zoneAt === s.length - 1) {
    return 'zone must be a non-empty string';
  }
  if (!addr.includes(':')) {
    if (/^[0-9.]+$/.test(addr)) {
      const fields = addr.split('.');
      if (fields.length < 4) return 'IPv4 address too short';
      if (fields.length > 4) return 'IPv4 address too long';
      for (const field of fields) {
        if (field.length > 1 && field.startsWith('0')) {
          return 'IPv4 field has octet with leading zero';
        }
        if (Number(field) > 255) return 'IPv4 field has value >255';
      }
    }
    if (addr.includes('.')) return `unexpected character${at(addr)}`;
    return 'unable to parse IP';
  }
  if (addr.startsWith(':') && !addr.startsWith('::')) {
    return `each colon-separated field must have at least one digit${at(addr)}`;
  }
  const triple = addr.indexOf(':::');
  if (triple >= 0) {
    return 'each colon-separated field must have at least one digit'
      + at(addr.slice(triple + 2));
  }
  const firstDouble = addr.indexOf('::');
  if (firstDouble >= 0) {
    const second = addr.indexOf('::', firstDouble + 2);
    if (second >= 0) return `multiple :: in address${at(addr.slice(second + 1))}`;
  }
  if (addr.includes('.')) {
    const colon = addr.lastIndexOf(':');
    const v4 = addr.slice(colon + 1);
    const fields = v4.split('.');
    if (fields.length < 4) return 'IPv4 address too short';
    if (fields.length > 4) return 'IPv4 address too long';
    for (const field of fields) {
      if (!/^[0-9]+$/.test(field)) return `unexpected character${at(v4)}`;
      if (field.length > 1 && field.startsWith('0')) {
        return 'IPv4 field has octet with leading zero';
      }
      if (Number(field) > 255) return 'IPv4 field has value >255';
    }
    return `embedded IPv4 address must replace the final 2 fields of the address${at(v4)}`;
  }
  let pos = 0;
  for (const field of addr.split(':')) {
    if (field !== '' && !/^[0-9a-fA-F]+$/.test(field)) {
      if (/^[0-9a-fA-F]/.test(field)) {
        const badAt = pos + field.search(/[^0-9a-fA-F]/);
        return `unexpected character, want colon${at(addr.slice(badAt))}`;
      }
      return `each colon-separated field must have at least one digit${at(addr.slice(pos))}`;
    }
    if (field.length > 4) {
      return `each group must have 4 or less digits${at(addr.slice(pos))}`;
    }
    pos += field.length + 1;
  }
  if (addr.endsWith(':') && !addr.endsWith('::')) {
    return `colon must be followed by more characters${at(':')}`;
  }
  const groups = addr.split(':').filter((g) => g !== '').length;
  if (firstDouble < 0 && groups < 8) return 'address string too short';
  if (groups > 8 || (firstDouble >= 0 && groups > 7)) {
    return `trailing garbage after address${at(addr.split(':').pop())}`;
  }
  return 'unable to parse IP';
}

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
    throw new Error(`parse ${goQuote(before)}: ${e.message}`);
  }
  out.fragment = '';
  if (frag !== null && frag !== '') {
    try {
      out.fragment = utf8String(unescape(frag, 'fragment'));
    } catch (e) {
      throw new Error(`parse ${goQuote(raw)}: ${e.message}`);
    }
  }
  return out;
}
