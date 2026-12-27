import { useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { adminHead } from "@/lib/admin-rules";

export const Route = createFileRoute("/suspended")({
  head: () => adminHead("Access suspended", "Your access to Cognitive KM is currently suspended."),
  component: SuspendedPage,
});

function SuspendedPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-5">
      <div className="w-full max-w-md">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Cognitive KM</p>
        <h1 className="mt-4 text-3xl font-medium">Your access is suspended</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account or your organisation has been suspended by an administrator. Nothing has been deleted. Contact your organisation's Admin to have access restored.
        </p>
        <Button
          className="mt-6"
          variant="outline"
          onClick={() => {
            queryClient.clear();
            void supabase.auth.signOut().then(() => navigate({ to: "/auth", replace: true }));
          }}
        >
          Sign out
        </Button>
      </div>
    </main>
  );
}
