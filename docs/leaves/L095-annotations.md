# L095-annotations

A METADATA block is a column-1 comment opening with `METADATA` and the
column-1 comment lines under it, read as YAML (block and flow collections,
quoted and block scalars, anchors, merge keys, tags and
directives; yaml.v3 scalar
resolution, so `yes` is a string and a leading zero is octal). The block
attaches to the next package, import or rule of its module. Its scope is
the YAML `scope` or the target's own — package, rule, or document for an
entrypoint rule — and a block on an import, on nothing, or with a scope
its target cannot take is a parse error, as are malformed YAML and fields
of the wrong shape (authors, organizations, related resources, schemas,
custom). A package, subpackages or document annotation declared twice
for one path is a type error naming the first declaration.

The stage then rewrites `rego.metadata.rule()` / `rego.metadata.chain()`
calls inside a rule to the annotation value they answer there, as OPA's
compiler does; a call in the query or standing alone under `not` answers
undefined. It exports `parseAnnotations(program)` and registers the
`annotations` compile stage.
