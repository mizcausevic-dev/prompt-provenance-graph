# Security Policy

`prompt-provenance-graph` is a pure-transform library and CLI: it reads JSON provenance documents from a directory and emits a structured graph + findings report. No network listener, no remote fetch, no execution of user-supplied code.

The input documents may contain author identifiers, reviewer identifiers, and prompt-content URIs — sensitive in some environments. The report includes prompt keys and short messages; it does not include prompt content or hashes of secret material.

## Supported versions

Only the latest tagged release is supported.

## Reporting a vulnerability

Please use GitHub Security Advisories for private disclosure:

- [Open a security advisory](https://github.com/mizcausevic-dev/prompt-provenance-graph/security/advisories/new)

Do not file public issues for security reports.
