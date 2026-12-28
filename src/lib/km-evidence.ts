// Shape of an investigation report and the checks applied to a model's assessment before it is saved.
// Client-safe. A finding is kept only when it rests on recorded items.
import { z } from "zod";

export const STANCES = ["supports", "contradicts", "qualifies", "context"] as const;
export type Stance = (typeof STANCES)[number];
export const RELEVANCES = ["direct", "partial", "weak"] as const;
export const FALSIFIER_STATUSES = ["not_tested", "evidence_found", "not_triggered", "inconclusive", "triggered"] as const;
export type FalsifierStatus = (typeof FALSIFIER_STATUSES)[number];
export const ASSUMPTION_STATUSES = ["supported", "challenged", "untested"] as const;
export const OVERALL_ASSESSMENTS = ["supporting", "challenging", "mixed", "insufficient_evidence"] as const;
export const RECOMMENDED_ACTIONS = [
  "continue_investigation",
  "consider_supported",
  "consider_contested",
  "consider_rejected",
  "revise_hypothesis",
] as const;

/** What the model returns. Item references are numbers that mean something only within one request. */
export const rawInvestigationSchema = z.object({
  items: z.array(
    z.object({
      n: z.number().int(),
      stance: z.enum([...STANCES, "irrelevant"]),
      relevance: z.enum(RELEVANCES),
      falsifier: z.number().int(),
      rationale: z.string(),
    }),
  ),
  supporting_explanation: z.string(),
  opposing_explanation: z.string(),
  limitations: z.array(z.string()),
  falsifiers: z.array(
    z.object({ index: z.number().int(), status: z.enum(FALSIFIER_STATUSES), items: z.array(z.number().int()), explanation: z.string() }),
  ),
  assumptions: z.array(
    z.object({ index: z.number().int(), status: z.enum(ASSUMPTION_STATUSES), items: z.array(z.number().int()), explanation: z.string() }),
  ),
  overall_assessment: z.enum(OVERALL_ASSESSMENTS),
  recommended_action: z.enum(RECOMMENDED_ACTIONS),
  unresolved_questions: z.array(z.string()),
  evidence_gaps: z.array(z.string()),
});
export type RawInvestigation = z.infer<typeof rawInvestigationSchema>;

const side = z.object({
  item_ids: z.array(z.string()).catch([]),
  independent_origins: z.number().catch(0),
  explanation: z.string().catch(""),
  quality: z
    .object({ direct: z.number(), partial: z.number(), weak: z.number(), measured: z.number() })
    .catch({ direct: 0, partial: 0, weak: 0, measured: 0 }),
});

export const investigationResultSchema = z.object({
  hypothesis_id: z.string(),
  generated_at: z.string(),
  proposition: z.string(),
  mechanism: z.string().catch(""),
  supporting_evidence: side,
  opposing_evidence: side,
  qualifying_evidence: z.object({ item_ids: z.array(z.string()).catch([]), limitations: z.array(z.string()).catch([]) }),
  falsifier_results: z
    .array(
      z.object({
        falsifier: z.string(),
        status: z.enum(FALSIFIER_STATUSES).catch("not_tested"),
        supporting_item_ids: z.array(z.string()).catch([]),
        explanation: z.string().catch(""),
        unsupported: z.boolean().catch(false),
      }),
    )
    .catch([]),
  assumption_assessment: z
    .array(
      z.object({
        assumption: z.string(),
        status: z.enum(ASSUMPTION_STATUSES).catch("untested"),
        item_ids: z.array(z.string()).catch([]),
        explanation: z.string().catch(""),
        unsupported: z.boolean().catch(false),
      }),
    )
    .catch([]),
  overall_assessment: z.enum(OVERALL_ASSESSMENTS).catch("insufficient_evidence"),
  recommended_action: z.enum(RECOMMENDED_ACTIONS).catch("continue_investigation"),
  unresolved_questions: z.array(z.string()).catch([]),
  evidence_gaps: z.array(z.string()).catch([]),
  assessments: z
    .array(
      z.object({
        item_id: z.string(),
        title: z.string(),
        stance: z.enum(STANCES),
        relevance: z.enum(RELEVANCES),
        falsifier_index: z.number().nullable().catch(null),
        rationale: z.string().catch(""),
        origin_key: z.string().catch(""),
      }),
    )
    .catch([]),
  items_read: z.number().catch(0),
  excluded_restricted: z.number().catch(0),
});
export type InvestigationResult = z.infer<typeof investigationResultSchema>;

export function readInvestigationResult(json: unknown): InvestigationResult | null {
  const parsed = investigationResultSchema.safeParse(json);
  return parsed.success ? parsed.data : null;
}

export function hasTriggeredFalsifier(result: InvestigationResult | null): boolean {
  return !!result && result.falsifier_results.some((f) => f.status === "triggered");
}

export interface ReadItem {
  id: string;
  title: string;
  /** "generated" items are suggestions and can never be evidence. */
  origin: string;
  origin_key: string;
  standing: string;
}

export interface AssembleInput {
  hypothesisId: string;
  proposition: string;
  mechanism: string;
  falsifiers: readonly string[];
  assumptions: readonly string[];
  /** The numbered items the model was shown, in order: number n is items[n - 1]. */
  items: readonly ReadItem[];
  raw: RawInvestigation;
  /** Independent origins among a set of item ids. */
  originsOf: (ids: readonly string[]) => number;
  excludedRestricted: number;
  generatedAt: string;
}

