# L072-uri

`uri.parse` and `uri.is_valid` follow Go's `net/url.Parse`. The
object carries only the fields that are present: `scheme`
(lowercased), `hostname`, `port`, `path`, `raw_path`,
`raw_query` and `fragment`. Userinfo and an opaque part are
parsed (and can fail) but not reported. `raw_path` is the path
as written when Go's own escaping of the decoded path would
differ, and the decoded path otherwise. `uri.is_valid` is false
for the empty string and for a non-string, and otherwise answers
whether Go parses the string.
