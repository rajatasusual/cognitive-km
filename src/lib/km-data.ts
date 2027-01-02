// Browser-side reads and writes. Row-level access rules keep each person to their own rows.
import { queryOptions } from "@tanstack/react-query";
import { notFound } from "@tanstack/react-router";

import { hasTestableTerms } from "./km";
import type { StoredAnswer } from "./km-answer";
import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

export type KnowledgeObject = Tables<"knowledge_objects">;
export type Relationship = Tables<"relationships">;
export type KnowledgeEvent = Tables<"knowledge_events">;
export type Source = Tables<"sources">;

const LIST_COLUMNS =
  "id,type,title,content,origin,epistemic_status,institutional_status,source_id,created_at,occurred_on,details" as const;
export type ObjectSummary = Pick<
  KnowledgeObject,
  | "id"
  | "type"
  | "title"
  | "content"
  | "origin"
  | "epistemic_status"
  | "institutional_status"
  | "source_id"
  | "created_at"
  | "occurred_on"
  | "details"
>;

export const objectsQuery = queryOptions({
  queryKey: ["objects"],
  queryFn: async (): Promise<ObjectSummary[]> => {
    const { data, error } = await supabase
      .from("knowledge_objects")
      .select(LIST_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1000);
    if (error) throw error;
    return data;
  },
});

