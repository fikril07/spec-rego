# L094-duration

`time.parse_duration_ns` is Go's `time.ParseDuration` extended with
OPA's `d` (24h), `w` (7d) and `y` (365d) units: a signed sequence of
decimal numbers, fractions allowed, each followed by a unit (`ns`,
`us`/`µs`/`μs`, `ms`, `s`, `m`, `h`, `d`, `w`, `y`); the plain
string `"0"` is zero. The result is exact nanoseconds as an int64.
Overflow, a missing or unknown unit, or any other malformed input is
a builtin error in Go's words.
