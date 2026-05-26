// Lineage graph over prompt-provenance documents.
// Spec: https://github.com/mizcausevic-dev/prompt-provenance-spec
// Generator: https://github.com/mizcausevic-dev/prompt-provenance-stamp

export type ApprovalState = "draft" | "approved" | "deprecated";
export type DerivationType = "fork" | "tune" | "patch";

export interface ProvenanceDocument {
  provenance_version: string;
  prompt: {
    id: string;
    name: string;
    version: string;
    hash: string;
    content_uri: string;
    content_type: string;
  };
  lineage: {
    parent?: string; // "<id>@<version>"
    derivation?: DerivationType;
    change_summary?: string;
  };
  authorship: {
    created_by: string;
    created_at: string;
    approved_by?: string;
    approved_at?: string;
    reviewed_by?: string[];
  };
  approval: { state: ApprovalState; reason?: string };
  deprecation?: { deprecated_at: string; reason: string; replaced_by?: string };
  evaluations?: Array<{ suite: string; passed: boolean; ran_at: string }>;
}

/** Node in the lineage graph — one prompt version. */
export interface PromptNode {
  /** Stable composite key: `${prompt.id}@${prompt.version}` */
  key: string;
  id: string;
  version: string;
  name: string;
  hash: string;
  approvalState: ApprovalState;
  createdAt: string;
  /** Parent key, when this version derives from another. */
  parentKey?: string;
  derivation?: DerivationType;
  /** Direct child keys — populated during graph build. */
  children: string[];
}

export type FindingSeverity = "high" | "medium" | "low" | "info";
export type FindingCode =
  | "duplicate-prompt-version"
  | "orphaned-prompt"
  | "missing-parent"
  | "cycle-detected"
  | "deprecated-without-replacement"
  | "approved-with-no-evaluations"
  | "draft-past-grace-period"
  | "parent-still-draft";

export interface Finding {
  code: FindingCode;
  severity: FindingSeverity;
  message: string;
  /** Affected prompt key (or "->" pair on cycles). */
  subject: string;
}

export interface GraphReport {
  generatedAt: string;
  prompts: number;
  /** Unique prompt ids (i.e. how many distinct prompt families across all versions). */
  promptIds: number;
  /** Counts of approval states across all versions. */
  byApproval: Record<ApprovalState, number>;
  /** Number of (parent → child) edges. */
  edges: number;
  /** Roots — versions with no parent. */
  roots: string[];
  /** Leaves — versions with no descendant. */
  leaves: string[];
  nodes: PromptNode[];
  findings: Finding[];
  ok: boolean;
}

export interface GraphOptions {
  now?: string;
  /** A draft prompt older than this is flagged `draft-past-grace-period`. Default 30. */
  draftGraceDays?: number;
  /** Prompt with no descendants past N days from creation flagged `orphaned-prompt`. Default 90. */
  orphanAfterDays?: number;
}
