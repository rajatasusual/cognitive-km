import { ContextHeader } from "@/design-system/design-system---cognitive-km-83294a";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { LoadError, MissingPage } from "@/components/route-feedback";
import { formatWhen } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { inquiriesQuery, promptSourcesQuery } from "@/lib/km-data";
import { promptsIn } from "@/lib/km-import";
import { askQuestion } from "@/lib/km.functions";

export const Route = createFileRoute("/_authenticated/ask/")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({ meta: [{ title: "Ask — Cognitive KM" }, { name: "description", content: "Ask what has been learned and get an answer traced to your recorded evidence." }, { property: "og:title", content: "Ask — Cognitive KM" }, { property: "og:description", content: "Ask what has been learned and get an answer traced to your recorded evidence." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  loader: ({ context }) =>
    Promise.all([
      context.queryClient.ensureQueryData(inquiriesQuery),
      context.queryClient.ensureQueryData(promptSourcesQuery),
    ]),
  component: AskPage,
});

function AskPage() {
  const { data: inquiries } = useSuspenseQuery(inquiriesQuery);
  const { data: promptSources } = useSuspenseQuery(promptSourcesQuery);
  const queryClient = useQueryClient();
  const navigate = Route.useNavigate();
  const ask = useServerFn(askQuestion);
  const [question, setQuestion] = useState("");
  const [includeRestricted, setIncludeRestricted] = useState(false);
  const suggestions = promptSources.flatMap((s) => promptsIn(s.content)).slice(0, 20);

  const run = useMutation({
    mutationFn: () => ask({ data: { question: question.trim(), includeRestricted } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["inquiries"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
      await navigate({ to: "/ask/$id", params: { id: result.id } });
    },
    onError: () => toast.error("The answer could not be produced. Your question is still here; try again."),
  });

  return (
    <div>
      <ContextHeader breadcrumbs={["Private knowledge"]} title="Ask" description="Ask what has been learned. The answer is built only from your recorded items, points to each one it relies on, and separates what is evidenced from what is merely said or approved." />

      <form
        className="mt-5 grid gap-4 rounded-md border border-border bg-card p-4 sm:p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim().length >= 5) run.mutate();
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="ask-question">Your question</Label>
          <Textarea
            id="ask-question"
            rows={3}
            maxLength={600}
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={run.isPending}
          />
        </div>
        <div className="flex items-center gap-2">
          <Switch id="ask-restricted" checked={includeRestricted} onCheckedChange={setIncludeRestricted} disabled={run.isPending} />
          <Label htmlFor="ask-restricted" className="font-normal">
            Include restricted material
          </Label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={run.isPending || question.trim().length < 5}>
            {run.isPending ? "Working on the answer…" : "Ask"}
          </Button>
          {run.isPending ? (
            <span className="text-sm text-muted-foreground" role="status">
              Reading your knowledge. This can take a couple of minutes.
            </span>
          ) : null}
        </div>
      </form>

      {suggestions.length > 0 ? (
        <section className="mt-8">
          <h2 className="text-xl font-medium">Suggested questions</h2>
          <p className="mt-1 text-sm text-muted-foreground">From the test prompts in your imported files.</p>
          <ul className="mt-3 grid gap-1.5">
            {suggestions.map((q) => (
              <li key={q}>
                <button
                  type="button"
                  disabled={run.isPending}
                  onClick={() => setQuestion(q)}
                  className="w-full cursor-pointer rounded-md border border-border bg-card px-3 py-2 text-left text-sm hover:bg-muted/60 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {q}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="mt-8">
        <h2 className="text-xl font-medium">Earlier questions</h2>
        {inquiries.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">Nothing asked yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-border overflow-hidden rounded-md border border-border bg-card">
            {inquiries.map((q) => (
              <li key={q.id}>
                <Link to="/ask/$id" params={{ id: q.id }} className="block px-4 py-3 hover:bg-muted/60">
                  <p className="font-medium">{q.question}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{formatWhen(q.created_at)}</p>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
