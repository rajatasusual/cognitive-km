import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { configuredProvider, describeAiFailure, localModel, modelLabel, runStructured, selectProvider } from "./ai.server";
import { HYPOTHESIS_STATES, readHypothesisDetails, readStatementDetails } from "./km";
import { independentOrigins } from "./km-confidence";
import { assembleInvestigation } from "./km-evidence";
import { stepFormats } from "./km-exchange";
import { scopeDefinitionSchema } from "./km-governance";
import { chooseSuggestions, investigationFingerprint } from "./km-investigation";
import { visibleObjects } from "./km-network";
import {
  INVESTIGATION_PROMPT_VERSION,
  investigationKnowledge,
  investigationRequest,
  investigationSelection,
} from "./km-prompts";
import { loadHypothesisNetwork, NO_SERVER_KEY_MESSAGE, recordModelEvents, serverWriter } from "./km-read.server";

type Outcome = { ok: true } | { ok: false; error: string };

/** The database refuses a step with a code starting "KM" and a sentence meant for the person. */
function refusal(error: { code?: string; message?: string } | null): string | null {
  if (!error) return null;
  if (error.code?.startsWith("KM")) return error.message ?? "That change was refused.";
  if (error.code === "42501") return "You are not permitted to make that change.";
  return null;
}

function investigationInputs(
  network: Awaited<ReturnType<typeof loadHypothesisNetwork>>,
  hypothesis: { id: string; title: string; content: string; details: unknown; updated_at: string; source_id: string | null },
  scope: string,
  includeRestricted: boolean,
) {
  const details = readHypothesisDetails(hypothesis.details);
  const { kept, excluded } = visibleObjects(network, includeRestricted);
  const candidates = kept.filter((o) => o.id !== hypothesis.id);
  const byDate = investigationSelection(network, hypothesis, details, candidates, scope);
  const formats = stepFormats("investigation", process.env["EXCHANGE_FORMAT"], localModel());
  const request = investigationRequest(
    { proposition: hypothesis.content || hypothesis.title, details, scope },
    investigationKnowledge(formats.send, network, hypothesis.id, byDate),
    formats.reply,
  );
  const includedIds = new Set([hypothesis.id, ...byDate.map((o) => o.id)]);
  const sourceIds = new Set(
    [hypothesis.source_id, ...byDate.map((o) => o.source_id)]
      .filter((id): id is string => typeof id === "string"),
  );
  const relationships = network.relationships
    .filter((link) => includedIds.has(link.source_object_id) || includedIds.has(link.target_object_id))
    .map((link) => ({ ...link }))
    .sort((a, b) =>
      `${a.source_object_id}|${a.target_object_id}|${a.type}|${a.status}`.localeCompare(
        `${b.source_object_id}|${b.target_object_id}|${b.type}|${b.status}`,
      ),
    );
  const sources = network.sources
    .filter((source) => sourceIds.has(source.id))
    .map((source) => ({ ...source }))
    .sort((a, b) => a.id.localeCompare(b.id));
  const fingerprint = investigationFingerprint({
    request: {
      step: request.step,
      name: request.name,
      instructions: request.instructions,
      input: request.input,
      schema: request.schema,
      reply: request.reply,
    },
    hypothesis: {
      id: hypothesis.id,
      title: hypothesis.title,
      content: hypothesis.content,
      details,
      updated_at: hypothesis.updated_at,
    },
    evidence: byDate.map((item) => ({
      id: item.id,
      type: item.type,
      title: item.title,
      content: item.content,
      origin: item.origin,
      epistemic_status: item.epistemic_status,
      institutional_status: item.institutional_status,
      source_id: item.source_id,
      occurred_on: item.occurred_on,
      details: item.details,
      updated_at: item.updated_at,
    })),
    relationships,
    sources,
    excludedRestricted: excluded,
    includeRestricted,
    scope,
    model: modelLabel(),
    provider: configuredProvider() ?? "",
    promptVersion: INVESTIGATION_PROMPT_VERSION,
  });
  return { details, byDate, excluded, request, fingerprint };
}

