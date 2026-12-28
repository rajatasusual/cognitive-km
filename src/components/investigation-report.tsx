import { Link } from "@tanstack/react-router";

import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Notice, Panel } from "@/design-system/design-system---cognitive-km-83294a";
import { label } from "@/lib/km";
import { hasTriggeredFalsifier, readInvestigationResult, type InvestigationResult } from "@/lib/km-evidence";
import type { Investigation } from "@/lib/km-data";

function Items({ ids, titles }: { ids: readonly string[]; titles: ReadonlyMap<string, string> }) {
  if (ids.length === 0) return null;
  return (
    <ul className="mt-2 grid gap-1 text-sm">
      {ids.map((id) => (
        <li key={id} className="min-w-0">
          <Link to="/knowledge/$id" params={{ id }} className="underline decoration-border underline-offset-4">
            {titles.get(id) ?? "A recorded item"}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Side({
  title,
  side,
  titles,
  empty,
}: {
  title: string;
  side: InvestigationResult["supporting_evidence"];
  titles: ReadonlyMap<string, string>;
  empty: string;
}) {
  const n = side.item_ids.length;
  return (
    <Panel title={title} headingLevel={3}>
      {n === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <>
          <p className="text-sm">
            {n} {n === 1 ? "item" : "items"} from{" "}
            <span className="font-medium">
              {side.independent_origins} independent {side.independent_origins === 1 ? "origin" : "origins"}
            </span>
            {n > side.independent_origins ? ". Repeats of one origin count once." : "."}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            How directly they bear on it: {side.quality.direct} direct, {side.quality.partial} partial, {side.quality.weak} weak.{" "}
            {side.quality.measured} described by their source as measured. The number of origins is not a measure of strength.
          </p>
          {side.explanation ? <p className="mt-2 text-sm">{side.explanation}</p> : null}
          <Items ids={side.item_ids} titles={titles} />
        </>
      )}
    </Panel>
  );
}

export function InvestigationReport({ investigation }: { investigation: Investigation }) {
  const result = readInvestigationResult(investigation.result);
  if (!result) {
    return (
      <Notice variant="warning" title="This report could not be read">
        Run the investigation again to produce a new one.
      </Notice>
    );
  }
  const titles = new Map(result.assessments.map((a) => [a.item_id, a.title]));
  const rationaleOf = new Map(result.assessments.map((a) => [a.item_id, a.rationale]));
  return (
    <div className="grid gap-4" data-testid="investigation-report">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-medium">Run {investigation.run_number}</span>
        <StatusBadge status={result.overall_assessment} />
        <span className="text-muted-foreground">
          {investigation.completed_at ? formatWhen(investigation.completed_at) : ""} · Model ({investigation.model ?? "unknown"}) ·{" "}
          {result.items_read} items read
          {result.excluded_restricted ? `, ${result.excluded_restricted} restricted left out` : ""}
        </span>
      </div>

      {hasTriggeredFalsifier(result) ? (
        <Notice variant="warning" title="Something that would prove this wrong appears to have happened">
          Read the falsifier below and reassess: the hypothesis may need narrowing, revising or rejecting. Its status has
          not been changed.
        </Notice>
      ) : null}

      <p className="text-sm">
        <span className="font-medium">Suggested next step: </span>
        {label(result.recommended_action)}. This report does not change the status; you decide.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <Side title="Supporting evidence" side={result.supporting_evidence} titles={titles} empty="No recorded item supports it." />
        <Side title="Opposing evidence" side={result.opposing_evidence} titles={titles} empty="No recorded item contradicts it." />
      </div>

      {result.qualifying_evidence.item_ids.length > 0 || result.qualifying_evidence.limitations.length > 0 ? (
        <Panel title="Qualifying evidence" headingLevel={3}>
          {result.qualifying_evidence.limitations.length > 0 ? (
            <ul className="list-disc pl-5 text-sm">
              {result.qualifying_evidence.limitations.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : null}
          <Items ids={result.qualifying_evidence.item_ids} titles={titles} />
        </Panel>
      ) : null}

      <Panel title="What would prove it wrong" headingLevel={3}>
        {result.falsifier_results.length === 0 ? (
          <p className="text-sm text-muted-foreground">No falsifier is recorded for this hypothesis, so none could be assessed.</p>
        ) : (
          <ul className="grid gap-3">
            {result.falsifier_results.map((f) => (
              <li key={f.falsifier} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={f.status} />
                  <span className="font-medium">{f.falsifier}</span>
                </div>
                {f.unsupported ? (
                  <p className="mt-1 text-muted-foreground">
                    A judgement was offered without any recorded item behind it, so this stays not tested.
                  </p>
                ) : f.explanation ? (
                  <p className="mt-1 text-muted-foreground">{f.explanation}</p>
                ) : null}
                <Items ids={f.supporting_item_ids} titles={titles} />
              </li>
            ))}
          </ul>
        )}
      </Panel>

      {result.assumption_assessment.length > 0 ? (
        <Panel title="Assumptions" headingLevel={3}>
          <ul className="grid gap-3">
            {result.assumption_assessment.map((a) => (
              <li key={a.assumption} className="text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={a.status} />
                  <span className="font-medium">{a.assumption}</span>
                </div>
                {a.unsupported ? (
                  <p className="mt-1 text-muted-foreground">No recorded item backs a judgement, so this stays untested.</p>
                ) : a.explanation ? (
                  <p className="mt-1 text-muted-foreground">{a.explanation}</p>
                ) : null}
                <Items ids={a.item_ids} titles={titles} />
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {result.unresolved_questions.length > 0 || result.evidence_gaps.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2">
          {result.unresolved_questions.length > 0 ? (
            <Panel title="Still open" headingLevel={3}>
              <ul className="list-disc pl-5 text-sm">
                {result.unresolved_questions.map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
          {result.evidence_gaps.length > 0 ? (
            <Panel title="Evidence that is missing" headingLevel={3}>
              <ul className="list-disc pl-5 text-sm">
                {result.evidence_gaps.map((g) => (
                  <li key={g}>{g}</li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      ) : null}

      {result.assessments.length > 0 ? (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">How each item was read ({result.assessments.length})</summary>
          <ul className="mt-2 grid gap-2">
            {result.assessments.map((a) => (
              <li key={a.item_id} className="min-w-0">
                <span className="text-muted-foreground">
                  {label(a.stance)} · {a.relevance} ·{" "}
                </span>
                <Link to="/knowledge/$id" params={{ id: a.item_id }} className="underline decoration-border underline-offset-4">
                  {a.title}
                </Link>
                {rationaleOf.get(a.item_id) ? <p className="text-muted-foreground">{rationaleOf.get(a.item_id)}</p> : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
