# L077-regex-template

`regex.template_match(template, value, start, end)` matches the
whole value against a template: literal text with regular
expressions embedded between the start and end delimiters. The
template becomes an anchored pattern over the L073 engine,
literal stretches quoted and embedded stretches raw; delimiters
nest, so `{{a}}` with `{`/`}` embeds the expression `{a}`. Each
delimiter must be exactly one byte long. An end delimiter with
no start before it, or a start never closed, is an
`unbalanced braces` builtin error quoting the template, and a
bad embedded expression is a builtin error in Go's parse-error
words.
