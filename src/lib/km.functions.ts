import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { describeAiFailure, localModel, modelLabel, runStructured } from "./ai.server";
import { EmbeddingUnavailableError } from "./km-embeddings.server";
import { extractedItemType, hasTestableTerms, initialEpistemicState, validIsoDate, verifiedExcerpt } from "./km";
import { resolveStatements, stripItemNumbers, type StoredAnswer } from "./km-answer";
import { stepFormats } from "./km-exchange";
import { readScopeDefinition, scopeLines } from "./km-governance";
import { itemFacts, visibleObjects } from "./km-network";
import {
  answerKnowledge,
  answerCitationVerificationRequest,
  answerRequest,
  discoveryKnowledge,
  discoveryRequest,
  discoverySelection,
  expandShortlist,
  extractionRequest,
  PART_KEYS,
  SELECT_ABOVE,
  shortlistRequest,
  shortlistSelection,
} from "./km-prompts";
import { embedKnowledgeObjects, loadCandidateNetwork, recordModelEvents } from "./km-read.server";

type AiResult =
  | { ok: true; summary: string; embeddingUnavailable?: boolean }
  | { ok: false; error: string };

async function tryEmbedKnowledgeObjects(
  supabase: Parameters<typeof embedKnowledgeObjects>[0],
  ids: string[],
) {
  try {
    await embedKnowledgeObjects(supabase, ids);
    return false;
  } catch (error) {
    if (!(error instanceof EmbeddingUnavailableError)) throw error;
    return true;
  }
}

export const extractFromSource = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sourceId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }): Promise<AiResult> => {
    const { supabase } = context;
    const { data: source, error } = await supabase
      .from("sources")
      .select("id,title,kind,content,document_date,notes")
      .eq("id", data.sourceId)
      .maybeSingle();
    if (error) throw error;
    if (!source) return { ok: false, error: "That source no longer exists." };

    let parsed: ReturnType<ReturnType<typeof extractionRequest>["parse"]>;
    try {
      parsed = await runStructured(extractionRequest(source));
    } catch (e) {
      return { ok: false, error: describeAiFailure(e) };
    }

    const documentDate = source.document_date ?? validIsoDate(parsed.document_date);
    let recordedAsClaims = 0;
    const rows = parsed.items.slice(0, 16).map((item) => {
      const terms = {
        mechanism: item.mechanism.trim(),
        assumptions: [] as string[],
        falsifiers: item.falsifiers.map((f) => f.trim()).filter((f) => f.length > 0).slice(0, 4),
      };
      // A proposed explanation with no mechanism or nothing that would prove it wrong is kept as a claim.
      const type = extractedItemType(item.type, terms);
      if (type !== item.type) recordedAsClaims += 1;
      return {
        type,
        title: item.title.slice(0, 160),
        content: item.content,
        origin: "extracted",
        source_id: source.id,
        // Keep a passage only when it really appears in the source, so provenance stays exact.
        source_excerpt: verifiedExcerpt(source.content, item.excerpt),
        epistemic_status: initialEpistemicState(type),
        occurred_on: validIsoDate(item.date) ?? documentDate,
        details: {
          said_by: item.said_by,
          standing: item.standing,
          caveats: item.caveats.slice(0, 8),
          cites: item.cites,
          restricted: item.restricted,
          ...(type === "hypothesis" ? terms : {}),
        },
      };
    });
    if (rows.length === 0) return { ok: true, summary: "Nothing to extract was found in that source." };

    const { data: inserted, error: insertError } = await supabase
      .from("knowledge_objects")
      .insert(rows)
      .select("id,title,epistemic_status");
    if (insertError) throw insertError;
    const embeddingUnavailable = await tryEmbedKnowledgeObjects(
      supabase,
      inserted.map((o) => o.id),
    );
    if (!source.document_date && documentDate) {
      const { error: dateError } = await supabase
        .from("sources")
        .update({ document_date: documentDate })
        .eq("id", source.id);
      if (dateError) throw dateError;
    }
    await recordModelEvents(
      supabase,
      context.userId,
      inserted.map((o) => ({
        event_type: "evidence_extracted",
        actor: "model",
        model: modelLabel(),
        object_id: o.id,
        object_title: o.title,
        resulting_state: o.epistemic_status,
        note: `From “${source.title}”`,
      })),
    );
    return {
      ok: true,
      summary: `${inserted.length} items extracted from “${source.title}”.${recordedAsClaims ? ` ${recordedAsClaims} proposed ${recordedAsClaims === 1 ? "explanation was" : "explanations were"} recorded as ${recordedAsClaims === 1 ? "a claim" : "claims"}: the source gave no mechanism or nothing that would prove ${recordedAsClaims === 1 ? "it" : "them"} wrong.` : ""}`,
      embeddingUnavailable,
    };
  });

