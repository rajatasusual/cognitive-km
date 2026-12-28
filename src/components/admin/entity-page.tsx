import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "./confirm-dialog";
import { DataTable, TableToolbar, statusOptions, type Column } from "./data-table";
import { RecordField } from "./fields";
import { PageHeader, useAdminTenant } from "./workspace";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { optionsQuery } from "@/lib/admin-queries";
import { entityDef, type AdminSearch, type Cell, type EntityKey, type FieldDef, type Row } from "@/lib/admin-rules";
import { listRecords, saveRecord, setRecordStatus, type TenantOptions } from "@/lib/admin.functions";
import { formatDay, label } from "@/lib/km";

function blank(fields: readonly FieldDef[]): Row {
  const row: Row = {};
  for (const f of fields) {
    if (f.type === "multi") row[f.name] = [];
    else if (f.type === "bool") row[f.name] = true;
    else if (f.type === "number") row[f.name] = 12;
    else if (f.type === "select") row[f.name] = f.name === "classification" ? "Internal" : (f.options?.[0] ?? "");
    else if (f.type === "ref" || f.type === "date") row[f.name] = null;
    else row[f.name] = "";
  }
  return row;
}

function show(field: FieldDef | undefined, value: Cell | undefined, options: TenantOptions | undefined) {
  if (!field) return value === null || value === undefined ? "—" : String(value);
  const names = (ids: readonly string[]) => ids.map((id) => options?.[field.ref ?? "members"].find((o) => o.id === id)?.label ?? "Unknown");
  if (field.type === "multi") return Array.isArray(value) && value.length ? names(value).join(", ") : "—";
  if (field.type === "ref") return typeof value === "string" ? (names([value])[0] ?? "—") : "—";
  if (field.type === "date") return typeof value === "string" ? formatDay(value) : "—";
  if (field.type === "bool") return value === true ? "Yes" : "No";
  if (field.type === "select" && typeof value === "string") return label(value);
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

/** List, create, edit and status changes for one kind of organisation record, driven by its definition. */
export function EntityPage({
  entity,
  description,
  search,
  onSearch,
}: {
  entity: EntityKey;
  description: string;
  search: AdminSearch;
  onSearch: (patch: Partial<AdminSearch>) => void;
}) {
  const def = entityDef(entity);
  const tenant = useAdminTenant();
  const canManage = tenant.can(def.managePermission);
  const queryClient = useQueryClient();
  const save = useServerFn(saveRecord);
  const setStatus = useServerFn(setRecordStatus);
  const page = search.page ?? 1;
  const args = { entity, tenantId: tenant.id, q: search.q ?? "", status: search.status ?? "", page };
  const list = useQuery({ queryKey: ["admin", "records", args], queryFn: () => listRecords({ data: args }) });
  const options = useQuery(optionsQuery(tenant.id));

  const [editing, setEditing] = useState<{ id: string | null; values: Row; status: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);

  const columns: Column<Row>[] = def.list.map((name) => {
    const field = def.fields.find((f) => f.name === name);
    return {
      key: name,
      header: name === "status" ? "Status" : (field?.label ?? name),
      cell: (row) => (name === "status" ? <StatusBadge status={String(row[name])} /> : show(field, row[name], options.data)),
    };
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin"] });

  async function submit() {
    if (!editing) return;
    setBusy(true);
    setError(null);
    const res = await save({ data: { entity, tenantId: tenant.id, id: editing.id, values: editing.values } }).catch(() => ({ ok: false as const, error: "The request did not reach the server." }));
    setBusy(false);
    if (!res.ok) return setError(res.error);
    toast.success(`${def.singular.charAt(0).toUpperCase()}${def.singular.slice(1)} saved`);
    setEditing(null);
    await refresh();
  }

  return (
    <div>
      <PageHeader
        title={def.plural}
        description={description}
        actions={
          canManage ? (
            <Button onClick={() => { setError(null); setEditing({ id: null, values: blank(def.fields), status: "" }); }}>New {def.singular}</Button>
          ) : null
        }
      />
      <TableToolbar
        search={search.q ?? ""}
        onSearch={(q) => onSearch({ q: q || undefined, page: undefined })}
        placeholder={`Search ${def.plural.toLowerCase()}`}
        filters={[{ key: "status", label: "Status", value: search.status ?? "", options: statusOptions(def.statuses) }]}
        onFilter={(_k, v) => onSearch({ status: v || undefined, page: undefined })}
      />
      <div className="mt-3">
        <DataTable
          columns={columns}
          rows={list.data?.rows}
          total={list.data?.total ?? 0}
          page={page}
          onPage={(p) => onSearch({ page: p === 1 ? undefined : p })}
          rowKey={(r) => String(r["id"])}
          rowLabel={(r) => String(r["name"])}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          onRowClick={(row) => { setError(null); setEditing({ id: String(row["id"]), values: { ...row }, status: String(row["status"]) }); }}
          empty={search.q || search.status ? "Nothing matches these filters." : `No ${def.plural.toLowerCase()} yet.${canManage ? ` Use “New ${def.singular}” to add the first.` : ""}`}
        />
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => { if (!o && !busy) setEditing(null); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          {editing ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void submit();
              }}
            >
              <DialogHeader>
                <DialogTitle>{editing.id ? String(editing.values["name"] ?? def.singular) : `New ${def.singular}`}</DialogTitle>
                <DialogDescription>
                  {canManage ? `Belongs to ${tenant.name}. Every change is written to the audit trail.` : "You can view this record but not change it."}
                </DialogDescription>
              </DialogHeader>
              <fieldset disabled={!canManage || busy} className="mt-4 grid gap-4">
                {editing.id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={editing.status} />
                    {canManage
                      ? def.statuses
                          .filter((s) => s !== editing.status)
                          .map((s) => (
                            <Button key={s} type="button" size="sm" variant={s === "archived" || s === "inactive" ? "destructive" : "outline"} onClick={() => setPending(s)}>
                              {def.statusActions[s] ?? label(s)}
                            </Button>
                          ))
                      : null}
                  </div>
                ) : null}
                {def.fields.map((f) => (
                  <RecordField
                    key={f.name}
                    field={f}
                    value={editing.values[f.name]}
                    onChange={(v) => setEditing({ ...editing, values: { ...editing.values, [f.name]: v } })}
                    refOptions={(f.ref ? (options.data?.[f.ref] ?? []) : []).filter((o) => !(entity === "business_units" && o.id === editing.id))}
                  />
                ))}
              </fieldset>
              {error ? (
                <p role="alert" className="mt-3 text-sm text-negative">
                  {error}
                </p>
              ) : null}
              <DialogFooter className="mt-5">
                <Button type="button" variant="outline" onClick={() => setEditing(null)} disabled={busy}>
                  Close
                </Button>
                {canManage ? (
                  <Button type="submit" disabled={busy}>
                    {busy ? "Saving…" : "Save"}
                  </Button>
                ) : null}
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(o) => { if (!o) setPending(null); }}
        title={`${def.statusActions[pending ?? ""] ?? "Change status"}?`}
        description={
          pending === "archived" || pending === "closed" || pending === "inactive"
            ? `“${String(editing?.values["name"] ?? "")}” will be marked ${label(pending).toLowerCase()}. Nothing is deleted and existing access restrictions stay as they are.`
            : `“${String(editing?.values["name"] ?? "")}” will be marked ${label(pending ?? "").toLowerCase()}.`
        }
        confirmLabel={def.statusActions[pending ?? ""] ?? "Confirm"}
        destructive={pending === "archived" || pending === "inactive"}
        onConfirm={async () => {
          if (!editing?.id || !pending) return;
          const res = await setStatus({ data: { entity, tenantId: tenant.id, id: editing.id, status: pending, confirmed: true } }).catch(() => ({ ok: false as const, error: "The request did not reach the server." }));
          setPending(null);
          if (!res.ok) return void toast.error(res.error);
          toast.success("Status changed");
          setEditing(null);
          await refresh();
        }}
      />
    </div>
  );
}
