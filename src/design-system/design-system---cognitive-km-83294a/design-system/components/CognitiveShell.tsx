import {
  forwardRef,
  useId,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";
import { Button } from "./Button";

export interface CognitiveShellProps extends HTMLAttributes<HTMLDivElement> {
  brand?: string;
  /** The active client, programme or project. Stays visible at every size. */
  context: string;
  /** Usually an ArchitectureNav. */
  navigation: ReactNode;
  children: ReactNode;
  /** Usually a ContextPanel. Opens from a button on tablet and mobile. */
  rightPanel?: ReactNode;
  /** Controls at the end of the top bar. */
  actions?: ReactNode;
}

/** Page frame with persistent context, navigation, content and an optional context panel. */
export const CognitiveShell = forwardRef<HTMLDivElement, CognitiveShellProps>(function CognitiveShell(
  { brand = "Cognitive KM", context, navigation, children, rightPanel, actions, className, ...rest },
  ref,
) {
  const id = useId();
  const [navOpen, setNavOpen] = useState(false);
  const [contextOpen, setContextOpen] = useState(false);

  const mainRef = useRef<HTMLElement>(null);
  const navToggleRef = useRef<HTMLButtonElement>(null);
  const contextToggleRef = useRef<HTMLButtonElement>(null);

  const focusMain = (event: MouseEvent) => {
    event.preventDefault();
    mainRef.current?.focus();
  };
  // Closing hides the chosen item, so focus moves on to the content it opened.
  const closeAfterChoice = (event: MouseEvent<HTMLDivElement>) => {
    if (!navOpen || !(event.target as HTMLElement).closest("a, button")) return;
    setNavOpen(false);
    mainRef.current?.focus();
  };
  const closeNavOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !navOpen) return;
    setNavOpen(false);
    navToggleRef.current?.focus();
  };
  const closeContextOnEscape = (event: KeyboardEvent) => {
    if (event.key !== "Escape" || !contextOpen) return;
    setContextOpen(false);
    contextToggleRef.current?.focus();
  };

  return (
    <div ref={ref} className={cx("ckm-root ckm-shell", className)} {...rest}>
      <a className="ckm-skip" href={`#${id}-main`} onClick={focusMain}>
        Skip to content
      </a>
      <div className="ckm-shell__bar">
        <span className="ckm-shell__brand">{brand}</span>
        <span className="ckm-shell__context">{context}</span>
        <div className="ckm-shell__actions">
          {actions}
          <Button
            ref={navToggleRef}
            size="sm"
            className="ckm-shell__toggle--nav"
            aria-expanded={navOpen}
            aria-controls={`${id}-nav`}
            onClick={() => setNavOpen((open) => !open)}
            onKeyDown={closeNavOnEscape}
          >
            <interfaceIcons.Menu className="ckm-icon" aria-hidden="true" />
            Menu
          </Button>
          {rightPanel && (
            <Button
              ref={contextToggleRef}
              size="sm"
              className="ckm-shell__toggle--context"
              aria-expanded={contextOpen}
              aria-controls={`${id}-context`}
              onClick={() => setContextOpen((open) => !open)}
              onKeyDown={closeContextOnEscape}
            >
              <interfaceIcons.PanelRight className="ckm-icon" aria-hidden="true" />
              Context
            </Button>
          )}
        </div>
      </div>
      <div className={cx("ckm-shell__body", Boolean(rightPanel) && "ckm-shell__body--with-context")}>
        <div
          id={`${id}-nav`}
          className={cx("ckm-shell__nav", navOpen && "ckm-shell__nav--open")}
          onClick={closeAfterChoice}
          onKeyDown={closeNavOnEscape}
        >
          {navigation}
        </div>
        {rightPanel && (
          <aside
            id={`${id}-context`}
            aria-label="Context"
            className={cx("ckm-shell__aside", contextOpen && "ckm-shell__aside--open")}
            onKeyDown={closeContextOnEscape}
          >
            {rightPanel}
          </aside>
        )}
        <main ref={mainRef} id={`${id}-main`} tabIndex={-1} className="ckm-shell__main">
          {children}
        </main>
      </div>
    </div>
  );
});
