import { forwardRef, type ReactNode } from "react";

import { EmptyState } from "./EmptyState";
import { Panel, type PanelProps } from "./Panel";
import { ProvenanceTrail, type ProvenanceStep } from "./ProvenanceTrail";
import { Tag, type TagVariant } from "./Tag";
import { statusIcons } from "../lib/icons";

export type EvidenceState = "validated" | "extracted" | "pending";

export type EvidenceSource = {
  id: string;
  name: string;
  /** What the source is, e.g. "Meeting record". */
  type: string;
  /** Where in the source the evidence sits, e.g. "Page 4". */
  detail?: string;
  state: EvidenceState;
  /** Date the source was captured, already formatted for display. */
  capturedAt?: string;
  /** Passage that supports the claim, opened on demand. */
  excerpt?: string;
};

export interface EvidencePanelProps extends Omit<PanelProps, "children"> {
  sources: EvidenceSource[];
  /** How the claim was derived and validated, opened on demand. */
  provenance?: ProvenanceStep[];
  /** Replaces the default message when there are no sources. */
  emptyState?: ReactNode;
}

const states: Record<EvidenceState, { label: string; variant: TagVariant; Icon: typeof statusIcons.verified }> = {
  validated: { label: "Validated", variant: "verified", Icon: statusIcons.verified },
  extracted: { label: "AI extracted", variant: "inferred", Icon: statusIcons.inferred },
  pending: { label: "Pending review", variant: "review", Icon: statusIcons.proposed },
};

/** Source records behind a claim, with how each one was validated. */
export const EvidencePanel = forwardRef<HTMLElement, EvidencePanelProps>(function EvidencePanel(
  { sources = [], provenance = [], title = "Evidence & provenance", emptyState, ...rest },
  ref,
) {
  return (
    <Panel ref={ref} title={title} {...rest}>
      {sources.length === 0 ? (
        (emptyState ?? (
          <EmptyState title="No supporting evidence has been linked">
            Attach a document, meeting record or dataset so others can check this claim.
          </EmptyState>
        ))
      ) : (
        <ul className="ckm-evidence">
          {sources.map((source) => {
            const { label, variant, Icon } = states[source.state];
            return (
              <li key={source.id}>
                <div className="ckm-target">
                  <span className="ckm-target__name">{source.name}</span>
                  <span className="ckm-caption">
                    {source.type}
                    {source.detail && ` · ${source.detail}`}
                    {source.capturedAt && ` · Captured ${source.capturedAt}`}
                  </span>
                  {source.excerpt && (
                    <details className="ckm-disclosure">
                      <summary>
                        Show excerpt<span className="ckm-sr-only"> from {source.name}</span>
                      </summary>
                      <blockquote className="ckm-excerpt">{source.excerpt}</blockquote>
                    </details>
                  )}
                </div>
                <Tag variant={variant}>
                  <Icon className="ckm-icon ckm-icon--sm" aria-hidden="true" />
                  {label}
                </Tag>
              </li>
            );
          })}
        </ul>
      )}
      {provenance.length > 0 && (
        <details className="ckm-disclosure ckm-evidence__provenance">
          <summary>How this was established</summary>
          <ProvenanceTrail steps={provenance} />
        </details>
      )}
    </Panel>
  );
});
