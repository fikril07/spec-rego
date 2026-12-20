// L082-cidr: `net.cidr_is_valid`, `net.cidr_contains` and
// `net.cidr_intersects`, on Go's net.ParseCIDR and net.ParseIP (see
// cidr/ip.js). The first operand of contains/intersects must be a
// CIDR; the second of contains may be a CIDR or a bare address.
// A refused first operand is `invalid CIDR address: <text>`, a
// refused second operand of contains is `not a valid textual
// representation of an IP address or CIDR: <text>`, and a refused
// second operand of intersects is again `invalid CIDR address`.
// `net.cidr_is_valid` answers false for a non-string instead of
// failing. An IPv4-mapped network or address compares as IPv4
// (prefix 96 or more), so ::/0 holds no IPv4 network and a mapped
// /95 holds no IPv4 address.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import {
  addressOf, contains, intersects, networkOf, parseCIDR, parseIP,
} from './cidr/ip.js';

function cidrOperand(name, a, b) {
  operandOf(name, 1, a, 'string');
  operandOf(name, 1, b, 'string');
  const cidr = parseCIDR(a);
  if (cidr === null) throw builtinError(name, `invalid CIDR address: ${a}`);
  return cidr;
}

defineBuiltin('net.cidr_is_valid', {
  fn: ([a]) => typeof a === 'string' && parseCIDR(a) !== null,
});

defineBuiltin('net.cidr_contains', {
  fn: ([a, b]) => {
    const cidr = cidrOperand('net.cidr_contains', a, b);
    const ip = parseIP(b);
    if (ip !== null) return contains(networkOf(cidr), addressOf(ip));
    const other = parseCIDR(b);
    if (other === null) {
      throw builtinError(
        'net.cidr_contains',
        `not a valid textual representation of an IP address or CIDR: ${b}`,
      );
    }
    return contains(networkOf(cidr), networkOf(other));
  },
});

defineBuiltin('net.cidr_intersects', {
  fn: ([a, b]) => {
    const cidr = cidrOperand('net.cidr_intersects', a, b);
    const other = parseCIDR(b);
    if (other === null) {
      throw builtinError('net.cidr_intersects', `invalid CIDR address: ${b}`);
    }
    return intersects(networkOf(cidr), networkOf(other));
  },
});
