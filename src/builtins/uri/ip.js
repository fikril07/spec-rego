// The IP-literal pieces of Go's net/url.Parse (see parse.js):
// whether a bracketed host is an IPv4 or IPv6 address, and the
// words of Go's netip.ParseAddr error when it is neither.

import { goQuote } from './text.js';

export function isIPv4(s) {
  const parts = s.split('.');
  return parts.length === 4 && parts.every(
    (p) => /^(0|[1-9][0-9]{0,2})$/.test(p) && Number(p) <= 255,
  );
}

export function isIPv6(s) {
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

// The dotted-quad complaint, or null when the four fields are
// fine. `digitAt` names the suffix quoted for a non-digit field
// (the embedded-IPv4 case); without it the caller has already
// seen only digits and dots, so no such check is made.
function ipv4Error(fields, at, digitAt) {
  if (fields.length < 4) return 'IPv4 address too short';
  if (fields.length > 4) return 'IPv4 address too long';
  for (const field of fields) {
    if (digitAt !== null && !/^[0-9]+$/.test(field)) {
      return `unexpected character${at(digitAt)}`;
    }
    if (field.length > 1 && field.startsWith('0')) {
      return 'IPv4 field has octet with leading zero';
    }
    if (Number(field) > 255) return 'IPv4 field has value >255';
  }
  return null;
}

function noColonError(addr, at) {
  if (/^[0-9.]+$/.test(addr)) {
    const err = ipv4Error(addr.split('.'), at, null);
    if (err !== null) return err;
  }
  if (addr.includes('.')) return `unexpected character${at(addr)}`;
  return 'unable to parse IP';
}

function embeddedIPv4Error(addr, at) {
  const v4 = addr.slice(addr.lastIndexOf(':') + 1);
  const err = ipv4Error(v4.split('.'), at, v4);
  if (err !== null) return err;
  return 'embedded IPv4 address must replace the final 2 fields of the address'
    + at(v4);
}

function fieldScanError(addr, at) {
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
  return null;
}

function colonError(addr, at) {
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
  if (addr.includes('.')) return embeddedIPv4Error(addr, at);
  const scan = fieldScanError(addr, at);
  if (scan !== null) return scan;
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

export function parseAddrError(s) {
  const at = (suffix) => ` (at ${goQuote(suffix)})`;
  const zoneAt = s.indexOf('%');
  const addr = zoneAt >= 0 ? s.slice(0, zoneAt) : s;
  if (zoneAt >= 0 && !addr.includes(':')) return 'missing IPv6 address';
  if (zoneAt >= 0 && zoneAt === s.length - 1) {
    return 'zone must be a non-empty string';
  }
  if (!addr.includes(':')) return noColonError(addr, at);
  return colonError(addr, at);
}
