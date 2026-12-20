// L081-semver: `semver.is_valid` and `semver.compare`, strict
// SemVer 2.0.0 with an optional leading `v`: three dot-separated numbers
// without leading zeros and within a signed 64-bit integer, an
// optional hyphen pre-release of
// dot-separated alphanumeric-or-hyphen identifiers (numeric ones
// without leading zeros), and optional plus build metadata of
// dot-separated identifiers (leading zeros allowed). Comparison
// is numeric on the core, a pre-release sorts before its release,
// numeric identifiers sort before alphanumeric ones and compare
// numerically, alphanumeric ones compare in ASCII order, and a
// shorter pre-release list sorts first when it is a prefix. Build
// metadata does not take part. A refused operand of compare is
// `operand <n>: string "<text>" is not a valid SemVer`; is_valid
// answers false for a non-string instead of failing.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';

const IDENT = /^[0-9A-Za-z-]+$/;
const NUMERIC = /^[0-9]+$/;

function parseSemver(s) {
  if (typeof s !== 'string') return null;
  let rest = s.startsWith('v') ? s.slice(1) : s;
  const plus = rest.indexOf('+');
  if (plus >= 0) {
    const build = rest.slice(plus + 1);
    rest = rest.slice(0, plus);
    if (build === '' || build.split('.').some((id) => !IDENT.test(id))) {
      return null;
    }
  }
  let prerelease = null;
  const hyphen = rest.indexOf('-');
  if (hyphen >= 0) {
    const pre = rest.slice(hyphen + 1);
    rest = rest.slice(0, hyphen);
    prerelease = pre.split('.');
    for (const id of prerelease) {
      if (!IDENT.test(id)) return null;
      if (NUMERIC.test(id) && id.length > 1 && id.startsWith('0')) return null;
    }
  }
  const core = rest.split('.');
  if (core.length !== 3) return null;
  for (const part of core) {
    if (!NUMERIC.test(part)) return null;
    if (part.length > 1 && part.startsWith('0')) return null;
    if (part.length > 19
      || (part.length === 19 && part > '9223372036854775807')) return null;
  }
  return { core, prerelease };
}

const compareNumeric = (a, b) => (a.length !== b.length
  ? Math.sign(a.length - b.length)
  : a === b ? 0 : a < b ? -1 : 1);

function compareSemver(a, b) {
  for (let i = 0; i < 3; i += 1) {
    const c = compareNumeric(a.core[i], b.core[i]);
    if (c !== 0) return c;
  }
  if (a.prerelease === null && b.prerelease === null) return 0;
  if (a.prerelease === null) return 1;
  if (b.prerelease === null) return -1;
  const len = Math.min(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i += 1) {
    const x = a.prerelease[i];
    const y = b.prerelease[i];
    if (x === y) continue;
    const xNum = NUMERIC.test(x);
    const yNum = NUMERIC.test(y);
    if (xNum && yNum) return compareNumeric(x, y);
    if (xNum !== yNum) return xNum ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return Math.sign(a.prerelease.length - b.prerelease.length);
}

// Go's %q quoting of a string, as OPA's refusal writes it: the named
// escapes, a printable rune (letters, marks, numbers, punctuation,
// symbols and the plain space) as itself, and any other rune as
// \x, \u or \U by width.
const PRINTABLE = /^[\p{L}\p{M}\p{N}\p{P}\p{S}]$/u;
const NAMED = {
  '\x07': '\\a', '\b': '\\b', '\f': '\\f', '\n': '\\n',
  '\r': '\\r', '\t': '\\t', '\v': '\\v', '\\': '\\\\', '"': '\\"',
};

function quote(s) {
  let out = '"';
  for (const ch of s) {
    if (NAMED[ch] !== undefined) {
      out += NAMED[ch];
    } else if (ch === ' ' || PRINTABLE.test(ch)) {
      out += ch;
    } else {
      const cp = ch.codePointAt(0);
      out += cp < 0x80
        ? `\\x${cp.toString(16).padStart(2, '0')}`
        : cp < 0x10000
          ? `\\u${cp.toString(16).padStart(4, '0')}`
          : `\\U${cp.toString(16).padStart(8, '0')}`;
    }
  }
  return `${out}"`;
}

defineBuiltin('semver.is_valid', {
  fn: ([a]) => parseSemver(a) !== null,
});

defineBuiltin('semver.compare', {
  fn: ([a, b]) => {
    operandOf('semver.compare', 1, a, 'string');
    const left = parseSemver(a);
    if (left === null) {
      throw builtinError(
        'semver.compare',
        `operand 1: string ${quote(a)} is not a valid SemVer`,
      );
    }
    operandOf('semver.compare', 2, b, 'string');
    const right = parseSemver(b);
    if (right === null) {
      throw builtinError(
        'semver.compare',
        `operand 2: string ${quote(b)} is not a valid SemVer`,
      );
    }
    return num(compareSemver(left, right));
  },
});
