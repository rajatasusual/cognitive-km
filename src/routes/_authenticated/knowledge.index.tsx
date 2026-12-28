import { LoadError, MissingPage } from "@/components/route-feedback";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { AddKnowledge } from "@/components/add-knowledge";
import { Combobox } from "@/components/combobox";
import { LimitedList } from "@/components/collapsible-panel";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatWhen, knowledgeStatus } from "@/components/status-badge";
import { ContextHeader, EmptyState, FilterPill, KnowledgeEntityCard, KnowledgeSearch, Panel } from "@/design-system/design-system---cognitive-km-83294a";
import {
  itemsForSource,
  label,
  MEMORIES,
  MEMORY_HINTS,
  MEMORY_LABELS,
  memoryOf,
  OBJECT_TYPES,
  ORIGIN_LABELS,
  TYPE_LABELS,
  type Memory,
  type ObjectType,
} from "@/lib/km";
import { objectsQuery, relationshipsQuery, sourcesQuery } from "@/lib/km-data";

export const Route = createFileRoute("/_authenticated/knowledge/")({
  validateSearch: (s: Record<string, unknown>): { memory?: string; q?: string; type?: string; source?: string } => {
    const memory = s["memory"];
    const q = s["q"];
    const type = s["type"];
    const source = s["source"];
    return {
      ...(typeof memory === "string" && memory ? { memory } : {}),
      ...(typeof type === "string" && type ? { type } : {}),
      ...(typeof source === "string" && source ? { source } : {}),
      ...(typeof q === "string" && q ? { q } : {}),
    };
  },
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "Knowledge — Cognitive KM" }, { name: "description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:title", content: "Knowledge — Cognitive KM" }, { property: "og:description", content: "Your private evidence-grounded Cognitive KM workspace." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(objectsQuery),
      context.queryClient.ensureQueryData(relationshipsQuery),
      context.queryClient.ensureQueryData(sourcesQuery),
    ]),
  component: KnowledgePage,
});

