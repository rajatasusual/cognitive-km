import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { DataTable, TableToolbar, statusOptions, type Column } from "@/components/admin/data-table";
import { PageHeader } from "@/components/admin/workspace";
import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { TENANT_STATUSES, adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";
import { listTenants, type TenantListRow } from "@/lib/admin.functions";
import { formatDay } from "@/lib/km";

export const Route = createFileRoute("/_authenticated/platform/tenants/")({
  validateSearch: adminSearch,
  head: () => adminHead("Tenant management", "Every organisation registered on the platform."),
  component: TenantDirectory,
});

const columns: Column<TenantListRow>[] = [
  { key: "name", header: "Organisation", cell: (t) => <span className="font-medium">{t.name}</span> },
  { key: "slug", header: "Identifier", cell: (t) => <span className="font-mono text-xs">{t.slug}</span> },
  { key: "type", header: "Type", cell: (t) => t.tenant_type || "—" },
  { key: "industry", header: "Industry", cell: (t) => t.industry || "—" },
  { key: "region", header: "Region", cell: (t) => t.region || "—" },
  { key: "admin", header: "Primary Admin", cell: (t) => t.primary_admin || "—" },
  { key: "users", header: "People", cell: (t) => t.users, className: "text-right" },
  { key: "eng", header: "Engagements", cell: (t) => t.engagements, className: "text-right" },
  { key: "repos", header: "Repositories", cell: (t) => t.repositories, className: "text-right" },
  { key: "created", header: "Created", cell: (t) => formatDay(t.created_at.slice(0, 10)), className: "whitespace-nowrap" },
  { key: "activity", header: "Last activity", cell: (t) => (t.last_activity ? formatWhen(t.last_activity) : "—"), className: "whitespace-nowrap" },
  { key: "status", header: "Status", cell: (t) => <StatusBadge status={t.status} /> },
];

function TenantDirectory() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { access } = Route.useRouteContext();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const page = search.page ?? 1;
  const args = { q: search.q ?? "", status: search.status ?? "", page };
  const list = useQuery({ queryKey: ["admin", "tenants", args], queryFn: () => listTenants({ data: args }) });
  return (
    <div>
      <PageHeader
        title="Tenant management"
        description="Organisations are isolated from each other. Suspending one blocks its people without deleting anything."
        actions={
          access.platform.includes("tenant.create.platform") ? (
            <Button asChild>
              <Link to="/platform/tenants/new">Create organisation</Link>
            </Button>
          ) : null
        }
      />
      <TableToolbar
        search={search.q ?? ""}
        onSearch={(q) => onSearch({ q: q || undefined, page: undefined })}
        placeholder="Search by name or identifier"
        filters={[{ key: "status", label: "Status", value: search.status ?? "", options: statusOptions(TENANT_STATUSES) }]}
        onFilter={(_k, v) => onSearch({ status: v || undefined, page: undefined })}
      />
      <div className="mt-3">
        <DataTable
          columns={columns}
          rows={list.data?.rows}
          total={list.data?.total ?? 0}
          page={page}
          onPage={(p) => onSearch({ page: p === 1 ? undefined : p })}
          rowKey={(t) => t.id}
          rowLabel={(t) => t.name}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          onRowClick={(t) => void navigate({ to: "/platform/tenants/$id", params: { id: t.id } })}
          empty={search.q || search.status ? "No organisation matches these filters." : "No organisations yet. Create the first one to begin."}
        />
      </div>
    </div>
  );
}
