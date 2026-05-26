# Changelog

## v0.1.0 — 2026-05-27

- Initial release: build a lineage graph over a directory of prompt-provenance v0.1 documents.
- 8 finding codes covering cycles, duplicate keys, deprecated-without-replacement, approved-with-no-evaluations, missing parents, stale drafts, orphaned approved prompts, parent-still-draft.
- Library API: `buildGraph(docs, opts)` → `GraphReport` with nodes, roots, leaves, approval counts. Formatters: `toMarkdown(report)`, `toDot(report)` (Graphviz with approval-state coloring), `toSummary(report)`.
- CLI: `prompt-provenance-graph <docs-dir>` with `--format json|markdown|summary|dot`, `--now <iso>`, `--draft-grace-days N`, `--orphan-after-days N`, `--fail-on-high`, `--out FILE`.
- Composes with `prompt-provenance-spec` (schema), `prompt-provenance-stamp` (generator), and `kg-validate-action` (per-doc validator).
- Node 20/22 CI (lint, typecheck, coverage, build, demo, `npm audit`), AGPL-3.0-or-later, Dependabot.
