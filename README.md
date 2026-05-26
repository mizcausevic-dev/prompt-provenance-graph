# prompt-provenance-graph

Build a **lineage graph** over a directory of [prompt-provenance](https://github.com/mizcausevic-dev/prompt-provenance-spec) documents — the output of [`prompt-provenance-stamp`](https://github.com/mizcausevic-dev/prompt-provenance-stamp) — and surface the things that hurt a prompt-governance audit.

> Status: v0.1.0 — Node 20/22 supported, library + CLI + Graphviz DOT export.

## What it flags

| Code | Severity | Rule |
|---|---|---|
| `cycle-detected` | 🔴 | A parent chain loops back on itself. |
| `duplicate-prompt-version` | 🔴 | Two provenance docs share the same `${id}@${version}` key. |
| `deprecated-without-replacement` | 🟠 | Deprecated prompt has no `deprecation.replaced_by`. |
| `approved-with-no-evaluations` | 🟠 | Prompt is `approved` but `evaluations[]` is empty. |
| `missing-parent` | 🟠 | `lineage.parent` references an unknown prompt key. |
| `draft-past-grace-period` | 🟡 | `draft` prompt sat in draft for longer than the grace window. |
| `orphaned-prompt` | 🟡 | Approved prompt has no descendant past N days from creation. |
| `parent-still-draft` | 🟡 | Child derives from a parent still in `draft` state. |

## CLI

```
npx prompt-provenance-graph <docs-dir>
    [--format json|markdown|summary|dot]
    [--now <iso>]
    [--draft-grace-days 30]
    [--orphan-after-days 90]
    [--fail-on-high]
    [--out FILE]
```

Reads every `*.json` file in `<docs-dir>` as a prompt-provenance v0.1 document and emits the report.

Exit code:
- `0` — no high findings (or `--fail-on-high` not set)
- `1` — high finding AND `--fail-on-high` set
- `2` — usage / I/O error

## Library

```ts
import { buildGraph, toMarkdown, toDot, toSummary } from "prompt-provenance-graph";

const report = buildGraph(docs, { draftGraceDays: 30, orphanAfterDays: 90 });
console.log(report.byApproval);    // { draft, approved, deprecated }
console.log(report.findings);       // [{ code, severity, message, subject }, …]
console.log(toMarkdown(report));    // GitHub-flavored Markdown
console.log(toDot(report));         // pipe to `dot -Tpng` for a render
```

## Visualize

```bash
prompt-provenance-graph ./prompts --format dot > graph.dot
dot -Tpng graph.dot > graph.png
```

Each node is color-coded by approval state:
- 🟢 green = approved
- 🟡 yellow = draft
- ⚪ grey = deprecated

Edge labels show the `derivation` type (`fork` / `tune` / `patch`).

## Composes with

- [**`prompt-provenance-spec`**](https://github.com/mizcausevic-dev/prompt-provenance-spec) — the schema this reads.
- [**`prompt-provenance-stamp`**](https://github.com/mizcausevic-dev/prompt-provenance-stamp) — generates the per-prompt documents.
- [**`kg-validate-action`**](https://github.com/mizcausevic-dev/kg-validate-action) — validate individual docs in CI; this lib audits the *fleet*.

## Develop

```
npm install
npm run lint && npm run typecheck && npm run coverage && npm run build
npm run demo
```

## License

[AGPL-3.0-or-later](LICENSE)
