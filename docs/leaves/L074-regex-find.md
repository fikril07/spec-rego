# L074-regex-find

`regex.find_n(pattern, value, n)` is Go's `FindAllString` and
`regex.find_all_string_submatch_n(pattern, value, n)` its
submatch form, over the L073 engine: the leftmost-first
non-overlapping matches in order, empty matches included as Go
walks them, a submatch that did not take part read as the empty
string. A positive `n` caps how many matches come back, zero is
none, and any negative `n` is all of them. The count is read
from its number text as OPA reads an int64 (`1.0` is 1; `1e2`
and `1.5` are floating-point), and a pattern Go refuses is a
builtin error in Go's words, even when the count is zero.
