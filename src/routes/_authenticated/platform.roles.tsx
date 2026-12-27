import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable, type Column } from "@/components/admin/data-table";
import { CheckList, ChoiceField, TextField } from "@/components/admin/fields";
import { PageHeader } from "@/components/admin/workspace";
import { formatWhen, StatusBadge, Tag } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { rolesQuery } from "@/lib/admin-queries";
import { adminHead } from "@/lib/admin-rules";
import { saveRole, type RoleRow } from "@/lib/admin.functions";

export const Route = createFileRoute("/_authenticated/platform/roles")({
  head: () => adminHead("Roles and permissions", "Role profiles and the permissions each one grants."),
  component: RolesPage,
});

const columns: Column<RoleRow>[] = [
  { key: "name", header: "Role", cell: (r) => <span className="font-medium">{r.name}</span> },
  { key: "scope", header: "Scope", cell: (r) => <Tag>{r.scope === "platform" ? "Entire platform" : "One organisation"}</Tag> },
  { key: "desc", header: "Description", cell: (r) => r.description || "—" },
  { key: "perms", header: "Permissions", cell: (r) => r.permissions.length, className: "text-right" },
  { key: "assigned", header: "Assigned to", cell: (r) => r.assignments, className: "text-right" },
  { key: "kind", header: "Kind", cell: (r) => (r.is_system ? "Built in" : "Custom") },
  { key: "updated", header: "Last changed", cell: (r) => formatWhen(r.updated_at), className: "whitespace-nowrap" },
  { key: "status", header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
];

type Draft = { id: string | null; name: string; description: string; scope: "platform" | "tenant"; status: "active" | "inactive"; permissions: string[]; key: string };

function RolesPage() {
  const { access } = Route.useRouteContext();
  const canManage = access.platform.includes("role.manage.platform");
  const queryClient = useQueryClient();
  const roles = useQuery(rolesQuery(null));
  const save = useServerFn(saveRole);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const available = (roles.data?.permissions ?? []).filter((p) => p.scope === draft?.scope);
  const categories = [...new Set(available.map((p) => p.category))];

  return (
    <div>
      <PageHeader
        title="Roles and permissions"
        description="A role is a named set of permissions. Every action is checked against them on the server, whatever the screen shows."
        actions={canManage ? <Button onClick={() => { setError(null); setDraft({ id: null, name: "", description: "", scope: "tenant", status: "active", permissions: [], key: "" }); }}>New role</Button> : null}
      />
      <DataTable
        columns={columns}
        rows={roles.data?.roles}
        rowKey={(r) => r.id}
        rowLabel={(r) => r.name}
        isLoading={roles.isLoading}
        error={roles.error}
        onRetry={() => void roles.refetch()}
        onRowClick={(r) => {
          setError(null);
          setDraft({ id: r.id, name: r.name, description: r.description, scope: r.scope === "platform" ? "platform" : "tenant", status: r.status === "inactive" ? "inactive" : "active", permissions: r.permissions, key: r.key });
        }}
        empty="No roles defined."
      />

      <Dialog open={draft !== null} onOpenChange={(o) => { if (!o && !busy) setDraft(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          {draft ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setBusy(true);
                setError(null);
                const { key: _key, ...data } = draft;
                void save({ data })
                  .catch(() => ({ ok: false as const, error: "The request did not reach the server." }))
                  .then(async (r) => {
                    setBusy(false);
                    if (!r.ok) return setError(r.error);
                    toast.success("Role saved");
                    setDraft(null);
                    await queryClient.invalidateQueries({ queryKey: ["admin"] });
                    await queryClient.invalidateQueries({ queryKey: ["access"] });
                  });
              }}
            >
              <DialogHeader>
                <DialogTitle>{draft.id ? draft.name : "New role"}</DialogTitle>
                <DialogDescription>
                  {draft.scope === "platform"
                    ? "A platform role applies everywhere and can only hold platform permissions."
                    : "An organisation role applies inside one organisation and can never hold platform permissions."}
                </DialogDescription>
              </DialogHeader>
              <fieldset disabled={!canManage || busy} className="mt-4 grid gap-4">
                <TextField id="role-name" label="Role name" required value={draft.name} onChange={(v) => setDraft({ ...draft, name: v })} />
                <TextField id="role-desc" label="Description" value={draft.description} onChange={(v) => setDraft({ ...draft, description: v })} />
                <div className="grid gap-4 sm:grid-cols-2">
                  {draft.id ? (
                    <TextField id="role-scope" label="Scope" value={draft.scope === "platform" ? "Entire platform" : "One organisation"} onChange={() => undefined} disabled hint="Scope cannot change once a role exists." />
                  ) : (
                    <ChoiceField id="role-scope" label="Scope" required value={draft.scope} onChange={(v) => setDraft({ ...draft, scope: v === "platform" ? "platform" : "tenant", permissions: [] })} options={[{ value: "tenant", label: "One organisation" }, { value: "platform", label: "Entire platform" }]} />
                  )}
                  <ChoiceField id="role-status" label="Status" required value={draft.status} onChange={(v) => setDraft({ ...draft, status: v === "inactive" ? "inactive" : "active" })} options={[{ value: "active", label: "Active" }, { value: "inactive", label: "Inactive — grants nothing" }]} />
                </div>
                {categories.map((c) => (
                  <CheckList
                    key={c}
                    idPrefix={`perm-${c}`}
                    legend={c}
                    value={draft.permissions}
                    onChange={(v) => setDraft({ ...draft, permissions: v })}
                    options={available.filter((p) => p.category === c).map((p) => ({ value: p.key, label: p.description, hint: p.key }))}
                  />
                ))}
              </fieldset>
              {error ? <p role="alert" className="mt-3 text-sm text-negative">{error}</p> : null}
              <DialogFooter className="mt-5">
                <Button type="button" variant="outline" disabled={busy} onClick={() => setDraft(null)}>Close</Button>
                {canManage ? <Button type="submit" disabled={busy}>{busy ? "Saving…" : "Save role"}</Button> : null}
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
