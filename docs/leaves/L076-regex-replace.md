# L076-regex-replace

`regex.replace(value, pattern, replacement)` is Go's
`ReplaceAllString` over the L073 engine, value first: every
leftmost-first non-overlapping match, empty matches included,
is replaced. The replacement expands `$` references as Go's
`Expand` does: `$1`/`${1}` by group number (`$0` the whole
match), `$name`/`${name}` by group name, `$$` a literal dollar;
a reference's name is the longest run of letters, digits and
underscores after the `$`, so `$1x` expands to nothing while
`${1}x` is group 1 then `x`, and a leading-zero number, an
absent group and a group that did not take part all expand to
nothing. A `$` with no name after it is literal text. A pattern
Go refuses is a builtin error in Go's words.
