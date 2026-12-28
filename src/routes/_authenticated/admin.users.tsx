import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { DataTable, TableToolbar, statusOptions, type Column } from "@/components/admin/data-table";
import { ChoiceField, TextField } from "@/components/admin/fields";
import { PageHeader, Section, useAdminTenant } from "@/components/admin/workspace";
import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { invitationsQuery, rolesQuery } from "@/lib/admin-queries";
import { MEMBER_STATUSES, adminHead, adminSearch, type AdminSearch } from "@/lib/admin-rules";
import { inviteUser, listUsers, revokeInvitation, setMemberStatus, updateMember, type DirectoryUser, type InvitationRow } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/admin/users")({
  validateSearch: adminSearch,
  head: () => adminHead("Users", "People in your organisation, their roles and access."),
  component: AdminUsers,
});

const failed = { ok: false as const, error: "The request did not reach the server." };
const VERB: Record<string, string> = { active: "Reactivate", suspended: "Suspend", deactivated: "Deactivate" };

const columns: Column<DirectoryUser>[] = [
  { key: "name", header: "Name", cell: (u) => <span className="font-medium">{u.full_name || "—"}</span> },
  { key: "email", header: "Email", cell: (u) => u.email },
  { key: "role", header: "Role", cell: (u) => u.memberships[0]?.role_name ?? "—" },
  { key: "designation", header: "Designation", cell: (u) => u.memberships[0]?.designation || "—" },
  { key: "department", header: "Department", cell: (u) => u.memberships[0]?.department || "—" },
  { key: "last", header: "Last sign-in", cell: (u) => (u.last_sign_in_at ? formatWhen(u.last_sign_in_at) : "Never"), className: "whitespace-nowrap" },
  { key: "status", header: "Access", cell: (u) => <StatusBadge status={u.memberships[0]?.status ?? "active"} /> },
];

