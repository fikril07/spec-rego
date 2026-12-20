# L090-time-rfc3339

`time.parse_rfc3339_ns` reads an RFC 3339 timestamp with Go's layout
`2006-01-02T15:04:05Z07:00` in UTC: an optional fractional second
(point or comma, any width, truncated to nanoseconds) and a zone that
is `Z` or a signed `hh:mm` offset. A refused text is a builtin error
in Go's ParseError words, and a time outside the int64 nanosecond
range is `time outside of valid range`. The leaf exports
`civilOf(ns)`, the UTC civil time of a nanosecond count, for the
later time leaves.
