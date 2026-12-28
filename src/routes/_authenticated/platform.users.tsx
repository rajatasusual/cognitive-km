import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable, TableToolbar, statusOptions, type Column } from "@/components/admin/data-table";
import { DetailList, PageHeader } from "@/components/admin/workspace";
import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { rolesQuery } from "@/lib/admin-queries";
import { MEMBER_STATUSES, adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";
import { listTenants, listUsers, setAccountStatus, type DirectoryUser } from "@/lib/admin.functions";
import { label } from "@/lib/km";

export const Route = createFileRoute("/_authenticated/platform/users")({
  validateSearch: adminSearch,
  head: () => adminHead("Global users", "Everyone with an account, across all organisations."),
  component: GlobalUsers,
});

const columns: Column<DirectoryUser>[] = [
  { key: "name", header: "Name", cell: (u) => <span className="font-medium">{u.full_name || "—"}</span> },
  { key: "email", header: "Email", cell: (u) => u.email },
  { key: "tenant", header: "Organisation", cell: (u) => u.memberships.map((m) => m.tenant_name).join(", ") || "None" },
  { key: "role", header: "Role", cell: (u) => [...new Set(u.memberships.map((m) => m.role_name))].join(", ") || "—" },
  { key: "provider", header: "Sign-in", cell: (u) => label(u.provider || "unknown") },
  { key: "mfa", header: "Two-step", cell: (u) => (u.mfa ? "On" : "Off") },
  { key: "last", header: "Last sign-in", cell: (u) => (u.last_sign_in_at ? formatWhen(u.last_sign_in_at) : "Never"), className: "whitespace-nowrap" },
  { key: "created", header: "Created", cell: (u) => formatWhen(u.created_at), className: "whitespace-nowrap" },
  { key: "status", header: "Account", cell: (u) => <StatusBadge status={u.account_status} /> },
];

const VERB: Record<string, string> = { active: "Activate", suspended: "Suspend", deactivated: "Deactivate" };

function GlobalUsers() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { access } = Route.useRouteContext();
  const canManage = access.platform.includes("user.manage.platform");
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const queryClient = useQueryClient();
  const change = useServerFn(setAccountStatus);
  const page = search.page ?? 1;
  const args = { tenantId: search.tenant ?? null, q: search.q ?? "", status: search.status ?? "", roleId: search.role ?? null, page };
  const list = useQuery({ queryKey: ["admin", "users", args], queryFn: () => listUsers({ data: args }) });
  const tenants = useQuery({ queryKey: ["admin", "tenant-names"], queryFn: () => listTenants({ data: { pageSize: 500 } }) });
  const roles = useQuery(rolesQuery(null));
  const [openId, setOpenId] = useState<string | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const user = list.data?.rows.find((u) => u.user_id === openId) ?? null;

  return (
    <div>
      <PageHeader title="Global users" description="Accounts across all organisations. Passwords are never stored or shown here: people sign in with Google or Lovable." />
      <TableToolbar
        search={search.q ?? ""}
        onSearch={(q) => onSearch({ q: q || undefined, page: undefined })}
        placeholder="Search by name or email"
        filters={[
          { key: "tenant", label: "Organisation", value: search.tenant ?? "", options: (tenants.data?.rows ?? []).map((t) => ({ value: t.id, label: t.name })) },
          { key: "role", label: "Role", value: search.role ?? "", options: (roles.data?.roles ?? []).map((r) => ({ value: r.id, label: r.name })) },
          { key: "status", label: search.tenant ? "Membership" : "Account", value: search.status ?? "", options: statusOptions(MEMBER_STATUSES) },
        ]}
        onFilter={(k, v) => onSearch({ [k]: v || undefined, page: undefined })}
      />
      <div className="mt-3">
        <DataTable
          columns={columns}
          rows={list.data?.rows}
          total={list.data?.total ?? 0}
          page={page}
          onPage={(p) => onSearch({ page: p === 1 ? undefined : p })}
          rowKey={(u) => u.user_id}
          rowLabel={(u) => u.email}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          onRowClick={(u) => setOpenId(u.user_id)}
          empty="No accounts match these filters."
        />
      </div>

      <Sheet open={user !== null} onOpenChange={(o) => { if (!o) setOpenId(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          {user ? (
            <>
              <SheetHeader>
                <SheetTitle>{user.full_name || user.email}</SheetTitle>
                <SheetDescription>{user.email}</SheetDescription>
              </SheetHeader>
              <div className="mt-5 grid gap-6">
                <DetailList
                  items={[
                    ["User identifier", <span key="id" className="font-mono text-xs">{user.user_id}</span>],
                    ["Account status", <StatusBadge key="s" status={user.account_status} />],
                    ["Sign-in provider", label(user.provider || "unknown")],
                    ["Two-step verification", user.mfa ? "On" : "Off"],
                    ["Last sign-in", user.last_sign_in_at ? formatWhen(user.last_sign_in_at) : "Never"],
                    ["Account created", formatWhen(user.created_at)],
                  ]}
                />
                <div>
                  <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">Organisations and roles</h3>
                  {user.memberships.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">Not a member of any organisation.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-border rounded-md border border-border text-sm">
                      {user.memberships.map((m) => (
                        <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-3 py-2">
                          <span className="truncate">{m.tenant_name} · {m.role_name}</span>
                          <StatusBadge status={m.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canManage ? (
                  <div className="flex flex-wrap gap-2">
                    {MEMBER_STATUSES.filter((s) => s !== user.account_status).map((s) => (
                      <Button key={s} variant={s === "active" ? "outline" : "destructive"} onClick={() => setTarget(s)}>
                        {VERB[s]} account
                      </Button>
                    ))}
                  </div>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  Suspending or deactivating blocks sign-in and refuses all access to the person's knowledge straight away. Nothing is deleted.
                </p>
              </div>
            </>
          ) : null}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => { if (!o) setTarget(null); }}
        title={`${VERB[target ?? ""] ?? "Change"} this account?`}
        description={
          target === "active"
            ? `${user?.email ?? ""} will be able to sign in again.`
            : `${user?.email ?? ""} will be blocked from signing in on every organisation and lose access immediately. Their data is kept.`
        }
        confirmLabel={`${VERB[target ?? ""] ?? "Confirm"} account`}
        destructive={target !== "active"}
        onConfirm={async () => {
          if (!user || (target !== "active" && target !== "suspended" && target !== "deactivated")) return;
          const res = await change({ data: { userId: user.user_id, status: target, confirmed: true } }).catch(() => ({ ok: false as const, error: "The request did not reach the server." }));
          setTarget(null);
          if (!res.ok) return void toast.error(res.error);
          toast.success("Account updated");
          await queryClient.invalidateQueries({ queryKey: ["admin"] });
        }}
      />
    </div>
  );
}
