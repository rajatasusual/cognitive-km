import { forwardRef, type OlHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export type ProvenanceStep = {
  label: string;
  detail: string;
  state: "complete" | "current" | "future";
};

export interface ProvenanceTrailProps extends Omit<OlHTMLAttributes<HTMLOListElement>, "children"> {
  steps: ProvenanceStep[];
}

const stateText = { complete: "Complete", current: "Current step", future: "Not started" };

/** How a claim moved from source to validated knowledge. */
export const ProvenanceTrail = forwardRef<HTMLOListElement, ProvenanceTrailProps>(function ProvenanceTrail(
  { steps = [], className, ...rest },
  ref,
) {
  return (
    <ol ref={ref} className={cx("ckm-trail", className)} {...rest}>
      {steps.map((step, index) => (
        <li key={`${step.label}-${index}`} aria-current={step.state === "current" ? "step" : undefined}>
          <span className={cx("ckm-trail__mark", `ckm-trail__mark--${step.state}`)} aria-hidden="true">
            {step.state === "complete" ? <interfaceIcons.Check className="ckm-icon ckm-icon--sm" /> : index + 1}
          </span>
          <div>
            <div className="ckm-trail__label">{step.label}</div>
            <span className="ckm-sr-only">{stateText[step.state]}. </span>
            <span className="ckm-caption">{step.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
});
