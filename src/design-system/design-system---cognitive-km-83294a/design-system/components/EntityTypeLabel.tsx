import { forwardRef, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { entityIcons, fallbackEntityIcon } from "../lib/icons";
import type { EntityKind } from "../lib/types";

export interface EntityTypeLabelProps extends Omit<HTMLAttributes<HTMLSpanElement>, "children"> {
  /** A shared entity kind, or a custom one, which receives the generic icon. */
  kind: EntityKind | (string & {});
}

/** Identifies what kind of knowledge object something is. */
export const EntityTypeLabel = forwardRef<HTMLSpanElement, EntityTypeLabelProps>(function EntityTypeLabel(
  { kind, className, ...rest },
  ref,
) {
  const Icon = Object.hasOwn(entityIcons, kind) ? entityIcons[kind as EntityKind] : fallbackEntityIcon;
  return (
    <span ref={ref} className={cx("ckm-eyebrow ckm-type", className)} {...rest}>
      <Icon className="ckm-icon ckm-icon--sm" aria-hidden="true" />
      {kind}
    </span>
  );
});
