# L087-hmac

`crypto.hmac.md5(message, key)`, `crypto.hmac.sha1(message, key)`,
`crypto.hmac.sha256(message, key)` and
`crypto.hmac.sha512(message, key)` answer the lowercase hex HMAC of
the message's UTF-8 bytes under the key's UTF-8 bytes, computed in
plain JavaScript. `crypto.hmac.equal(mac1, mac2)` answers whether
the two MAC strings are the same. Every operand must be a string.
