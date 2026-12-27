import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Button as CognitiveButton } from "@/design-system/design-system---cognitive-km-83294a";

// Compatibility for existing callers: behaviour stays intact; the library owns the skin.
type Variant = "default" | "destructive" | "outline" | "secondary" | "ghost" | "link";
type Size = "default" | "xs" | "sm" | "lg" | "icon" | "icon-xs" | "icon-sm" | "icon-lg";
const variants = { default: "primary", destructive: "danger", outline: "secondary", secondary: "secondary", ghost: "ghost", link: "ghost" } as const;
function compact(size?: Size | null) { return size === "sm" || size === "xs" || size === "icon-xs" || size === "icon-sm"; }
// Only placement passes through to a design-system button, not old visual overrides.
function placement(value?: string) { return value?.split(/\s+/).filter((c) => /^(?:w-full|flex-1|shrink-0|self-|justify-self-|col-span-|row-span-|(?:sm:|md:|lg:)?(?:m[trblxy]?)-)/.test(c)).join(" "); }
export function buttonVariants({ variant = "default", size = "default", className }: { variant?: Variant | null; size?: Size | null; className?: string } = {}) {
  return ["ckm-button", `ckm-button--${variants[variant ?? "default"]}`, `ckm-button--${compact(size) ? "sm" : "md"}`, size?.startsWith("icon") ? `km-icon-button${compact(size) ? "--sm" : ""}` : "", placement(className)].filter(Boolean).join(" ");
}
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant | null; size?: Size | null; asChild?: boolean; }
const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "default", size = "default", asChild = false, type = "button", ...props }, ref) => {
    if (asChild) return <Slot ref={ref} className={buttonVariants({ variant, size, ...(className ? { className } : {}) })} {...props} />;
    return <CognitiveButton ref={ref} type={type} variant={variants[variant ?? "default"]} size={compact(size) ? "sm" : "md"} className={[placement(className), size?.startsWith("icon") ? `km-icon-button${compact(size) ? "--sm" : ""}` : ""].filter(Boolean).join(" ")} {...props} />;
  },
);
Button.displayName = "Button";
export { Button };
