import { useQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";

import { AuditView } from "@/components/admin/audit-view";
import { ChoiceField } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/workspace";
import { adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";
import { listTenants } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/platform/audit")({
  validateSearch: adminSearch,
  head: () => adminHead("Audit and compliance", "Every administrative action across the platform."),
  component: PlatformAudit,
});

function PlatformAudit() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { access } = Route.useRouteContext();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const tenants = useQuery({ queryKey: ["admin", "tenant-names"], queryFn: () => listTenants({ data: { pageSize: 500 } }) });
  return (
    <div>
      <PageHeader title="Audit and compliance" description="Who did what, to what, when, and whether it was allowed. Records cannot be changed or removed by anyone." />
      <div className="mb-3 max-w-xs">
        <ChoiceField
          id="audit-tenant"
          label="Organisation"
          noneLabel="All organisations"
          value={search.tenant ?? ""}
          onChange={(v) => onSearch({ tenant: v || undefined, page: undefined })}
          options={(tenants.data?.rows ?? []).map((t) => ({ value: t.id, label: t.name }))}
        />
      </div>
      <AuditView scope="platform" tenantId={search.tenant ?? null} canExport={access.platform.includes("audit.export.platform")} search={search} onSearch={onSearch} />
    </div>
  );
}