export const objectQuery = (id: string) =>
  queryOptions({
    queryKey: ["objects", id],
    queryFn: async (): Promise<KnowledgeObject> => {
      const { data, error } = await supabase
        .from("knowledge_objects")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

export const relationshipsQuery = queryOptions({
  queryKey: ["relationships"],
  queryFn: async (): Promise<Relationship[]> => {
    const { data, error } = await supabase
      .from("relationships")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1000);
    if (error) throw error;
    return data;
  },
});

export const eventsQuery = queryOptions({
  queryKey: ["events"],
  queryFn: async (): Promise<KnowledgeEvent[]> => {
    const { data, error } = await supabase
      .from("knowledge_events")
      .select("*")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(200);
    if (error) throw error;
    return data;
  },
});

export const objectEventsQuery = (id: string) =>
  queryOptions({
    queryKey: ["events", id],
    queryFn: async (): Promise<KnowledgeEvent[]> => {
      const { data, error } = await supabase
        .from("knowledge_events")
        .select("*")
        .eq("object_id", id)
        .order("created_at", { ascending: false })
        .order("id")
        .limit(100);
      if (error) throw error;
      return data;
    },
  });

const SOURCE_COLUMNS =
  "id,title,kind,created_at,document_date,source_family,reference_code,scope,classification,owner,file_name,notes,is_reference,storage_path,parse_status,parse_error" as const;
export type SourceSummary = Omit<Source, "content" | "content_hash" | "docling_json" | "user_id">;

export const sourcesQuery = queryOptions({
  queryKey: ["sources"],
  queryFn: async (): Promise<SourceSummary[]> => {
    const { data, error } = await supabase
      .from("sources")
      .select(SOURCE_COLUMNS)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(500);
    if (error) throw error;
    return data;
  },
});

export const sourceQuery = (id: string) =>
  queryOptions({
    queryKey: ["sources", id],
    queryFn: async () => {
      if (id === "none") return null;
      const { data, error } = await supabase
        .from("sources")
        .select(SOURCE_COLUMNS)
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

export async function logEvent(event: TablesInsert<"knowledge_events">): Promise<void> {
  const { error } = await supabase.from("knowledge_events").insert(event);
  if (error) throw error;
}

export async function createObject(
  input: TablesInsert<"knowledge_objects">,
): Promise<KnowledgeObject> {
  const { data, error } = await supabase.from("knowledge_objects").insert(input).select().single();
  if (error) throw error;
  await logEvent({
    event_type: input.type === "hypothesis" ? "hypothesis_proposed" : `${input.type}_recorded`,
    object_id: data.id,
    object_title: data.title,
    resulting_state: data.epistemic_status,
  });
  return data;
}

/** Shown to the person when the database refuses a change with a reason of its own. */
export class Refused extends Error {}

/**
 * Changes the evidence status of an item that is not a hypothesis. The database makes the change
 * and writes the history entry together; a hypothesis changes only through its checked steps.
 */
export async function setEvidenceStatus(
  object: Pick<KnowledgeObject, "id" | "epistemic_status">,
  next: string,
  note: string,
): Promise<void> {
  const { error } = await supabase.rpc("set_evidence_status", {
    _id: object.id,
    _expected: object.epistemic_status,
    _target: next,
    _note: note,
  });
  if (error?.code?.startsWith("KM")) throw new Refused(error.message);
  if (error) throw error;
}

/** Records what a hypothesis proposes and what would prove it wrong. Its status is not touched. */
export async function updateHypothesisDetails(
  object: Pick<KnowledgeObject, "id" | "title" | "epistemic_status" | "details">,
  patch: { mechanism: string; assumptions: string[]; falsifiers: string[] },
): Promise<void> {
  const current =
    object.details && typeof object.details === "object" && !Array.isArray(object.details)
      ? object.details
      : {};
  const { error } = await supabase
    .from("knowledge_objects")
    .update({ details: { ...current, ...patch }, updated_at: new Date().toISOString() })
    .eq("id", object.id);
  // The database refuses to change the terms of a settled hypothesis and says why.
  if (error?.code === "KM001") throw new Refused(error.message);
  if (error) throw error;
  await logEvent({
    event_type: "hypothesis_details_changed",
    object_id: object.id,
    object_title: object.title,
    resulting_state: object.epistemic_status,
  });
}

export type Investigation = Pick<
  Tables<"hypothesis_investigations">,
  | "id"
  | "hypothesis_id"
  | "run_number"
  | "status"
  | "result"
  | "model"
  | "error"
  | "created_at"
  | "completed_at"
>;
const INVESTIGATION_COLUMNS =
  "id,hypothesis_id,run_number,status,result,model,error,created_at,completed_at" as const;

export const investigationsQuery = (hypothesisId: string) =>
  queryOptions({
    queryKey: ["investigations", hypothesisId],
    queryFn: async (): Promise<Investigation[]> => {
      const { data, error } = await supabase
        .from("hypothesis_investigations")
        .select(INVESTIGATION_COLUMNS)
        .eq("hypothesis_id", hypothesisId)
        .order("run_number", { ascending: false })
        .limit(20);
      if (error) throw error;
      return data;
    },
  });

/** Runs the server has opened and not yet closed, started within the last ten minutes. */
export const activeInvestigationsQuery = queryOptions({
  queryKey: ["investigations", "running"],
  queryFn: async (): Promise<
    Pick<Investigation, "id" | "hypothesis_id" | "run_number" | "created_at">[]
  > => {
    const { data, error } = await supabase
      .from("hypothesis_investigations")
      .select("id,hypothesis_id,run_number,created_at")
      .eq("status", "running")
      .gte("created_at", new Date(Date.now() - 10 * 60 * 1000).toISOString())
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return data;
  },
});

/** The most recent finished reports across all hypotheses, newest first. */
export const recentInvestigationsQuery = queryOptions({
  queryKey: ["investigations"],
  queryFn: async (): Promise<Investigation[]> => {
    const { data, error } = await supabase
      .from("hypothesis_investigations")
      .select(INVESTIGATION_COLUMNS)
      .eq("status", "completed")
      .order("completed_at", { ascending: false })
      .order("id")
      .limit(100);
    if (error) throw error;
    return data;
  },
});

export type ScopeVersion = Tables<"knowledge_scope_definitions">;

export const scopeVersionsQuery = (objectId: string) =>
  queryOptions({
    queryKey: ["scopes", objectId],
    queryFn: async (): Promise<ScopeVersion[]> => {
      const { data, error } = await supabase
        .from("knowledge_scope_definitions")
        .select("*")
        .eq("knowledge_object_id", objectId)
        .order("version", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data;
    },
  });

export async function setInstitutionalStatus(
  object: Pick<KnowledgeObject, "id" | "title" | "institutional_status">,
  next: string,
): Promise<void> {
  const { error } = await supabase
    .from("knowledge_objects")
    .update({ institutional_status: next, updated_at: new Date().toISOString() })
    .eq("id", object.id);
  // The database records the approval in the history when the change is made.
  if (error) throw error;
}

export async function deleteObject(object: Pick<KnowledgeObject, "id" | "title">): Promise<void> {
  const { error } = await supabase.from("knowledge_objects").delete().eq("id", object.id);
  if (error) throw error;
  await logEvent({ event_type: "knowledge_deleted", object_title: object.title });
}

export async function createRelationship(
  input: TablesInsert<"relationships">,
  sourceTitle: string,
): Promise<void> {
  const { error } = await supabase.from("relationships").insert(input);
  if (error) throw error;
  await logEvent({
    event_type: "connection_created",
    object_id: input.source_object_id,
    object_title: sourceTitle,
    resulting_state: input.status ?? "candidate",
    note: input.type,
  });
}

export async function updateRelationship(
  rel: Pick<Relationship, "id" | "status" | "source_object_id" | "type">,
  patch: { status?: string; contradiction_type?: string | null },
  _sourceTitle: string,
): Promise<void> {
  const { error } = await supabase.from("relationships").update(patch).eq("id", rel.id);
  // The database records the decision in the history when the change is made.
  if (error) throw error;
}

export async function createSource(
  input: Pick<TablesInsert<"sources">, "title" | "kind" | "content"> &
    Partial<
      Pick<
        TablesInsert<"sources">,
        | "document_date"
        | "source_family"
        | "reference_code"
        | "scope"
        | "classification"
        | "owner"
        | "file_name"
        | "notes"
        | "is_reference"
      >
    >,
): Promise<Source> {
  const { data, error } = await supabase.from("sources").insert(input).select().single();
  if (error) throw error;
  await logEvent({ event_type: "source_registered", object_title: data.title, note: data.kind });
  return data;
}

export async function updateSource(
  source: Pick<Source, "id" | "title">,
  patch: Pick<
    TablesUpdate<"sources">,
    | "document_date"
    | "source_family"
    | "reference_code"
    | "scope"
    | "classification"
    | "owner"
    | "is_reference"
  >,
): Promise<void> {
  const { error } = await supabase.from("sources").update(patch).eq("id", source.id);
  if (error) throw error;
  await logEvent({ event_type: "source_details_changed", object_title: source.title });
}

/** Reference files that hold a list of test questions. */
export const promptSourcesQuery = queryOptions({
  queryKey: ["sources", "prompts"],
  queryFn: async (): Promise<Pick<Source, "id" | "title" | "content">[]> => {
    const { data, error } = await supabase
      .from("sources")
      .select("id,title,content")
      .eq("is_reference", true)
      .ilike("file_name", "%prompt%")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(5);
    if (error) throw error;
    return data;
  },
});

export type Inquiry = Tables<"inquiries">;

export const inquiriesQuery = queryOptions({
  queryKey: ["inquiries"],
  queryFn: async (): Promise<Pick<Inquiry, "id" | "question" | "created_at">[]> => {
    const { data, error } = await supabase
      .from("inquiries")
      .select("id,question,created_at")
      .order("created_at", { ascending: false })
      .order("id")
      .limit(100);
    if (error) throw error;
    return data;
  },
});

export const inquiryQuery = (id: string) =>
  queryOptions({
    queryKey: ["inquiries", id],
    queryFn: async (): Promise<Inquiry> => {
      const { data, error } = await supabase
        .from("inquiries")
        .select("*")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;
      if (!data) throw notFound();
      return data;
    },
  });

/**
 * Sends an answer's suggestions to Review. They arrive as proposed hypotheses and candidate
 * connections; nothing is treated as knowledge until a person decides.
 */
export async function sendProposalsToReview(
  inquiry: Pick<Inquiry, "id" | "model" | "question">,
  proposals: StoredAnswer["proposals"],
): Promise<{ hypotheses: number; connections: number }> {
  const { data: live, error: liveError } = await supabase
    .from("knowledge_objects")
    .select("id,title")
    .limit(1000);
  if (liveError) throw liveError;
  const titles = new Map(live.map((o) => [o.id, o.title]));
  const note = `Suggested while answering “${inquiry.question.slice(0, 120)}”`;
  const events: TablesInsert<"knowledge_events">[] = [];
  const rels: TablesInsert<"relationships">[] = [];

  for (const c of proposals.connections) {
    if (c.from_id === c.to_id || !titles.has(c.from_id) || !titles.has(c.to_id)) continue;
    rels.push({
      source_object_id: c.from_id,
      target_object_id: c.to_id,
      type: c.type,
      origin: "generated",
      status: "candidate",
      contradiction_type: c.type === "contradicts" ? c.contradiction_type : null,
      rationale: c.rationale,
    });
    events.push({
      event_type: "connection_inferred",
      actor: "model",
      model: inquiry.model,
      object_id: c.from_id,
      object_title: titles.get(c.from_id) ?? "",
      resulting_state: "candidate",
      note: c.type,
    });
  }
  const connections = rels.length;

  let hypotheses = 0;
  // Proposals saved before this rule may lack a mechanism or a falsifier; those are not sent.
  for (const h of proposals.hypotheses.filter((x) => hasTestableTerms(x))) {
    const { data: created, error } = await supabase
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
    if (error) throw error;
    hypotheses += 1;
    events.push({
      event_type: "hypothesis_proposed",
      actor: "model",
      model: inquiry.model,
      object_id: created.id,
      object_title: created.title,
      resulting_state: "proposed",
      note,
    });
    for (const basis of new Set(h.based_on_ids)) {
      if (!titles.has(basis)) continue;
      rels.push({
        source_object_id: created.id,
        target_object_id: basis,
        type: "derived_from",
        origin: "generated",
        status: "candidate",
        rationale: "The hypothesis was generated with this item in view.",
      });
    }
  }
  if (rels.length > 0) {
    const { error } = await supabase.from("relationships").insert(rels);
    if (error) throw error;
  }
  if (events.length > 0) {
    const { error } = await supabase.from("knowledge_events").insert(events);
    if (error) throw error;
  }
  const { error: markError } = await supabase
    .from("inquiries")
    .update({ proposals_sent_at: new Date().toISOString() })
    .eq("id", inquiry.id);
  if (markError) throw markError;
  return { hypotheses, connections };
}
