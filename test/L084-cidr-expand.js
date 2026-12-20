import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('expand lists network, hosts and broadcast', () => {
  assert.deepEqual(
    value('x := net.cidr_expand("192.168.1.1/30")'),
    ['192.168.1.0', '192.168.1.1', '192.168.1.2', '192.168.1.3'],
  );
  assert.deepEqual(value('x := net.cidr_expand("192.168.1.1/32")'), ['192.168.1.1']);
  assert.deepEqual(
    value('x := net.cidr_expand("2001:db8::/126")'),
    ['2001:db8::', '2001:db8::1', '2001:db8::2', '2001:db8::3'],
  );
  assert.deepEqual(
    value('x := net.cidr_expand("::ffff:10.0.0.0/127")'),
    ['10.0.0.0', '10.0.0.1'],
  );
});

test('a refused operand is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := net.cidr_expand("192.168.1.1/33")', strict: true }),
    (err) => err.message === 'net.cidr_expand: invalid CIDR address: 192.168.1.1/33',
  );
});
