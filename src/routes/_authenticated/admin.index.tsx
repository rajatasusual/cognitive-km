import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { AuditDetail, auditColumns } from "@/components/admin/audit-view";
import { DataTable } from "@/components/admin/data-table";
import { PageHeader, Section, StatGrid, useAdminTenant } from "@/components/admin/workspace";
import { Button } from "@/components/ui/button";
import { adminHead } from "@/lib/admin-rules";
import { tenantDashboard, type AuditRow } from "@/lib/admin.functions";
import { label } from "@/lib/km";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => adminHead("Organisation dashboard", "People, teams, programmes, engagements and repositories in your organisation."),
  component: AdminDashboard,
});

function AdminDashboard() {
  const tenant = useAdminTenant();
  const [open, setOpen] = useState<AuditRow | null>(null);
  const dash = useQuery({ queryKey: ["admin", "tenant-dashboard", tenant.id], queryFn: () => tenantDashboard({ data: { tenantId: tenant.id } }) });
  const m = dash.data?.metrics ?? {};
  const n = (k: string) => (dash.data ? (m[k] ?? 0) : "…");
  const byStatus = Object.entries(dash.data?.engagementsByStatus ?? {});
  return (
    <div>
      <PageHeader
        title={tenant.name}
        description="Figures cover this organisation only."
        actions={<Button variant="outline" disabled={dash.isFetching} onClick={() => void dash.refetch()}>{dash.isFetching ? "Refreshing…" : "Refresh"}</Button>}
      />
      {dash.error ? <p role="alert" className="text-sm text-negative">The dashboard could not be loaded. Use Refresh to try again.</p> : null}
      <Section title="Organisation overview">
        <StatGrid
          items={[
            { label: "People", value: n("users"), link: <Link to="/admin/users">Manage people</Link> },
            { label: "Active people", value: n("users_active"), link: <Link to="/admin/users" search={{ status: "active" }}>View active</Link> },
            { label: "Invitations not yet accepted", value: n("invitations_pending"), link: <Link to="/admin/users">View invitations</Link> },
            { label: "Active teams", value: n("teams"), link: <Link to="/admin/teams">Manage teams</Link> },
            { label: "Programmes", value: n("programmes"), link: <Link to="/admin/programmes">Manage programmes</Link> },
            { label: "Engagements", value: n("engagements"), link: <Link to="/admin/engagements">Manage engagements</Link> },
            { label: "Active repositories", value: n("repositories"), link: <Link to="/admin/repositories">Manage repositories</Link> },
          ]}
        />
      </Section>
      <Section title="Engagement overview">
        <StatGrid
          items={[
            { label: "Active engagements", value: n("engagements_active"), link: <Link to="/admin/engagements" search={{ status: "active" }}>View active</Link> },
            { label: "Ending within 30 days", value: n("engagements_closing") },
            ...byStatus.map(([s, c]) => ({ label: `Engagements: ${label(s).toLowerCase()}`, value: c, link: <Link to="/admin/engagements" search={{ status: s }}>View</Link> })),
          ]}
        />
      </Section>
      <Section title="Governance overview">
        <StatGrid
          items={[
            { label: "Repositories without an owner", value: n("repositories_without_owner"), link: <Link to="/admin/repositories">Assign owners</Link> },
            { label: "Engagements without a repository", value: n("engagements_without_repository"), link: <Link to="/admin/repositories">Create repositories</Link> },
          ]}
        />
        <p className="mt-2 text-xs text-muted-foreground">Knowledge is still private to each person, so approval, review and contribution figures are not shown yet.</p>
      </Section>
      {tenant.can("audit.view.tenant") ? (
        <Section title="Recent administrative activity" actions={<Link to="/admin/audit" className="text-sm text-primary underline underline-offset-4">Full audit trail</Link>}>
          <DataTable columns={auditColumns(false)} rows={dash.data?.activity} rowKey={(r) => r.id} rowLabel={(r) => r.event_type} isLoading={dash.isLoading} onRowClick={setOpen} empty="No recorded activity yet." />
        </Section>
      ) : null}
      <AuditDetail row={open} onClose={() => setOpen(null)} />
    </div>
  );
}
