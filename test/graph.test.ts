import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { buildGraph } from "../src/graph.js";
import { toDot, toMarkdown, toSummary } from "../src/format.js";
import type { ProvenanceDocument } from "../src/types.js";

const here = fileURLToPath(new URL(".", import.meta.url));
function loadDir(name: string): ProvenanceDocument[] {
  const dir = `${here}/../fixtures/${name}`;
  return readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(`${dir}/${f}`, "utf8")) as ProvenanceDocument);
}

const NOW = "2026-05-27T08:00:00Z";

describe("buildGraph", () => {
  it("counts prompts and unique ids", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW });
    expect(g.prompts).toBe(4);
    expect(g.promptIds).toBe(2); // procurement-assistant + legal-helper
  });

  it("groups by approval state", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW });
    expect(g.byApproval.approved).toBe(2);
    expect(g.byApproval.draft).toBe(1);
    expect(g.byApproval.deprecated).toBe(1);
  });

  it("wires parent → child edges and exposes roots + leaves", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW });
    expect(g.edges).toBe(2); // 1.0 → 1.1 and 1.1 → 2.0
    expect(g.roots.sort()).toEqual(["legal-helper@1.0.0", "procurement-assistant@1.0.0"]);
    expect(g.leaves.sort()).toEqual([
      "legal-helper@1.0.0",
      "procurement-assistant@2.0.0"
    ]);
  });

  it("flags duplicate-prompt-version as high", () => {
    const doc = JSON.parse(JSON.stringify(loadDir("prompts")[0])) as ProvenanceDocument;
    const g = buildGraph([doc, doc], { now: NOW });
    expect(g.findings.some((f) => f.code === "duplicate-prompt-version" && f.severity === "high")).toBe(true);
  });

  it("flags missing-parent as medium", () => {
    const child: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "child",
        name: "Child",
        version: "1.0.0",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/child.md",
        content_type: "text/markdown"
      },
      lineage: { parent: "ghost@9.9.9", derivation: "patch", change_summary: "x" },
      authorship: { created_by: "miz", created_at: NOW },
      approval: { state: "draft" }
    };
    const g = buildGraph([child], { now: NOW });
    expect(g.findings.find((f) => f.code === "missing-parent")?.severity).toBe("medium");
  });

  it("flags deprecated-without-replacement as medium", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW });
    expect(g.findings.some((f) => f.code === "deprecated-without-replacement")).toBe(true);
  });

  it("flags approved-with-no-evaluations as medium", () => {
    const doc: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "x",
        name: "X",
        version: "1.0.0",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/x.md",
        content_type: "text/markdown"
      },
      lineage: {},
      authorship: { created_by: "miz", created_at: "2026-04-01T00:00:00Z" },
      approval: { state: "approved" }
    };
    const g = buildGraph([doc], { now: NOW });
    expect(g.findings.some((f) => f.code === "approved-with-no-evaluations")).toBe(true);
  });

  it("flags draft-past-grace-period when draft is older than grace window", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW, draftGraceDays: 30 });
    expect(g.findings.some((f) => f.code === "draft-past-grace-period")).toBe(true);
  });

  it("flags orphaned-prompt when approved but no descendant past N days", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW, orphanAfterDays: 30 });
    // procurement-assistant@1.1.0 has a child, NOT orphaned.
    // procurement-assistant@2.0.0 is draft, won't be flagged orphan (only approved).
    // procurement-assistant@1.0.0 has children, NOT orphaned.
    // No orphan in this fixture. Add one manually:
    expect(g.findings.filter((f) => f.code === "orphaned-prompt")).toEqual([]);

    const orphan: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "lonely",
        name: "Lonely",
        version: "1.0.0",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/lonely.md",
        content_type: "text/markdown"
      },
      lineage: {},
      authorship: { created_by: "miz", created_at: "2025-01-01T00:00:00Z" },
      approval: { state: "approved" },
      evaluations: [{ suite: "x", result_uri: "https://example.com/e.json", passed: true, ran_at: "2025-01-01T00:00:00Z" }]
    };
    const g2 = buildGraph([orphan], { now: NOW, orphanAfterDays: 90 });
    expect(g2.findings.find((f) => f.code === "orphaned-prompt")?.subject).toBe("lonely@1.0.0");
  });

  it("flags parent-still-draft as low", () => {
    // Add a child of the v2.0 draft.
    const child: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "procurement-assistant",
        name: "Procurement Assistant",
        version: "2.0.1",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/x.md",
        content_type: "text/markdown"
      },
      lineage: { parent: "procurement-assistant@2.0.0", derivation: "patch", change_summary: "x" },
      authorship: { created_by: "miz", created_at: NOW },
      approval: { state: "draft" }
    };
    const g2 = buildGraph([...loadDir("prompts"), child], { now: NOW });
    expect(g2.findings.some((f) => f.code === "parent-still-draft")).toBe(true);
  });

  it("flags cycle-detected as high", () => {
    const a: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "loop",
        name: "Loop",
        version: "1.0.0",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/a.md",
        content_type: "text/markdown"
      },
      lineage: { parent: "loop@2.0.0", derivation: "patch", change_summary: "x" },
      authorship: { created_by: "miz", created_at: NOW },
      approval: { state: "draft" }
    };
    const b: ProvenanceDocument = {
      ...a,
      prompt: { ...a.prompt, version: "2.0.0" },
      lineage: { parent: "loop@1.0.0", derivation: "patch", change_summary: "x" }
    };
    const g = buildGraph([a, b], { now: NOW });
    expect(g.findings.some((f) => f.code === "cycle-detected" && f.severity === "high")).toBe(true);
    expect(g.ok).toBe(false);
  });

  it("ok=true on a fixture without high findings", () => {
    const g = buildGraph(loadDir("prompts"), { now: NOW });
    expect(g.findings.filter((f) => f.severity === "high")).toEqual([]);
    expect(g.ok).toBe(true);
  });

  it("handles an empty doc list", () => {
    const g = buildGraph([], { now: NOW });
    expect(g.prompts).toBe(0);
    expect(g.edges).toBe(0);
    expect(g.ok).toBe(true);
  });
});

