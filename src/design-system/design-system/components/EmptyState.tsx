import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export interface EmptyStateProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  /** What is missing. */
  title: ReactNode;
  /** The next step, usually a Button. */
  action?: ReactNode;
}

/** Explains what belongs in an empty area and how to add it. */
export const EmptyState = forwardRef<HTMLDivElement, EmptyStateProps>(function EmptyState(
  { title, action, className, children, ...rest },
  ref,
) {
  return (
    <div ref={ref} className={cx("ckm-empty", className)} {...rest}>
      <interfaceIcons.Inbox className="ckm-icon ckm-icon--lg" aria-hidden="true" />
      <div>
        <div className="ckm-empty__title">{title}</div>
        {children && <div>{children}</div>}
      </div>
      {action && <div className="ckm-empty__action">{action}</div>}
    </div>
  );
});
