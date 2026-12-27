import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import type { HeadingLevel } from "../lib/types";

export type Breadcrumb = string | { label: string; href: string };

export interface ContextHeaderProps extends Omit<HTMLAttributes<HTMLElement>, "title" | "children"> {
  /** The knowledge hierarchy, broadest first. It need not match the page address. */
  breadcrumbs: Breadcrumb[];
  title: string;
  description?: string;
  actions?: ReactNode;
  headingLevel?: HeadingLevel;
}

/** Page title placed inside its knowledge context. */
export const ContextHeader = forwardRef<HTMLElement, ContextHeaderProps>(function ContextHeader(
  { breadcrumbs = [], title, description, actions, headingLevel = 1, className, ...rest },
  ref,
) {
  const Heading = `h${headingLevel}` as const;
  return (
    <header ref={ref} className={cx("ckm-header", className)} {...rest}>
      <div className="ckm-header__text">
        {breadcrumbs.length > 0 && (
          <nav aria-label="Knowledge context">
            <ol className="ckm-breadcrumbs">
              {breadcrumbs.map((crumb, index) => (
                <li key={index}>
                  {typeof crumb === "string" ? (
                    crumb
                  ) : (
                    <a className="ckm-link" href={crumb.href}>
                      {crumb.label}
                    </a>
                  )}
                </li>
              ))}
            </ol>
          </nav>
        )}
        <Heading className="ckm-title">{title}</Heading>
        {description && <p className="ckm-body">{description}</p>}
      </div>
      {actions && <div className="ckm-header__actions">{actions}</div>}
    </header>
  );
});
