import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('cidr_is_valid follows Go ParseCIDR', () => {
  assert.equal(value('x := net.cidr_is_valid("192.168.1.0/24")'), true);
  assert.equal(value('x := net.cidr_is_valid("192.168.1.2")'), false);
  assert.equal(value('x := net.cidr_is_valid("2002::1234:abcd:ffff:c0a8:101/64")'), true);
  assert.equal(value('x := net.cidr_is_valid("010.0.0.0/8")'), false);
  assert.equal(value('x := net.cidr_is_valid("fe80::1%eth0/64")'), false);
  assert.equal(value('x := net.cidr_is_valid(input.a)', { input: '{"a":1}' }), false);
});

test('cidr_contains takes a CIDR or a bare address second', () => {
  assert.equal(value('x := net.cidr_contains("10.0.0.0/8", "10.1.0.0/24")'), true);
  assert.equal(value('x := net.cidr_contains("10.0.0.0/8", "10.1.2.3")'), true);
  assert.equal(value('x := net.cidr_contains("10.0.0.0/8", "192.168.1.1")'), false);
  assert.equal(value('x := net.cidr_contains("::/0", "1.2.3.0/24")'), false);
  assert.equal(value('x := net.cidr_contains("::ffff:10.0.0.0/104", "10.1.2.3")'), true);
  assert.equal(value('x := net.cidr_contains("::/0", "::ffff:10.1.2.3")'), false);
});

test('cidr_intersects needs two CIDRs', () => {
  assert.equal(value('x := net.cidr_intersects("192.168.1.0/25", "192.168.1.64/25")'), true);
  assert.equal(value('x := net.cidr_intersects("192.168.1.0/24", "192.168.2.0/24")'), false);
  assert.throws(
    () => rego({ query: 'x := net.cidr_intersects("10.1.2.0/24", "10.1.2.3")', strict: true }),
    (err) => err.message === 'net.cidr_intersects: invalid CIDR address: 10.1.2.3',
  );
});

test('a bare first operand is refused in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := net.cidr_contains("10.1.2.3", "10.1.2.3")', strict: true }),
    (err) => err.message === 'net.cidr_contains: invalid CIDR address: 10.1.2.3',
  );
  assert.throws(
    () => rego({ query: 'x := net.cidr_contains("10.0.0.0/8", "bad")', strict: true }),
    (err) => err.message
      === 'net.cidr_contains: not a valid textual representation of an IP address or CIDR: bad',
  );
});
