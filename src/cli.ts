#!/usr/bin/env node
import { readFileSync, readdirSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { buildGraph } from "./graph.js";
import { toDot, toMarkdown, toSummary } from "./format.js";
import type { GraphOptions, ProvenanceDocument } from "./types.js";

type Format = "json" | "markdown" | "summary" | "dot";

interface Args {
  dir?: string;
  format: Format;
  now?: string;
  draftGraceDays?: number;
  orphanAfterDays?: number;
  failOnHigh: boolean;
  out?: string;
  help: boolean;
}

const FORMATS: Format[] = ["json", "markdown", "summary", "dot"];

function parseArgs(argv: string[]): Args {
  const args: Args = { format: "json", failOnHigh: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") args.help = true;
    else if (a === "--format") {
      const v = argv[++i] as Format;
      if (!FORMATS.includes(v)) throw new Error(`--format must be one of: ${FORMATS.join(", ")}`);
      args.format = v;
    } else if (a === "--now") args.now = argv[++i];
    else if (a === "--draft-grace-days") args.draftGraceDays = Number(argv[++i]);
    else if (a === "--orphan-after-days") args.orphanAfterDays = Number(argv[++i]);
    else if (a === "--fail-on-high") args.failOnHigh = true;
    else if (a === "--out") args.out = argv[++i];
    else if (!a.startsWith("-")) args.dir = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

const HELP = `prompt-provenance-graph — lineage graph over a directory of prompt-provenance docs

Usage:
  prompt-provenance-graph <docs-dir>
      [--format json|markdown|summary|dot]
      [--now <iso>]
      [--draft-grace-days 30]
      [--orphan-after-days 90]
      [--fail-on-high] [--out FILE]

Reads every *.json file in <docs-dir> (each one a prompt-provenance v0.1 doc),
builds the parent → child lineage graph, and surfaces:

  - cycle-detected (high)
  - duplicate-prompt-version (high)
  - deprecated-without-replacement (medium)
  - approved-with-no-evaluations (medium)
  - missing-parent (medium)
  - draft-past-grace-period (low)
  - orphaned-prompt (low)
  - parent-still-draft (low)

Exit codes:
  0 — no high findings (or --fail-on-high not set)
  1 — high finding AND --fail-on-high set
  2 — usage / I/O error`;

function loadDocs(dir: string): ProvenanceDocument[] {
  const out: ProvenanceDocument[] = [];
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith(".json")) continue;
    const full = join(dir, entry);
    if (!statSync(full).isFile()) continue;
    out.push(JSON.parse(readFileSync(full, "utf8")) as ProvenanceDocument);
  }
  return out;
}

export function run(argv: string[]): number {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 2;
  }
  if (args.help || !args.dir) {
    process.stdout.write(`${HELP}\n`);
    return args.help ? 0 : 2;
  }

  let docs: ProvenanceDocument[];
  try {
    docs = loadDocs(args.dir);
  } catch (e) {
    process.stderr.write(`error reading ${args.dir}: ${(e as Error).message}\n`);
    return 2;
  }

  const opts: GraphOptions = {};
  if (args.now) opts.now = args.now;
  if (args.draftGraceDays !== undefined) opts.draftGraceDays = args.draftGraceDays;
  if (args.orphanAfterDays !== undefined) opts.orphanAfterDays = args.orphanAfterDays;

  const report = buildGraph(docs, opts);

  let out: string;
  if (args.format === "json") out = JSON.stringify(report, null, 2);
  else if (args.format === "markdown") out = toMarkdown(report);
  else if (args.format === "dot") out = toDot(report);
  else out = toSummary(report);

  if (args.out) writeFileSync(args.out, `${out}\n`, "utf8");
  else process.stdout.write(`${out}\n`);

  if (args.failOnHigh && !report.ok) return 1;
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  try {
    process.exit(run(process.argv.slice(2)));
  } catch (e) {
    process.stderr.write(`fatal: ${(e as Error).message}\n`);
    process.exit(2);
  }
}
