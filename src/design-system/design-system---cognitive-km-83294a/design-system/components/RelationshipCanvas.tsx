import type { ReactNode } from "react";

import { cx } from "../lib/cx";
import type { Relationship } from "../lib/types";
import { Button } from "./Button";
import { EntityTypeLabel } from "./EntityTypeLabel";
import { RelationshipChip } from "./RelationshipChip";

export interface RelationshipCanvasProps {
  center: string;
  items: Relationship[];
  selectedId?: string;
  onSelect?: (item: Relationship) => void;
  limit?: number;
  onViewAll?: () => void;
  note?: ReactNode;
}

/** The drawing shared by RelationshipMap and RelationshipExplorer. Not exported from the library. */
export function RelationshipCanvas({
  center,
  items,
  selectedId,
  onSelect,
  limit = 5,
  onViewAll,
  note,
}: RelationshipCanvasProps) {
  const hidden = Math.max(0, items.length - limit);
  return (
    <div className="ckm-map">
      <div className="ckm-map__canvas">
        <div className="ckm-map__center">
          <span className="ckm-eyebrow">Selected entity</span>
          <span className="ckm-target__name">{center}</span>
        </div>
        <ul className="ckm-map__edges">
          {items.slice(0, limit).map((item) => {
            const selected = item.id === selectedId;
            const classes = cx("ckm-edge", selected && "ckm-edge--selected");
            const content = (
              <>
                <span
                  className={cx("ckm-edge__line", item.status !== "verified" && "ckm-edge__line--tentative")}
                >
                  <RelationshipChip verb={item.label} direction={item.direction} status={item.status} />
                </span>
                <span className="ckm-edge__node ckm-target">
                  <span className="ckm-target__name">{item.target}</span>
                  <EntityTypeLabel kind={item.kind} />
                </span>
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
      </div>
      {(hidden > 0 || onViewAll || note) && (
        <div className="ckm-map__note">
          <span className="ckm-caption">
            {hidden > 0 && `${hidden} more not shown. `}
            {note}
          </span>
          {onViewAll && (
            <Button size="sm" onClick={onViewAll}>
              View as list
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
