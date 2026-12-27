import type { ReactNode } from "react";

import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Cell, FieldDef } from "@/lib/admin-rules";
import { label as pretty } from "@/lib/km";

const NONE = "__none";

export function FieldRow({ id, label, hint, required, children }: { id: string; label: string; hint?: string | undefined; required?: boolean | undefined; children: ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? <span className="text-negative"> *</span> : null}
      </Label>
      {children}
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

export function TextField({
  id,
  label,
  value,
  onChange,
  required,
  hint,
  type = "text",
  disabled,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  hint?: string;
  type?: string;
  disabled?: boolean;
}) {
  return (
    <FieldRow id={id} label={label} hint={hint} required={required}>
      <Input id={id} type={type} value={value} required={required} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </FieldRow>
  );
}

export function ChoiceField({
  id,
  label,
  value,
  onChange,
  options,
  required,
  hint,
  noneLabel = "None",
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  required?: boolean;
  hint?: string;
  noneLabel?: string;
}) {
  return (
    <FieldRow id={id} label={label} hint={hint} required={required}>
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? "" : v)}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {required ? null : <SelectItem value={NONE}>{noneLabel}</SelectItem>}
          {required && !value ? <SelectItem value={NONE}>Choose…</SelectItem> : null}
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </FieldRow>
  );
}

export function CheckList({
  legend,
  options,
  value,
  onChange,
  idPrefix,
}: {
  legend: string;
  options: readonly { value: string; label: string; hint?: string }[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  idPrefix: string;
}) {
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{legend}</legend>
      {options.length === 0 ? <p className="text-xs text-muted-foreground">Nothing to choose from yet.</p> : null}
      <div className="grid max-h-56 gap-2 overflow-y-auto rounded-md border border-border p-3">
        {options.map((o) => {
          const id = `${idPrefix}-${o.value}`;
          return (
            <div key={o.value} className="flex items-start gap-2">
              <Checkbox
                id={id}
                checked={value.includes(o.value)}
                onCheckedChange={(c) => onChange(c === true ? [...value, o.value] : value.filter((v) => v !== o.value))}
              />
              <label htmlFor={id} className="text-sm leading-tight">
                {o.label}
                {o.hint ? <span className="block text-xs text-muted-foreground">{o.hint}</span> : null}
              </label>
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Renders one field of an organisation record from its definition. */
export function RecordField({
  field,
  value,
  onChange,
  refOptions,
}: {
  field: FieldDef;
  value: Cell | undefined;
  onChange: (value: Cell) => void;
  refOptions: readonly { id: string; label: string }[];
}) {
  const id = `field-${field.name}`;
  const text = typeof value === "string" ? value : "";
  switch (field.type) {
    case "textarea":
      return (
        <FieldRow id={id} label={field.label} hint={field.hint} required={field.required}>
          <Textarea id={id} rows={3} value={text} onChange={(e) => onChange(e.target.value)} />
        </FieldRow>
      );
    case "select":
      return (
        <ChoiceField id={id} label={field.label} value={text} onChange={onChange} required options={(field.options ?? []).map((o) => ({ value: o, label: pretty(o) }))} />
      );
    case "ref":
      return <ChoiceField id={id} label={field.label} value={text} onChange={(v) => onChange(v || null)} options={refOptions.map((o) => ({ value: o.id, label: o.label }))} />;
    case "multi":
      return (
        <CheckList
          idPrefix={id}
          legend={field.label}
          value={Array.isArray(value) ? value : []}
          onChange={onChange}
          options={refOptions.map((o) => ({ value: o.id, label: o.label }))}
        />
      );
    case "bool":
      return (
        <div className="flex items-center gap-3">
          <Switch id={id} checked={value === true} onCheckedChange={onChange} />
          <Label htmlFor={id}>{field.label}</Label>
        </div>
      );
    case "number":
      return (
        <FieldRow id={id} label={field.label} hint={field.hint} required={field.required}>
          <Input id={id} type="number" min={1} max={120} value={typeof value === "number" ? value : ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))} />
        </FieldRow>
      );
    default:
      return (
        <TextField
          id={id}
          label={field.label}
          type={field.type === "date" ? "date" : "text"}
          value={text}
          onChange={(v) => onChange(field.type === "date" && !v ? null : v)}
          {...(field.required ? { required: true } : {})}
          {...(field.hint ? { hint: field.hint } : {})}
        />
      );
  }
}
