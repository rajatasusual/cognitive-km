import { forwardRef, useId, type HTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import type { HeadingLevel } from "../lib/types";

export type PanelVariant = "default" | "muted" | "raised";
export type PanelPadding = "none" | "md" | "lg";

export interface PanelProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  variant?: PanelVariant;
  padding?: PanelPadding;
  /** Visible heading, which also names the region for assistive technology. */
  title?: ReactNode;
  headingLevel?: HeadingLevel;
  /** Controls or metadata aligned with the heading. */
  actions?: ReactNode;
}

/** Bordered surface that groups one topic. */
export const Panel = forwardRef<HTMLElement, PanelProps>(function Panel(
  { variant = "default", padding = "md", title, headingLevel = 3, actions, className, children, ...rest },
  ref,
) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      ref={ref}
      className={cx("ckm-panel", `ckm-panel--${variant}`, `ckm-panel--padding-${padding}`, className)}
      aria-labelledby={title ? titleId : undefined}
      {...rest}
    >
      {(title || actions) && (
        <div className="ckm-panel__header">
          {title && (
            <Heading id={titleId} className="ckm-subheading">
              {title}
            </Heading>
          )}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
});
