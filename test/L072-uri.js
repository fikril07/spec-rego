import assert from 'node:assert/strict';
import test from 'node:test';

import { rego } from '../src/index.js';

const value = (query, options = {}) => JSON.parse(rego({ query, ...options }))[0].bindings.x;

test('parse reports only the fields present', () => {
  assert.deepEqual(
    value('x := uri.parse("https://example.com:8080/api?q=1#top")'),
    {
      scheme: 'https', hostname: 'example.com', port: '8080',
      path: '/api', raw_path: '/api', raw_query: 'q=1', fragment: 'top',
    },
  );
  assert.deepEqual(value('x := uri.parse("")'), {});
  assert.deepEqual(value('x := uri.parse("mailto:user@example.com")'), { scheme: 'mailto' });
  assert.deepEqual(
    value('x := uri.parse("http://[::1]:8080/path")'),
    {
      scheme: 'http', hostname: '::1', port: '8080',
      path: '/path', raw_path: '/path',
    },
  );
});

test('raw_path keeps an escape Go would not write itself', () => {
  assert.deepEqual(
    value('x := uri.parse("https://example.com/path%2Fwith%2Fslashes")'),
    {
      scheme: 'https', hostname: 'example.com',
      path: '/path/with/slashes', raw_path: '/path%2Fwith%2Fslashes',
    },
  );
  assert.equal(value('x := uri.parse("https://example.com/a%21b").raw_path'), '/a!b');
});

test('is_valid is false for empty, non-string and unparsable', () => {
  assert.equal(value('x := uri.is_valid("https://example.com/path?q=1")'), true);
  assert.equal(value('x := uri.is_valid("")'), false);
  assert.equal(value('x := uri.is_valid("http://[invalid")'), false);
  assert.equal(value('x := uri.is_valid(input.a)', { input: '{"a":1}' }), false);
});

test('a refused URL is a builtin error in Go words', () => {
  assert.throws(
    () => rego({ query: 'x := uri.parse("http://a<b@example.com/")', strict: true }),
    (err) => err.message
      === 'uri.parse: parse "http://a<b@example.com/": net/url: invalid userinfo',
  );
});
