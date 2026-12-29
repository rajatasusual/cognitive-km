import { createFileRoute } from "@tanstack/react-router";

import { KnowledgeCycleGuide } from "@/components/knowledge-cycle";
import { ContextHeader } from "@/design-system/design-system---cognitive-km-83294a";

const DESCRIPTION = "A plain-language guide to Capture, Review, Knowledge, Ask and History, including ingestion, discovery, investigation and knowledge states.";

export const Route = createFileRoute("/_authenticated/help")({
  head: () => ({
    meta: [
      { title: "Help: the knowledge cycle — Cognitive KM" },
      { name: "description", content: DESCRIPTION },
      { property: "og:title", content: "Help: the knowledge cycle — Cognitive KM" },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: HelpPage,
});

function HelpPage() {
  return (
    <div className="km-flow">
      <ContextHeader
        breadcrumbs={["Private knowledge"]}
        title="Help: the knowledge cycle"
        description="A quick-reference guide to what the app does, what each state means, and where you make the decisions."
      />
      <KnowledgeCycleGuide />
    </div>
  );
}
