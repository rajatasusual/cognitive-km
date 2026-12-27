import { createFileRoute, Link, Outlet, redirect } from "@tanstack/react-router";

import { Workspace, navLink, navLinkActive } from "@/components/admin/workspace";

export const Route = createFileRoute("/_authenticated/platform")({
  beforeLoad: ({ context }) => {
    // Hides the workspace from people without the role; every operation is checked again on the server.
    if (!context.access.platform.includes("tenant.view.platform")) throw redirect({ to: "/knowledge" });
  },
  component: PlatformLayout,
});

function PlatformLayout() {
  const { access, userEmail } = Route.useRouteContext();
  const can = (p: string) => access.platform.includes(p);
  return (
    <Workspace
      kind="platform"
      title="Platform administration"
      subtitle={userEmail}
      nav={
        <>
          <Link to="/platform" className={navLink} activeProps={navLinkActive} activeOptions={{ exact: true }}>Dashboard</Link>
          <Link to="/platform/tenants" className={navLink} activeProps={navLinkActive}>Tenant management</Link>
          {can("user.view.platform") ? <Link to="/platform/users" className={navLink} activeProps={navLinkActive}>Global users</Link> : null}
          {can("role.view.platform") ? <Link to="/platform/roles" className={navLink} activeProps={navLinkActive}>Roles and permissions</Link> : null}
          {can("audit.view.platform") ? <Link to="/platform/audit" className={navLink} activeProps={navLinkActive}>Audit and compliance</Link> : null}
        </>
      }
    >
      <Outlet />
    </Workspace>
  );
}
