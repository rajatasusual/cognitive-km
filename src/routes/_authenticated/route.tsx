import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";

import { ArchitectureNav, Button, CognitiveShell } from "@/design-system/design-system---cognitive-km-83294a";
import { BackgroundTasks } from "@/components/background-tasks";
import { supabase } from "@/integrations/supabase/client";
import { accessQuery } from "@/lib/admin-queries";
import { pendingReview } from "@/lib/km";
import { objectsQuery, relationshipsQuery } from "@/lib/km-data";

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

// The navigation follows the life of knowledge, rather than the order the screens were built.
const NAV = [
  { to: "/capture", label: "Capture" },
  { to: "/review", label: "Review" },
  { to: "/knowledge", label: "Knowledge" },
  { to: "/ask", label: "Ask" },
  { to: "/history", label: "History" },
  { to: "/help", label: "Help" },
] as const;

function Shell() {
  const { userEmail, access } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPlatform = access.platform.includes("tenant.view.platform");
  const isAdmin = access.tenants.some((t) => t.permissions.includes("dashboard.view.tenant"));
  const knowledgeSection = !pathname.startsWith("/platform") && !pathname.startsWith("/admin");
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: objects = [] } = useQuery({ ...objectsQuery, enabled: knowledgeSection });
  const { data: relationships = [] } = useQuery({ ...relationshipsQuery, enabled: knowledgeSection });
  const reviewCount = pendingReview(objects, relationships).total;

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
      navigation={<ArchitectureNav heading="Knowledge flow" items={items.map((item) => ({
        label: item.label,
        href: item.to,
        active: pathname === item.to || pathname.startsWith(`${item.to}/`),
        ...(item.to === "/review" && reviewCount > 0 ? { count: reviewCount } : {}),
        onClick: (event) => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          void navigate({ to: item.to });
        },
      }))} />}
      actions={<Button size="sm" onClick={() => void signOut()}>Sign out</Button>}
    >
      <BackgroundTasks />
      <Outlet />
    </CognitiveShell>
  );
}
