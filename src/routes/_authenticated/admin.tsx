import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";

import { AdminTenantProvider, Workspace, navLink, navLinkActive } from "@/components/admin/workspace";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/_authenticated/admin")({
  beforeLoad: ({ context }) => {
    // Hides the workspace from people without the role; every operation is checked again on the server.
    if (!context.access.tenants.some((t) => t.permissions.includes("dashboard.view.tenant"))) throw redirect({ to: "/knowledge" });
  },
  component: AdminLayout,
});

const STORAGE_KEY = "ckm-admin-organisation";

function AdminLayout() {
  const { access } = Route.useRouteContext();
  const tenants = access.tenants.filter((t) => t.permissions.includes("dashboard.view.tenant"));
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setChosen(window.localStorage.getItem(STORAGE_KEY)), []);
  const current = tenants.find((t) => t.id === chosen) ?? tenants[0];
  const tenant = useMemo(
    () => (current ? { id: current.id, name: current.name, role: current.role, can: (p: string) => current.permissions.includes(p) } : null),
    [current],
  );
  if (!tenant) return null;
  return (
    <AdminTenantProvider value={tenant}>
      <Workspace
        kind="organisation"
        title="Organisation administration"
        subtitle={`${tenant.name} · ${tenant.role}`}
        sidebarExtra={
          tenants.length > 1 ? (
            <Select
              value={tenant.id}
              onValueChange={(v) => {
                window.localStorage.setItem(STORAGE_KEY, v);
                setChosen(v);
              }}
            >
              <SelectTrigger aria-label="Organisation" className="mt-2 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {tenants.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null
        }
        nav={
          <>
            <Link to="/admin" className={navLink} activeProps={navLinkActive} activeOptions={{ exact: true }}>Dashboard</Link>
            <Link to="/admin/organisation" className={navLink} activeProps={navLinkActive}>Organisation</Link>
            {tenant.can("user.view.tenant") ? <Link to="/admin/users" className={navLink} activeProps={navLinkActive}>Users</Link> : null}
            {tenant.can("team.view.tenant") ? <Link to="/admin/teams" className={navLink} activeProps={navLinkActive}>Teams</Link> : null}
            {tenant.can("programme.view.tenant") ? <Link to="/admin/programmes" className={navLink} activeProps={navLinkActive}>Programmes</Link> : null}
            {tenant.can("engagement.view.tenant") ? <Link to="/admin/engagements" className={navLink} activeProps={navLinkActive}>Engagements</Link> : null}
            {tenant.can("repository.view.tenant") ? <Link to="/admin/repositories" className={navLink} activeProps={navLinkActive}>Knowledge repositories</Link> : null}
            {tenant.can("audit.view.tenant") ? <Link to="/admin/audit" className={navLink} activeProps={navLinkActive}>Audit and compliance</Link> : null}
          </>
        }
      >
        <Outlet key={tenant.id} />
      </Workspace>
    </AdminTenantProvider>
  );
}
