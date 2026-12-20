# L059-search

`contains(haystack, needle)` answers whether `needle` occurs in
`haystack`; the empty needle occurs everywhere, the empty haystack
included.

`indexof(haystack, needle)` answers the code point index of the first
occurrence, or -1 when there is none. `indexof_n(haystack, needle)`
answers the array of every starting index, overlapping matches
included (`"aa"` starts at 0 and at 1 in `"aaa"`). Both refuse the
empty needle as a builtin error (`indexof: empty search character`,
likewise `indexof_n`).

`strings.count(haystack, needle)` answers the number of
non-overlapping occurrences. The empty needle counts once at every
boundary: one more than the haystack's code points.

Indices count code points, not bytes or UTF-16 units. Both operands
of each builtin must be strings, checked in order.
