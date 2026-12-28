// Shape of a saved answer, and the rule that every finding must rest on recorded items.
import { z } from "zod";

export const ANSWER_PARTS = [
  { key: "original_observations", title: "Original observations", hint: "The earliest relevant things that were noticed or recorded." },
  { key: "later_evidence", title: "Later research and experience", hint: "What came afterwards and how it connects to the early observations." },
  { key: "hypotheses", title: "Competing hypotheses", hint: "The explanations in play and where each stands." },
  { key: "association_vs_causation", title: "Association and causation", hint: "What only moves together, and what is claimed or shown to be a cause." },
  { key: "contradictions", title: "Contradicting and qualifying evidence", hint: "Where sources disagree or limit each other, and what kind of disagreement it is." },
  { key: "validation", title: "What has and has not been validated", hint: "Evidence status, with formal approval kept separate." },
  { key: "evolution", title: "How the understanding changed", hint: "The sequence in date order." },
  { key: "next_investigation", title: "Next investigation", hint: "What to test next, and why." },
] as const;
export type AnswerPartKey = (typeof ANSWER_PARTS)[number]["key"];

/** Whether a statement holds in the context asked about, or only within some other recorded scope. */
export const APPLICABILITY = ["direct", "different_scope", "unvalidated_transfer", "contradicted_here", "not_scoped"] as const;
export const APPLICABILITY_LABELS: Record<string, string> = {
  different_scope: "Accepted in a different scope",
  unvalidated_transfer: "May transfer, not validated here",
  contradicted_here: "Contradicted in this context",
};

const statement = z.object({
  text: z.string(),
  label: z.string().catch(""),
  item_ids: z.array(z.string()).catch([]),
  unsupported: z.boolean().catch(false),
  /** How far the statement applies to the context the question asked about. Empty on older answers. */
  applicability: z.string().catch(""),
});
export type AnswerStatement = z.infer<typeof statement>;

const item = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  date: z.string().nullable().catch(null),
  source_title: z.string().nullable().catch(null),
});
export type AnswerItem = z.infer<typeof item>;

const storedAnswer = z.object({
  summary: z.string().catch(""),
  parts: z.record(z.string(), z.array(statement)).catch({}),
  items: z.array(item).catch([]),
  proposals: z
    .object({
      connections: z
        .array(
          z.object({
            from_id: z.string(),
            to_id: z.string(),
            type: z.string(),
            contradiction_type: z.string().nullable(),
            rationale: z.string(),
          }),
        )
        .catch([]),
      hypotheses: z
        .array(
          z.object({
            proposition: z.string(),
            mechanism: z.string(),
            assumptions: z.array(z.string()),
            falsifiers: z.array(z.string()),
            based_on_ids: z.array(z.string()),
          }),
        )
        .catch([]),
    })
    .catch({ connections: [], hypotheses: [] }),
});
export type StoredAnswer = z.infer<typeof storedAnswer>;

export function readStoredAnswer(json: unknown): StoredAnswer {
  const parsed = storedAnswer.safeParse(json);
  return parsed.success
    ? parsed.data
    : { summary: "", parts: {}, items: [], proposals: { connections: [], hypotheses: [] } };
}

/** Reference numbers belong to one request; they mean nothing to a reader and are removed from prose. */
export function stripItemNumbers(text: string): string {
  return text
    .replace(/\s*\((?:items?|refs?)[:\s][^)]*\)/gi, "")
    .replace(/\s*\[\d+(?:\s*,\s*\d+)*\]/g, "")
    .trim();
}

/**
 * Turns the model's numbered references into real item ids. References to items that were
 * not supplied are dropped, and a statement left with none is marked unsupported so it is
 * never shown as a finding.
 */
export function resolveStatements(
  raw: readonly { text: string; label: string; items: readonly number[]; applies?: string }[],
  idOf: (n: number) => string | undefined,
): AnswerStatement[] {
  return raw
    .filter((s) => s.text.trim().length > 0)
    .map((s) => {
      const ids = [...new Set(s.items.map(idOf).filter((id): id is string => typeof id === "string"))];
      return {
        text: stripItemNumbers(s.text),
        label: s.label.trim(),
        item_ids: ids,
        unsupported: ids.length === 0,
        // A statement with nothing behind it makes no claim about where it applies.
        applicability: ids.length === 0 ? "" : (s.applies ?? ""),
      };
    });
}
