import { createFileRoute } from "@tanstack/react-router";

import { EntityPage } from "@/components/admin/entity-page";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/engagements")({
  validateSearch: adminSearch,
  head: () => adminHead("Engagements", "Delivery engagements, their managers and delivery teams. Closing or archiving never changes who can see their knowledge."),
  component: Page,
});

function Page() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return <EntityPage entity="engagements" description="Delivery engagements, their managers and delivery teams. Closing or archiving never changes who can see their knowledge." search={search} onSearch={onSearch} />;
}
