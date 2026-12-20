import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('merge joins overlapping and adjacent networks', () => {
  assert.deepEqual(
    value('x := net.cidr_merge(["192.0.128.0/24", "192.0.129.0/24"])'),
    ['192.0.128.0/23'],
  );
  assert.deepEqual(
    value('x := net.cidr_merge(["192.0.129.0/24", "192.0.130.0/24"])'),
    ['192.0.129.0/24', '192.0.130.0/24'],
  );
  assert.deepEqual(value('x := net.cidr_merge([])'), []);
  assert.deepEqual(
    value('x := net.cidr_merge(["::ffff:10.0.0.0/104", "11.0.0.0/8"])'),
    ['10.0.0.0/7'],
  );
});

test('a bare IPv4 address is its classful network', () => {
  assert.deepEqual(value('x := net.cidr_merge(["192.168.1.77"])'), ['192.168.1.77/24']);
  assert.deepEqual(value('x := net.cidr_merge(["10.1.2.3"])'), ['10.1.2.3/8']);
  assert.deepEqual(
    value('x := net.cidr_merge(["192.0.2.112", "192.0.2.116/31", "192.0.2.118/31"])'),
    ['192.0.2.0/24'],
  );
  assert.throws(
    () => rego({ query: 'x := net.cidr_merge(["::1"])', strict: true }),
    (err) => err.message === 'net.cidr_merge: IPv6 invalid: needs prefix length',
  );
});

test('an IPv6 range over the mapped space absorbs IPv4 entries', () => {
  assert.deepEqual(
    value('x := net.cidr_merge(["10.0.0.0/8", "::/0"])'),
    ['::/0'],
  );
  assert.deepEqual(
    value('x := net.cidr_merge(["192.168.1.77", "10.0.0.0/8"])'),
    ['10.0.0.0/8', '192.168.1.77/24'],
  );
});
