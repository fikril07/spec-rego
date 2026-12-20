// L085-cidr-merge: `net.cidr_merge`, the smallest set of CIDRs
// covering the same addresses as the array or set of CIDR strings
// given. A bare IPv4 (or mapped) address is its classful network:
// /8 below 128, /16 below 192, else /24, and a lone such address
// keeps its host bits (`192.168.1.77/24`); a bare IPv6 address is
// refused with `IPv6 invalid: needs prefix length`. An
// IPv4-mapped network of prefix 96 or more merges as IPv4.
// Overlapping and adjacent ranges merge, and each merged range is
// written as its minimal CIDR decomposition. A bare address whose
// range merges with nothing keeps its host bits in the output,
// and an IPv6 range covering the whole IPv4-mapped space (as
// `::/0` or `::/1` does) absorbs every IPv4 entry.

import { builtinError } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { isArray, isSet, setOf } from '../core/value.js';
import { formatIP, networkOf, parseCIDR, parseIP } from './cidr/ip.js';

const NAME = 'net.cidr_merge';

function entryOf(text) {
  if (text.includes('/')) {
    const cidr = parseCIDR(text);
    if (cidr === null) {
      throw builtinError(NAME, `invalid CIDR address: ${text}`);
    }
    return { net: networkOf(cidr), bare: null };
  }
  const ip = parseIP(text);
  if (ip === null) throw builtinError(NAME, `invalid CIDR address: ${text}`);
  const mapped = ip.length === 16
    && ip.slice(0, 10).every((b) => b === 0)
    && ip[10] === 255 && ip[11] === 255;
  if (ip.length === 16 && !mapped) {
    throw builtinError(NAME, 'IPv6 invalid: needs prefix length');
  }
  const bytes = ip.slice(-4);
  const ones = bytes[0] < 128 ? 8 : bytes[0] < 192 ? 16 : 24;
  const host = bytes.reduce((acc, b) => acc * 256n + BigInt(b), 0n);
  const value = (host >> BigInt(32 - ones)) << BigInt(32 - ones);
  return {
    net: { family: 4, value, ones, bits: 32 },
    bare: `${bytes.join('.')}/${ones}`,
  };
}

function bytesOf(value, bits) {
  const bytes = new Array(bits / 8);
  let rest = value;
  for (let i = bytes.length - 1; i >= 0; i -= 1) {
    bytes[i] = Number(rest & 255n);
    rest >>= 8n;
  }
  return bytes;
}

function decompose(start, end, bits) {
  const out = [];
  let at = start;
  while (at <= end) {
    let size = 1n;
    while (at % (size * 2n) === 0n && at + size * 2n - 1n <= end) size *= 2n;
    let ones = bits;
    for (let s = size; s > 1n; s >>= 1n) ones -= 1;
    out.push(`${formatIP(bytesOf(at, bits))}/${ones}`);
    at += size;
  }
  return out;
}

defineBuiltin(NAME, {
  fn: ([a]) => {
    if (!isArray(a) && !isSet(a)) {
      throw builtinError(NAME, 'operand must be an array');
    }
    const elements = isArray(a) ? a : a.values();
    const entries = elements.map((element) => {
      if (typeof element !== 'string') {
        throw builtinError(NAME, 'element must be string');
      }
      return entryOf(element);
    });
    const MAPPED = 0xFFFF00000000n;
    const groupsOf = (family) => {
      const bits = family === 4 ? 32 : 128;
      const ranges = entries
        .filter((e) => e.net.family === family)
        .map((e) => ({
          start: e.net.value,
          end: e.net.value + 2n ** BigInt(bits - e.net.ones) - 1n,
          bare: e.bare,
          count: 1,
        }))
        .sort((x, y) => (x.start < y.start ? -1 : x.start > y.start ? 1 : 0));
      const groups = [];
      for (const range of ranges) {
        const last = groups[groups.length - 1];
        if (last && range.start <= last.end + 1n) {
          if (range.end > last.end) last.end = range.end;
          last.count += 1;
        } else {
          groups.push({ ...range });
        }
      }
      return groups;
    };
    const v6 = groupsOf(6);
    const absorbed = v6.some(
      (g) => g.start <= MAPPED && g.end >= MAPPED + 0xFFFFFFFFn,
    );
    const out = [];
    if (!absorbed) {
      for (const group of groupsOf(4)) {
        if (group.count === 1 && group.bare !== null) out.push(group.bare);
        else out.push(...decompose(group.start, group.end, 32));
      }
    }
    for (const group of v6) out.push(...decompose(group.start, group.end, 128));
    return setOf(out);
  },
});
