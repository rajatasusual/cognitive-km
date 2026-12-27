import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export type NoticeVariant = "info" | "warning" | "error";

export interface NoticeProps extends Omit<HTMLAttributes<HTMLDivElement>, "title"> {
  variant?: NoticeVariant;
  title: ReactNode;
  action?: ReactNode;
}

const icons = {
  info: interfaceIcons.Info,
  warning: interfaceIcons.TriangleAlert,
  error: interfaceIcons.OctagonAlert,
};

/** Inline message about the state of the view or an action. */
export const Notice = forwardRef<HTMLDivElement, NoticeProps>(function Notice(
  { variant = "info", title, action, className, children, ...rest },
  ref,
) {
  const Icon = icons[variant];
  return (
    <div
      ref={ref}
      role={variant === "error" ? "alert" : "status"}
      className={cx("ckm-notice", `ckm-notice--${variant}`, className)}
      {...rest}
    >
      <Icon className="ckm-icon ckm-icon--lg" aria-hidden="true" />
      <div>
        <div className="ckm-notice__title">{title}</div>
        {children && <div className="ckm-notice__body">{children}</div>}
        {action && <div className="ckm-notice__action">{action}</div>}
      </div>
    </div>
  );
});
