import type {
  ApprovalState,
  Finding,
  GraphOptions,
  GraphReport,
  PromptNode,
  ProvenanceDocument
} from "./types.js";

const DAY_MS = 86_400_000;

function emptyApprovalCounts(): Record<ApprovalState, number> {
  return { draft: 0, approved: 0, deprecated: 0 };
}

/** Build a lineage graph from a list of prompt-provenance documents. */
export function buildGraph(docs: ProvenanceDocument[], opts: GraphOptions = {}): GraphReport {
  const now = opts.now ? new Date(opts.now) : new Date();
  const draftGraceMs = (opts.draftGraceDays ?? 30) * DAY_MS;
  const orphanAfterMs = (opts.orphanAfterDays ?? 90) * DAY_MS;

  const nodesByKey = new Map<string, PromptNode>();
  const byApproval = emptyApprovalCounts();
  const idSet = new Set<string>();
  const findings: Finding[] = [];

  // ─── Pass 1: build the node set ──────────────────────────────────────────
  for (const d of docs) {
    const key = `${d.prompt.id}@${d.prompt.version}`;
    idSet.add(d.prompt.id);

    if (nodesByKey.has(key)) {
      findings.push({
        code: "duplicate-prompt-version",
        severity: "high",
        message: `Multiple provenance docs claim the same prompt key.`,
        subject: key
      });
      continue;
    }

    const node: PromptNode = {
      key,
      id: d.prompt.id,
      version: d.prompt.version,
      name: d.prompt.name,
      hash: d.prompt.hash,
      approvalState: d.approval.state,
      createdAt: d.authorship.created_at,
      children: []
    };
    if (d.lineage.parent) node.parentKey = d.lineage.parent;
    if (d.lineage.derivation) node.derivation = d.lineage.derivation;

    nodesByKey.set(key, node);
    byApproval[d.approval.state] += 1;

    if (d.approval.state === "deprecated" && !d.deprecation?.replaced_by) {
      findings.push({
        code: "deprecated-without-replacement",
        severity: "medium",
        message: `Deprecated prompt has no replaced_by reference.`,
        subject: key
      });
    }

    if (d.approval.state === "approved" && (d.evaluations?.length ?? 0) === 0) {
      findings.push({
        code: "approved-with-no-evaluations",
        severity: "medium",
        message: `Prompt is approved but no evaluations were recorded.`,
        subject: key
      });
    }

    if (d.approval.state === "draft") {
      const ageMs = now.getTime() - new Date(d.authorship.created_at).getTime();
      if (ageMs > draftGraceMs) {
        findings.push({
          code: "draft-past-grace-period",
          severity: "low",
          message: `Draft prompt has been open for ${Math.round(ageMs / DAY_MS)} day(s).`,
          subject: key
        });
      }
    }
  }

  // ─── Pass 2: wire parent → children, validate parent existence ──────────
  let edges = 0;
  for (const node of nodesByKey.values()) {
    if (!node.parentKey) continue;
    const parent = nodesByKey.get(node.parentKey);
    if (!parent) {
      findings.push({
        code: "missing-parent",
        severity: "medium",
        message: `Parent prompt "${node.parentKey}" was not found among loaded docs.`,
        subject: node.key
      });
      continue;
    }
    parent.children.push(node.key);
    edges += 1;
    if (parent.approvalState === "draft") {
      findings.push({
        code: "parent-still-draft",
        severity: "low",
        message: `Child prompt derives from a parent still in draft state.`,
        subject: `${node.key} → ${parent.key}`
      });
    }
  }

  // ─── Pass 3: cycle detection (DFS with WHITE/GRAY/BLACK colors) ─────────
  const WHITE = 0;
  const GRAY = 1;
  const BLACK = 2;
  const color = new Map<string, number>();
  for (const key of nodesByKey.keys()) color.set(key, WHITE);

  const visit = (key: string, stack: string[]): void => {
    color.set(key, GRAY);
    stack.push(key);
    const node = nodesByKey.get(key);
    // Cycles can only exist via parent edges, so we walk up via parentKey.
    if (node?.parentKey) {
      const parentColor = color.get(node.parentKey);
      if (parentColor === GRAY) {
        const cycleStart = stack.indexOf(node.parentKey);
        const path = [...stack.slice(cycleStart), node.parentKey].join(" → ");
        findings.push({
          code: "cycle-detected",
          severity: "high",
          message: `Lineage cycle: ${path}`,
          subject: path
        });
      } else if (parentColor === WHITE && nodesByKey.has(node.parentKey)) {
        visit(node.parentKey, stack);
      }
    }
    stack.pop();
    color.set(key, BLACK);
  };
  for (const key of nodesByKey.keys()) {
    if (color.get(key) === WHITE) visit(key, []);
  }

  // ─── Pass 4: orphan detection ────────────────────────────────────────────
  for (const node of nodesByKey.values()) {
    if (node.children.length > 0) continue;
    if (node.approvalState !== "approved") continue;
    const ageMs = now.getTime() - new Date(node.createdAt).getTime();
    if (ageMs > orphanAfterMs) {
      findings.push({
        code: "orphaned-prompt",
        severity: "low",
        message: `Approved prompt has had no successors for ${Math.round(ageMs / DAY_MS)} day(s).`,
        subject: node.key
      });
    }
  }

  // ─── Summarize ───────────────────────────────────────────────────────────
  const nodes = [...nodesByKey.values()].sort((a, b) => a.key.localeCompare(b.key));
  const roots = nodes.filter((n) => !n.parentKey).map((n) => n.key);
  const leaves = nodes.filter((n) => n.children.length === 0).map((n) => n.key);
  const ok = !findings.some((f) => f.severity === "high");

  return {
    generatedAt: now.toISOString(),
    prompts: nodes.length,
    promptIds: idSet.size,
    byApproval,
    edges,
    roots,
    leaves,
    nodes,
    findings,
    ok
  };
}
