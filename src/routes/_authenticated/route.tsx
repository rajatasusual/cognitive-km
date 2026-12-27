import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";

import { ArchitectureNav, Button, CognitiveShell } from "@/design-system/design-system---cognitive-km-83294a";
import { supabase } from "@/integrations/supabase/client";
import { accessQuery } from "@/lib/admin-queries";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    // Resolved on the server: what this person may administer, and whether their access is suspended.
    const access = await context.queryClient.ensureQueryData(accessQuery);
    if (access.blocked) throw redirect({ to: "/suspended" });
    return { userEmail: data.user.email ?? "", access };
  },
  component: Shell,
});

const NAV = [
  { to: "/knowledge", label: "Knowledge" },
  { to: "/capture", label: "Capture" },
  { to: "/ask", label: "Ask" },
  { to: "/review", label: "Review" },
  { to: "/history", label: "History" },
] as const;

function Shell() {
  const { userEmail, access } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPlatform = access.platform.includes("tenant.view.platform");
  const isAdmin = access.tenants.some((t) => t.permissions.includes("dashboard.view.tenant"));
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  const items = [...NAV, ...(isAdmin ? [{ to: "/admin" as const, label: "Admin" }] : []), ...(isPlatform ? [{ to: "/platform" as const, label: "Platform" }] : [])];
  return (
    <CognitiveShell
      context={pathname.startsWith("/platform") ? "Platform administration" : pathname.startsWith("/admin") ? "Organisation administration" : `Private knowledge · ${userEmail}`}
      navigation={<ArchitectureNav heading="Sections" items={items.map((item) => ({
        label: item.label,
        href: item.to,
        active: pathname === item.to || pathname.startsWith(`${item.to}/`),
        onClick: (event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          void navigate({ to: item.to });
        },
      }))} />}
      actions={<Button size="sm" onClick={() => void signOut()}>Sign out</Button>}
    >
      <Outlet />
    </CognitiveShell>
  );
}
