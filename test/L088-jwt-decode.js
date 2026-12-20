import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;
const SIMPLE = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
  + '.eyJzdWIiOiIwIiwiaXNzIjoib3BhIn0'
  + '.XmVoLoHI3pxMtMO_WRONMSJzGUDP9pDjy8Jp0_tdRXY';

test('io.jwt.decode answers header, payload and the signature hex', () => {
  assert.deepEqual(value(`x := io.jwt.decode("${SIMPLE}")`), [
    { alg: 'HS256', typ: 'JWT' },
    { iss: 'opa', sub: '0' },
    '5e65682e81c8de9c4cb4c3bf59138d3122731940cff690e3cbc269d3fb5d4576',
  ]);
  assert.deepEqual(value('x := io.jwt.decode("e30.e30.")'), [{}, {}, '']);
});

test('a nested token decodes to the inner token', () => {
  const nested = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCIsImN0eSI6IkpXVCJ9'
    + '.ImV5SmhiR2NpT2lKSVV6STFOaUlzSW5SNWNDSTZJa3BYVkNKOS5leUp6ZFdJaU9pSXdJaXdpYVhOeklqb2liM0JoSW4wLlhtVm9Mb0hJM3B4TXRNT19XUk9OTVNKekdVRFA5cERqeThKcDBfdGRSWFki'
    + '.8W0qx4mLxslmZl7wEMUWBxH7tST3XsEuWXxesXqFnRI';
  assert.deepEqual(value(`x := io.jwt.decode("${nested}")`), value(`x := io.jwt.decode("${SIMPLE}")`));
});

test('refusals are builtin errors in OPA words', () => {
  const cases = [
    ['x := io.jwt.decode("abc")', 'io.jwt.decode: encoded JWT had no period separators'],
    ['x := io.jwt.decode("a.b")', 'io.jwt.decode: encoded JWT must have 3 sections, found 2'],
    ['x := io.jwt.decode("a.b.c")', 'io.jwt.decode: JWT header had invalid encoding: illegal base64url string: a'],
    ['x := io.jwt.decode("..")', 'io.jwt.decode: bad JWT header: invalid JSON: EOF'],
    [
      'x := io.jwt.decode("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCIsImVuYyI6ImJsYWgifQ.e30.AQI")',
      'io.jwt.decode: JWT is a JWE object, which is not supported',
    ],
  ];
  for (const [query, message] of cases) {
    assert.throws(
      () => rego({ query, strict: true }),
      (err) => err.message === message,
    );
  }
});

test('a non-string operand is an operand error', () => {
  assert.throws(
    () => rego({ query: 'x := io.jwt.decode(input.a)', input: '{"a":1}', strict: true }),
    (err) => err.message === 'io.jwt.decode: operand 1 must be string but got number',
  );
});
