import { createFileRoute } from "@tanstack/react-router";

import { AuditView } from "@/components/admin/audit-view";
import { PageHeader, useAdminTenant } from "@/components/admin/workspace";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";

export const Route = createFileRoute("/_authenticated/admin/audit")({
  validateSearch: adminSearch,
  head: () => adminHead("Organisation audit trail", "Every administrative action in your organisation."),
  component: AdminAudit,
});

function AdminAudit() {
  const tenant = useAdminTenant();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  return (
    <div>
      <PageHeader title="Audit and compliance" description={`Administrative actions in ${tenant.name}. Records cannot be changed or removed.`} />
      <AuditView scope="tenant" tenantId={tenant.id} canExport={tenant.can("audit.export.tenant")} search={search} onSearch={onSearch} />
    </div>
  );
}
