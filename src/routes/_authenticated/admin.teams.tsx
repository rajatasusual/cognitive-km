import { createFileRoute } from "@tanstack/react-router";

import { EntityPage } from "@/components/admin/entity-page";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/teams")({
  validateSearch: adminSearch,
  head: () => adminHead("Teams", "Teams, their leads and members. Teams are assigned to engagements as delivery teams."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return <EntityPage entity="teams" description="Teams, their leads and members. Teams are assigned to engagements as delivery teams." search={search} onSearch={onSearch} />;
}
