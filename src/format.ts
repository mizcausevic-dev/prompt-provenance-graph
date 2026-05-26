import type { FindingSeverity, GraphReport } from "./types.js";

const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  high: "🔴 high",
  medium: "🟠 medium",
  low: "🟡 low",
  info: "ℹ️  info"
};
const SEVERITY_RANK: Record<FindingSeverity, number> = { high: 0, medium: 1, low: 2, info: 3 };

/** Render the lineage report as Markdown. */
export function toMarkdown(report: GraphReport): string {
  const lines: string[] = [];
  lines.push(report.ok ? `# Prompt provenance graph ✅` : `# Prompt provenance graph ❌`);
  lines.push(``);
  lines.push(`Generated: \`${report.generatedAt}\``);
  lines.push(``);
  lines.push(
    `- Prompts: **${report.prompts}** across **${report.promptIds}** id${report.promptIds === 1 ? "" : "s"} · edges: **${report.edges}**`
  );
  lines.push(
    `- Approval: draft=${report.byApproval.draft} · approved=${report.byApproval.approved} · deprecated=${report.byApproval.deprecated}`
  );
  lines.push(``);
  lines.push(`## Roots (${report.roots.length})`);
  for (const r of report.roots) lines.push(`- \`${r}\``);
  lines.push(``);
  lines.push(`## Leaves (${report.leaves.length})`);
  for (const l of report.leaves) lines.push(`- \`${l}\``);

  const ranked = [...report.findings].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]
  );
  if (ranked.length > 0) {
    lines.push(``);
    lines.push(`## Findings (${ranked.length})`);
    lines.push(``);
    lines.push(`| severity | code | subject | message |`);
    lines.push(`|---|---|---|---|`);
    for (const f of ranked) {
      lines.push(`| ${SEVERITY_LABEL[f.severity]} | \`${f.code}\` | \`${f.subject}\` | ${f.message} |`);
    }
  } else {
    lines.push(``);
    lines.push(`No findings.`);
  }
  return lines.join("\n");
}

/** Render the lineage graph as Graphviz DOT. */
export function toDot(report: GraphReport): string {
  const lines: string[] = [];
  lines.push("digraph prompt_provenance {");
  lines.push("  rankdir=LR;");
  lines.push("  node [shape=box, fontname=\"Inter, sans-serif\"];");
  for (const n of report.nodes) {
    const color =
      n.approvalState === "approved"
        ? "#22c55e"
        : n.approvalState === "deprecated"
          ? "#a3a3a3"
          : "#facc15";
    lines.push(`  "${n.key}" [label="${n.key}\\n${n.name}", style=filled, fillcolor="${color}"];`);
  }
  for (const n of report.nodes) {
    if (n.parentKey && report.nodes.some((x) => x.key === n.parentKey)) {
      const label = n.derivation ?? "";
      lines.push(`  "${n.parentKey}" -> "${n.key}" [label="${label}"];`);
    }
  }
  lines.push("}");
  return lines.join("\n");
}

/** One-line summary. */
export function toSummary(report: GraphReport): string {
  const counts: Record<FindingSeverity, number> = { high: 0, medium: 0, low: 0, info: 0 };
  for (const f of report.findings) counts[f.severity] += 1;
  return `${report.prompts} prompt${report.prompts === 1 ? "" : "s"} (${report.promptIds} id${report.promptIds === 1 ? "" : "s"}) · ${report.edges} edges · ${counts.high} high · ${counts.medium} medium (${report.ok ? "ok" : "fail"})`;
}
