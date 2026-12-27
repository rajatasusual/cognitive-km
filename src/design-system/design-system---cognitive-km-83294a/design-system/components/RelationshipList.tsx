import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

import { cx } from "../lib/cx";
import type { Relationship } from "../lib/types";
import { EmptyState } from "./EmptyState";
import { EntityTypeLabel } from "./EntityTypeLabel";
import { RelationshipChip } from "./RelationshipChip";

export interface RelationshipListProps extends Omit<HTMLAttributes<HTMLUListElement>, "onSelect" | "children"> {
  items: Relationship[];
  selectedId?: string;
  /** Makes each row a button. */
  onSelect?: (item: Relationship) => void;
  /** Replaces the default message when there are no items. */
  emptyState?: ReactNode;
}

/** Every relationship as a scannable list; the accessible counterpart to the map. */
export const RelationshipList = forwardRef<HTMLUListElement, RelationshipListProps>(function RelationshipList(
  { items = [], selectedId, onSelect, emptyState, className, ...rest },
  ref,
) {
  if (items.length === 0) {
    return (
      emptyState ?? (
        <EmptyState title="No relationships recorded yet">
          Links to projects, decisions, risks and sources appear here once they are connected.
        </EmptyState>
      )
    );
  }
  return (
    <ul ref={ref} className={cx("ckm-list", className)} {...rest}>
      {items.map((item) => {
        const selected = item.id === selectedId;
        const classes = cx("ckm-row", selected && "ckm-row--selected");
        const content = (
          <>
            <span className="ckm-target">
              <span className="ckm-target__name">{item.target}</span>
              <EntityTypeLabel kind={item.kind} />
            </span>
            <RelationshipChip verb={item.label} direction={item.direction} status={item.status} />
          </>
        );
        return (
          <li key={item.id}>
            {onSelect ? (
              <button type="button" className={classes} aria-pressed={selected} onClick={() => onSelect(item)}>
                {content}
              </button>
            ) : (
              <div className={classes}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
});
