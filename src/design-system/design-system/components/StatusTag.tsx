import { forwardRef } from "react";

import { statusIcons } from "../lib/icons";
import { statusLabels, statusVariants } from "../lib/status";
import type { KnowledgeStatus } from "../lib/types";
import { Tag, type TagProps } from "./Tag";

export interface StatusTagProps extends Omit<TagProps, "variant" | "children"> {
  status: KnowledgeStatus;
}

/** States how far a piece of knowledge can be trusted, using an icon and text. */
export const StatusTag = forwardRef<HTMLSpanElement, StatusTagProps>(function StatusTag(
  { status = "unknown", ...rest },
  ref,
) {
  const Icon = statusIcons[status];
  return (
    <Tag ref={ref} variant={statusVariants[status]} {...rest}>
      <Icon className="ckm-icon ckm-icon--sm" aria-hidden="true" />
      {statusLabels[status]}
    </Tag>
  );
});
