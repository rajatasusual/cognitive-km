import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, Outlet, redirect, useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (!data.user) throw redirect({ to: "/auth" });
    return { userEmail: data.user.email ?? "" };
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
  const { userEmail } = Route.useRouteContext();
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
        <div className="mx-auto max-w-5xl px-4 sm:px-8">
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
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
        <Outlet />
      </main>
    </div>
  );
}
