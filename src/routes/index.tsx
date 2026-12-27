import { createFileRoute, Link } from "@tanstack/react-router";

import { buttonVariants } from "@/components/ui/button";
import { ContextHeader, Panel, Tag } from "@/design-system/design-system---cognitive-km-83294a";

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

const STEPS = [
  {
    n: "01",
    title: "Capture",
    text: "Paste a document, transcript or note. Statements are pulled out with the exact passage they came from — as evidence that something was said, not that it is true.",
  },
  {
    n: "02",
    title: "Connect",
    text: "Link items that support, qualify or contradict each other. Apparent contradictions are classified before anyone picks a side.",
  },
  {
    n: "03",
    title: "Hypothesise",
    text: "Propose explanations yourself or let the system suggest them. Generated ideas start as proposals and never become knowledge on their own.",
  },
  {
    n: "04",
    title: "Review",
    text: "Move each hypothesis through investigation. Evidence status and formal approval are tracked separately, and every change is kept in the history.",
  },
];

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
      <div className="km-public-steps">
        {STEPS.map((s) => (
          <Panel key={s.n} title={s.title} headingLevel={2} variant={s.n === "01" ? "raised" : "default"} padding="lg" actions={<Tag variant="outline">{s.n}</Tag>}>
            <p className="ckm-body">{s.text}</p>
          </Panel>
        ))}
      </div>
    </main>
  );
}
