import { useId, useState, type ComponentProps, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Panel } from "@/design-system/design-system---cognitive-km-83294a";

type PanelProps = ComponentProps<typeof Panel>;

interface CollapsiblePanelProps extends Omit<PanelProps, "title"> {
  title: string;
  defaultOpen?: boolean;
  /** Set together with onOpenChange to control the section from outside. */
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean) => void) | undefined;
  /** One line shown while the section is closed, saying what is inside. */
  hint?: ReactNode;
  /** Draws no surface of its own; for wrapping a library panel that already has one. */
  bare?: boolean;
}

/** A section that folds away. Its content stays mounted, so forms keep what was typed. */
export function CollapsiblePanel({
  title,
  defaultOpen = false,
  open: controlled,
  onOpenChange,
  hint,
  bare = false,
  actions,
  headingLevel = 2,
  children,
  className,
  ...rest
}: CollapsiblePanelProps) {
  const [inner, setInner] = useState(defaultOpen);
  const open = controlled ?? inner;
  const bodyId = useId();
  const toggle = (
    <Button
      variant="ghost"
      size="sm"
      aria-expanded={open}
      aria-controls={bodyId}
      aria-label={`${open ? "Hide" : "Show"}: ${title}`}
      onClick={() => {
        setInner(!open);
        onOpenChange?.(!open);
      }}
    >
      {open ? "Hide" : "Show"}
    </Button>
  );
  const controls = (
    <span className="flex flex-wrap items-center gap-(--ckm-space-2)">
      {actions}
      {toggle}
    </span>
  );
  const body = (
    <>
      <div id={bodyId} hidden={!open}>
        {children}
      </div>
      {!open && hint ? <p className="ckm-caption">{hint}</p> : null}
    </>
  );
  if (bare) {
    const Heading = `h${headingLevel}` as const;
    return (
      // Closed, it takes the shared panel surface; open, the library panel inside supplies it.
      <section className={[open ? "" : "ckm-panel ckm-panel--default ckm-panel--padding-md", className].filter(Boolean).join(" ")} id={rest.id}>
        <div className="ckm-panel__header">
          <Heading className="ckm-subheading">{title}</Heading>
          {controls}
        </div>
        {body}
      </section>
    );
  }
  return (
    <Panel title={title} headingLevel={headingLevel} actions={controls} className={className} {...rest}>
      {body}
    </Panel>
  );
}

/** Shows the first few entries of a long list, with one control to see the rest. */
export function LimitedList<T>({
  items,
  limit = 5,
  noun,
  children,
}: {
  items: T[];
  limit?: number;
  /** Plural name of what is listed, e.g. "connections". */
  noun: string;
  children: (item: T) => ReactNode;
}) {
  const [all, setAll] = useState(false);
  const shown = all ? items : items.slice(0, limit);
  return (
    <>
      <ul className="grid gap-(--ckm-space-3)">{shown.map(children)}</ul>
      {items.length > limit ? (
        <div className="mt-(--ckm-space-3)">
          <Button variant="ghost" size="sm" onClick={() => setAll(!all)}>
            {all ? `Show the first ${limit} only` : `Show all ${items.length} ${noun}`}
          </Button>
        </div>
      ) : null}
    </>
  );
}
