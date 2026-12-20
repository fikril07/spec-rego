// Go's net.ParseIP and net.ParseCIDR, shared by the net.cidr_*
// leaves. An address is its bytes: four for a dotted quad, sixteen
// for a colon form (an embedded dotted quad counts as two groups).
// A CIDR is the host address, the masked network address and the
// prefix length in bits. Go refuses leading zeros in a dotted quad,
// a zone, a signed or empty mask, and a mask wider than the address;
// mask digits may carry leading zeros. A network whose address is
// the IPv4-mapped form with a prefix of 96 or more is the IPv4
// network of the last four bytes (prefix less 96) in every
// comparison and merge, while a shorter mapped prefix stays IPv6.

function parseIPv4(s) {
  const parts = s.split('.');
  if (parts.length !== 4) return null;
  const bytes = [];
  for (const part of parts) {
    if (!/^(0|[1-9][0-9]{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n > 255) return null;
    bytes.push(n);
  }
  return bytes;
}

function parseIPv6(s) {
  if (s.includes('%')) return null;
  let rest = s;
  let v4 = null;
  if (rest.includes('.')) {
    const colon = rest.lastIndexOf(':');
    if (colon < 0) return null;
    v4 = parseIPv4(rest.slice(colon + 1));
    if (v4 === null) return null;
    rest = `${rest.slice(0, colon + 1)}0:0`;
  }
  const halves = rest.split('::');
  if (halves.length > 2) return null;
  const groupsOf = (text) => {
    if (text === '') return [];
    const out = [];
    for (const part of text.split(':')) {
      if (!/^[0-9a-fA-F]{1,4}$/.test(part)) return null;
      out.push(Number.parseInt(part, 16));
    }
    return out;
  };
  let groups;
  if (halves.length === 2) {
    const left = groupsOf(halves[0]);
    const right = groupsOf(halves[1]);
    if (left === null || right === null) return null;
    if (left.length + right.length > 7) return null;
    groups = [...left, ...Array(8 - left.length - right.length).fill(0), ...right];
  } else {
    groups = groupsOf(rest);
    if (groups === null || groups.length !== 8) return null;
  }
  const bytes = [];
  for (const g of groups) bytes.push(g >> 8, g & 255);
  if (v4 !== null) bytes.splice(12, 4, ...v4);
  return bytes;
}

/** The bytes of a Go IP address (4 or 16), or null when Go refuses it. */
export function parseIP(s) {
  if (typeof s !== 'string' || s === '') return null;
  return s.includes(':') ? parseIPv6(s) : parseIPv4(s);
}

function masked(bytes, ones) {
  return bytes.map((b, i) => {
    const bits = ones - i * 8;
    if (bits >= 8) return b;
    if (bits <= 0) return 0;
    return b & (256 - 2 ** (8 - bits));
  });
}

/**
 * A Go CIDR as {host, network, ones, bits}, or null when Go refuses
 * it. `host` keeps the address as written; `network` is masked.
 */
export function parseCIDR(s) {
  if (typeof s !== 'string') return null;
  const slash = s.indexOf('/');
  if (slash < 0) return null;
  const host = parseIP(s.slice(0, slash));
  if (host === null) return null;
  const mask = s.slice(slash + 1);
  if (!/^[0-9]+$/.test(mask)) return null;
  const ones = Number(mask);
  const bits = host.length * 8;
  if (!Number.isSafeInteger(ones) || ones > bits) return null;
  return { host, network: masked(host, ones), ones, bits };
}

const isMapped = (bytes) => bytes.length === 16
  && bytes.slice(0, 10).every((b) => b === 0)
  && bytes[10] === 255 && bytes[11] === 255;

/** Go's IP.String: dotted quad, mapped form dotted, else colon form. */
export function formatIP(bytes) {
  if (bytes.length === 4 || isMapped(bytes)) {
    return bytes.slice(-4).join('.');
  }
  const groups = [];
  for (let i = 0; i < 16; i += 2) groups.push(bytes[i] * 256 + bytes[i + 1]);
  let bestStart = -1;
  let bestLen = 0;
  let start = -1;
  let len = 0;
  for (let i = 0; i < 8; i += 1) {
    if (groups[i] === 0) {
      if (start < 0) start = i;
      len += 1;
      if (len > bestLen) {
        bestStart = start;
        bestLen = len;
      }
    } else {
      start = -1;
      len = 0;
    }
  }
  const hex = groups.map((g) => g.toString(16));
  if (bestLen < 2) return hex.join(':');
  const left = hex.slice(0, bestStart).join(':');
  const right = hex.slice(bestStart + bestLen).join(':');
  return `${left}::${right}`;
}

/**
 * A network in comparison form: {family, value, ones, bits} with
 * value a BigInt of the network address. Mapped networks of prefix
 * 96 or more, and mapped or dotted addresses, are IPv4.
 */
export function networkOf(cidr) {
  if (cidr.bits === 32 || (cidr.ones >= 96 && isMapped(cidr.network))) {
    const bytes = cidr.network.slice(-4);
    return {
      family: 4,
      value: bytes.reduce((acc, b) => acc * 256n + BigInt(b), 0n),
      ones: cidr.bits === 32 ? cidr.ones : cidr.ones - 96,
      bits: 32,
    };
  }
  return {
    family: 6,
    value: cidr.network.reduce((acc, b) => acc * 256n + BigInt(b), 0n),
    ones: cidr.ones,
    bits: 128,
  };
}

/** An address in comparison form, as networkOf but a host route. */
export function addressOf(bytes) {
  if (bytes.length === 4 || isMapped(bytes)) {
    return {
      family: 4,
      value: bytes.slice(-4).reduce((acc, b) => acc * 256n + BigInt(b), 0n),
      ones: 32,
      bits: 32,
    };
  }
  return {
    family: 6,
    value: bytes.reduce((acc, b) => acc * 256n + BigInt(b), 0n),
    ones: 128,
    bits: 128,
  };
}

const prefixOf = (value, ones, bits) => (ones === 0
  ? 0n
  : value >> BigInt(bits - ones));

/** Whether network `a` contains network or address `b`. */
export function contains(a, b) {
  return a.family === b.family && a.ones <= b.ones
    && prefixOf(a.value, a.ones, a.bits) === prefixOf(b.value, a.ones, b.bits);
}

/** Whether networks `a` and `b` overlap. */
export function intersects(a, b) {
  if (a.family !== b.family) return false;
  const ones = Math.min(a.ones, b.ones);
  return prefixOf(a.value, ones, a.bits) === prefixOf(b.value, ones, b.bits);
}