export const transitionHypothesisState = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        hypothesisId: z.string().uuid(),
        expected: z.enum(HYPOTHESIS_STATES),
        targetState: z.enum(HYPOTHESIS_STATES),
        rationale: z.string().max(2000).default(""),
        scope: z.unknown().optional(),
        investigationId: z.string().uuid().optional(),
        exception: z.string().max(2000).default(""),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<Outcome> => {
    let scope: z.infer<typeof scopeDefinitionSchema> | undefined;
    if (data.targetState === "accepted_within_scope") {
      const parsed = scopeDefinitionSchema.safeParse(data.scope);
      if (!parsed.success) return { ok: false, error: "Describe the scope in which it holds." };
      scope = parsed.data;
    }
    let currentFingerprint: string | undefined;
    if (data.targetState === "supported" || data.targetState === "contested") {
      const { data: hypothesisRow, error: hypothesisError } = await context.supabase
        .from("knowledge_objects")
        .select("id,title,content,details,source_id,updated_at")
        .eq("id", data.hypothesisId)
        .eq("type", "hypothesis")
        .maybeSingle();
      if (hypothesisError) throw hypothesisError;
      if (!hypothesisRow) return { ok: false, error: "That hypothesis no longer exists." };
      const { data: latest, error: investigationError } = await context.supabase
        .from("hypothesis_investigations")
        .select("investigation_scope,include_restricted")
        .eq("hypothesis_id", data.hypothesisId)
        .eq("status", "completed")
        .order("run_number", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (investigationError) throw investigationError;
      if (!latest) return { ok: false, error: "Run a current investigation before making this decision." };
      const network = await loadHypothesisNetwork(
        context.supabase,
        data.hypothesisId,
        [
          hypothesisRow.title,
          hypothesisRow.content,
          readHypothesisDetails(hypothesisRow.details).mechanism,
          ...readHypothesisDetails(hypothesisRow.details).assumptions,
          ...readHypothesisDetails(hypothesisRow.details).falsifiers,
          latest.investigation_scope,
        ].join(" "),
      );
      const current = investigationInputs(
        network,
        hypothesisRow,
        latest.investigation_scope,
        latest.include_restricted,
      );
      currentFingerprint = current.fingerprint;
    }
    let error: { code?: string; message?: string } | null;
    if (currentFingerprint !== undefined) {
      const writer = serverWriter();
      if (!writer) return { ok: false, error: NO_SERVER_KEY_MESSAGE };
      const result = await writer.rpc("transition_hypothesis_current", {
        _id: data.hypothesisId,
        _user_id: context.userId,
        _expected: data.expected,
        _target: data.targetState,
        _current_fingerprint: currentFingerprint,
        _rationale: data.rationale,
        _exception: data.exception,
        ...(data.investigationId ? { _investigation: data.investigationId } : {}),
      });
      error = result.error;
    } else {
      const result = await context.supabase.rpc("transition_hypothesis", {
        _id: data.hypothesisId,
        _expected: data.expected,
        _target: data.targetState,
        _rationale: data.rationale,
        _exception: data.exception,
        ...(scope ? { _scope: scope } : {}),
        ...(data.investigationId ? { _investigation: data.investigationId } : {}),
      });
      error = result.error;
    }
    const refused = refusal(error);
    if (refused) return { ok: false, error: refused };
    if (error) throw error;
    return { ok: true };
  });

export const reviseScope = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ hypothesisId: z.string().uuid(), scope: z.unknown(), rationale: z.string().max(2000) }).parse(d),
  )
  .handler(async ({ data, context }): Promise<Outcome> => {
    const parsed = scopeDefinitionSchema.safeParse(data.scope);
    if (!parsed.success) return { ok: false, error: "Describe the scope in which it holds." };
    const { error } = await context.supabase.rpc("revise_scope", {
      _id: data.hypothesisId,
      _scope: parsed.data,
      _rationale: data.rationale,
    });
    const refused = refusal(error);
    if (refused) return { ok: false, error: refused };
    if (error) throw error;
    return { ok: true };
  });

type InvestigateResult =
  | { ok: true; id: string; reused: boolean; suggested: number; held: number; embeddingUnavailable: boolean }
  | { ok: false; error: string };


