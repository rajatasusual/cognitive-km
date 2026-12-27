import { forwardRef, useId, useRef, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";
import type { HeadingLevel, Relationship } from "../lib/types";
import { Button } from "./Button";
import { EntityTypeLabel } from "./EntityTypeLabel";
import { Notice } from "./Notice";
import { RelationshipChip } from "./RelationshipChip";

export interface RelationshipDetailProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** Name of the entity the relationship is viewed from. */
  center: string;
  relationship: Relationship;
  headingLevel?: HeadingLevel;
  /** Shows a button that opens the connected entity. */
  onOpen?: (relationship: Relationship) => void;
  /** Shows a confirm button while the relationship is inferred or proposed. */
  onConfirm?: (relationship: Relationship) => void;
  /** Shows a dismiss button while the relationship is inferred or proposed. */
  onDismiss?: (relationship: Relationship) => void;
}

/** Explains one relationship and lets a person confirm or dismiss a suggested one. */
export const RelationshipDetail = forwardRef<HTMLElement, RelationshipDetailProps>(function RelationshipDetail(
  { center, relationship, headingLevel = 3, onOpen, onConfirm, onDismiss, className, ...rest },
  ref,
) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const Heading = `h${headingLevel}` as const;
  const { target, kind, label, direction, status = "unknown", effectiveFrom, rationale, evidence } = relationship;
  const incoming = direction === "incoming";
  const awaiting = status === "inferred" || status === "proposed";

  const confirm = () => {
    onConfirm?.(relationship);
    // The confirm button disappears, so keep the keyboard position in this detail.
    titleRef.current?.focus();
  };

  return (
    <section ref={ref} aria-labelledby={titleId} className={cx("ckm-detail", className)} {...rest}>
      <div className="ckm-detail__identity">
        <div className="ckm-target">
          <Heading ref={titleRef} id={titleId} tabIndex={-1} className="ckm-subheading ckm-detail__title">
            {target}
          </Heading>
          <EntityTypeLabel kind={kind} />
        </div>
        <RelationshipChip verb={label} direction={direction} status={status} />
      </div>
      <dl className="ckm-detail__facts">
        <div>
          <dt>Relationship</dt>
          <dd>
            {incoming ? target : center} <strong>{label}</strong> {incoming ? center : target}
          </dd>
        </div>
        {effectiveFrom && (
          <div>
            <dt>Effective from</dt>
            <dd>{effectiveFrom}</dd>
          </div>
        )}
        {rationale && (
          <div>
            <dt>{status === "inferred" ? "Why AI suggested it" : "Why it was recorded"}</dt>
            <dd>{rationale}</dd>
          </div>
        )}
        <div>
          <dt>Evidence</dt>
          <dd>{evidence ?? "No source linked"}</dd>
        </div>
      </dl>
      {awaiting && (onConfirm || onDismiss) && (
        <Notice
          variant="warning"
          title={status === "inferred" ? "Suggested by AI, not yet confirmed" : "Proposed, not yet accepted"}
          action={
            <div className="ckm-detail__actions">
              {onConfirm && (
                <Button size="sm" onClick={confirm}>
                  Confirm link
                </Button>
              )}
              {onDismiss && (
                <Button size="sm" variant="ghost" onClick={() => onDismiss(relationship)}>
                  Dismiss
                </Button>
              )}
            </div>
          }
        >
          Check the evidence before you decide.
        </Notice>
      )}
      {onOpen && (
        <div>
          <Button size="sm" onClick={() => onOpen(relationship)}>
            Open {kind.toLowerCase()}
          </Button>
        </div>
      )}
    </section>
  );
});
