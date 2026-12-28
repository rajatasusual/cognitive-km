import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { AuditDetail, auditColumns } from "@/components/admin/audit-view";
import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable } from "@/components/admin/data-table";
import { TextField } from "@/components/admin/fields";
import { DetailsFields, GovernanceFields, SettingsFields } from "@/components/admin/tenant-forms";
import { DetailList, PageHeader, Section, StatGrid } from "@/components/admin/workspace";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TENANT_TRANSITIONS, adminHead, isTenantStatus, tenantStatusPermission, type TenantStatus } from "@/lib/admin-rules";
import { assignTenantAdmin, getTenant, revokeInvitation, setTenantStatus, updateTenant, type AuditRow, type TenantDetail } from "@/lib/admin.functions";
import { formatDay } from "@/lib/km";

export const Route = createFileRoute("/_authenticated/platform/tenants/$id")({
  head: () => adminHead("Organisation", "Details, Admins, usage and audit history of one organisation."),
  component: TenantPage,
});

const ACTIONS: Record<string, { label: string; title: string; text: string; destructive: boolean }> = {
  "draft>active": { label: "Activate", title: "Activate this organisation?", text: "Its Admins and people will be able to work in it.", destructive: false },
  "suspended>active": { label: "Reactivate", title: "Reactivate this organisation?", text: "Its Admins and people regain access. Their data is as they left it.", destructive: false },
  "active>suspended": { label: "Suspend", title: "Suspend this organisation?", text: "Its Admins and people lose access until it is reactivated. No data is deleted.", destructive: true },
  archived: { label: "Archive", title: "Archive this organisation?", text: "Archiving is final: the organisation cannot be reactivated or edited afterwards. Its data is kept, not deleted.", destructive: true },
};

const failed = { ok: false as const, error: "The request did not reach the server." };

