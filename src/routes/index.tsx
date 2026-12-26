import { createFileRoute, Link } from "@tanstack/react-router";

import { Button } from "@/components/ui/button";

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
    <main className="min-h-screen bg-background">
      <div className="mx-auto max-w-5xl px-5 py-10 sm:px-8 sm:py-16">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Cognitive KM · Prototype</p>
        <h1 className="mt-6 max-w-3xl text-4xl leading-[1.08] font-medium text-foreground sm:text-6xl">
          Knowledge that remembers how it came to be believed.
        </h1>
        <p className="mt-6 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          A private workspace that develops, challenges and preserves your understanding — instead
          of filing documents away and hoping search finds them.
        </p>
        <div className="mt-8">
          <Button asChild size="lg">
            <Link to="/knowledge">Open your workspace</Link>
          </Button>
        </div>

        <ol className="mt-16 grid gap-px overflow-hidden rounded-md border border-border bg-border sm:grid-cols-2">
          {STEPS.map((s) => (
            <li key={s.n} className="bg-card p-6">
              <span className="font-mono text-xs text-primary">{s.n}</span>
              <h2 className="mt-2 text-2xl font-medium">{s.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{s.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </main>
  );
}
