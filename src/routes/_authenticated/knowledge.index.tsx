import { LoadError, MissingPage } from "@/components/route-feedback";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { AddKnowledge } from "@/components/add-knowledge";
import { StatusBadge, Tag } from "@/components/status-badge";
import { Input } from "@/components/ui/input";
import {
  MEMORIES,
  MEMORY_HINTS,
  MEMORY_LABELS,
  memoryOf,
  ORIGIN_LABELS,
  TYPE_LABELS,
  type Memory,
  type ObjectType,
} from "@/lib/km";
import { objectsQuery } from "@/lib/km-data";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/knowledge/")({
  validateSearch: (s: Record<string, unknown>): { memory?: string; q?: string } => {
    const memory = s["memory"];
    const q = s["q"];
    return {
      ...(typeof memory === "string" && memory ? { memory } : {}),
      ...(typeof q === "string" && q ? { q } : {}),
    };
  },
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "Knowledge — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "Knowledge — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) => context.queryClient.ensureQueryData(objectsQuery),
  component: KnowledgePage,
});

function KnowledgePage() {
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeMemory = (MEMORIES as readonly string[]).includes(search.memory ?? "")
    ? (search.memory as Memory)
    : null;
  const q = (search.q ?? "").toLowerCase();

  const counts = new Map<Memory, number>();
  for (const o of objects) {
    const m = memoryOf(o.type, o.epistemic_status);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const visible = objects.filter(
    (o) =>
      (!activeMemory || memoryOf(o.type, o.epistemic_status) === activeMemory) &&
      (!q || o.title.toLowerCase().includes(q) || o.content.toLowerCase().includes(q)),
  );

  return (
    <div>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-medium">Knowledge</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {activeMemory ? MEMORY_HINTS[activeMemory] : "Everything you hold, across five kinds of memory"}
          </p>
        </div>
        <AddKnowledge />
      </div>

      <div className="mt-5 flex flex-wrap gap-2" role="group" aria-label="Filter by memory">
        <Link
          to="/knowledge"
          search={search.q ? { q: search.q } : {}}
          className={cn(
            "rounded-sm border px-2.5 py-1 text-sm",
            activeMemory ? "border-border text-muted-foreground" : "border-primary bg-accent text-accent-foreground",
          )}
        >
          All <span className="font-mono text-xs">{objects.length}</span>
        </Link>
        {MEMORIES.map((m) => (
          <Link
            key={m}
            to="/knowledge"
            search={{ memory: m, ...(search.q ? { q: search.q } : {}) }}
            className={cn(
              "rounded-sm border px-2.5 py-1 text-sm",
              activeMemory === m
                ? "border-primary bg-accent text-accent-foreground"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {MEMORY_LABELS[m]} <span className="font-mono text-xs">{counts.get(m) ?? 0}</span>
          </Link>
        ))}
      </div>

      <Input
        aria-label="Search knowledge"
        placeholder="Search titles and details"
        className="mt-4 bg-card"
        value={search.q ?? ""}
        onChange={(e) => {
          const value = e.target.value;
          void navigate({
            to: ".",
            replace: true,
            search: {
              ...(search.memory ? { memory: search.memory } : {}),
              ...(value ? { q: value } : {}),
            },
          });
        }}
      />

      {objects.length === 0 ? (
        <div className="mt-8 rounded-md border border-dashed border-border p-8 text-center">
          <h2 className="text-xl font-medium">Nothing here yet</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Add an observation yourself, or go to Capture and paste a document to have its statements
            pulled out with their source passages.
          </p>
          <Link to="/capture" className="mt-4 inline-block text-sm font-medium text-primary underline underline-offset-4">
            Capture a source
          </Link>
        </div>
      ) : visible.length === 0 ? (
        <p className="mt-8 text-sm text-muted-foreground">Nothing matches this filter.</p>
      ) : (
        <ul className="mt-5 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
          {visible.map((o) => (
            <li key={o.id}>
              <Link
                to="/knowledge/$id"
                params={{ id: o.id }}
                className="block px-4 py-3 hover:bg-muted/60"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <Tag>{TYPE_LABELS[o.type as ObjectType] ?? o.type}</Tag>
                  <StatusBadge status={o.epistemic_status} />
                  {o.institutional_status !== "not_reviewed" ? (
                    <StatusBadge status={o.institutional_status} />
                  ) : null}
                  {o.origin !== "human" ? (
                    <span className="text-xs text-muted-foreground">{ORIGIN_LABELS[o.origin] ?? o.origin}</span>
                  ) : null}
                </div>
                <p className="mt-1.5 font-medium text-foreground">{o.title}</p>
                {o.content && o.content !== o.title ? (
                  <p className="mt-0.5 line-clamp-2 text-sm text-muted-foreground">{o.content}</p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
