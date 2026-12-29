import { createFileRoute, Link } from "@tanstack/react-router";

import { buttonVariants } from "@/components/ui/button";
import { KnowledgeCycleDiagram } from "@/components/knowledge-cycle";
import { ContextHeader, Tag } from "@/design-system/design-system---cognitive-km-83294a";

const DESCRIPTION =
  "Capture what you observe, connect it, propose hypotheses and review them against evidence — with every change kept on record.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Cognitive KM — a workspace for evolving understanding" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Cognitive KM — a workspace for evolving understanding" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="km-public">
      <div className="km-flow">
        <div><Tag variant="info">Cognitive KM · Prototype</Tag></div>
        <ContextHeader
          breadcrumbs={[]}
          title="Knowledge that remembers how it came to be believed."
          description="A private workspace that develops, challenges and preserves your understanding — instead of filing documents away and hoping search finds them."
        />
        <div><Link to="/knowledge" className={buttonVariants()}>Open your workspace</Link></div>
      </div>
      <section className="km-flow" aria-labelledby="knowledge-cycle-title">
        <div>
          <h2 id="knowledge-cycle-title" className="ckm-heading">The knowledge cycle</h2>
          <p className="ckm-body">Follow an idea from raw material to reviewed knowledge, then use it and keep the record of how it changed.</p>
        </div>
        <KnowledgeCycleDiagram />
        <p className="ckm-caption">The Help guide inside the workspace explains ingestion, discovery, investigation and every knowledge state.</p>
      </section>
    </main>
  );
}