/**
 * Turns a model's assessment into a report. References to items that were not supplied are dropped;
 * a falsifier or assumption judged without any recorded item is marked unsupported and returned to
 * "not tested"; and the recommendation can never run ahead of the evidence counted here.
 */
export function assembleInvestigation(input: AssembleInput): InvestigationResult {
  const itemAt = (n: number) => input.items[n - 1];
  const idsOf = (numbers: readonly number[]) => [
    ...new Set(numbers.map((n) => itemAt(n)?.id).filter((id): id is string => typeof id === "string")),
  ];

  const seen = new Set<string>();
  const assessments: InvestigationResult["assessments"] = [];
  for (const a of input.raw.items) {
    const item = itemAt(a.n);
    if (!item || seen.has(item.id) || a.stance === "irrelevant") continue;
    seen.add(item.id);
    assessments.push({
      item_id: item.id,
      title: item.title,
      // A generated suggestion can inform the reading but is never evidence for or against.
      stance: item.origin === "generated" ? "context" : a.stance,
      relevance: a.relevance,
      falsifier_index: a.falsifier >= 1 && a.falsifier <= input.falsifiers.length ? a.falsifier - 1 : null,
      rationale: a.rationale.trim(),
      origin_key: item.origin_key,
    });
  }

  const standingOf = new Map(input.items.map((i) => [i.id, i.standing]));
  const sideOf = (stance: Stance, explanation: string) => {
    const rows = assessments.filter((a) => a.stance === stance);
    const ids = rows.map((a) => a.item_id);
    return {
      item_ids: ids,
      independent_origins: input.originsOf(ids),
      explanation: ids.length > 0 ? explanation.trim() : "",
      quality: {
        direct: rows.filter((a) => a.relevance === "direct").length,
        partial: rows.filter((a) => a.relevance === "partial").length,
        weak: rows.filter((a) => a.relevance === "weak").length,
        measured: ids.filter((id) => standingOf.get(id) === "measured").length,
      },
    };
  };
  const supporting = sideOf("supports", input.raw.supporting_explanation);
  const opposing = sideOf("contradicts", input.raw.opposing_explanation);

  const falsifier_results = input.falsifiers.map((falsifier, i) => {
    const given = input.raw.falsifiers.find((f) => f.index === i + 1);
    const ids = given ? idsOf(given.items) : [];
    const claimed = given?.status ?? "not_tested";
    const unsupported = claimed !== "not_tested" && ids.length === 0;
    return {
      falsifier,
      status: unsupported ? ("not_tested" as const) : claimed,
      supporting_item_ids: ids,
      explanation: given?.explanation.trim() ?? "",
      unsupported,
    };
  });
  const assumption_assessment = input.assumptions.map((assumption, i) => {
    const given = input.raw.assumptions.find((a) => a.index === i + 1);
    const ids = given ? idsOf(given.items) : [];
    const claimed = given?.status ?? "untested";
    const unsupported = claimed !== "untested" && ids.length === 0;
    return {
      assumption,
      status: unsupported ? ("untested" as const) : claimed,
      item_ids: ids,
      explanation: given?.explanation.trim() ?? "",
      unsupported,
    };
  });

  const triggered = falsifier_results.some((f) => f.status === "triggered");
  const noEvidence = supporting.item_ids.length === 0 && opposing.item_ids.length === 0;
  let overall = input.raw.overall_assessment;
  let action = input.raw.recommended_action;
  if (noEvidence) {
    overall = "insufficient_evidence";
    action = "continue_investigation";
  } else {
    if (overall === "supporting" && (supporting.item_ids.length === 0 || triggered)) overall = "mixed";
    if (overall === "challenging" && opposing.item_ids.length === 0) overall = "mixed";
    if (action === "consider_supported" && triggered) action = "revise_hypothesis";
    else if (action === "consider_supported" && supporting.independent_origins < 2) action = "continue_investigation";
    if ((action === "consider_contested" || action === "consider_rejected") && opposing.item_ids.length === 0 && !triggered) {
      action = "continue_investigation";
    }
  }

  const evidence_gaps = input.raw.evidence_gaps.map((g) => g.trim()).filter((g) => g.length > 0);
  if (input.falsifiers.length === 0) evidence_gaps.unshift("Nothing that would prove this hypothesis wrong has been recorded.");

  return {
    hypothesis_id: input.hypothesisId,
    generated_at: input.generatedAt,
    proposition: input.proposition,
    mechanism: input.mechanism,
    supporting_evidence: supporting,
    opposing_evidence: opposing,
    qualifying_evidence: {
      item_ids: assessments.filter((a) => a.stance === "qualifies").map((a) => a.item_id),
      limitations: input.raw.limitations.map((l) => l.trim()).filter((l) => l.length > 0),
    },
    falsifier_results,
    assumption_assessment,
    overall_assessment: overall,
    recommended_action: action,
    unresolved_questions: input.raw.unresolved_questions.map((q) => q.trim()).filter((q) => q.length > 0),
    evidence_gaps,
    assessments,
    items_read: input.items.length,
    excluded_restricted: input.excludedRestricted,
  };
}
