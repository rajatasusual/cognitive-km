// Rules for changing a hypothesis's evidence status and for recording the scope in which it holds.
// Client-safe. The database applies the same rules and is the authority; this explains refusals up front.
import { z } from "zod";

import { canTransitionHypothesis, readHypothesisDetails } from "./km";

/** Minimum governance gate for "supported". Not a definition of scientific validity. */
export const MIN_INDEPENDENT_ORIGINS = 2;
export const MIN_EXCEPTION_LENGTH = 10;
export const MIN_SCOPE_STATEMENT = 10;

/** Decisions that must carry a written reason. */
export const RATIONALE_REQUIRED: readonly string[] = [
  "contested",
  "unresolved",
  "rejected",
  "accepted_within_scope",
  "reopened",
  "superseded",
];

/**
 * A settled hypothesis keeps the terms it was judged on: its wording, mechanism, assumptions and
 * falsifiers cannot be changed until it is reopened or contested. The database enforces the same list.
 */
export const TERMS_LOCKED_STATES: readonly string[] = [
  "supported",
  "accepted_within_scope",
  "rejected",
  "superseded",
  "archived",
];

export function canEditHypothesisTerms(status: string): boolean {
  return !TERMS_LOCKED_STATES.includes(status);
}

export const SCOPE_DIMENSIONS = [
  { key: "geography", label: "Geography" },
  { key: "programme", label: "Programme" },
  { key: "workstream", label: "Workstream" },
  { key: "organisation_type", label: "Organisation type" },
  { key: "team_type", label: "Team type" },
  { key: "maturity_level", label: "Maturity level" },
  { key: "operational_conditions", label: "Operating conditions" },
  { key: "exclusions", label: "Exclusions" },
  { key: "assumptions", label: "Assumptions" },
] as const;
export type ScopeDimension = (typeof SCOPE_DIMENSIONS)[number]["key"];

const dimension = z.array(z.string().trim().min(1).max(300)).max(20).optional();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional();

export const scopeDefinitionSchema = z.object({
  statement: z.string().trim().min(MIN_SCOPE_STATEMENT).max(2000),
  geography: dimension,
  programme: dimension,
  workstream: dimension,
  organisation_type: dimension,
  team_type: dimension,
  maturity_level: dimension,
  operational_conditions: dimension,
  exclusions: dimension,
  assumptions: dimension,
  time_period: z.object({ from: day, to: day }).optional(),
});
export type ScopeDefinition = z.infer<typeof scopeDefinitionSchema>;

/** Reads a stored scope; returns null when it has no usable statement. */
export function readScopeDefinition(json: unknown): ScopeDefinition | null {
  const parsed = scopeDefinitionSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

/** Drops empty dimensions so a stored scope holds only what was stated. */
export function cleanScope(input: {
  statement: string;
  dimensions: Partial<Record<ScopeDimension, readonly string[]>>;
  from?: string | undefined;
  to?: string | undefined;
}): unknown {
  const out: Record<string, unknown> = { statement: input.statement.trim() };
  for (const { key } of SCOPE_DIMENSIONS) {
    const values = (input.dimensions[key] ?? []).map((v) => v.trim()).filter((v) => v.length > 0);
    if (values.length > 0) out[key] = values;
  }
  const period: Record<string, string> = {};
  if (input.from) period["from"] = input.from;
  if (input.to) period["to"] = input.to;
  if (Object.keys(period).length > 0) out["time_period"] = period;
  return out;
}

/** One line per stated boundary, for people and for the answer prompt. */
export function scopeLines(scope: ScopeDefinition): string[] {
  const lines = [scope.statement];
  for (const { key, label } of SCOPE_DIMENSIONS) {
    const values = scope[key];
    if (values && values.length > 0) lines.push(`${label}: ${values.join("; ")}`);
  }
  const { from, to } = scope.time_period ?? {};
  if (from || to) lines.push(`Period: ${from ?? "…"} to ${to ?? "…"}`);
  return lines;
}

export function nextScopeVersion(versions: readonly { version: number }[]): number {
  return versions.reduce((max, v) => Math.max(max, v.version), 0) + 1;
}

export interface TransitionFacts {
  current: string;
  target: string;
  /** The hypothesis's stored details (mechanism, assumptions, falsifiers). */
  details: unknown;
  /** Independent origins among confirmed supporting links. */
  independentSupport: number;
  /** The latest completed investigation found a falsifier triggered. */
  triggeredFalsifier: boolean;
  /** A confirmed contradicting link exists, or the latest investigation found opposing evidence. */
  hasOpposingEvidence: boolean;
  hasCompletedInvestigation: boolean;
  rationale?: string;
  scope?: unknown;
  /** Written justification for overriding the evidence rule for "supported". */
  exception?: string;
}

export interface TransitionValidation {
  allowed: boolean;
  reasons: string[];
  warnings: string[];
  /** The evidence rule was not met and is being overridden with a written justification. */
  exceptionUsed: boolean;
  /** The only thing standing in the way is the evidence rule, which a justification can override. */
  exceptionAvailable: boolean;
}

export function validateHypothesisTransition(facts: TransitionFacts): TransitionValidation {
  const reasons: string[] = [];
  const warnings: string[] = [];
  let evidenceReasons: string[] = [];
  let exceptionUsed = false;

  if (!canTransitionHypothesis(facts.current, facts.target)) {
    return {
      allowed: false,
      reasons: ["That step is not allowed from the current status."],
      warnings,
      exceptionUsed,
      exceptionAvailable: false,
    };
  }

  if (facts.target === "under_investigation") {
    const details = readHypothesisDetails(facts.details);
    if (details.mechanism.trim().length === 0) reasons.push("Record the proposed mechanism first.");
    if (details.falsifiers.length === 0) reasons.push("Record at least one thing that would prove it wrong.");
  }

  if (facts.target === "supported") {
    if (facts.independentSupport < MIN_INDEPENDENT_ORIGINS) {
      evidenceReasons.push(
        `Confirmed support comes from ${facts.independentSupport} independent origin${facts.independentSupport === 1 ? "" : "s"}; two are needed.`,
      );
    }
    if (facts.triggeredFalsifier) {
      evidenceReasons.push("The latest investigation found that something which would prove it wrong has happened.");
    }
    if (evidenceReasons.length > 0 && (facts.exception ?? "").trim().length >= MIN_EXCEPTION_LENGTH) {
      exceptionUsed = true;
      warnings.push(...evidenceReasons.map((r) => `Overridden with your justification: ${r}`));
      evidenceReasons = [];
    }
    if (!facts.hasCompletedInvestigation) warnings.push("No investigation has been completed for this hypothesis.");
  }

  if (facts.target === "contested" && !facts.hasOpposingEvidence) {
    reasons.push("Confirm a contradicting connection first, or run an investigation that finds opposing evidence.");
  }

  if (facts.target === "accepted_within_scope" && !readScopeDefinition(facts.scope)) {
    reasons.push("Describe the scope in which it holds.");
  }

  if (RATIONALE_REQUIRED.includes(facts.target) && (facts.rationale ?? "").trim().length < 3) {
    reasons.push("Give a reason for this decision.");
  }

  return {
    allowed: reasons.length === 0 && evidenceReasons.length === 0,
    reasons: [...evidenceReasons, ...reasons],
    warnings,
    exceptionUsed,
    exceptionAvailable: evidenceReasons.length > 0 && reasons.length === 0,
  };
}
