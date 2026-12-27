import { createFileRoute } from "@tanstack/react-router";

import { EntityPage } from "@/components/admin/entity-page";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/organisation")({
  validateSearch: adminSearch,
  head: () => adminHead("Organisation structure", "Business units, service lines, departments, capabilities and geographies, and how they sit under each other."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return <EntityPage entity="business_units" description="Business units, service lines, departments, capabilities and geographies, and how they sit under each other." search={search} onSearch={onSearch} />;
}
