import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { DataTable, TableToolbar, type Column } from "./data-table";
import { DetailList } from "./workspace";
import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import type { AdminSearch } from "@/lib/admin-rules";
import { listAudit, type AuditRow } from "@/lib/admin.functions";
import { downloadCsv } from "@/lib/csv";

export function auditColumns(showTenant: boolean): Column<AuditRow>[] {
  return [
    { key: "when", header: "When", cell: (r) => formatWhen(r.created_at), className: "whitespace-nowrap" },
    { key: "event", header: "Event", cell: (r) => <span className="font-mono text-xs">{r.event_type}</span> },
    { key: "actor", header: "Actor", cell: (r) => `${r.actor_email || "—"}${r.actor_role ? ` · ${r.actor_role}` : ""}` },
    ...(showTenant ? [{ key: "tenant", header: "Organisation", cell: (r: AuditRow) => r.tenant_name || "Platform" }] : []),
    { key: "target", header: "Target", cell: (r) => r.target_label || r.target_type || "—" },
    { key: "outcome", header: "Outcome", cell: (r) => <StatusBadge status={r.outcome} /> },
  ];
}

export function AuditDetail({ row, onClose }: { row: AuditRow | null; onClose: () => void }) {
  return (
    <Sheet open={row !== null} onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        {row ? (
          <>
            <SheetHeader>
              <SheetTitle className="font-mono text-base">{row.event_type}</SheetTitle>
              <SheetDescription>{row.action}</SheetDescription>
            </SheetHeader>
            <div className="mt-5 grid gap-5">
              <DetailList
                items={[
                  ["Event identifier", <span key="id" className="font-mono text-xs">{row.id}</span>],
                  ["Timestamp", formatWhen(row.created_at)],
                  ["Actor", row.actor_email],
                  ["Actor role", row.actor_role],
                  ["Organisation", row.tenant_name || "Platform"],
                  ["Target", `${row.target_type}${row.target_label ? `: ${row.target_label}` : ""}`],
                  ["Outcome", <StatusBadge key="o" status={row.outcome} />],
                  ["Network address", row.ip],
                ]}
              />
              {(["previous", "next"] as const).map((k) =>
                row[k] ? (
                  <div key={k}>
                    <p className="text-xs text-muted-foreground">{k === "previous" ? "Previous value" : "New value"}</p>
                    <pre className="mt-1 max-h-72 overflow-auto rounded-md border border-border bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{row[k]}</pre>
                  </div>
                ) : null,
              )}
              <p className="text-xs text-muted-foreground">Audit records cannot be edited or deleted.</p>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

/** The audit trail for the whole platform, or for one organisation when `tenantId` is set by the Admin workspace. */
export function AuditView({
  scope,
  tenantId,
  canExport,
  search,
  onSearch,
}: {
  scope: "platform" | "tenant";
  tenantId: string | null;
  canExport: boolean;
  search: AdminSearch;
  onSearch: (patch: Partial<AdminSearch>) => void;
}) {
  const fetchAudit = useServerFn(listAudit);
  const [open, setOpen] = useState<AuditRow | null>(null);
  const [exporting, setExporting] = useState(false);
  const page = search.page ?? 1;
  const outcome = search.outcome === "success" || search.outcome === "denied" || search.outcome === "failed" ? search.outcome : "";
  const args = { scope, tenantId, q: search.q ?? "", outcome, from: search.from ?? null, to: search.to ?? null, page } as const;
  const list = useQuery({ queryKey: ["admin", "audit", args], queryFn: () => listAudit({ data: args }) });

  async function exportCsv() {
    setExporting(true);
    try {
      const { rows, total } = await fetchAudit({ data: { ...args, page: 1, forExport: true } });
      downloadCsv(`audit-${new Date().toISOString().slice(0, 10)}.csv`, [
        ["Event identifier", "Timestamp", "Event type", "Actor", "Actor role", "Organisation", "Target type", "Target", "Action", "Outcome", "Previous value", "New value", "Network address"],
        ...rows.map((r) => [r.id, r.created_at, r.event_type, r.actor_email, r.actor_role, r.tenant_name || "Platform", r.target_type, r.target_label, r.action, r.outcome, r.previous ?? "", r.next ?? "", r.ip]),
      ]);
      toast.success(total > rows.length ? `Exported the newest ${rows.length} of ${total} records` : `Exported ${rows.length} records`);
    } catch {
      toast.error("The export could not be prepared.");
    }
    setExporting(false);
  }

  return (
    <div>
      <TableToolbar
        search={search.q ?? ""}
        onSearch={(q) => onSearch({ q: q || undefined, page: undefined })}
        placeholder="Search event, actor or target"
        filters={[{ key: "outcome", label: "Outcome", value: outcome, options: [{ value: "success", label: "Success" }, { value: "denied", label: "Denied" }, { value: "failed", label: "Failed" }] }]}
        onFilter={(_k, v) => onSearch({ outcome: v || undefined, page: undefined })}
      >
        <div className="grid gap-1">
          <Label htmlFor="audit-from" className="text-xs text-muted-foreground">From</Label>
          <Input id="audit-from" type="date" className="w-40" value={search.from ?? ""} onChange={(e) => onSearch({ from: e.target.value || undefined, page: undefined })} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor="audit-to" className="text-xs text-muted-foreground">To</Label>
          <Input id="audit-to" type="date" className="w-40" value={search.to ?? ""} onChange={(e) => onSearch({ to: e.target.value || undefined, page: undefined })} />
        </div>
        {canExport ? (
          <Button variant="outline" className="self-end" disabled={exporting} onClick={() => void exportCsv()}>
            {exporting ? "Preparing…" : "Export CSV"}
          </Button>
        ) : null}
      </TableToolbar>
      <div className="mt-3">
        <DataTable
          columns={auditColumns(scope === "platform")}
          rows={list.data?.rows}
          total={list.data?.total ?? 0}
          page={page}
          onPage={(p) => onSearch({ page: p === 1 ? undefined : p })}
          rowKey={(r) => r.id}
          rowLabel={(r) => r.event_type}
          isLoading={list.isLoading}
          error={list.error}
          onRetry={() => void list.refetch()}
          onRowClick={setOpen}
          empty="No audit records match."
        />
      </div>
      <AuditDetail row={open} onClose={() => setOpen(null)} />
    </div>
  );
}
