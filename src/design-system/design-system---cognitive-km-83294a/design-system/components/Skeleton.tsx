import { forwardRef, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";

export type SkeletonVariant = "text" | "card" | "rows";

export interface SkeletonProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Shape of the content being loaded. */
  variant?: SkeletonVariant;
  /** Number of lines or rows. The card shape ignores this. */
  count?: number;
  /** Announced to assistive technology. */
  label?: string;
}

/** Holds the layout while knowledge loads. */
export const Skeleton = forwardRef<HTMLDivElement, SkeletonProps>(function Skeleton(
  { variant = "text", count = 3, label = "Loading knowledge", className, ...rest },
  ref,
) {
  return (
    <div ref={ref} role="status" className={cx("ckm-skeleton", `ckm-skeleton--${variant}`, className)} {...rest}>
      <span className="ckm-sr-only">{label}</span>
      {variant === "card" ? (
        <>
          <div className="ckm-skeleton__bar ckm-skeleton__bar--short" />
          <div className="ckm-skeleton__bar ckm-skeleton__bar--title" />
          <div className="ckm-skeleton__bar" />
          <div className="ckm-skeleton__bar ckm-skeleton__bar--short" />
        </>
      ) : (
        Array.from({ length: count }, (_, index) => (
          <div
            key={index}
            className={cx(
              "ckm-skeleton__bar",
              variant === "rows" && "ckm-skeleton__row",
              variant === "text" && index === count - 1 && "ckm-skeleton__bar--short",
            )}
          />
        ))
      )}
    </div>
  );
});
