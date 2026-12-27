import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { AuditDetail, auditColumns } from "@/components/admin/audit-view";
import { DataTable, TableToolbar } from "@/components/admin/data-table";
import { PageHeader, Section, StatGrid } from "@/components/admin/workspace";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";
import { listTenants, platformDashboard, type AuditRow } from "@/lib/admin.functions";
import { downloadCsv } from "@/lib/csv";

export const Route = createFileRoute("/_authenticated/platform/")({
  validateSearch: adminSearch,
  head: () => adminHead("Platform dashboard", "Platform-wide organisations, people, governance and activity."),
  component: PlatformDashboard,
});

function PlatformDashboard() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const [open, setOpen] = useState<AuditRow | null>(null);
  const args = { tenantId: search.tenant ?? null, from: search.from ?? null, to: search.to ?? null };
  const dash = useQuery({ queryKey: ["admin", "platform-dashboard", args], queryFn: () => platformDashboard({ data: args }) });
  const tenants = useQuery({ queryKey: ["admin", "tenant-names"], queryFn: () => listTenants({ data: { pageSize: 500 } }) });
  const m = dash.data?.metrics ?? {};
  const n = (k: string) => (dash.data ? (m[k] ?? 0) : "…");

  const overview = [
    { label: "Organisations", value: n("tenants"), link: <Link to="/platform/tenants">Open directory</Link> },
    { label: "Active organisations", value: n("tenants_active"), link: <Link to="/platform/tenants" search={{ status: "active" }}>View active</Link> },
    { label: "Suspended organisations", value: n("tenants_suspended"), link: <Link to="/platform/tenants" search={{ status: "suspended" }}>View suspended</Link> },
    { label: "Draft organisations", value: n("tenants_draft"), link: <Link to="/platform/tenants" search={{ status: "draft" }}>View drafts</Link> },
    { label: "Registered people", value: n("users"), link: <Link to="/platform/users">Open directory</Link> },
    { label: "Signed in during the last 30 days", value: n("users_active_30d") },
    { label: "Invitations not yet accepted", value: n("invitations_pending") },
    { label: "Programmes", value: n("programmes") },
    { label: "Engagements", value: n("engagements") },
    { label: "Repositories", value: n("repositories") },
    { label: "Knowledge items", value: n("knowledge_items") },
    { label: "AI-assisted changes", value: n("ai_interactions") },
  ];
  const security = [
    { label: "Suspended or deactivated accounts", value: n("users_suspended"), link: <Link to="/platform/users" search={{ status: "suspended" }}>View suspended</Link> },
    { label: "Refused actions, last 30 days", value: n("denied_30d"), link: <Link to="/platform/audit" search={{ outcome: "denied" }}>Investigate</Link> },
    { label: "Administrative changes, last 30 days", value: n("admin_changes_30d"), link: <Link to="/platform/audit" search={{ outcome: "success" }}>Review</Link> },
  ];

  return (
    <div>
      <PageHeader
        title="Platform dashboard"
        description="Counts cover every organisation. Knowledge content itself is not visible from here."
        actions={
          <>
            <Button variant="outline" disabled={dash.isFetching} onClick={() => void dash.refetch()}>
              {dash.isFetching ? "Refreshing…" : "Refresh"}
            </Button>
            <Button
              variant="outline"
              disabled={!dash.data}
              onClick={() =>
                downloadCsv(`platform-report-${new Date().toISOString().slice(0, 10)}.csv`, [
                  ["Figure", "Value"],
                  ...[...overview, ...security].map((i) => [i.label, String(i.value)]),
                  ...(dash.data?.health ?? []).map((h) => [`Health: ${h.name}`, h.status]),
                ])
              }
            >
              Export report
            </Button>
          </>
        }
      />
      {dash.error ? (
        <p role="alert" className="text-sm text-negative">The dashboard could not be loaded. Use Refresh to try again.</p>
      ) : null}
      <Section title="Platform overview">
        <StatGrid items={overview} />
      </Section>
      <Section title="Security and governance">
        <StatGrid items={security} />
      </Section>
      <Section title="Platform health">
        <ul className="divide-y divide-border rounded-md border border-border bg-card">
          {(dash.data?.health ?? []).map((h) => (
            <li key={h.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{h.name}</p>
                <p className="truncate text-xs text-muted-foreground">{h.note}</p>
              </div>
              <span className={h.status === "Healthy" ? "font-mono text-xs uppercase text-positive" : "font-mono text-xs uppercase text-negative"}>{h.status}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Only services this platform actually runs are listed. Search indexing, integrations and background jobs are not set up yet.</p>
      </Section>
      <Section title="Platform activity">
        <TableToolbar
          filters={[{ key: "tenant", label: "Organisation", value: search.tenant ?? "", options: (tenants.data?.rows ?? []).map((t) => ({ value: t.id, label: t.name })) }]}
          onFilter={(_k, v) => onSearch({ tenant: v || undefined })}
        >
          <div className="grid gap-1">
            <Label htmlFor="dash-from" className="text-xs text-muted-foreground">From</Label>
            <Input id="dash-from" type="date" className="w-40" value={search.from ?? ""} onChange={(e) => onSearch({ from: e.target.value || undefined })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="dash-to" className="text-xs text-muted-foreground">To</Label>
            <Input id="dash-to" type="date" className="w-40" value={search.to ?? ""} onChange={(e) => onSearch({ to: e.target.value || undefined })} />
          </div>
        </TableToolbar>
        <div className="mt-3">
          <DataTable
            columns={auditColumns(true)}
            rows={dash.data?.activity}
            rowKey={(r) => r.id}
            rowLabel={(r) => r.event_type}
            isLoading={dash.isLoading}
            error={dash.error}
            onRowClick={setOpen}
            empty="No administrative activity in this period."
          />
        </div>
      </Section>
      <AuditDetail row={open} onClose={() => setOpen(null)} />
    </div>
  );
}
