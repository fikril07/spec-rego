# L089-jwt-hs

`io.jwt.verify_hs256(token, secret)`,
`io.jwt.verify_hs384(token, secret)` and
`io.jwt.verify_hs512(token, secret)` answer whether the token's
signature section is the HMAC of its first two sections as written,
under the secret's UTF-8 bytes, for the named hash. The header's
claimed algorithm is not consulted. A token without three sections,
or a signature section that is not base64url, is a builtin error in
OPA's words. Both operands must be strings.