function TenantPage() {
  const { id } = Route.useParams();
  const { access } = Route.useRouteContext();
  const can = (p: string) => access.platform.includes(p);
  const queryClient = useQueryClient();
  const tenant = useQuery({ queryKey: ["admin", "tenant", id], queryFn: () => getTenant({ data: { id } }) });
  const changeStatus = useServerFn(setTenantStatus);
  const save = useServerFn(updateTenant);
  const assign = useServerFn(assignTenantAdmin);
  const revoke = useServerFn(revokeInvitation);
  const [target, setTarget] = useState<TenantStatus | null>(null);
  const [draft, setDraft] = useState<TenantDetail | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [admin, setAdmin] = useState({ email: "", fullName: "" });
  const [assigning, setAssigning] = useState(false);
  const [open, setOpen] = useState<AuditRow | null>(null);
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });

  if (tenant.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (tenant.error) return <p role="alert" className="text-sm text-negative">This organisation could not be loaded. <button className="underline" onClick={() => void tenant.refetch()}>Try again</button></p>;
  const t = tenant.data;
  if (!t)
    return (
      <div>
        <h1 className="text-2xl">Organisation not found</h1>
        <Link to="/platform/tenants" className="mt-3 inline-block text-sm text-primary underline">Back to tenant management</Link>
      </div>
    );

  const nextStatuses = isTenantStatus(t.status) ? TENANT_TRANSITIONS[t.status].filter((s) => can(tenantStatusPermission(t.status, s))) : [];
  const actionFor = (s: string) => ACTIONS[s === "archived" ? "archived" : `${t.status}>${s}`];
  const current = target ? actionFor(target) : undefined;
  const m = t.metrics;

  return (
    <div>
      <Link to="/platform/tenants" className="text-sm text-primary underline underline-offset-4">← Tenant management</Link>
      <div className="mt-3">
        <PageHeader
          title={t.name}
          description={`Identifier ${t.slug} · created ${formatDay(t.created_at.slice(0, 10))}`}
          actions={
            <>
              {can("tenant.update.platform") && t.status !== "archived" ? (
                <Button variant="outline" onClick={() => { setEditError(null); setDraft(t); }}>Edit configuration</Button>
              ) : null}
              {nextStatuses.map((s) => (
                <Button key={s} variant={actionFor(s)?.destructive ? "destructive" : "default"} onClick={() => setTarget(s)}>
                  {actionFor(s)?.label ?? s}
                </Button>
              ))}
            </>
          }
        />
      </div>
      <StatusBadge status={t.status} />

      <Section title="Organisation details">
        <DetailList
          items={[
            ["Type", t.tenant_type],
            ["Industry", t.industry],
            ["Country", t.country],
            ["Region", t.region],
            ["Primary contact", t.contact_name],
            ["Contact email", t.contact_email],
            ["Description", t.description],
          ]}
        />
      </Section>

      <Section title="Admins">
        <ul className="divide-y divide-border rounded-md border border-border bg-card text-sm">
          {t.admins.length === 0 && t.invitedAdmins.length === 0 ? <li className="px-4 py-3 text-muted-foreground">No Admin yet. Assign one below.</li> : null}
          {t.admins.map((a) => (
            <li key={a.user_id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <span className="truncate">{a.full_name ? `${a.full_name} · ` : ""}{a.email}</span>
              <StatusBadge status={a.status} />
            </li>
          ))}
          {t.invitedAdmins.map((a) => (
            <li key={a.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3">
              <span className="truncate">{a.email} <span className="text-muted-foreground">· will join when they first sign in</span></span>
              {can("tenant.update.platform") ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void revoke({ data: { tenantId: t.id, id: a.id } })
                      .catch(() => failed)
                      .then(async (r) => {
                        if (!r.ok) return void toast.error(r.error);
                        toast.success("Invitation withdrawn");
                        await refresh();
                      })
                  }
                >
                  Withdraw
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {can("tenant.update.platform") && t.status !== "archived" ? (
          <form
            className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              setAssigning(true);
              void assign({ data: { tenantId: t.id, ...admin } })
                .catch(() => failed)
                .then(async (r) => {
                  setAssigning(false);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success(r.mode === "added" ? "Admin added" : "Admin invited — they join when they first sign in with that email");
                  setAdmin({ email: "", fullName: "" });
                  await refresh();
                });
            }}
          >
            <TextField id="new-admin-email" label="Assign an Admin by email" type="email" required value={admin.email} onChange={(v) => setAdmin({ ...admin, email: v })} />
            <TextField id="new-admin-name" label="Name" value={admin.fullName} onChange={(v) => setAdmin({ ...admin, fullName: v })} />
            <Button type="submit" disabled={assigning}>{assigning ? "Assigning…" : "Assign Admin"}</Button>
          </form>
        ) : null}
      </Section>

      <Section title="Usage">
        <StatGrid
          items={[
            { label: "People", value: m["users"] ?? 0, link: can("user.view.platform") ? <Link to="/platform/users" search={{ tenant: t.id }}>View people</Link> : undefined },
            { label: "Invitations not yet accepted", value: m["invitations_pending"] ?? 0 },
            { label: "Teams", value: m["teams"] ?? 0 },
            { label: "Programmes", value: m["programmes"] ?? 0 },
            { label: "Engagements", value: m["engagements"] ?? 0 },
            { label: "Repositories", value: m["repositories"] ?? 0 },
          ].map(({ link, ...i }) => (link ? { ...i, link } : i))}
        />
      </Section>

      <Section title="Governance status">
        <StatGrid
          items={[
            { label: "Repositories without an owner", value: m["repositories_without_owner"] ?? 0 },
            { label: "Engagements without a repository", value: m["engagements_without_repository"] ?? 0 },
            { label: "Engagements ending within 30 days", value: m["engagements_closing"] ?? 0 },
          ]}
        />
      </Section>

      <Section title="Configuration">
        <DetailList
          items={[
            ["Timezone / language", `${t.settings.timezone} · ${t.settings.language}`],
            ["Date format / currency", `${t.settings.date_format} · ${t.settings.currency}`],
            ["Allocation", `${t.settings.user_allocation} people · ${t.settings.storage_gb} GB`],
            ["Modules", t.settings.modules.join(", ")],
            ["AI capabilities", t.settings.ai_capabilities.join(", ")],
            ["Retention", `${t.settings.retention} · ${t.governance.retention_years} years`],
            ["Authentication", t.settings.authentication],
            ["Knowledge categories", t.governance.categories.join(", ")],
            ["Metadata standards", t.governance.metadata.join(", ")],
            ["Classification levels", t.governance.classification_levels.join(", ")],
            ["Approval", t.governance.approval_required ? "Required" : "Not required"],
            ["Default access", t.governance.default_access],
          ]}
        />
      </Section>

      {can("audit.view.platform") ? (
        <Section title="Audit history" actions={<Link to="/platform/audit" search={{ tenant: t.id }} className="text-sm text-primary underline underline-offset-4">Full history</Link>}>
          <DataTable columns={auditColumns(false)} rows={t.activity} rowKey={(r) => r.id} rowLabel={(r) => r.event_type} onRowClick={setOpen} empty="No recorded activity yet." />
        </Section>
      ) : null}
      <AuditDetail row={open} onClose={() => setOpen(null)} />

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => { if (!o) setTarget(null); }}
        title={current?.title ?? ""}
        description={current?.text ?? ""}
        confirmLabel={current?.label ?? "Confirm"}
        destructive={current?.destructive ?? false}
        {...(target === "archived" ? { requireText: t.slug } : {})}
        onConfirm={async () => {
          if (!target || target === "draft") return;
          const res = await changeStatus({ data: { id: t.id, status: target, confirmed: true } }).catch(() => failed);
          setTarget(null);
          if (!res.ok) return void toast.error(res.error);
          toast.success(`${t.name} is now ${target}`);
          await refresh();
        }}
      />

      <Dialog open={draft !== null} onOpenChange={(o) => { if (!o && !saving) setDraft(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          {draft ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSaving(true);
                setEditError(null);
                const { name, tenant_type, industry, country, region, contact_name, contact_email, description } = draft;
                void save({ data: { id: t.id, details: { name, tenant_type, industry, country, region, contact_name, contact_email, description }, settings: draft.settings, governance: draft.governance } })
                  .catch(() => failed)
                  .then(async (r) => {
                    setSaving(false);
                    if (!r.ok) return setEditError(r.error);
                    toast.success("Configuration saved");
                    setDraft(null);
                    await refresh();
                  });
              }}
            >
              <DialogHeader>
                <DialogTitle>Edit {t.name}</DialogTitle>
                <DialogDescription>The identifier cannot be changed. The previous and new values are written to the audit trail.</DialogDescription>
              </DialogHeader>
              <div className="mt-4 grid gap-6">
                <DetailsFields value={draft} onChange={(v) => setDraft({ ...draft, ...v })} />
                <SettingsFields value={draft.settings} onChange={(v) => setDraft({ ...draft, settings: v })} />
                <GovernanceFields value={draft.governance} onChange={(v) => setDraft({ ...draft, governance: v })} />
              </div>
              {editError ? <p role="alert" className="mt-3 text-sm text-negative">{editError}</p> : null}
              <DialogFooter className="mt-5">
                <Button type="button" variant="outline" disabled={saving} onClick={() => setDraft(null)}>Cancel</Button>
                <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
