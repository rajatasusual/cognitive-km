import { forwardRef, type HTMLAttributes, type MouseEvent, type ReactNode } from "react";

import { cx } from "../lib/cx";

export type NavItem = {
  label: string;
  icon?: ReactNode;
  count?: number;
  active?: boolean;
  /** Renders a link. Combine with onClick to hand the navigation to a router. */
  href?: string;
  onClick?: (event: MouseEvent<HTMLElement>) => void;
};

export interface ArchitectureNavProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  items: NavItem[];
  heading?: string;
}

/** Primary navigation through the knowledge architecture. */
export const ArchitectureNav = forwardRef<HTMLElement, ArchitectureNavProps>(function ArchitectureNav(
  { items = [], heading = "Knowledge architecture", className, ...rest },
  ref,
) {
  return (
    <nav ref={ref} aria-label={heading} className={cx("ckm-nav", className)} {...rest}>
      <div className="ckm-eyebrow ckm-nav__heading">{heading}</div>
      <ul className="ckm-nav__items">
        {items.map((item) => {
          const shared = {
            className: cx("ckm-nav__item", item.active && "ckm-nav__item--active"),
            "aria-current": item.active ? ("page" as const) : undefined,
            onClick: item.onClick,
          };
          const content = (
            <>
              {item.icon}
              <span className="ckm-nav__label">{item.label}</span>
              {item.count !== undefined && <span className="ckm-nav__count">{item.count}</span>}
            </>
          );
          return (
            <li key={item.label}>
              {item.href ? (
                <a href={item.href} {...shared}>
                  {content}
                </a>
              ) : (
                <button type="button" {...shared}>
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
});
