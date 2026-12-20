# L081-semver

`semver.is_valid` and `semver.compare` are strict SemVer 2.0.0
with an optional leading `v`: three dot-separated numbers
without leading zeros and within a signed 64-bit integer, an
optional hyphen pre-release of dot-separated identifiers
(numeric ones without leading zeros), and optional plus build
metadata. Comparison is numeric on the core, a pre-release
sorts before its release, numeric identifiers sort before
alphanumeric ones, and build metadata does not take part.
`semver.is_valid` answers false for a non-string.
