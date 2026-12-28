import { LoadError, MissingPage } from "@/components/route-feedback";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";

import { AddKnowledge } from "@/components/add-knowledge";
import { StatusBadge, Tag } from "@/components/status-badge";
import { ContextHeader, EmptyState, FilterPill, KnowledgeSearch, Panel } from "@/design-system/design-system---cognitive-km-83294a";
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
    if (m) counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  const visible = objects.filter(
    (o) =>
      (!activeMemory || memoryOf(o.type, o.epistemic_status) === activeMemory) &&
      (!q || o.title.toLowerCase().includes(q) || o.content.toLowerCase().includes(q)),
  );

  return (
    <div className="km-flow">
      <ContextHeader
        breadcrumbs={["Private knowledge"]}
        title="Knowledge"
        description={activeMemory ? MEMORY_HINTS[activeMemory] : "Everything you hold, across five kinds of memory"}
        actions={<AddKnowledge />}
      />
      <div className="flex flex-wrap gap-(--ckm-space-2)" role="group" aria-label="Filter by memory">
        <FilterPill label={`All ${objects.length}`} active={!activeMemory} onClick={() => void navigate({ to: ".", search: search.q ? { q: search.q } : {} })} />
        {MEMORIES.map((m) => (
          <FilterPill key={m} label={`${MEMORY_LABELS[m]} ${counts.get(m) ?? 0}`} active={activeMemory === m} onClick={() => void navigate({ to: ".", search: { memory: m, ...(search.q ? { q: search.q } : {}) } })} />
        ))}
      </div>
      <KnowledgeSearch
        aria-label="Search knowledge"
        placeholder="Search titles and details"
        value={search.q ?? ""}
        onChange={(value) => {
          void navigate({ to: ".", replace: true, search: { ...(search.memory ? { memory: search.memory } : {}), ...(value ? { q: value } : {}) } });
        }}
      />

      {objects.length === 0 ? (
        <EmptyState title="Nothing here yet" action={<Link to="/capture" className="ckm-link">Capture a source</Link>}>
          Add an observation yourself, or go to Capture and paste a document to have its statements pulled out with their source passages.
        </EmptyState>
      ) : visible.length === 0 ? (
        <EmptyState title="Nothing matches this filter">Try another memory category or a broader search term.</EmptyState>
      ) : (
        <Panel title="Knowledge register" padding="md">
        <ul className="km-flow">
          {visible.map((o) => (
            <li key={o.id}>
              <Link
                to="/knowledge/$id"
                params={{ id: o.id }}
                className="block ckm-link"
              >
                <div className="flex flex-wrap items-center gap-(--ckm-space-2)">
                  <Tag>{TYPE_LABELS[o.type as ObjectType] ?? o.type}</Tag>
                  <StatusBadge status={o.epistemic_status} />
                  {o.institutional_status !== "not_reviewed" ? (
                    <StatusBadge status={o.institutional_status} />
                  ) : null}
                  {o.origin !== "human" ? (
                    <span className="ckm-caption">{ORIGIN_LABELS[o.origin] ?? o.origin}</span>
                  ) : null}
                </div>
                <p className="ckm-subheading">{o.title}</p>
                {o.content && o.content !== o.title ? (
                  <p className="ckm-body line-clamp-2">{o.content}</p>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
        </Panel>
      )}
    </div>
  );
}
