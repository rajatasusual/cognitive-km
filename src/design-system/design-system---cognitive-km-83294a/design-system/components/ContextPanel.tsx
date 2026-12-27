import { forwardRef, useId } from "react";

import type { HeadingLevel } from "../lib/types";
import { Panel, type PanelProps } from "./Panel";

export type ContextItem = string | { label: string; value: string };

export interface ContextPanelProps extends Omit<PanelProps, "title" | "actions"> {
  title: string;
  /** Broadest context first: client, programme, project, workstream. */
  context: ContextItem[];
  headingLevel?: HeadingLevel;
}

/** Keeps the active client, programme or project context in view. */
export const ContextPanel = forwardRef<HTMLElement, ContextPanelProps>(function ContextPanel(
  { title, context = [], headingLevel = 3, children, ...rest },
  ref,
) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;
  return (
    <Panel ref={ref} aria-labelledby={titleId} {...rest}>
      <div className="ckm-eyebrow">Context</div>
      <Heading id={titleId} className="ckm-subheading ckm-context__title">
        {title}
      </Heading>
      <ul className="ckm-context__list">
        {context.map((item, index) => (
          <li key={index}>
            {typeof item === "string" ? (
              item
            ) : (
              <>
                <span className="ckm-context__label">{item.label}</span>
                {item.value}
              </>
            )}
          </li>
        ))}
      </ul>
      {children && <div className="ckm-context__body">{children}</div>}
    </Panel>
  );
});