export const storeKnowledgeEmbeddings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ ids: z.array(z.string().uuid()).max(100) }).parse(d))
  .handler(async ({ data, context }) => ({
    embeddingUnavailable: await tryEmbedKnowledgeObjects(context.supabase, data.ids),
  }));

export const discoverKnowledge = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AiResult> => {
    const { supabase } = context;
    const { data: activeHypotheses, error: hypothesisReadError } = await supabase
      .from("knowledge_objects")
      .select("title,content")
      .eq("type", "hypothesis")
      .in("epistemic_status", ["proposed", "under_investigation", "reopened", "contested", "unresolved"])
      .order("updated_at", { ascending: false })
      .limit(10);
    if (hypothesisReadError) throw hypothesisReadError;
    const focusText = activeHypotheses?.map((row) => `${row.title} ${row.content}`).join("\n");
    const network = await loadCandidateNetwork(supabase, { limit: 400, query: focusText });
    const { kept } = visibleObjects(network, false);
    if (kept.length < 2) {
      return { ok: false, error: "Add at least two knowledge items before looking for connections." };
    }
    const objects = discoverySelection(network, kept);
    const formats = stepFormats("discovery", process.env["EXCHANGE_FORMAT"], localModel());

    let parsed: ReturnType<ReturnType<typeof discoveryRequest>["parse"]>;
    try {
      parsed = await runStructured(discoveryRequest(discoveryKnowledge(formats.send, network, objects), formats.reply));
    } catch (e) {
      return { ok: false, error: describeAiFailure(e) };
    }

    const seen = new Set(network.linkKeys);
    const relRows: {
      source_object_id: string;
      target_object_id: string;
      type: string;
      origin: string;
      status: string;
      contradiction_type: string | null;
      rationale: string;
    }[] = [];
    for (const c of parsed.connections.slice(0, 8)) {
      const from = objects[c.from - 1];
      const to = objects[c.to - 1];
      if (!from || !to || from.id === to.id) continue;
      const key = `${from.id}|${to.id}|${c.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      relRows.push({
        source_object_id: from.id,
        target_object_id: to.id,
        type: c.type,
        origin: "generated",
        status: "candidate",
        contradiction_type:
          c.type === "contradicts" && c.contradiction_type !== "none" ? c.contradiction_type : null,
        rationale: c.rationale,
      });
    }

    const events: {
      event_type: string;
      actor: string;
      model: string;
      object_id: string;
      object_title: string;
      resulting_state: string;
      note: string;
    }[] = [];
    let hypothesisCount = 0;
    const hypothesisIds: string[] = [];
    // A generated hypothesis is kept only when it says how it works and what would prove it wrong.
    for (const h of parsed.hypotheses.filter((x) => hasTestableTerms(x)).slice(0, 3)) {
      const { data: created, error: hError } = await supabase
        .from("knowledge_objects")
        .insert({
          type: "hypothesis",
          title: h.proposition.slice(0, 160),
          content: h.proposition,
          origin: "generated",
          epistemic_status: "proposed",
          details: { mechanism: h.mechanism, assumptions: h.assumptions, falsifiers: h.falsifiers },
        })
        .select("id,title")
        .single();
      if (hError) throw hError;
      hypothesisCount += 1;
      hypothesisIds.push(created.id);
      events.push({
        event_type: "hypothesis_proposed",
        actor: "model",
        model: modelLabel(),
        object_id: created.id,
        object_title: created.title,
        resulting_state: "proposed",
        note: "Generated during discovery",
      });
      for (const n of new Set(h.based_on)) {
        const basis = objects[n - 1];
        if (!basis) continue;
        relRows.push({
          source_object_id: created.id,
          target_object_id: basis.id,
          type: "derived_from",
          origin: "generated",
          status: "candidate",
          contradiction_type: null,
          rationale: "The hypothesis was generated with this item in view.",
        });
      }
    }
    const embeddingUnavailable =
      network.embeddingUnavailable ||
      (hypothesisIds.length > 0 && (await tryEmbedKnowledgeObjects(supabase, hypothesisIds)));

    if (relRows.length > 0) {
      const { error: insertError } = await supabase.from("relationships").insert(relRows);
      if (insertError) throw insertError;
      const titles = new Map(objects.map((o) => [o.id, o.title]));
      for (const r of relRows) {
        if (r.type === "derived_from") continue;
        events.push({
          event_type: "connection_inferred",
          actor: "model",
          model: modelLabel(),
          object_id: r.source_object_id,
          object_title: titles.get(r.source_object_id) ?? "",
          resulting_state: "candidate",
          note: r.type,
        });
      }
    }
    await recordModelEvents(supabase, context.userId, events);
    const connectionCount = relRows.filter((r) => r.type !== "derived_from").length;
    return {
      ok: true,
      summary: `${hypothesisCount} hypotheses and ${connectionCount} connections proposed for your review, from ${objects.length} of ${kept.length} items read.`,
      embeddingUnavailable,
    };
  });

type AskResult =
  | { ok: true; id: string; embeddingUnavailable: boolean }
  | { ok: false; error: string };

export const askQuestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ question: z.string().trim().min(5).max(600), includeRestricted: z.boolean() }).parse(d),
  )
  .handler(async ({ data, context }): Promise<AskResult> => {
    const { supabase } = context;
    const network = await loadCandidateNetwork(supabase, {
      limit: 400,
      query: data.question,
    });
    const { sourceOf, dateOf } = network;
    const { kept, excluded } = visibleObjects(network, data.includeRestricted);
    if (kept.length === 0) {
      return { ok: false, error: "There is no knowledge to answer from yet. Capture some sources first." };
    }
    const byDate = [...kept].sort((a, b) => (dateOf(a) ?? "9999").localeCompare(dateOf(b) ?? "9999"));

    try {
      // Step 1: when the network is large, narrow it without losing old or thinly repeated material:
      // rank by closeness to the question and to live work, let the model pick seeds, then widen
      // along recorded connections by weight.
      let chosen = byDate;
      if (byDate.length > SELECT_ABOVE) {
        const shortlist = shortlistSelection(network, byDate, data.question);
        const picked = await runStructured(shortlistRequest(network, shortlist, data.question));
        chosen = expandShortlist(network, byDate, shortlist, picked.items);
      }

      // An accepted hypothesis holds only within its recorded scope; the answer must be told that scope.
      const acceptedIds = chosen.filter((o) => o.epistemic_status === "accepted_within_scope").map((o) => o.id);
      const scopeOf = new Map<string, string>();
      if (acceptedIds.length > 0) {
        const { data: scopes, error: scopeError } = await supabase
          .from("knowledge_scope_definitions")
          .select("knowledge_object_id,scope_definition")
          .in("knowledge_object_id", acceptedIds)
          .is("superseded_at", null);
        if (scopeError) throw scopeError;
        for (const row of scopes) {
          const scope = readScopeDefinition(row.scope_definition);
          if (scope) scopeOf.set(row.knowledge_object_id, scopeLines(scope).join(" | "));
        }
      }

      const formats = stepFormats("answer", process.env["EXCHANGE_FORMAT"], localModel());
      const parsed = await runStructured(
        answerRequest(data.question, answerKnowledge(formats.send, network, chosen, scopeOf), formats.reply),
      );

      const idOf = (n: number) => chosen[n - 1]?.id;
      const generatedNumbers = new Set(
        chosen.flatMap((o, i) => (o.origin === "generated" ? [i + 1] : [])),
      );
      const verificationStatements = PART_KEYS.flatMap((part) =>
        parsed.parts[part].flatMap((statement, index) => {
          const numbers = [...new Set(statement.items)].filter(
            (n) => !!chosen[n - 1] && !generatedNumbers.has(n),
          );
          if (numbers.length === 0) return [];
          return [{
            part,
            index,
            text: statement.text,
            items: numbers.map((n) => itemFacts(network, chosen[n - 1]!, n)),
          }];
        }),
      );
      const summaryCandidates = chosen
        .map((o, i) => ({ o, n: i + 1 }))
        .filter(({ o }) => o.origin !== "generated");
      const verification =
        summaryCandidates.length > 0 || verificationStatements.length > 0
          ? await runStructured(
              answerCitationVerificationRequest(
                JSON.stringify({
                  question: data.question,
                  summary: parsed.summary,
                  summary_items: summaryCandidates.map(({ o, n }) => itemFacts(network, o, n)),
                  statements: verificationStatements,
                }),
                formats.reply,
              ),
            )
          : { summary_items: [], statements: [] };
      const summaryVerifiedNumbers = new Set(
        verification.summary_items.filter((n) => summaryCandidates.some((candidate) => candidate.n === n)),
      );
      const verifiedByStatement = new Map<string, Set<number>>();
      for (const statement of verification.statements) {
        const key = `${statement.part}:${statement.index}`;
        const candidates = verificationStatements.find((candidate) => `${candidate.part}:${candidate.index}` === key);
        if (!candidates) continue;
        verifiedByStatement.set(
          key,
          new Set(statement.items.filter((n) => candidates.items.some((candidate) => candidate.n === n))),
        );
      }
      const parts: StoredAnswer["parts"] = {};
      const cited = new Set<string>([...summaryVerifiedNumbers].map(idOf).filter((id): id is string => !!id));
      for (const key of PART_KEYS) {
        const statements = parsed.parts[key].flatMap((statement, index) =>
          resolveStatements(
            [statement],
            idOf,
            verifiedByStatement.get(`${key}:${index}`) ?? new Set<number>(),
            generatedNumbers,
          ),
        );
        parts[key] = statements;
        for (const s of statements) {
          for (const id of [...s.item_ids, ...s.unverified_item_ids, ...s.proposal_item_ids]) cited.add(id);
        }
      }
      const existing = new Set(network.linkKeys);
      const connections: StoredAnswer["proposals"]["connections"] = [];
      for (const c of parsed.connections.slice(0, 6)) {
        const from = idOf(c.from);
        const to = idOf(c.to);
        if (!from || !to || from === to || existing.has(`${from}|${to}|${c.type}`)) continue;
        existing.add(`${from}|${to}|${c.type}`);
        cited.add(from);
        cited.add(to);
        connections.push({
          from_id: from,
          to_id: to,
          type: c.type,
          contradiction_type:
            c.type === "contradicts" && c.contradiction_type !== "none" ? c.contradiction_type : null,
          rationale: stripItemNumbers(c.rationale),
        });
      }
      const hypotheses = parsed.hypotheses.filter((x) => hasTestableTerms(x)).slice(0, 2).map((h) => {
        const basedOn = [...new Set(h.based_on.map(idOf).filter((id): id is string => !!id))];
        for (const id of basedOn) cited.add(id);
        return {
          proposition: h.proposition,
          mechanism: h.mechanism,
          assumptions: h.assumptions,
          falsifiers: h.falsifiers,
          based_on_ids: basedOn,
        };
      });

      const answer: StoredAnswer = {
        summary: summaryVerifiedNumbers.size > 0 ? stripItemNumbers(parsed.summary) : "",
        summary_item_ids: [...summaryVerifiedNumbers].map((n) => idOf(n)!).filter(Boolean),
        parts,
        items: chosen
          .filter((o) => cited.has(o.id))
          .map((o) => ({
            id: o.id,
            title: o.title,
            type: o.type,
            date: dateOf(o),
            source_title: sourceOf.get(o.source_id ?? "")?.title ?? null,
            origin: o.origin,
          })),
        proposals: { connections, hypotheses },
      };

      const { data: saved, error: saveError } = await supabase
        .from("inquiries")
        .insert({
          question: data.question,
          answer,
          model: modelLabel(),
          include_restricted: data.includeRestricted,
          excluded_restricted: excluded,
        })
        .select("id")
        .single();
      if (saveError) throw saveError;
      await recordModelEvents(supabase, context.userId, [{
        event_type: "question_answered",
        actor: "model",
        model: modelLabel(),
        object_title: data.question.slice(0, 200),
        note: `${chosen.length} items read${excluded ? `, ${excluded} restricted left out` : ""}`,
      }]);
      return { ok: true, id: saved.id, embeddingUnavailable: network.embeddingUnavailable };
    } catch (e) {
      if (e && typeof e === "object" && "code" in e && "details" in e) throw e;
      return { ok: false, error: describeAiFailure(e) };
    }
  });
