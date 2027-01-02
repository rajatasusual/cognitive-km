import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { CollapsiblePanel } from "@/components/collapsible-panel";
import { LoadError, MissingPage } from "@/components/route-feedback";
import { Notice, Panel, RelationshipChip } from "@/design-system/";
import { formatWhen, StatusBadge, Tag } from "@/components/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatDay, label, TYPE_LABELS, type ObjectType } from "@/lib/km";
import {
  ANSWER_PARTS,
  APPLICABILITY_LABELS,
  readStoredAnswer,
  type AnswerItem,
  type AnswerStatement,
} from "@/lib/km-answer";
import { inquiryQuery, sendProposalsToReview } from "@/lib/km-data";

export const Route = createFileRoute("/_authenticated/ask/$id")({
  errorComponent: LoadError,
  notFoundComponent: MissingPage,
  head: () => ({
    meta: [
      { title: "Answer — Cognitive KM" },
      { name: "description", content: "A generated answer traced to your recorded evidence." },
      { property: "og:title", content: "Answer — Cognitive KM" },
      { property: "og:description", content: "A generated answer traced to your recorded evidence." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(inquiryQuery(params.id)),
  component: AnswerPage,
});

function Statement({ statement, items }: { statement: AnswerStatement; items: Map<string, AnswerItem> }) {
  const unsupported =
    statement.unsupported ||
    !statement.item_ids.some((id) => items.get(id)?.origin !== "generated");
  const references = [
    ...statement.item_ids.map((id) => ({ id, kind: "supported" as const })),
    ...statement.unverified_item_ids.map((id) => ({ id, kind: "unverified" as const })),
    ...statement.proposal_item_ids.map((id) => ({ id, kind: "proposal" as const })),
  ];
  return (
    <li>
      <Panel variant="muted">
        <div className="flex flex-wrap items-center gap-1.5">
          {statement.label ? <Tag>{statement.label}</Tag> : null}
          {unsupported ? <Tag>No verified supporting evidence</Tag> : null}
          {unsupported && statement.proposal_item_ids.length > 0 ? <Tag>Proposal, not evidence</Tag> : null}
          {APPLICABILITY_LABELS[statement.applicability] ? (
            <StatusBadge status="pending" label={APPLICABILITY_LABELS[statement.applicability]} />
          ) : null}
        </div>
        <p className="mt-1.5 text-sm leading-relaxed">{statement.text}</p>
        <ul className="mt-2 grid gap-1.5">
          {references.map(({ id, kind }) => {
            const item = items.get(id);
            const generated = item?.origin === "generated" || kind === "proposal";
            return (
              <li key={id} className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                {generated ? (
                  <Tag>Generated proposal — not evidence</Tag>
                ) : kind === "supported" ? (
                  <RelationshipChip verb="checked as support" direction="outgoing" status="inferred" />
                ) : (
                  <Tag>Cited, not verified as support</Tag>
                )}
                {item ? <Tag>{TYPE_LABELS[item.type as ObjectType] ?? item.type}</Tag> : null}
                <Link to="/knowledge/$id" params={{ id }} className="ckm-link">
                  {item?.title ?? "A recorded item"}
                </Link>
                {item ? (
                  <span>
                    {formatDay(item.date)}
                    {item.source_title ? ` · ${item.source_title}` : ""}
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      </Panel>
    </li>
  );
}

function AnswerPage() {
  const { id } = Route.useParams();
  const { data: inquiry } = useSuspenseQuery(inquiryQuery(id));
  const queryClient = useQueryClient();
  const answer = readStoredAnswer(inquiry.answer);
  const items = new Map(answer.items.map((i) => [i.id, i]));
  const { connections, hypotheses } = answer.proposals;
  const proposalCount = connections.length + hypotheses.length;
  const [openParts, setOpenParts] = useState<Record<string, boolean>>({});
  const allOpen = ANSWER_PARTS.every((part) => openParts[part.key]);

  const send = useMutation({
    mutationFn: () => sendProposalsToReview(inquiry, answer.proposals),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["inquiries"] }),
        queryClient.invalidateQueries({ queryKey: ["objects"] }),
        queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
    },
    onError: () => toast.error("The suggestions could not be sent. Please try again."),
  });
  const sendButton = (
    <Button disabled={send.isPending} onClick={() => send.mutate()}>
      {send.isPending ? "Sending…" : `Send ${proposalCount} suggestions to Review`}
    </Button>
  );

  return (
    <article className="km-flow">
      <div>
        <Link to="/ask" className="text-sm text-muted-foreground hover:text-foreground">
          ← Ask
        </Link>
        <h1 className="mt-3 text-3xl leading-tight font-medium">{inquiry.question}</h1>
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <StatusBadge status="pending" label="Generated answer — not evidence in itself" />
          <Tag>Built from {answer.items.length} of your items</Tag>
          <Tag>
            {inquiry.excluded_restricted > 0
              ? `${inquiry.excluded_restricted} restricted items left out`
              : inquiry.include_restricted
                ? "Restricted material included"
                : "No restricted material used"}
          </Tag>
          <span className="ckm-caption">
            {formatWhen(inquiry.created_at)} · {inquiry.model ?? "a model"}
          </span>
        </div>
      </div>

      {proposalCount === 0 ? (
        <Notice
          title="Next step: check the cited items"
          action={
            <Link to="/ask" className={buttonVariants({ variant: "outline" })}>
              Ask another question
            </Link>
          }
        >
          This answer raised nothing new to decide. Open any cited item to see its source passage and connections.
        </Notice>
      ) : inquiry.proposals_sent_at ? (
        <Notice
          title="Next step: decide on the suggestions in Review"
          action={
            <Link to="/review" className={buttonVariants()}>
              Go to Review
            </Link>
          }
        >
          {hypotheses.length} possible hypotheses and {connections.length} possible connections from this answer were
          sent on {formatWhen(inquiry.proposals_sent_at)}. They join your knowledge only once you decide there.
        </Notice>
      ) : (
        <Notice title={`Next step: send ${proposalCount} suggestions to Review`} action={sendButton}>
          While answering, {hypotheses.length} possible hypotheses and {connections.length} possible connections came
          up. They are not part of your knowledge unless you send them to Review and decide there.
        </Notice>
      )}

      {answer.summary ? (
        <div>
          <p className="text-lg leading-snug">{answer.summary}</p>
          {answer.summary_item_ids.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {answer.summary_item_ids.map((id) => {
                const item = items.get(id);
                const generated = item?.origin === "generated";
                return (
                  <li key={id} className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    {generated ? <Tag>Generated proposal — not evidence</Tag> : <Tag>Checked summary source</Tag>}
                    <Link to="/knowledge/$id" params={{ id }} className="ckm-link">
                      {item?.title ?? "A recorded item"}
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-(--ckm-space-2)">
        <h2 className="ckm-heading">The answer in {ANSWER_PARTS.length} parts</h2>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpenParts(Object.fromEntries(ANSWER_PARTS.map((part) => [part.key, !allOpen])))}
        >
          {allOpen ? "Hide all parts" : "Show all parts"}
        </Button>
      </div>

      <div className="grid gap-(--ckm-space-3) md:grid-cols-2">
        {ANSWER_PARTS.map((part, index) => {
          const statements = answer.parts[part.key] ?? [];
          return (
            <CollapsiblePanel
              key={part.key}
              title={`${index + 1}. ${part.title} · ${statements.length}`}
              open={openParts[part.key] ?? false}
              onOpenChange={(open) => setOpenParts((parts) => ({ ...parts, [part.key]: open }))}
              {...(openParts[part.key] ? { className: "md:col-span-2" } : {})}
              hint={statements.length === 0 ? "Nothing in your knowledge speaks to this." : part.hint}
            >
              <p className="ckm-caption">{part.hint}</p>
              {statements.length === 0 ? (
                <p className="mt-3 text-sm text-muted-foreground">Nothing in your knowledge speaks to this.</p>
              ) : (
                <ul className="mt-3 grid gap-2">
                  {statements.map((s, i) => (
                    <Statement key={`${part.key}-${i}`} statement={s} items={items} />
                  ))}
                </ul>
              )}
            </CollapsiblePanel>
          );
        })}
      </div>

      {proposalCount > 0 ? (
        <CollapsiblePanel
          title={`Suggestions for Review · ${proposalCount}`}
          variant="muted"
          hint={`${hypotheses.length} possible hypotheses and ${connections.length} possible connections. Open to read them before sending.`}
        >
          <ul className="grid gap-2 text-sm">
            {hypotheses.map((h) => (
              <li key={h.proposition}>
                <Panel>
                  <Tag>Hypothesis</Tag>
                  <p className="mt-1">{h.proposition}</p>
                </Panel>
              </li>
            ))}
            {connections.map((c) => (
              <li key={`${c.from_id}-${c.to_id}-${c.type}`}>
                <Panel>
                  <p>
                    {items.get(c.from_id)?.title ?? "An item"}{" "}
                    <RelationshipChip verb={label(c.type)} direction="outgoing" status="proposed" />{" "}
                    {items.get(c.to_id)?.title ?? "an item"}
                  </p>
                  {c.rationale ? <p className="mt-1 text-muted-foreground">{c.rationale}</p> : null}
                </Panel>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            {inquiry.proposals_sent_at ? (
              <Link to="/review" className={buttonVariants()}>
                Go to Review
              </Link>
            ) : (
              sendButton
            )}
          </div>
        </CollapsiblePanel>
      ) : null}
    </article>
  );
}
