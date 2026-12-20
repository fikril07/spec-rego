# L071-urlquery

Go's `net/url` query escaping. `urlquery.encode` keeps the
unreserved letters, digits and `-_.~`, writes a space as `+`, and
escapes every other UTF-8 byte as `%XX`; `urlquery.decode`
reverses it, answering U+FFFD for bytes that are not valid UTF-8
and failing in Go's words (`invalid URL escape "%zz"`) on a `%`
without two hex digits after it.

`urlquery.encode_object` encodes an object of strings, string
arrays and string sets with its keys sorted, a repeated value
repeating the key. `urlquery.decode_object` decodes a query
string to an object of value arrays; a bare key holds one empty
string, and a semicolon anywhere is Go's
`invalid semicolon separator in query` error.
