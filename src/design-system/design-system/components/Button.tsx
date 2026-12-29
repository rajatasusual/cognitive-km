import { forwardRef, type ButtonHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export type ButtonVariant = "secondary" | "primary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Visual style. Use one primary action per view. */
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks repeat clicks while work is in progress. */
  loading?: boolean;
}

/** Triggers an action. Use a link for navigation. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading = false, disabled, type = "button", className, children, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={cx("ckm-button", `ckm-button--${variant}`, `ckm-button--${size}`, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <interfaceIcons.LoaderCircle className="ckm-icon ckm-button__spinner" aria-hidden="true" />}
      {children}
    </button>
  );
});
