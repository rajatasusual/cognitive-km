import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export interface FilterPillProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> {
  label: string;
  active?: boolean;
}

/** Compact on/off filter. */
export const FilterPill = forwardRef<HTMLButtonElement, FilterPillProps>(function FilterPill(
  { label, active = false, className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      aria-pressed={active}
      className={cx("ckm-pill", active && "ckm-pill--active", className)}
      {...rest}
    >
      {active && <interfaceIcons.Check className="ckm-icon ckm-icon--sm" aria-hidden="true" />}
      {label}
    </button>
  );
});
