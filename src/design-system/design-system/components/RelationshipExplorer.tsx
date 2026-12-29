import { forwardRef, useRef, useState, type ReactNode } from "react";

import type { HeadingLevel, Relationship } from "../lib/types";
import { FilterPill } from "./FilterPill";
import { Panel, type PanelProps } from "./Panel";
import { RelationshipCanvas } from "./RelationshipCanvas";
import { RelationshipDetail, type RelationshipDetailProps } from "./RelationshipDetail";
import { RelationshipList } from "./RelationshipList";

export type RelationshipView = "map" | "list";

export interface RelationshipExplorerProps
  extends Omit<PanelProps, "onSelect" | "children" | "actions">,
    Pick<RelationshipDetailProps, "onOpen" | "onConfirm" | "onDismiss"> {
  /** Name of the entity the relationships belong to. */
  center: string;
  items: Relationship[];
  defaultView?: RelationshipView;
  /** Controls the selection. Leave it out to let the explorer manage its own. */
  selectedId?: string | null;
  /** Receives the chosen relationship, or null when the selection is cleared. */
  onSelect?: (item: Relationship | null) => void;
  /** Number of relationships drawn in the map. The list always shows all of them. */
  limit?: number;
  headingLevel?: HeadingLevel;
  /** Replaces the default message when there are no items. */
  emptyState?: ReactNode;
}

/** Map and list of one entity's relationships, with details of the selected one. */
export const RelationshipExplorer = forwardRef<HTMLElement, RelationshipExplorerProps>(function RelationshipExplorer(
  {
    center,
    items = [],
    defaultView = "map",
    selectedId,
    onSelect,
    limit = 5,
    title = "Knowledge relationships",
    headingLevel = 3,
    emptyState,
    onOpen,
    onConfirm,
    onDismiss,
    ...rest
  },
  ref,
) {
  const [view, setView] = useState(defaultView);
  const [ownId, setOwnId] = useState<string | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const activeId = selectedId === undefined ? ownId : selectedId;
  const selected = items.find((item) => item.id === activeId);

  const select = (item: Relationship | null) => {
    setOwnId(item?.id ?? null);
    onSelect?.(item);
  };
  const shared = {
    items,
    selectedId: selected?.id,
    onSelect: (item: Relationship) => select(item.id === selected?.id ? null : item),
  };
  const dismiss = (item: Relationship) => {
    onDismiss?.(item);
    // The dismissed relationship and its button are removed, so return to the map or list.
    bodyRef.current?.focus();
  };

  const open = (item: Relationship) => {
    onOpen?.(item);
    bodyRef.current?.focus();
  };

  return (
    <Panel
      ref={ref}
      title={title}
      headingLevel={headingLevel}
      actions={
        items.length > 0 && (
          <div className="ckm-explorer__views" role="group" aria-label="Relationship view">
            <FilterPill label="Map" active={view === "map"} onClick={() => setView("map")} />
            <FilterPill label="List" active={view === "list"} onClick={() => setView("list")} />
          </div>
        )
      }
      {...rest}
    >
      <div ref={bodyRef} tabIndex={-1} className="ckm-explorer__body">
        {view === "map" && items.length > 0 ? (
          <RelationshipCanvas
            center={center}
            limit={limit}
            note={items.length > limit ? "Open the list to see them all." : undefined}
            {...shared}
          />
        ) : (
          <RelationshipList emptyState={emptyState} {...shared} />
        )}
      </div>
      {selected && (
        <div className="ckm-explorer__detail">
          <RelationshipDetail
            key={selected.id}
            center={center}
            relationship={selected}
            headingLevel={Math.min(4, headingLevel + 1) as HeadingLevel}
            onOpen={onOpen && open}
            onConfirm={onConfirm}
            onDismiss={onDismiss && dismiss}
          />
        </div>
      )}
    </Panel>
  );
});
