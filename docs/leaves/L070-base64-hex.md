# L070-base64-hex

`base64.encode`/`base64.decode` are Go's standard encoding over a
string's UTF-8 bytes, padding required on decode (newlines in the
input are ignored); `base64.is_valid` answers decodability as a
boolean. `base64url.encode`, `base64url.encode_no_pad` and
`base64url.decode` use the URL-safe alphabet, and the decode
accepts padding or its absence. `hex.encode` writes lowercase hex
of the UTF-8 bytes; `hex.decode` accepts either case. A refused
decode is a builtin error in Go's words, naming the first bad
input byte.
