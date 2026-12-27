import { createFileRoute } from "@tanstack/react-router";

import { EntityPage } from "@/components/admin/entity-page";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/programmes")({
  validateSearch: adminSearch,
  head: () => adminHead("Programmes", "Transformation programmes that group engagements."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return <EntityPage entity="programmes" description="Transformation programmes that group engagements." search={search} onSearch={onSearch} />;
}
