import { forwardRef, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";

export type TagVariant =
  "neutral" | "outline" | "info" | "verified" | "inferred" | "review" | "disputed" | "critical";

export interface TagProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: TagVariant;
}

/** Short, non-interactive label. Use StatusTag for a knowledge state. */
export const Tag = forwardRef<HTMLSpanElement, TagProps>(function Tag(
  { variant = "neutral", className, ...rest },
  ref,
) {
  return <span ref={ref} className={cx("ckm-tag", `ckm-tag--${variant}`, className)} {...rest} />;
});
