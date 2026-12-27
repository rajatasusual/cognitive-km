import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useNavigate, useRouterState } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { accessQuery } from "@/lib/admin-queries";
import { cn } from "@/lib/utils";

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
  const wide = useRouterState({ select: (s) => /^\/(platform|admin)(\/|$)/.test(s.location.pathname) });
  const width = wide ? "max-w-7xl" : "max-w-5xl";
  const isPlatform = access.platform.includes("tenant.view.platform");
  const isAdmin = access.tenants.some((t) => t.permissions.includes("dashboard.view.tenant"));
  const adminLink = "border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground";
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className={cn("mx-auto px-4 sm:px-8", width)}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
            <Link to="/knowledge" className="truncate font-serif text-xl font-medium">
              Cognitive KM
            </Link>
            <div className="flex items-center gap-3">
              <span className="hidden max-w-48 truncate text-xs text-muted-foreground sm:inline">
                {userEmail}
              </span>
              <Button variant="outline" size="sm" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          </div>
          <nav aria-label="Sections" className="-mb-px flex gap-1 overflow-x-auto">
            {NAV.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground hover:text-foreground"
                activeProps={{ className: "border-primary! text-foreground! font-medium" }}
              >
                {item.label}
              </Link>
            ))}
            {isAdmin || isPlatform ? <span aria-hidden="true" className="mx-1 my-2 w-px bg-border" /> : null}
            {isAdmin ? (
              <Link to="/admin" className={adminLink} activeProps={{ className: "border-primary! text-foreground! font-medium" }}>
                Admin
              </Link>
            ) : null}
            {isPlatform ? (
              <Link to="/platform" className={adminLink} activeProps={{ className: "border-primary! text-foreground! font-medium" }}>
                Platform
              </Link>
            ) : null}
          </nav>
        </div>
      </header>
      <main className={cn("mx-auto px-4 py-6 sm:px-8 sm:py-8", width)}>
        <Outlet />
      </main>
    </div>
  );
}
