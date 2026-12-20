# L079-glob

`glob.match(pattern, delimiters, string)` matches with gobwas/glob
semantics: `*` is any run without a delimiter, `**` any run at
all, `?` one non-delimiter character, `[...]` a character class
with ranges and leading `!` negation, `{a,b}` an alternation, and
a backslash quotes the next character. Delimiters are an array of
single characters or null for none; an empty array means the
default delimiter `.`. A malformed pattern is a builtin error
carrying gobwas's syntax message.

`glob.quote_meta(string)` backslash-escapes the metacharacters
`* ? [ ] { } \` so the result matches its input literally.
