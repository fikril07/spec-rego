// L080-units, the reading half: the string has its double quotes
// removed and may not contain a space; an amount (sign, digits,
// point, optional exponent) is followed by a unit. `units.parse`
// units are milli `m`, the decimal k/K, M, G, T, P, E and the
// binary Ki, Mi, Gi, Ti, Pi, Ei (the unit is read with its first
// byte kept and the rest lowered, so `KI` and `kI` both work and
// `m` stays milli against `M` mega). `units.parse_bytes` lowers
// the whole string and takes k/kb, ki/kib and so on, with `m`
// mega. An amount whose decimal exponent is outside
// -30103..30102 is `exponent too large` (a zero amount never
// is). Errors name themselves twice, as OPA wraps them:
// `units.parse: units.parse: no amount provided`.

import { builtinError } from '../../core/operands.js';

const DECIMAL = {
  k: 3, K: 3, M: 6, g: 9, G: 9, t: 12, T: 12, p: 15, P: 15, e: 18, E: 18,
};
const BINARY = {
  ki: 1, Ki: 1, mi: 2, Mi: 2, gi: 3, Gi: 3, ti: 4, Ti: 4, pi: 5, Pi: 5,
  ei: 6, Ei: 6,
};
const BYTES_DECIMAL = {
  k: 3, kb: 3, m: 6, mb: 6, g: 9, gb: 9, t: 12, tb: 12, p: 15, pb: 15, e: 18, eb: 18,
};
const BYTES_BINARY = {
  ki: 1, kib: 1, mi: 2, mib: 2, gi: 3, gib: 3, ti: 4, tib: 4, pi: 5, pib: 5, ei: 6, eib: 6,
};

function utf8Bytes(s) {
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

// The unit as OPA reads it for units.parse: first byte kept, the
// remaining bytes lowered, invalid bytes becoming U+FFFD.
function normalizeUnit(unit) {
  if (unit === '') return '';
  const bytes = utf8Bytes(unit);
  const head = bytes[0] < 128 ? String.fromCharCode(bytes[0]) : '\ufffd';
  let rest = '';
  let i = 1;
  while (i < bytes.length) {
    const b = bytes[i];
    if (b < 128) {
      rest += String.fromCharCode(b);
      i += 1;
    } else if (b >= 194 && b <= 223 && i + 1 < bytes.length
      && bytes[i + 1] >= 128 && bytes[i + 1] <= 191) {
      rest += String.fromCodePoint((b & 31) * 64 + (bytes[i + 1] & 63));
      i += 2;
    } else if (b >= 224 && b <= 239 && i + 2 < bytes.length
      && bytes[i + 1] >= 128 && bytes[i + 1] <= 191
      && bytes[i + 2] >= 128 && bytes[i + 2] <= 191) {
      rest += String.fromCodePoint(
        (b & 15) * 4096 + (bytes[i + 1] & 63) * 64 + (bytes[i + 2] & 63),
      );
      i += 3;
    } else {
      rest += '\ufffd';
      i += 1;
    }
  }
  return head + rest.toLowerCase();
}

function splitAmount(s) {
  let i = 0;
  while (i < s.length && /[0-9.+-]/.test(s[i])) i += 1;
  const mantissa = s.slice(0, i);
  let suffix = s.slice(i);
  let exponent = null;
  if (/^[eE][0-9+-]/.test(suffix)) {
    const m = /^[eE]([+-]?[0-9]+)(.*)$/.exec(suffix);
    if (m === null) return { mantissa, exponent: 'bad', unit: '' };
    exponent = m[1];
    suffix = m[2];
    if (/^[0-9.+-]/.test(suffix) || /^[eE][0-9+-]/.test(suffix)) {
      return { mantissa, exponent: 'bad', unit: '' };
    }
  }
  return { mantissa, exponent, unit: suffix };
}

// The unit's factor: a power of ten, a power of 1024, milli, or
// null when the unit is not recognized.
function factorOf(bytes, unitName) {
  if (unitName === '') return { decimal: 0 };
  if (!bytes && unitName === 'm') return { milli: true };
  const decimal = bytes ? BYTES_DECIMAL[unitName] : DECIMAL[unitName];
  if (decimal !== undefined) return { decimal };
  const binary = bytes ? BYTES_BINARY[unitName] : BINARY[unitName];
  return binary === undefined ? null : { binary };
}

// Whether the amount's decimal exponent is outside the range OPA
// accepts; a zero amount and a malformed exponent never are.
function exponentTooLarge(significant, fracLen, exp, exponent) {
  if (significant === '' || exponent === 'bad') return false;
  const floorLog = BigInt(significant.length - 1 - fracLen) + exp;
  return floorLog > 30102n || floorLog < -30103n;
}

export function parseAmount(name, raw, bytes) {
  const fail = (message) => {
    throw builtinError(name, `${name}: ${message}`);
  };
  const noAmount = bytes ? 'no byte amount provided' : 'no amount provided';
  const badAmount = bytes
    ? 'could not parse byte amount to a number'
    : 'could not parse amount to a number';
  let s = raw.replaceAll('"', '');
  if (s.includes(' ')) fail('spaces not allowed in resource strings');
  if (bytes) s = s.toLowerCase();
  const { mantissa, exponent, unit } = splitAmount(s);
  if (mantissa === '' && exponent === null) fail(noAmount);
  const unitName = bytes ? unit : normalizeUnit(unit);
  const factor = factorOf(bytes, unitName);
  const digitsOnly = mantissa.replace(/^[+-]/, '').replace('.', '');
  const significant = digitsOnly.replace(/^0+/, '');
  const fracLen = mantissa.includes('.')
    ? mantissa.length - mantissa.indexOf('.') - 1 : 0;
  let exp = 0n;
  if (exponent !== null && exponent !== 'bad') exp = BigInt(exponent);
  if (exponentTooLarge(significant, fracLen, exp, exponent)) {
    fail('exponent too large');
  }
  if (factor === null) {
    fail(bytes
      ? `byte unit ${unitName} not recognized`
      : `unit ${unitName} not recognized`);
  }
  if (exponent === 'bad'
    || !/^[+-]?([0-9]+\.?[0-9]*|\.[0-9]+)$/.test(mantissa)) fail(badAmount);
  return {
    sign: mantissa.startsWith('-') ? -1 : 1,
    significant,
    exp10: exp - BigInt(fracLen),
    factor,
  };
}
