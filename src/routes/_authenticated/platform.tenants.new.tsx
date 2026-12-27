import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { TextField } from "@/components/admin/fields";
import { DetailsFields, GovernanceFields, SettingsFields } from "@/components/admin/tenant-forms";
import { DetailList, PageHeader } from "@/components/admin/workspace";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { adminHead, isEmail, isSlug, normaliseEmail, slugify, tenantGovernanceSchema, tenantSettingsSchema, type TenantDetails } from "@/lib/admin-rules";
import { createTenant } from "@/lib/admin.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/platform/tenants/new")({
  head: () => adminHead("Create organisation", "Set up a new organisation, its configuration and its first Admin."),
  component: CreateTenant,
});

const STEPS = ["Organisation details", "Configuration", "Primary administrator", "Governance", "Review and activate"] as const;

function CreateTenant() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const create = useServerFn(createTenant);
  const [step, setStep] = useState(0);
  const [details, setDetails] = useState<TenantDetails>({ name: "", tenant_type: "", industry: "", country: "", region: "", contact_name: "", contact_email: "", description: "" });
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [settings, setSettings] = useState(() => tenantSettingsSchema.parse({}));
  const [governance, setGovernance] = useState(() => tenantGovernanceSchema.parse({}));
  const [admin, setAdmin] = useState({ email: "", fullName: "", designation: "" });
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function problem(at: number): string | null {
    if (at === 0) {
      if (details.name.trim().length < 2) return "Enter the organisation name.";
      if (!isSlug(slug)) return "The identifier needs 3–50 lowercase letters, digits or hyphens.";
      if (details.contact_email && !isEmail(details.contact_email.trim())) return "The contact email is not valid.";
    }
    if (at === 2 && !isEmail(normaliseEmail(admin.email))) return "Enter the primary Admin's email address.";
    return null;
  }

  function next() {
    const p = problem(step);
    setError(p);
    if (!p) setStep(step + 1);
  }

  async function submit(activate: boolean) {
    setBusy(true);
    setError(null);
    const res = await create({ data: { details, slug, settings, governance, admin, activate } }).catch(() => ({ ok: false as const, error: "The request did not reach the server." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast.success(
      `${details.name} ${activate ? "created and activated" : "saved as a draft"}. ${res.adminMode === "added" ? "The Admin already has an account and now has access." : "The Admin will get access when they first sign in with that email."}`,
    );
    await queryClient.invalidateQueries({ queryKey: ["admin"] });
    await navigate({ to: "/platform/tenants/$id", params: { id: res.id } });
  }

  return (
    <div>
      <PageHeader title="Create organisation" description="Five steps. Nothing is saved until the last one." actions={<Button asChild variant="outline"><Link to="/platform/tenants">Cancel</Link></Button>} />
      <ol className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {STEPS.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={cn("flex items-center gap-2", i === step ? "font-medium text-foreground" : "text-muted-foreground")}>
            <span className={cn("flex size-6 items-center justify-center rounded-full border font-mono text-xs", i <= step ? "border-primary text-primary" : "border-border")}>{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
      <div className="rounded-md border border-border bg-card p-5">
        <h2 className="mb-4 text-xl">{STEPS[step]}</h2>
        {step === 0 ? (
          <div className="grid gap-4">
            <DetailsFields
              value={details}
              onChange={(v) => {
                setDetails(v);
                if (!slugTouched) setSlug(slugify(v.name));
              }}
            />
            <TextField id="t-slug" label="Unique identifier" required value={slug} onChange={(v) => { setSlugTouched(true); setSlug(v.toLowerCase()); }} hint="Lowercase letters, digits and hyphens. It cannot be changed later." />
          </div>
        ) : null}
        {step === 1 ? <SettingsFields value={settings} onChange={setSettings} /> : null}
        {step === 2 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField id="a-name" label="Admin name" value={admin.fullName} onChange={(v) => setAdmin({ ...admin, fullName: v })} />
            <TextField id="a-email" label="Email address" type="email" required value={admin.email} onChange={(v) => setAdmin({ ...admin, email: v })} />
            <TextField id="a-desig" label="Designation" value={admin.designation} onChange={(v) => setAdmin({ ...admin, designation: v })} />
            <p className="text-sm text-muted-foreground sm:col-span-2">
              Initial role: <strong className="text-foreground">Admin</strong>. No password is created. The person gets access when they sign in with this email using Google or Lovable. Invitation emails are not sent automatically yet, so tell them to sign in.
            </p>
          </div>
        ) : null}
        {step === 3 ? <GovernanceFields value={governance} onChange={setGovernance} /> : null}
        {step === 4 ? (
          <div className="grid gap-5">
            <DetailList
              items={[
                ["Organisation", details.name],
                ["Identifier", <span key="s" className="font-mono text-xs">{slug}</span>],
                ["Type / industry", [details.tenant_type, details.industry].filter(Boolean).join(" · ")],
                ["Country / region", [details.country, details.region].filter(Boolean).join(" · ")],
                ["Primary contact", [details.contact_name, details.contact_email].filter(Boolean).join(" · ")],
                ["Primary Admin", `${admin.fullName ? `${admin.fullName} · ` : ""}${normaliseEmail(admin.email)}`],
                ["Timezone / language", `${settings.timezone} · ${settings.language}`],
                ["Date format / currency", `${settings.date_format} · ${settings.currency}`],
                ["Allocation", `${settings.user_allocation} people · ${settings.storage_gb} GB`],
                ["Modules", settings.modules.join(", ")],
                ["AI capabilities", settings.ai_capabilities.join(", ")],
                ["Retention", `${settings.retention} · ${governance.retention_years} years`],
                ["Authentication", settings.authentication],
                ["Knowledge categories", governance.categories.join(", ")],
                ["Metadata standards", governance.metadata.join(", ")],
                ["Classification levels", governance.classification_levels.join(", ")],
                ["Approval", governance.approval_required ? "Required" : "Not required"],
                ["Default access", governance.default_access],
              ]}
            />
            <div className="flex items-start gap-2 rounded-md border border-border p-3">
              <Checkbox id="confirm-activate" checked={confirmed} onCheckedChange={(c) => setConfirmed(c === true)} />
              <label htmlFor="confirm-activate" className="text-sm">
                I confirm this configuration and want to activate the organisation. Its Admin will be able to work in it straight away.
              </label>
            </div>
          </div>
        ) : null}
        {error ? <p role="alert" className="mt-4 text-sm text-negative">{error}</p> : null}
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          <Button variant="outline" disabled={step === 0 || busy} onClick={() => { setError(null); setStep(step - 1); }}>
            Back
          </Button>
          {step < 4 ? (
            <Button onClick={next}>Continue</Button>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => void submit(false)}>Save as draft</Button>
              <Button disabled={busy || !confirmed} onClick={() => void submit(true)}>{busy ? "Creating…" : "Create and activate"}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
