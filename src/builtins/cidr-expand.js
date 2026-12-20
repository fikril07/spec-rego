// L084-cidr-expand: `net.cidr_expand`, the set of every address in
// a CIDR, network and broadcast included, in Go's IP.String form
// (an IPv4-mapped network expands to dotted quads). A refused
// operand is `invalid CIDR address: <text>`.

import { builtinError, operandOf } from '../core/operands.js';
import { defineBuiltin } from '../core/registry.js';
import { setOf } from '../core/value.js';
import { formatIP, parseCIDR } from './cidr/ip.js';

defineBuiltin('net.cidr_expand', {
  fn: ([a]) => {
    operandOf('net.cidr_expand', 1, a, 'string');
    const cidr = parseCIDR(a);
    if (cidr === null) {
      throw builtinError('net.cidr_expand', `invalid CIDR address: ${a}`);
    }
    const count = 2n ** BigInt(cidr.bits - cidr.ones);
    const base = cidr.network.reduce((acc, b) => acc * 256n + BigInt(b), 0n);
    const out = [];
    for (let i = 0n; i < count; i += 1n) {
      let value = base + i;
      const bytes = new Array(cidr.network.length);
      for (let j = bytes.length - 1; j >= 0; j -= 1) {
        bytes[j] = Number(value & 255n);
        value >>= 8n;
      }
      out.push(formatIP(bytes));
    }
    return setOf(out);
  },
});