function AdminUsers() {
  const tenant = useAdminTenant();
  const canManage = tenant.can("user.manage.tenant");
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const onSearch = (patch: Partial<AdminSearch>) => void navigate({ to: ".", search: (prev) => ({ ...prev, ...patch }), replace: true });
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });
  const page = search.page ?? 1;
  const args = { tenantId: tenant.id, q: search.q ?? "", status: search.status ?? "", roleId: search.role ?? null, page };
  const list = useQuery({ queryKey: ["admin", "users", args], queryFn: () => listUsers({ data: args }) });
  const roles = useQuery(rolesQuery(tenant.id));
  const invitations = useQuery(invitationsQuery(tenant.id));
  const roleOptions = (roles.data?.roles ?? []).map((r) => ({ value: r.id, label: r.name }));

  const invite = useServerFn(inviteUser);
  const update = useServerFn(updateMember);
  const changeStatus = useServerFn(setMemberStatus);
  const revoke = useServerFn(revokeInvitation);

  const [inviting, setInviting] = useState<{ email: string; fullName: string; designation: string; department: string; roleId: string } | null>(null);
  const [editing, setEditing] = useState<{ user: DirectoryUser; roleId: string; designation: string; department: string } | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inviteColumns: Column<InvitationRow>[] = [
    { key: "email", header: "Email", cell: (i) => i.email },
    { key: "name", header: "Name", cell: (i) => i.full_name || "—" },
    { key: "role", header: "Role", cell: (i) => i.role_name },
    { key: "sent", header: "Invited", cell: (i) => formatWhen(i.created_at), className: "whitespace-nowrap" },
    ...(canManage
      ? [
          {
            key: "action",
            header: "",
            cell: (i: InvitationRow) => (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void revoke({ data: { tenantId: tenant.id, id: i.id } })
                    .catch(() => failed)
                    .then(async (r) => {
                      if (!r.ok) return void toast.error(r.error);
                      toast.success("Invitation withdrawn");
                      await refresh();
                    })
                }
              >
                Withdraw
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div>
      <PageHeader
        title="Users"
        description={`People in ${tenant.name}. You can only see and manage people in this organisation.`}
        actions={canManage ? <Button onClick={() => { setError(null); setInviting({ email: "", fullName: "", designation: "", department: "", roleId: "" }); }}>Invite user</Button> : null}
      />
      <TableToolbar
        search={search.q ?? ""}
        onSearch={(q) => onSearch({ q: q || undefined, page: undefined })}
        placeholder="Search by name or email"
        filters={[
          { key: "role", label: "Role", value: search.role ?? "", options: roleOptions },
          { key: "status", label: "Access", value: search.status ?? "", options: statusOptions(MEMBER_STATUSES) },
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
          onRowClick={(u) => { setError(null); setEditing({ user: u, roleId: u.memberships[0]?.role_id ?? "", designation: u.memberships[0]?.designation ?? "", department: u.memberships[0]?.department ?? "" }); }}
          empty={search.q || search.status || search.role ? "Nobody matches these filters." : "Nobody has joined yet. Invite the first person."}
        />
      </div>

      <Section title="Invitations not yet accepted">
        <DataTable columns={inviteColumns} rows={invitations.data} rowKey={(i) => i.id} isLoading={invitations.isLoading} error={invitations.error} onRetry={() => void invitations.refetch()} empty="No open invitations." />
        <p className="mt-2 text-xs text-muted-foreground">
          Invitation emails are not sent automatically yet. An invited person joins this organisation when they first sign in with the invited email.
        </p>
      </Section>

      <Dialog open={inviting !== null} onOpenChange={(o) => { if (!o && !busy) setInviting(null); }}>
        <DialogContent className="sm:max-w-lg">
          {inviting ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!inviting.roleId) return setError("Choose a role.");
                setBusy(true);
                setError(null);
                void invite({ data: { tenantId: tenant.id, ...inviting } })
                  .catch(() => failed)
                  .then(async (r) => {
                    setBusy(false);
                    if (!r.ok) return setError(r.error);
                    toast.success(r.mode === "added" ? "This person already had an account and now has access" : "Invitation recorded — they join when they first sign in with that email");
                    setInviting(null);
                    await refresh();
                  });
              }}
            >
              <DialogHeader>
                <DialogTitle>Invite user</DialogTitle>
                <DialogDescription>No password is created. The person signs in with Google or Lovable using this email.</DialogDescription>
              </DialogHeader>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <TextField id="inv-name" label="Full name" value={inviting.fullName} onChange={(v) => setInviting({ ...inviting, fullName: v })} />
                <TextField id="inv-email" label="Email" type="email" required value={inviting.email} onChange={(v) => setInviting({ ...inviting, email: v })} />
                <TextField id="inv-desig" label="Designation" value={inviting.designation} onChange={(v) => setInviting({ ...inviting, designation: v })} />
                <TextField id="inv-dept" label="Department" value={inviting.department} onChange={(v) => setInviting({ ...inviting, department: v })} />
                <ChoiceField id="inv-role" label="Role" required value={inviting.roleId} onChange={(v) => setInviting({ ...inviting, roleId: v })} options={roleOptions} />
              </div>
              {error ? <p role="alert" className="mt-3 text-sm text-negative">{error}</p> : null}
              <DialogFooter className="mt-5">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setInviting(null)}>Cancel</Button>
                <Button type="submit" disabled={busy}>{busy ? "Inviting…" : "Invite"}</Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o && !busy) setEditing(null); }}>
        <DialogContent className="sm:max-w-lg">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                void update({ data: { tenantId: tenant.id, userId: editing.user.user_id, roleId: editing.roleId, designation: editing.designation, department: editing.department } })
                  .catch(() => failed)
                  .then(async (r) => {
                    setBusy(false);
                    if (!r.ok) return setError(r.error);
                    toast.success("Changes saved");
                    setEditing(null);
                    await refresh();
                  });
              }}
            >
              <DialogHeader>
                <DialogTitle>{editing.user.full_name || editing.user.email}</DialogTitle>
                <DialogDescription>{editing.user.email}</DialogDescription>
              </DialogHeader>
              <fieldset disabled={!canManage || busy} className="mt-4 grid gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={editing.user.memberships[0]?.status ?? "active"} />
                  {canManage
                    ? MEMBER_STATUSES.filter((s) => s !== editing.user.memberships[0]?.status).map((s) => (
                        <Button key={s} type="button" size="sm" variant={s === "active" ? "outline" : "destructive"} onClick={() => setTarget(s)}>
                          {VERB[s]}
                        </Button>
                      ))
                    : null}
                </div>
                <ChoiceField id="edit-role" label="Role" required value={editing.roleId} onChange={(v) => setEditing({ ...editing, roleId: v })} options={roleOptions} hint="Only organisation roles can be assigned here." />
                <TextField id="edit-desig" label="Designation" value={editing.designation} onChange={(v) => setEditing({ ...editing, designation: v })} />
                <TextField id="edit-dept" label="Department" value={editing.department} onChange={(v) => setEditing({ ...editing, department: v })} />
              </fieldset>
              {error ? <p role="alert" className="mt-3 text-sm text-negative">{error}</p> : null}
              <DialogFooter className="mt-5">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setEditing(null)}>Close</Button>
                {canManage ? <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save"}</Button> : null}
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={target !== null}
        onOpenChange={(o) => { if (!o) setTarget(null); }}
        title={`${VERB[target ?? ""] ?? "Change"} ${editing?.user.email ?? "this person"}?`}
        description={target === "active" ? "They regain access to this organisation." : "They lose access to this organisation straight away. Nothing they contributed is deleted."}
        confirmLabel={VERB[target ?? ""] ?? "Confirm"}
        destructive={target !== "active"}
        onConfirm={async () => {
          if (!editing || (target !== "active" && target !== "suspended" && target !== "deactivated")) return;
          const res = await changeStatus({ data: { tenantId: tenant.id, userId: editing.user.user_id, status: target, confirmed: true } }).catch(() => failed);
          setTarget(null);
          if (!res.ok) return void toast.error(res.error);
          toast.success("Access updated");
          setEditing(null);
          await refresh();
        }}
      />
    </div>
  );
}
