import { createFileRoute } from "@tanstack/react-router";

import { EntityPage } from "@/components/admin/entity-page";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/repositories")({
  validateSearch: adminSearch,
  head: () => adminHead("Knowledge repositories", "Repositories attached to a programme or engagement, with their owner, classification and review period."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return <EntityPage entity="repositories" description="Repositories attached to a programme or engagement, with their owner, classification and review period." search={search} onSearch={onSearch} />;
}