export const investigateHypothesis = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        hypothesisId: z.string().uuid(),
        investigationScope: z.string().max(600).optional(),
        includeRestricted: z.boolean().default(false),
        forceRefresh: z.boolean().default(false),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<InvestigateResult> => {
    const { supabase, userId } = context;
    // Reports are saved by the server only, so a person cannot write one by hand.
    const writer = serverWriter();
    if (!writer) return { ok: false, error: NO_SERVER_KEY_MESSAGE };
    const { data: hypothesisRow, error: hypothesisError } = await supabase
      .from("knowledge_objects")
      .select("id,type,title,content,origin,epistemic_status,institutional_status,source_id,occurred_on,details,updated_at")
      .eq("id", data.hypothesisId)
      .eq("type", "hypothesis")
      .maybeSingle();
    if (hypothesisError) throw hypothesisError;
    if (!hypothesisRow) return { ok: false, error: "That hypothesis no longer exists." };
    const details = readHypothesisDetails(hypothesisRow.details);
    const network = await loadHypothesisNetwork(
      supabase,
      data.hypothesisId,
      [hypothesisRow.title, hypothesisRow.content, details.mechanism, ...details.assumptions, ...details.falsifiers, data.investigationScope ?? ""].join(" "),
    );
    const hypothesis = network.objects.find((o) => o.id === data.hypothesisId && o.type === "hypothesis");
    if (!hypothesis) return { ok: false, error: "That hypothesis no longer exists." };
    const prepared = investigationInputs(
      network,
      { ...hypothesisRow, id: hypothesis.id, details },
      data.investigationScope ?? "",
      data.includeRestricted,
    );
    const { byDate, excluded, request, fingerprint } = prepared;
    if (byDate.length === 0) return { ok: false, error: "There is no other knowledge to investigate against yet." };
    if (!data.forceRefresh) {
      const { data: same, error } = await supabase
        .from("hypothesis_investigations")
        .select("id")
        .eq("hypothesis_id", hypothesis.id)
        .eq("status", "completed")
        .eq("fingerprint", fingerprint)
        .order("run_number", { ascending: false })
        .limit(1);
      if (error) throw error;
      const found = same[0];
      if (found) {
        return {
          ok: true,
          id: found.id,
          reused: true,
          suggested: 0,
          held: 0,
          embeddingUnavailable: network.embeddingUnavailable,
        };
      }
    }

    // With no provider set up, nothing is recorded: the person gets the setup message instead of a failed run.
    const inference = selectProvider(process.env);
    if ("problem" in inference) return { ok: false, error: inference.problem };

    // A run left "running" by an interrupted request is closed as failed so it never blocks or misleads.
    const stale = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { error: staleError } = await writer
      .from("hypothesis_investigations")
      .update({ status: "failed", error: "The run was interrupted before it finished." })
      .eq("user_id", userId)
      .eq("hypothesis_id", hypothesis.id)
      .eq("status", "running")
      .lt("created_at", stale);
    if (staleError) throw staleError;

    const { data: run, error: runError } = await writer
      .from("hypothesis_investigations")
      .insert({
        user_id: userId,
        hypothesis_id: hypothesis.id,
        model: modelLabel(),
        fingerprint,
        include_restricted: data.includeRestricted,
        investigation_scope: data.investigationScope ?? "",
      })
      .select("id,run_number")
      .single();
    if (runError) {
      if (runError.code === "23505") return { ok: false, error: "An investigation of this hypothesis is already running." };
      throw runError;
    }
    const log = async (event_type: string, note: string, actor: "user" | "model" = "model") => {
      await recordModelEvents(supabase, userId, [
        {
          event_type,
          actor,
          model: actor === "model" ? modelLabel() : null,
          object_id: hypothesis.id,
          object_title: hypothesis.title,
          resulting_state: hypothesis.epistemic_status,
          note,
        },
      ]);
    };
    await log("investigation_started", `Run ${run.run_number}: ${byDate.length} items read`, "user");

    const fail = async (message: string) => {
      const { error } = await writer
        .from("hypothesis_investigations")
        .update({ status: "failed", error: message })
        .eq("user_id", userId)
        .eq("id", run.id);
      if (error) throw error;
      await log("investigation_failed", `Run ${run.run_number}`);
    };

    let result;
    try {
      const parsed = await runStructured(request);
      const itemById = new Map(byDate.map((o) => [o.id, o]));
      result = assembleInvestigation({
        hypothesisId: hypothesis.id,
        proposition: hypothesis.content || hypothesis.title,
        mechanism: details.mechanism,
        falsifiers: details.falsifiers,
        assumptions: details.assumptions,
        items: byDate.map((o) => ({
          id: o.id,
          title: o.title,
          origin: o.origin,
          origin_key: network.originOf(o),
          standing: readStatementDetails(o.details).standing,
        })),
        raw: parsed,
        originsOf: (ids) =>
          independentOrigins(
            ids.map((id) => itemById.get(id)).filter((o): o is NonNullable<typeof o> => !!o),
            network.sourceOf,
            network.relationships,
          ),
        excludedRestricted: excluded,
        generatedAt: new Date().toISOString(),
      });
    } catch (e) {
      await fail(describeAiFailure(e));
      return { ok: false, error: "The investigation could not be completed. The hypothesis is unchanged; you can try again." };
    }

    try {
      if (result.assessments.length > 0) {
        const { error } = await writer.from("hypothesis_investigation_evidence").insert(
          result.assessments.map((a) => ({
            user_id: userId,
            investigation_id: run.id,
            knowledge_object_id: a.item_id,
            stance: a.stance,
            relevance: a.relevance,
            origin_key: a.origin_key,
            falsifier_index: a.falsifier_index,
            rationale: a.rationale,
          })),
        );
        if (error) throw error;
      }
      const { error: doneError } = await writer
        .from("hypothesis_investigations")
        .update({ status: "completed", result })
        .eq("user_id", userId)
        .eq("id", run.id);
      if (doneError) throw doneError;
    } catch (e) {
      console.error("[investigation]", e);
      await fail("The report could not be saved.");
      return { ok: false, error: "The investigation could not be saved. The hypothesis is unchanged; you can try again." };
    }

    // Evidence the report found becomes candidate connections for the person to assess in Review.
    // Only a limited, balanced selection is sent, so Review stays readable; the rest stay in the report.
    const existing = network.linkKeys;
    const { chosen, held } = chooseSuggestions(result.assessments, {
      alreadyLinked: (a) => existing.has(`${a.item_id}|${hypothesis.id}|${a.stance}`),
      openSuggestions: network.relationships.filter(
        (r) => r.status === "candidate" && (r.source_object_id === hypothesis.id || r.target_object_id === hypothesis.id),
      ).length,
    });
    const suggestions = chosen.map((a) => ({
        source_object_id: a.item_id,
        target_object_id: hypothesis.id,
        type: a.stance,
        origin: "generated",
        status: "candidate",
        rationale: a.rationale || `Found by investigation run ${run.run_number}.`,
      }));
    if (suggestions.length > 0) {
      const { error } = await supabase.from("relationships").insert(suggestions);
      if (error) throw error;
    }
    const events = [
      {
        event_type: "investigation_completed",
        note: `Run ${run.run_number}: ${result.overall_assessment.replace(/_/g, " ")}; ${result.supporting_evidence.item_ids.length} supporting from ${result.supporting_evidence.independent_origins} independent origins, ${result.opposing_evidence.item_ids.length} opposing${suggestions.length ? `; ${suggestions.length} connections sent to Review` : ""}${held ? `; ${held} more kept in the report only` : ""}`,
      },
      ...result.falsifier_results.map((f) => ({
        event_type: "falsifier_assessed",
        note: `${f.status.replace(/_/g, " ")}: ${f.falsifier.slice(0, 200)}`,
      })),
    ].map((e) => ({
      ...e,
      actor: "model",
      model: modelLabel(),
      object_id: hypothesis.id,
      object_title: hypothesis.title,
      resulting_state: hypothesis.epistemic_status,
    }));
    await recordModelEvents(supabase, userId, events);
    return {
      ok: true,
      id: run.id,
      reused: false,
      suggested: suggestions.length,
      held,
      embeddingUnavailable: network.embeddingUnavailable,
    };
  });