describe("formatters", () => {
  it("toMarkdown emits roots, leaves, and findings", () => {
    const md = toMarkdown(buildGraph(loadDir("prompts"), { now: NOW }));
    expect(md).toContain("Roots");
    expect(md).toContain("Leaves");
    expect(md).toContain("procurement-assistant@1.0.0");
  });

  it("toMarkdown renders ✅ + 'No findings.' on a small clean fixture", () => {
    const doc: ProvenanceDocument = {
      provenance_version: "0.1",
      prompt: {
        id: "clean",
        name: "Clean",
        version: "1.0.0",
        hash: "sha256:" + "0".repeat(64),
        content_uri: "https://example.com/c.md",
        content_type: "text/markdown"
      },
      lineage: {},
      authorship: { created_by: "miz", created_at: NOW },
      approval: { state: "approved" },
      evaluations: [{ suite: "x", result_uri: "https://example.com/e.json", passed: true, ran_at: NOW }]
    };
    const md = toMarkdown(buildGraph([doc], { now: NOW }));
    expect(md).toContain("✅");
    expect(md).toContain("No findings.");
  });

  it("toDot emits a digraph with one edge per parent → child", () => {
    const dot = toDot(buildGraph(loadDir("prompts"), { now: NOW }));
    expect(dot).toContain("digraph");
    expect(dot).toContain("procurement-assistant@1.0.0");
    expect(dot).toContain("->");
  });

  it("toSummary emits a one-liner", () => {
    const s = toSummary(buildGraph(loadDir("prompts"), { now: NOW }));
    expect(s).toMatch(/4 prompts/);
    expect(s).toMatch(/2 edges/);
  });
});
