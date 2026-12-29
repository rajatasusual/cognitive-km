import { forwardRef } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons, statusIcons } from "../lib/icons";
import { statusLabels, statusVariants } from "../lib/status";
import type { KnowledgeStatus, RelationshipDirection } from "../lib/types";
import { Tag, type TagProps } from "./Tag";

export interface RelationshipChipProps extends Omit<TagProps, "variant" | "children"> {
  /** Explicit relationship verb, e.g. "informs". */
  verb: string;
  direction?: RelationshipDirection;
  /** Defaults to unknown, so an unlabelled link never looks verified. */
  status?: KnowledgeStatus;
}

/** Names a relationship: its verb, direction and state. */
export const RelationshipChip = forwardRef<HTMLSpanElement, RelationshipChipProps>(function RelationshipChip(
  { verb, direction = "outgoing", status = "unknown", ...rest },
  ref,
) {
  const Arrow = direction === "incoming" ? interfaceIcons.ArrowLeft : interfaceIcons.ArrowRight;
  const StatusIcon = statusIcons[status];
  return (
    <Tag ref={ref} variant={statusVariants[status]} {...rest}>
      <Arrow className="ckm-icon ckm-icon--sm" aria-hidden="true" />
      <span className="ckm-sr-only">{direction}: </span>
      {verb}
      <span className="ckm-chip__status">
        <StatusIcon className="ckm-icon ckm-icon--sm" aria-hidden="true" />
        <span className={cx(status === "verified" && "ckm-sr-only")}>{statusLabels[status]}</span>
      </span>
    </Tag>
  );
});
