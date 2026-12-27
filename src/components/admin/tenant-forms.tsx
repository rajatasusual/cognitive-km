import { CheckList, ChoiceField, TextField } from "./fields";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { AI_CAPABILITIES, MODULES, type TenantDetails, type TenantGovernance, type TenantSettings } from "@/lib/admin-rules";

const split = (v: string) => v.split(",").map((s) => s.trim()).filter(Boolean);
const choices = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

export function DetailsFields({ value, onChange }: { value: TenantDetails; onChange: (v: TenantDetails) => void }) {
  const set = (k: keyof TenantDetails) => (v: string) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField id="t-name" label="Organisation name" value={value.name} onChange={set("name")} required />
      <TextField id="t-type" label="Organisation type" value={value.tenant_type} onChange={set("tenant_type")} hint="For example: client, internal practice, partner" />
      <TextField id="t-industry" label="Industry" value={value.industry} onChange={set("industry")} />
      <TextField id="t-country" label="Country" value={value.country} onChange={set("country")} />
      <TextField id="t-region" label="Region" value={value.region} onChange={set("region")} />
      <TextField id="t-contact" label="Primary contact" value={value.contact_name} onChange={set("contact_name")} />
      <TextField id="t-contact-email" label="Contact email" type="email" value={value.contact_email} onChange={set("contact_email")} />
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor="t-description">Organisation description</Label>
        <Textarea id="t-description" rows={3} value={value.description} onChange={(e) => set("description")(e.target.value)} />
      </div>
    </div>
  );
}

export function SettingsFields({ value, onChange }: { value: TenantSettings; onChange: (v: TenantSettings) => void }) {
  const set = <K extends keyof TenantSettings>(k: K, v: TenantSettings[K]) => onChange({ ...value, [k]: v });
  const whole = (v: string) => Math.max(1, Math.round(Number(v) || 1));
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField id="s-tz" label="Timezone" value={value.timezone} onChange={(v) => set("timezone", v)} />
      <TextField id="s-lang" label="Default language" value={value.language} onChange={(v) => set("language", v)} />
      <ChoiceField id="s-date" label="Date format" required value={value.date_format} onChange={(v) => set("date_format", v)} options={choices(["DD MMM YYYY", "DD/MM/YYYY", "MM/DD/YYYY", "YYYY-MM-DD"])} />
      <TextField id="s-cur" label="Currency" value={value.currency} onChange={(v) => set("currency", v)} />
      <TextField id="s-users" label="User allocation" type="number" value={String(value.user_allocation)} onChange={(v) => set("user_allocation", whole(v))} />
      <TextField id="s-storage" label="Storage allocation (GB)" type="number" value={String(value.storage_gb)} onChange={(v) => set("storage_gb", whole(v))} />
      <CheckList idPrefix="s-mod" legend="Enabled modules" options={choices(MODULES)} value={value.modules} onChange={(v) => set("modules", v)} />
      <CheckList idPrefix="s-ai" legend="Enabled AI capabilities" options={choices(AI_CAPABILITIES)} value={value.ai_capabilities} onChange={(v) => set("ai_capabilities", v)} />
      <ChoiceField id="s-ret" label="Retention policy" required value={value.retention} onChange={(v) => set("retention", v)} options={choices(["Keep until archived", "Review after the retention period", "Delete only through an approved destruction process"])} />
      <ChoiceField id="s-auth" label="Authentication requirement" required value={value.authentication} onChange={(v) => set("authentication", v)} options={choices(["Google or Lovable sign-in"])} hint="Only sign-in methods that are set up on this platform are offered." />
    </div>
  );
}

export function GovernanceFields({ value, onChange }: { value: TenantGovernance; onChange: (v: TenantGovernance) => void }) {
  const set = <K extends keyof TenantGovernance>(k: K, v: TenantGovernance[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField id="g-cat" label="Default knowledge categories" value={value.categories.join(", ")} onChange={(v) => set("categories", split(v))} hint="Separate with commas" />
      <TextField id="g-meta" label="Metadata standards" value={value.metadata.join(", ")} onChange={(v) => set("metadata", split(v))} hint="Separate with commas" />
      <TextField id="g-class" label="Document classification levels" value={value.classification_levels.join(", ")} onChange={(v) => set("classification_levels", split(v))} hint="Separate with commas, least to most restricted" />
      <ChoiceField id="g-access" label="Default access policy" required value={value.default_access} onChange={(v) => set("default_access", v)} options={choices(["Private to the contributor"])} hint="Knowledge is private to each person in this version." />
      <TextField id="g-ret" label="Data retention (years)" type="number" value={String(value.retention_years)} onChange={(v) => set("retention_years", Math.min(100, Math.max(1, Math.round(Number(v) || 1))))} />
      <div className="flex items-center gap-3 self-end pb-2">
        <Switch id="g-approval" checked={value.approval_required} onCheckedChange={(c) => set("approval_required", c)} />
        <Label htmlFor="g-approval">Knowledge needs approval before it counts as approved</Label>
      </div>
    </div>
  );
}
