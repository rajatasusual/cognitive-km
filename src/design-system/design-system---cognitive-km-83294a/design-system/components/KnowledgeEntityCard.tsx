import { forwardRef, type ForwardedRef, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";
import type { EntityKind, KnowledgeStatus } from "../lib/types";
import { EntityTypeLabel } from "./EntityTypeLabel";
import { StatusTag } from "./StatusTag";

export interface KnowledgeEntityCardProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "onClick" | "children"> {
  kind: EntityKind | (string & {});
  title: string;
  summary?: string;
  /** Where the entity sits, e.g. its project or workstream. */
  context?: string;
  /** Defaults to unknown, so a missing status never looks verified. */
  status?: KnowledgeStatus;
  owner?: string;
  updatedAt?: string;
  /** Date the knowledge takes effect, already formatted for display. */
  effectiveFrom?: string;
  /** Name of the entity that replaced this one. */
  supersededBy?: string;
  /** Number of recorded relationships. */
  relationships?: number;
  selected?: boolean;
  /** Makes the card a button. Without it the card is a static article. */
  onClick?: () => void;
}

/** The consistent identity of a knowledge object: type, title, status, owner and links. */
export const KnowledgeEntityCard = forwardRef<HTMLElement, KnowledgeEntityCardProps>(function KnowledgeEntityCard(
  {
    kind,
    title,
    summary,
    context,
    status = "unknown",
    owner,
    updatedAt,
    effectiveFrom,
    supersededBy,
    relationships = 0,
    selected = false,
    onClick,
    className,
    ...rest
  },
  ref,
) {
  const classes = cx("ckm-entity", selected && "ckm-entity--selected", className);
  const content = (
    <>
      <span className="ckm-entity__identity">
        <EntityTypeLabel kind={kind} />
        <StatusTag status={status} />
      </span>
      <span className="ckm-entity__title">{title}</span>
      {context && <span className="ckm-caption">In {context}</span>}
      {summary && <span className="ckm-entity__summary">{summary}</span>}
      {supersededBy && <span className="ckm-entity__summary">Superseded by {supersededBy}</span>}
      <span className="ckm-entity__meta">
        {owner && <span>Owner: {owner}</span>}
        {updatedAt && <span>Updated: {updatedAt}</span>}
        {effectiveFrom && <span>Effective from: {effectiveFrom}</span>}
        <span>
          {relationships} {relationships === 1 ? "relationship" : "relationships"}
        </span>
      </span>
    </>
  );
  return onClick ? (
    <button
      ref={ref as ForwardedRef<HTMLButtonElement>}
      type="button"
      className={classes}
      aria-pressed={selected}
      onClick={onClick}
      {...rest}
    >
      {content}
    </button>
  ) : (
    <article ref={ref} className={classes} {...rest}>
      {content}
    </article>
  );
});
