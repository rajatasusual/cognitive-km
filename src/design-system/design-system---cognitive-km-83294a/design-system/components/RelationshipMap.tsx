import { forwardRef, type ReactNode } from "react";

import type { Relationship } from "../lib/types";
import { Panel, type PanelProps } from "./Panel";
import { RelationshipCanvas } from "./RelationshipCanvas";
import { RelationshipList } from "./RelationshipList";

export interface RelationshipMapProps extends Omit<PanelProps, "onSelect" | "children"> {
  /** Name of the entity the map is centred on. */
  center: string;
  items: Relationship[];
  selectedId?: string;
  /** Makes each connected entity a button. */
  onSelect?: (item: Relationship) => void;
  /** Number of relationships drawn before the rest are summarised. */
  limit?: number;
  /** Shows a button that opens the full list. Always offer the list as an alternative. */
  onViewAll?: () => void;
  /** Supporting text under the map. */
  note?: ReactNode;
}

/** Draws one entity and its labelled relationships. */
export const RelationshipMap = forwardRef<HTMLElement, RelationshipMapProps>(function RelationshipMap(
  {
    center,
    items = [],
    selectedId,
    onSelect,
    limit,
    onViewAll,
    note,
    title = "Knowledge relationships",
    className,
    ...rest
  },
  ref,
) {
  return (
    <Panel ref={ref} title={title} className={className} {...rest}>
      {items.length === 0 ? (
        <RelationshipList items={items} />
      ) : (
        <RelationshipCanvas
          center={center}
          items={items}
          selectedId={selectedId}
          onSelect={onSelect}
          limit={limit}
          onViewAll={onViewAll}
          note={note}
        />
      )}
    </Panel>
  );
});
