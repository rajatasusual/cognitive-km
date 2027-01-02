import { randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { Database } from "../integrations/supabase/types";

type TestSupabaseClient = SupabaseClient<Database, "public">;

type TestUser = {
  id: string;
  client: TestSupabaseClient;
};

const projectConfirmation = "I_HAVE_VERIFIED_THIS_IS_A_DEDICATED_TEST_PROJECT";
const embeddingDimensions = 1536;
const runId = randomUUID();
const marker = `hostedcycle${runId.replace(/[^a-f]/g, "")}`;
const sourceIds: string[] = [];
const objectIds: string[] = [];
const relationshipIds: string[] = [];
const inquiryIds: string[] = [];
const userIds: string[] = [];

let admin: TestSupabaseClient | undefined;
let owner: TestUser | undefined;
let otherUser: TestUser | undefined;
let database: ReturnType<typeof postgres> | undefined;
let historyPartitionCheck: { id: string; created_at: string } | undefined;
let auditPartitionCheck: { id: string; created_at: string } | undefined;

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required hosted-test environment variable: ${name}`);
  return value;
}

function normalizeUrl(value: string): string {
  return value.replace(/\/+$/, "");
}

function hostedTestConfiguration() {
  const url = normalizeUrl(requiredEnv("SUPABASE_TEST_URL"));
  const publishableKey = requiredEnv("SUPABASE_TEST_PUBLISHABLE_KEY");
  const serviceRoleKey = requiredEnv("SUPABASE_TEST_SERVICE_ROLE_KEY");
  const databaseUrl = requiredEnv("SUPABASE_TEST_DATABASE_URL");
  const projectRef = requiredEnv("SUPABASE_TEST_PROJECT_REF");
  const confirmation = requiredEnv("SUPABASE_TEST_CONFIRM_ISOLATED_PROJECT");

  if (confirmation !== projectConfirmation) {
    throw new Error(
      `Set SUPABASE_TEST_CONFIRM_ISOLATED_PROJECT=${projectConfirmation} only after verifying the project is disposable and dedicated to tests.`,
    );
  }
  if (publishableKey === serviceRoleKey) {
    throw new Error("The hosted-test publishable and service-role keys must be different.");
  }

  const apiUrl = new URL(url);
  if (apiUrl.protocol !== "https:" || apiUrl.hostname !== `${projectRef}.supabase.co`) {
    throw new Error("SUPABASE_TEST_URL must be the HTTPS API URL for SUPABASE_TEST_PROJECT_REF.");
  }
  const configuredAppUrls = [process.env["SUPABASE_URL"], process.env["VITE_SUPABASE_URL"]].filter(
    (value): value is string => !!value,
  );
  if (configuredAppUrls.some((configuredUrl) => normalizeUrl(configuredUrl) === url)) {
    throw new Error(
      "The hosted-test project must not be the application's configured Supabase project.",
    );
  }

  const databaseAddress = new URL(databaseUrl);
  if (!["postgres:", "postgresql:"].includes(databaseAddress.protocol)) {
    throw new Error("SUPABASE_TEST_DATABASE_URL must be a PostgreSQL connection URL.");
  }
  if (
    !databaseAddress.hostname.includes(projectRef) &&
    !decodeURIComponent(databaseAddress.username).includes(projectRef)
  ) {
    throw new Error("SUPABASE_TEST_DATABASE_URL does not identify SUPABASE_TEST_PROJECT_REF.");
  }

  return { url, publishableKey, serviceRoleKey, databaseUrl };
}

function testUserClient(url: string, key: string): TestSupabaseClient {
  const testFetch: typeof fetch = Object.assign(
    (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      const headers = new Headers(
        typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
      );
      if (init?.headers)
        new Headers(init.headers).forEach((value, name) => headers.set(name, value));
      if (
        (key.startsWith("sb_publishable_") || key.startsWith("sb_secret_")) &&
        headers.get("Authorization") === `Bearer ${key}`
      ) {
        headers.delete("Authorization");
      }
      headers.set("apikey", key);
      return fetch(input, { ...init, headers });
    },
    {
      preconnect: (...args: Parameters<typeof fetch.preconnect>) => {
        if (typeof globalThis.fetch.preconnect === "function") {
          globalThis.fetch.preconnect(...args);
        }
      },
    },
  );
  return createClient<Database, "public">(url, key, {
    global: {
      fetch: testFetch,
    },
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
  });
}

async function createTestUser(url: string, publishableKey: string): Promise<TestUser> {
  if (!admin) throw new Error("Hosted-test administrator is not initialized.");

  const email = `${runId}-${userIds.length}@example.com`;
  const password = `${randomUUID()}aA1!`;
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (createError) throw createError;
  userIds.push(created.user.id);

  const client = testUserClient(url, publishableKey);
  const { data: signedIn, error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  if (!signedIn.user) throw new Error("Hosted-test user sign-in returned no user.");

  return { id: signedIn.user.id, client };
}

async function createSource(user: TestUser, title: string) {
  const { data, error } = await user.client
    .from("sources")
    .insert({
      title,
      kind: "document",
      content: `Source content for ${marker}.`,
      source_family: `${marker}-family`,
      classification: "Internal",
    })
    .select("id,title")
    .single();
  if (error) throw error;
  sourceIds.push(data.id);
  return data;
}

async function createObject(
  user: TestUser,
  input: {
    type: string;
    title: string;
    content: string;
    sourceId?: string;
    details?: Database["public"]["Tables"]["knowledge_objects"]["Insert"]["details"];
  },
) {
  const { data, error } = await user.client
    .from("knowledge_objects")
    .insert({
      type: input.type,
      title: input.title,
      content: input.content,
      origin: "extracted",
      source_id: input.sourceId,
      source_excerpt: input.sourceId ? input.content : null,
      details: input.details ?? {},
      ...(input.type === "hypothesis" ? { epistemic_status: "proposed" } : {}),
    })
    .select("id,title,type,epistemic_status,source_id")
    .single();
  if (error) throw error;
  objectIds.push(data.id);
  return data;
}

describe("hosted Supabase knowledge cycle", () => {
  beforeAll(async () => {
    const config = hostedTestConfiguration();
    admin = testUserClient(config.url, config.serviceRoleKey);
    database = postgres(config.databaseUrl, {
      max: 1,
      prepare: false,
      ssl: "require",
      connect_timeout: 15,
    });
    owner = await createTestUser(config.url, config.publishableKey);
    otherUser = await createTestUser(config.url, config.publishableKey);
  });

  afterAll(async () => {
    const cleanupErrors: string[] = [];
    if (admin) {
      const deleteOwnedRows = async (
        table: "inquiries" | "relationships" | "knowledge_objects" | "sources",
        ids: string[],
      ) => {
        if (ids.length === 0) return;
        if (!owner) {
          cleanupErrors.push(`${table}: fixture owner is unavailable`);
          return;
        }
        const { error } = await admin!.from(table).delete().eq("user_id", owner.id).in("id", ids);
        if (error) cleanupErrors.push(`${table}: ${error.message}`);
      };

      await deleteOwnedRows("inquiries", inquiryIds);
      await deleteOwnedRows("relationships", relationshipIds);
      await deleteOwnedRows("knowledge_objects", objectIds);
      await deleteOwnedRows("sources", sourceIds);
      for (const id of userIds) {
        const { error } = await admin.auth.admin.deleteUser(id);
        if (error) cleanupErrors.push(`auth user: ${error.message}`);
      }
    }

    await database?.end();
    if (cleanupErrors.length > 0) {
      throw new Error(`Hosted-test cleanup failed: ${cleanupErrors.join("; ")}`);
    }
  });

  it("covers Capture, Review, Knowledge, Ask, and History with isolated users", async () => {
    const testOwner = owner;
    const anotherUser = otherUser;
    const serviceClient = admin;
    if (!testOwner || !anotherUser || !serviceClient) {
      throw new Error("Hosted-test users are not initialized.");
    }
    const source = await createSource(testOwner, `${marker} source`);
    const evidence = await createObject(testOwner, {
      type: "observation",
      title: `${marker} calibration observation`,
      content: `The ${marker} baseline records a calibration signal.`,
      sourceId: source.id,
    });
    const hypothesis = await createObject(testOwner, {
      type: "hypothesis",
      title: `${marker} calibration hypothesis`,
      content: "A stable calibration process improves measured output.",
      details: {
        mechanism: "A stable calibration process reduces measurement variation.",
        falsifiers: ["The measured variation remains unchanged after calibration."],
      },
    });

    const { data: capturedSource, error: sourceReadError } = await testOwner.client
      .from("sources")
      .select("id,title,source_family")
      .eq("id", source.id)
      .single();
    if (sourceReadError) throw sourceReadError;
    expect(capturedSource.source_family).toBe(`${marker}-family`);
    expect(evidence.source_id).toBe(source.id);

    const { data: hiddenObject, error: hiddenReadError } = await anotherUser.client
      .from("knowledge_objects")
      .select("id")
      .eq("id", evidence.id);
    if (hiddenReadError) throw hiddenReadError;
    expect(hiddenObject).toEqual([]);

    const { error: forgedOwnerError } = await anotherUser.client.from("knowledge_objects").insert({
      user_id: testOwner.id,
      type: "observation",
      title: `${marker} cross-user attempt`,
      content: "This row must be rejected by row-level security.",
    });
    expect(forgedOwnerError).not.toBeNull();

    const { data: proposal, error: proposalError } = await testOwner.client
      .from("relationships")
      .insert({
        source_object_id: evidence.id,
        target_object_id: hypothesis.id,
        type: "supports",
        origin: "human",
        status: "candidate",
        rationale: "Hosted test fixture.",
      })
      .select("id,status")
      .single();
    if (proposalError) throw proposalError;
    relationshipIds.push(proposal.id);
    expect(proposal.status).toBe("candidate");

    const { error: transitionError } = await testOwner.client.rpc("transition_hypothesis", {
      _id: hypothesis.id,
      _expected: "proposed",
      _target: "under_investigation",
    });
    if (transitionError) throw transitionError;

    const { error: evidenceStatusError } = await testOwner.client.rpc("set_evidence_status", {
      _id: evidence.id,
      _expected: "unverified",
      _target: "supported",
      _note: "Hosted knowledge-cycle test.",
    });
    if (evidenceStatusError) throw evidenceStatusError;

    const { error: relationshipUpdateError } = await testOwner.client
      .from("relationships")
      .update({ status: "supported" })
      .eq("id", proposal.id);
    if (relationshipUpdateError) throw relationshipUpdateError;

    const embeddingValues = Array.from({ length: embeddingDimensions }, (_, index) =>
      index === 0 ? 1 : 0,
    );
    const embedding = `[${embeddingValues.join(",")}]`;
    const { data: embeddedCount, error: embeddingError } = await testOwner.client.rpc(
      "set_knowledge_embeddings",
      { _entries: [{ id: evidence.id, embedding }] },
    );
    if (embeddingError) throw embeddingError;
    expect(embeddedCount).toBe(1);

    const [fullText, semantic, neighborhood, otherUserObjects] = await Promise.all([
      testOwner.client.rpc("search_knowledge_candidates", {
        _query: marker,
        _limit: 20,
      }),
      testOwner.client.rpc("search_knowledge_semantic", {
        _embedding: embedding,
        _limit: 20,
      }),
      testOwner.client.rpc("knowledge_neighborhood", {
        _seed: hypothesis.id,
        _max_depth: 2,
        _limit: 20,
      }),
      anotherUser.client.rpc("knowledge_objects_for_ids", { _ids: [evidence.id] }),
    ]);
    if (fullText.error) throw fullText.error;
    if (semantic.error) throw semantic.error;
    if (neighborhood.error) throw neighborhood.error;
    if (otherUserObjects.error) throw otherUserObjects.error;
    expect(fullText.data?.map((row) => row.id)).toContain(evidence.id);
    expect(semantic.data?.map((row) => row.id)).toContain(evidence.id);
    expect(neighborhood.data?.map((row) => row.id)).toContain(evidence.id);
    expect(otherUserObjects.data).toEqual([]);

    const answer = {
      summary: "The hosted fixture has one recorded observation.",
      parts: {
        original_observations: [
          {
            text: "A calibration signal was recorded.",
            label: "observed",
            item_ids: [evidence.id],
            unsupported: false,
            applicability: "direct",
          },
        ],
      },
      items: [
        {
          id: evidence.id,
          title: evidence.title,
          type: evidence.type,
          date: null,
          source_title: source.title,
        },
      ],
      proposals: { connections: [], hypotheses: [] },
    };
    const { data: inquiry, error: inquiryError } = await testOwner.client
      .from("inquiries")
      .insert({
        question: `What does ${marker} record?`,
        answer,
        model: "hosted-test-fixture",
        include_restricted: false,
        excluded_restricted: 1,
      })
      .select("id,question,answer,excluded_restricted")
      .single();
    if (inquiryError) throw inquiryError;
    inquiryIds.push(inquiry.id);
    expect(inquiry.answer).toMatchObject({ items: [{ id: evidence.id }] });
    expect(inquiry.excluded_restricted).toBe(1);

    const { data: hiddenInquiry, error: hiddenInquiryError } = await anotherUser.client
      .from("inquiries")
      .select("id")
      .eq("id", inquiry.id);
    if (hiddenInquiryError) throw hiddenInquiryError;
    expect(hiddenInquiry).toEqual([]);

    const { data: history, error: historyError } = await testOwner.client
      .from("knowledge_events")
      .select("id,created_at,event_type,object_id,object_title")
      .in("object_id", [evidence.id, hypothesis.id]);
    if (historyError) throw historyError;
    expect(history?.map((event) => event.event_type)).toEqual(
      expect.arrayContaining([
        "hypothesis_transitioned",
        "evidence_status_changed",
        "connection_assessed",
      ]),
    );

    const immutableEvent = history?.find((event) => event.event_type === "evidence_status_changed");
    if (!immutableEvent)
      throw new Error("Expected the evidence status change in knowledge history.");
    historyPartitionCheck = {
      id: immutableEvent.id,
      created_at: immutableEvent.created_at,
    };
    const { error: historyUpdateError } = await testOwner.client
      .from("knowledge_events")
      .update({ note: "attempted mutation" })
      .eq("id", immutableEvent.id)
      .eq("created_at", immutableEvent.created_at);
    expect(historyUpdateError).not.toBeNull();
    const { error: historyDeleteError } = await testOwner.client
      .from("knowledge_events")
      .delete()
      .eq("id", immutableEvent.id)
      .eq("created_at", immutableEvent.created_at);
    expect(historyDeleteError).not.toBeNull();

    const { data: hiddenHistory, error: hiddenHistoryError } = await anotherUser.client
      .from("knowledge_events")
      .select("id")
      .eq("id", immutableEvent.id)
      .eq("created_at", immutableEvent.created_at);
    if (hiddenHistoryError) throw hiddenHistoryError;
    expect(hiddenHistory).toEqual([]);

    const { data: auditEntry, error: auditInsertError } = await serviceClient
      .from("audit_logs")
      .insert({
        actor_id: testOwner.id,
        actor_email: `${marker}@example.invalid`,
        actor_role: "hosted-test",
        event_type: "hosted_test",
        target_type: "test_fixture",
        target_id: marker,
        target_label: marker,
        action: "knowledge_cycle_test",
      })
      .select("id,created_at")
      .single();
    if (auditInsertError) throw auditInsertError;
    auditPartitionCheck = {
      id: auditEntry.id,
      created_at: auditEntry.created_at,
    };

    const { data: hiddenAudit, error: hiddenAuditError } = await testOwner.client
      .from("audit_logs")
      .select("id")
      .eq("id", auditEntry.id);
    expect(hiddenAuditError).not.toBeNull();
    expect(hiddenAudit).toBeNull();
    const { error: auditDeleteError } = await serviceClient
      .from("audit_logs")
      .delete()
      .eq("id", auditEntry.id);
    expect(auditDeleteError).not.toBeNull();
  });

  it("refuses to change hypothesis terms while an investigation is running", async () => {
    const testOwner = owner;
    const serviceClient = admin;
    if (!testOwner || !serviceClient) throw new Error("Hosted-test users are not initialized.");
    const hypothesis = await createObject(testOwner, {
      type: "hypothesis",
      title: `${marker} locked hypothesis`,
      content: "A stable process improves measured output.",
      details: { mechanism: "It reduces variation.", falsifiers: ["Variation remains unchanged."] },
    });
    const { error: runError } = await serviceClient.from("hypothesis_investigations").insert({
      user_id: testOwner.id,
      hypothesis_id: hypothesis.id,
      fingerprint: "active-run",
    });
    if (runError) throw runError;

    const { error: editError } = await testOwner.client
      .from("knowledge_objects")
      .update({ details: { mechanism: "It increases variation.", falsifiers: ["Variation remains unchanged."] } })
      .eq("id", hypothesis.id);
    expect(editError?.code).toBe("KM409");
  });

  it("refuses a hypothesis decision when the investigation fingerprint is stale", async () => {
    const testOwner = owner;
    const serviceClient = admin;
    if (!testOwner || !serviceClient) throw new Error("Hosted-test users are not initialized.");
    const hypothesis = await createObject(testOwner, {
      type: "hypothesis",
      title: `${marker} stale report hypothesis`,
      content: "A stable process improves measured output.",
      details: { mechanism: "It reduces variation.", falsifiers: ["Variation remains unchanged."] },
    });
    const { error: startError } = await testOwner.client.rpc("transition_hypothesis", {
      _id: hypothesis.id,
      _expected: "proposed",
      _target: "under_investigation",
    });
    if (startError) throw startError;
    const { data: run, error: insertError } = await serviceClient
      .from("hypothesis_investigations")
      .insert({ user_id: testOwner.id, hypothesis_id: hypothesis.id, fingerprint: "current-run-input" })
      .select("id")
      .single();
    if (insertError) throw insertError;
    const { error: finishError } = await serviceClient
      .from("hypothesis_investigations")
      .update({ status: "completed", result: { falsifier_results: [] } })
      .eq("id", run.id);
    if (finishError) throw finishError;

    const sourceOne = await createSource(testOwner, `${marker} independent source one`);
    const sourceTwo = await createSource(testOwner, `${marker} independent source two`);
    for (const [sourceId, family] of [
      [sourceOne.id, `${marker}-family-one`],
      [sourceTwo.id, `${marker}-family-two`],
    ] as const) {
      const { error } = await testOwner.client.from("sources").update({ source_family: family }).eq("id", sourceId);
      if (error) throw error;
    }
    const evidenceOne = await createObject(testOwner, {
      type: "observation",
      title: `${marker} independent evidence one`,
      content: "The first source records the expected outcome.",
      sourceId: sourceOne.id,
    });
    const evidenceTwo = await createObject(testOwner, {
      type: "observation",
      title: `${marker} independent evidence two`,
      content: "The second source independently records the expected outcome.",
      sourceId: sourceTwo.id,
    });
    const { data: links, error: linksError } = await testOwner.client
      .from("relationships")
      .insert([
        { source_object_id: evidenceOne.id, target_object_id: hypothesis.id, type: "supports", origin: "human", status: "candidate" },
        { source_object_id: evidenceTwo.id, target_object_id: hypothesis.id, type: "supports", origin: "human", status: "candidate" },
      ])
      .select("id");
    if (linksError) throw linksError;
    relationshipIds.push(...links.map((link) => link.id));
    for (const evidence of [evidenceOne, evidenceTwo]) {
      const { error } = await testOwner.client.rpc("set_evidence_status", {
        _id: evidence.id,
        _expected: "unverified",
        _target: "supported",
        _note: "Hosted stale-report fixture.",
      });
      if (error) throw error;
    }
    const { error: confirmLinksError } = await testOwner.client
      .from("relationships")
      .update({ status: "supported" })
      .in("id", links.map((link) => link.id));
    if (confirmLinksError) throw confirmLinksError;
    const { error: directTransitionError } = await testOwner.client.rpc("transition_hypothesis", {
      _id: hypothesis.id,
      _expected: "under_investigation",
      _target: "supported",
    });
    expect(directTransitionError?.code).toBe("KM409");

    const { error: unauthorizedError } = await testOwner.client.rpc("transition_hypothesis_current", {
      _id: hypothesis.id,
      _user_id: testOwner.id,
      _expected: "under_investigation",
      _target: "supported",
      _current_fingerprint: "older-input",
    });
    expect(unauthorizedError).not.toBeNull();

    const { error: decisionError } = await serviceClient.rpc("transition_hypothesis_current", {
      _id: hypothesis.id,
      _user_id: testOwner.id,
      _expected: "under_investigation",
      _target: "supported",
      _current_fingerprint: "older-input",
    });
    expect(decisionError?.code).toBe("KM409");
  });

  it("retains Phase 1 HNSW and monthly range-partitioned history contracts", async () => {
    if (!database) throw new Error("Hosted-test Postgres connection is not initialized.");

    const [partitionedTables, indexes] = await Promise.all([
      database`
        SELECT c.relname, p.partstrat, pg_get_partkeydef(c.oid) AS partition_key
        FROM pg_partitioned_table p
        JOIN pg_class c ON c.oid = p.partrelid
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public'
          AND c.relname IN ('knowledge_events', 'audit_logs')
      `,
      database`
        SELECT indexname, indexdef
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND indexname = 'knowledge_objects_embedding_hnsw_idx'
      `,
    ]);

    expect(partitionedTables.map((row) => row["relname"]).sort()).toEqual([
      "audit_logs",
      "knowledge_events",
    ]);
    for (const table of partitionedTables) {
      expect(table["partstrat"]).toBe("r");
      expect(table["partition_key"]).toContain("created_at");
    }
    expect(indexes).toHaveLength(1);
    expect(indexes[0]?.["indexdef"]).toContain("USING hnsw");
    expect(indexes[0]?.["indexdef"]).toContain("vector_cosine_ops");

    if (!historyPartitionCheck || !auditPartitionCheck) {
      throw new Error("The knowledge-cycle test did not create history partition fixtures.");
    }
    const [eventPartition] = await database`
      SELECT tableoid::regclass::text AS partition_name
      FROM public.knowledge_events
      WHERE id = ${historyPartitionCheck.id}::uuid
        AND created_at = ${historyPartitionCheck.created_at}::timestamptz
    `;
    const [auditPartition] = await database`
      SELECT tableoid::regclass::text AS partition_name
      FROM public.audit_logs
      WHERE id = ${auditPartitionCheck.id}::uuid
        AND created_at = ${auditPartitionCheck.created_at}::timestamptz
    `;
    expect(eventPartition?.["partition_name"]).toMatch(
      /^(public\.)?knowledge_events_p\d{4}_\d{2}$/,
    );
    expect(auditPartition?.["partition_name"]).toMatch(/^(public\.)?audit_logs_p\d{4}_\d{2}$/);
  });
});
