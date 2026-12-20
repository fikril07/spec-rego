# L096-metadata

`rego.metadata.rule()` answers the annotation of the rule it stands in
(its first rule-scope annotation, `{}` when it has none or stands in an
else branch), and `rego.metadata.chain()` answers the chain of
annotations over that rule: its rule annotations, its document
annotation, its package annotation, and the subpackages annotations of
its package and every ancestor, each as `{annotations, path}` — a rule
with no rule annotation contributes a bare `{path}` entry. The
annotations stage (L095) rewrites the calls to those values, as OPA's
compiler does; a call in the query or standing alone under `not` is
undefined.
