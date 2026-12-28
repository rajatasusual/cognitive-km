import { useEffect, useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PAGE_SIZE } from "@/lib/admin-rules";
import { label } from "@/lib/km";
import { cn } from "@/lib/utils";

export interface Column<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
}

export interface Filter {
  key: string;
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
}

const ALL = "__all";

export function statusOptions(statuses: readonly string[]) {
  return statuses.map((s) => ({ value: s, label: label(s) }));
}

/** Search box, filters and actions above a table. Search runs only when asked for (the button or Enter), so typing sends nothing to the database. */
export function TableToolbar({
  search,
  onSearch,
  placeholder,
  filters = [],
  onFilter,
  children,
}: {
  search?: string;
  onSearch?: (value: string) => void;
  placeholder?: string;
  filters?: readonly Filter[];
  onFilter?: (key: string, value: string) => void;
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState(search ?? "");
  useEffect(() => setDraft(search ?? ""), [search]);

  return (
    <div className="flex flex-wrap items-end gap-2">
      {onSearch ? (
        <form
          role="search"
          className="flex min-w-48 flex-1 items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(draft.trim());
          }}
        >
          <label className="sr-only" htmlFor="table-search">
            Search
          </label>
          <Input id="table-search" type="search" value={draft} placeholder={placeholder ?? "Search"} onChange={(e) => setDraft(e.target.value)} />
          <Button type="submit" variant="outline">
            Search
          </Button>
          {search ? (
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setDraft("");
                onSearch("");
              }}
            >
              Clear
            </Button>
          ) : null}
        </form>
      ) : null}
      {filters.map((f) => (
        <Select key={f.key} value={f.value || ALL} onValueChange={(v) => onFilter?.(f.key, v === ALL ? "" : v)}>
          <SelectTrigger aria-label={f.label} className="w-44">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>{f.label}: all</SelectItem>
            {f.options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {children ? <div className="ml-auto flex flex-wrap gap-2">{children}</div> : null}
    </div>
  );
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  total,
  page = 1,
  pageSize = PAGE_SIZE,
  onPage,
  isLoading,
  error,
  onRetry,
  onRowClick,
  rowLabel,
  empty,
}: {
  columns: readonly Column<T>[];
  rows: readonly T[] | undefined;
  rowKey: (row: T) => string;
  total?: number;
  page?: number;
  pageSize?: number;
  onPage?: (page: number) => void;
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  onRowClick?: (row: T) => void;
  rowLabel?: (row: T) => string;
  empty: string;
}) {
  const count = total ?? rows?.length ?? 0;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  return (
    <div>
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((c) => (
                <TableHead key={c.key} className={cn("whitespace-nowrap font-mono text-[11px] uppercase tracking-wide", c.className)}>
                  {c.header}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {error ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm">
                  <p role="alert" className="text-negative">
                    This list could not be loaded.
                  </p>
                  {onRetry ? (
                    <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
                      Try again
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ) : isLoading || !rows ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm text-muted-foreground">
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={columns.length} className="py-8 text-center text-sm text-muted-foreground">
                  {empty}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow
                  key={rowKey(row)}
                  {...(onRowClick
                    ? {
                        tabIndex: 0,
                        role: "button",
                        "aria-label": rowLabel ? `Open ${rowLabel(row)}` : "Open",
                        className: "cursor-pointer focus-visible:bg-accent focus-visible:outline-hidden",
                        onClick: () => onRowClick(row),
                        onKeyDown: (e: React.KeyboardEvent) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onRowClick(row);
                          }
                        },
                      }
                    : {})}
                >
                  {columns.map((c) => (
                    <TableCell key={c.key} className={cn("max-w-72 truncate text-sm", c.className)}>
                      {c.cell(row)}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {onPage && rows && !error ? (
        <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <span>
            {count === 0 ? "No results" : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, count)} of ${count}`}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
              Previous
            </Button>
            <span>
              Page {page} of {pages}
            </span>
            <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
              Next
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
