import { forwardRef, useId, type HTMLAttributes } from "react";

import { cx } from "../lib/cx";

export interface ConfidenceMeterProps extends Omit<HTMLAttributes<HTMLDivElement>, "children"> {
  /** Score from 0 to 100. Values outside the range are clamped. */
  value: number;
  label?: string;
  /** What the score is based on. Always supply it when the score informs a decision. */
  basis?: string;
}

/** A bounded confidence score and the reason for it. */
export const ConfidenceMeter = forwardRef<HTMLDivElement, ConfidenceMeterProps>(function ConfidenceMeter(
  { value, label = "Confidence", basis, className, ...rest },
  ref,
) {
  const id = useId();
  const safe = Number.isFinite(value) ? Math.round(Math.max(0, Math.min(100, value))) : 0;
  return (
    <div ref={ref} className={cx("ckm-meter", className)} {...rest}>
      <div className="ckm-meter__label">
        <span id={`${id}-label`}>{label}</span>
        <span>{safe}%</span>
      </div>
      <div
        className="ckm-meter__track"
        role="meter"
        aria-labelledby={`${id}-label`}
        aria-describedby={basis ? `${id}-basis` : undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={safe}
        aria-valuetext={`${safe}%`}
      >
        {/* The width is data, not styling, so it cannot come from a token. */}
        <div className="ckm-meter__fill" style={{ width: `${safe}%` }} />
      </div>
      {basis && (
        <span id={`${id}-basis`} className="ckm-caption">
          {basis}
        </span>
      )}
    </div>
  );
});
