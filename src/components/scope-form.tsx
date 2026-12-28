import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { linesToList } from "@/lib/km";
import { cleanScope, SCOPE_DIMENSIONS, type ScopeDefinition, type ScopeDimension } from "@/lib/km-governance";

export interface ScopeDraft {
  statement: string;
  dimensions: Record<ScopeDimension, string>;
  from: string;
  to: string;
}

const LONG: readonly ScopeDimension[] = ["exclusions", "assumptions"];

export function emptyScopeDraft(scope?: ScopeDefinition | null): ScopeDraft {
  const dimensions = Object.fromEntries(
    SCOPE_DIMENSIONS.map(({ key }) => [key, (scope?.[key] ?? []).join("\n")]),
  ) as Record<ScopeDimension, string>;
  return {
    statement: scope?.statement ?? "",
    dimensions,
    from: scope?.time_period?.from ?? "",
    to: scope?.time_period?.to ?? "",
  };
}

export function scopeFromDraft(draft: ScopeDraft): unknown {
  return cleanScope({
    statement: draft.statement,
    dimensions: Object.fromEntries(
      SCOPE_DIMENSIONS.map(({ key }) => [key, linesToList(draft.dimensions[key])]),
    ) as Record<ScopeDimension, string[]>,
    from: draft.from || undefined,
    to: draft.to || undefined,
  });
}

export function ScopeForm({ draft, onChange, idPrefix }: { draft: ScopeDraft; onChange: (next: ScopeDraft) => void; idPrefix: string }) {
  const setDimension = (key: ScopeDimension, value: string) =>
    onChange({ ...draft, dimensions: { ...draft.dimensions, [key]: value } });
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5">
        <Label htmlFor={`${idPrefix}-statement`}>Where and when it holds</Label>
        <Textarea
          id={`${idPrefix}-statement`}
          rows={3}
          value={draft.statement}
          onChange={(e) => onChange({ ...draft, statement: e.target.value })}
          placeholder="In plain words: the setting, period and conditions this was shown in"
        />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {SCOPE_DIMENSIONS.filter(({ key }) => !LONG.includes(key)).map(({ key, label }) => (
          <div key={key} className="grid gap-1.5">
            <Label htmlFor={`${idPrefix}-${key}`}>{label}</Label>
            <Input
              id={`${idPrefix}-${key}`}
              value={draft.dimensions[key]}
              onChange={(e) => setDimension(key, e.target.value)}
            />
          </div>
        ))}
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-from`}>Period from</Label>
          <Input id={`${idPrefix}-from`} type="date" value={draft.from} onChange={(e) => onChange({ ...draft, from: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-to`}>Period to</Label>
          <Input id={`${idPrefix}-to`} type="date" value={draft.to} onChange={(e) => onChange({ ...draft, to: e.target.value })} />
        </div>
      </div>
      {SCOPE_DIMENSIONS.filter(({ key }) => LONG.includes(key)).map(({ key, label }) => (
        <div key={key} className="grid gap-1.5">
          <Label htmlFor={`${idPrefix}-${key}`}>{label} (one per line)</Label>
          <Textarea id={`${idPrefix}-${key}`} rows={2} value={draft.dimensions[key]} onChange={(e) => setDimension(key, e.target.value)} />
        </div>
      ))}
    </div>
  );
}
