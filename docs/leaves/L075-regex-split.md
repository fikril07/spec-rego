# L075-regex-split

`regex.split(pattern, value)` is Go's `Regexp.Split` with no
limit over the L073 engine: the pieces of the value between the
leftmost-first non-overlapping matches, capture groups taking
no part. Go's empty-match walk is kept whole: splitting `ab` on
the empty pattern is `["a", "b"]`, on `^` or `$` is `["ab"]`,
splitting the empty string on the empty pattern is `[]`, and on
any non-empty pattern is `[""]`. A pattern Go refuses is a
builtin error in Go's words.
