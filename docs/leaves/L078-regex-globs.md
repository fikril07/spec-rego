# L078-regex-globs

`regex.globs_match(a, b)` answers whether two patterns over
OPA's glob subset intersect, as OPA's own glob matcher decides
it. The subset is not Go's regexp: a pattern is a row of
character sets -- a literal character, `.` for any character, a
`[...]` class of characters and ranges with no negation
(`[^a]` is the set {^, a}), or a `\` quoting the next character
literally -- each set optionally flagged `*` or `+`. Everything
else is a literal. A malformed pattern is a builtin error in
OPA's words, `input:<pattern>, pos:<n>, ...: the input provided
is invalid`. The match walk is OPA's, quirks included: it is
not symmetric, and a flagged set is not quite a regex
repetition, so `a*b*c*` does not intersect `ac` while `ab*c*`
does, and `a*` does not intersect the empty pattern.
