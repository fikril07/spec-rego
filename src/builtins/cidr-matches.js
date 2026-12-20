// L083-cidr-matches: `net.cidr_contains_matches`. Each operand is a
// string, an array, a set or an object whose elements (or values)
// are strings or non-empty arrays whose first element is the
// string; any other operand shape is an empty list of entries, and
// an empty first operand answers the empty set without looking at
// the second. The answer is the set of [key, key] pairs, in entry
// order, whose CIDR contains the second entry's address or CIDR:
// an array key is its index, an object key is its key, and a set
// or string key is the entry itself. Entries are read CIDR-first,
// so a bad match in an early row fails before a bad CIDR in a
// later row.

import { num } from '../core/number.js';
import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { arrayOf, isArray, isObject, isSet, setOf } from '../core/value.js';
import {
  addressOf, contains, networkOf, parseCIDR, parseIP,
} from './cidr/ip.js';

const NAME = 'net.cidr_contains_matches';

function entriesOf(pos, operand) {
  const check = (element) => {
    if (typeof element !== 'string'
      && !(isArray(element) && element.length > 0)) {
      throw builtinError(
        NAME,
        `operand ${pos}: element must be string or non-empty array`,
      );
    }
    return element;
  };
  if (typeof operand === 'string') return [[operand, operand]];
  if (isArray(operand)) return operand.map((el, i) => [num(i), check(el)]);
  if (isSet(operand)) return operand.values().map((el) => [el, check(el)]);
  if (isObject(operand)) {
    return operand.entries().map(([key, el]) => [key, check(el)]);
  }
  return [];
}

// OPA reads both sides' element heads through one helper that always
// names operand 1, so a non-string head on either side is refused as
// operand 1.
const textOf = (element) => operandOf(
  NAME, 1, typeof element === 'string' ? element : element[0], 'string',
);

defineBuiltin(NAME, {
  fn: ([a, b]) => {
    const cidrs = entriesOf(1, a);
    if (cidrs.length === 0) return setOf();
    const matches = entriesOf(2, b);
    const pairs = [];
    for (const [cidrKey, cidrElement] of cidrs) {
      for (const [matchKey, matchElement] of matches) {
        const cidrText = textOf(cidrElement);
        const cidr = parseCIDR(cidrText);
        if (cidr === null) {
          throw builtinError(NAME, `invalid CIDR address: ${cidrText}`);
        }
        const matchText = textOf(matchElement);
        const ip = parseIP(matchText);
        let other = ip === null ? null : addressOf(ip);
        if (other === null) {
          const parsed = parseCIDR(matchText);
          if (parsed === null) {
            throw builtinError(
              NAME,
              'not a valid textual representation of an IP address '
                + `or CIDR: ${matchText}`,
            );
          }
          other = networkOf(parsed);
        }
        if (contains(networkOf(cidr), other)) {
          pairs.push(arrayOf([cidrKey, matchKey]));
        }
      }
    }
    return setOf(pairs);
  },
});