function KnowledgePage() {
  const { data: objects } = useSuspenseQuery(objectsQuery);
  const { data: relationships } = useSuspenseQuery(relationshipsQuery);
  const { data: sources } = useSuspenseQuery(sourcesQuery);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeMemory = (MEMORIES as readonly string[]).includes(search.memory ?? "")
    ? (search.memory as Memory)
    : null;
  const q = (search.q ?? "").toLowerCase();
  const activeType = OBJECT_TYPES.find((t) => t === search.type) ?? null;
  /** Changes one filter and keeps the others. */
  const filter = (next: { memory?: string | null; q?: string; type?: string | null; source?: string | null }, replace = false) => {
    const memory = next.memory === undefined ? search.memory : next.memory;
    const type = next.type === undefined ? search.type : next.type;
    const text = next.q === undefined ? search.q : next.q;
    const source = next.source === undefined ? search.source : next.source;
    void navigate({
      to: ".",
      replace,
      search: { ...(memory ? { memory } : {}), ...(type ? { type } : {}), ...(source ? { source } : {}), ...(text ? { q: text } : {}) },
    });
  };

  const counts = new Map<Memory, number>();
  const relationshipCounts = new Map<string, number>();
  for (const o of objects) {
    const m = memoryOf(o.type, o.epistemic_status);
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  for (const r of relationships) {
    relationshipCounts.set(r.source_object_id, (relationshipCounts.get(r.source_object_id) ?? 0) + 1);
    relationshipCounts.set(r.target_object_id, (relationshipCounts.get(r.target_object_id) ?? 0) + 1);
  }
  const activeSource = sources.find((s) => s.id === search.source) ?? null;
  const fromSource = activeSource ? itemsForSource(objects, relationships, activeSource.id) : null;
  const visible = objects.filter(
    (o) =>
      (!fromSource || fromSource.extracted.has(o.id) || fromSource.connected.has(o.id)) &&
      (!activeMemory || memoryOf(o.type, o.epistemic_status) === activeMemory) &&
      (!activeType || o.type === activeType) &&
      (!q || o.title.toLowerCase().includes(q) || o.content.toLowerCase().includes(q)),
  );

  return (
    <div className="km-flow">
      <ContextHeader
        breadcrumbs={["Private knowledge"]}
        title="Knowledge"
        description={activeMemory ? MEMORY_HINTS[activeMemory] : "Your register comes after Capture and Review. Explore five kinds of memory, open an item, and follow its evidence and connections."}
        actions={<AddKnowledge />}
      />
      <div className="flex flex-wrap gap-(--ckm-space-2)" role="group" aria-label="Filter by memory">
        <FilterPill label={`All ${objects.length}`} active={!activeMemory} onClick={() => filter({ memory: null })} />
        {MEMORIES.map((m) => (
          <FilterPill key={m} label={`${MEMORY_LABELS[m]} ${counts.get(m) ?? 0}`} active={activeMemory === m} onClick={() => filter({ memory: m })} />
        ))}
      </div>
      <div className="grid gap-(--ckm-space-3) sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_14rem_14rem]">
        <div className="sm:col-span-2 lg:col-span-1">
        <KnowledgeSearch
          aria-label="Search knowledge"
          placeholder="Search titles and details"
          value={search.q ?? ""}
          onChange={(value) => filter({ q: value }, true)}
        />
        </div>
        <Select value={activeType ?? "all"} onValueChange={(v) => filter({ type: v === "all" ? null : v })}>
          <SelectTrigger aria-label="Filter by kind of item">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Every kind of item</SelectItem>
            {OBJECT_TYPES.map((t) => (
              <SelectItem key={t} value={t}>
                {TYPE_LABELS[t]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Combobox
          ariaLabel="Filter by source"
          value={activeSource?.id ?? "all"}
          onChange={(v) => filter({ source: v === "all" ? null : v })}
          options={[{ value: "all", label: "Every source" }, ...sources.map((s) => ({ value: s.id, label: s.title }))]}
          placeholder="Every source"
          searchPlaceholder="Type a source name"
          emptyText="No source matches."
        />
      </div>
      {activeSource && fromSource ? (
        <div className="flex flex-wrap items-center gap-(--ckm-space-2)">
          <p className="ckm-body km-text-container">
            From the source “{activeSource.title}”: {fromSource.extracted.size} extracted {fromSource.extracted.size === 1 ? "item" : "items"} and{" "}
            {fromSource.connected.size} connected to them.
          </p>
          <Button variant="ghost" size="sm" onClick={() => filter({ source: null })}>
            Clear source filter
          </Button>
        </div>
      ) : null}

      {objects.length === 0 ? (
        <EmptyState title="Nothing here yet" action={<Link to="/capture" className={buttonVariants()}>Capture your first source</Link>}>
          Start with Capture. Extracted statements and generated proposals then wait in Review before they become part of your working knowledge.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState title="Nothing matches these filters">Try another memory category, another kind of item or a broader search term.</EmptyState>
      ) : (
        <Panel title={`Knowledge register · ${visible.length}`} padding="md">
          <LimitedList key={`${activeMemory}-${activeType}-${activeSource?.id}-${q}`} items={visible} limit={3} noun="items">
            {(o) => {
              const memory = memoryOf(o.type, o.epistemic_status);
              const summary = o.content && o.content !== o.title
                ? o.content.length > 240 ? `${o.content.slice(0, 239)}…` : o.content
                : null;
              return (
                <li key={o.id}>
                  <KnowledgeEntityCard
                    kind={TYPE_LABELS[o.type as ObjectType] ?? o.type}
                    title={o.title}
                    {...(summary ? { summary } : {})}
                    context={`${label(o.epistemic_status)}${memory ? ` · ${MEMORY_LABELS[memory]} memory` : ""} · ${ORIGIN_LABELS[o.origin] ?? o.origin}${fromSource?.connected.has(o.id) ? " · Connected to this source" : ""}`}
                    status={knowledgeStatus(o.epistemic_status)}
                    updatedAt={formatWhen(o.created_at)}
                    relationships={relationshipCounts.get(o.id) ?? 0}
                    onClick={() => void navigate({ to: "/knowledge/$id", params: { id: o.id } })}
                  />
                </li>
              );
            }}
          </LimitedList>
        </Panel>
      )}
    </div>
  );
}
