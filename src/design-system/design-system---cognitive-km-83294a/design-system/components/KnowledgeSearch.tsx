import { forwardRef, type InputHTMLAttributes } from "react";

import { cx } from "../lib/cx";
import { interfaceIcons } from "../lib/icons";

export interface KnowledgeSearchProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: string;
  onChange: (value: string) => void;
}

/** Controlled search field that works within the current knowledge context. */
export const KnowledgeSearch = forwardRef<HTMLInputElement, KnowledgeSearchProps>(function KnowledgeSearch(
  {
    value = "",
    onChange,
    placeholder = "Search knowledge, entities and evidence…",
    "aria-label": ariaLabel = "Search knowledge",
    className,
    ...rest
  },
  ref,
) {
  return (
    <div className={cx("ckm-search", className)}>
      <interfaceIcons.Search className="ckm-icon ckm-search__icon" aria-hidden="true" />
      <input
        ref={ref}
        type="search"
        className="ckm-input"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        {...rest}
      />
    </div>
  );
});
