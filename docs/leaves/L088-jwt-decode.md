# L088-jwt-decode

`io.jwt.decode(token)` answers `[header, payload, signature]` for a
three-section JWT: the header and payload objects their base64url
sections decode to, and the signature section's bytes as lowercase
hex. A header naming an `enc` is a JWE and refused; a header whose
`cty` is `"JWT"` wraps a nested token in its payload, which is
decoded instead. Every refusal is a builtin error in OPA's words.
The operand must be a string.
