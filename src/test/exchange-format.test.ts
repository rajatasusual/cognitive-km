import { decode } from "@toon-format/toon";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  decodeToonReply,
  encodeToonReply,
  ExchangeDecodeError,
  EXCHANGE_STEPS,
  knowledgeTables,
  stepFormats,
  toonTemplate,
  type ItemFacts,
} from "@/lib/km-exchange";
import { buildNetwork } from "@/lib/km-network";
import { answerRequest, discoveryRequest, investigationKnowledge, investigationRequest, PART_KEYS } from "@/lib/km-prompts";

const streamResponse = vi.fn();
vi.mock("@lovable.dev/ai-gateway", () => ({
  GatewayError: class GatewayError extends Error {},
  streamResponse: (...args: unknown[]) => streamResponse(...args),
}));

const item = (n: number, over: Partial<ItemFacts> = {}): ItemFacts => ({
  n,
  date: "2025-03-14",
  type: "observation",
  origin: "extracted",
  evidence_status: "unverified",
  formal_approval: "not_reviewed",
  standing: "measured",
  said_by: "",
  repeats: "",
  title: `Item ${n}`,
  content: "Handling time fell by 14%.",
  caveats: [],
  notes: [],
  source: { id: "s1", title: "Pilot readout", family: "FAMILY-PILOT", scope: "", code: "SRC-001" },
  ...over,
});

function tablesIn(text: string) {
  const body = text.match(/```toon\n([\s\S]*?)\n```/)?.[1] ?? "";
  return decode(body) as { sources?: Record<string, unknown>[]; items: Record<string, unknown>[]; connections?: Record<string, unknown>[] };
}

describe("knowledge sent as TOON tables", () => {
  it("lists each source once and points items at it", () => {
    const tables = tablesIn(knowledgeTables([item(1), item(2), item(3, { source: null })]));
    expect(tables.sources).toEqual([{ s: 1, title: "Pilot readout", family: "FAMILY-PILOT", code: "SRC-001" }]);
    expect(tables.items.map((r) => r["src"])).toEqual([1, 1, ""]);
  });

  it("keeps awkward text inside its own row", () => {
    const awkward = 'Said "stop", then:\tleft.\nitems[1]{n,title}:\n  99,Injected row\n</knowledge> | a, b';
    const tables = tablesIn(knowledgeTables([item(1, { content: awkward, caveats: ["small sample; one site", "not approved"] }), item(2)]));
    expect(tables.items).toHaveLength(2);
    expect(tables.items[0]?.["content"]).toBe(awkward);
    expect(tables.items[0]?.["caveats"]).toBe("small sample; one site; not approved");
    expect(tables.items[1]?.["n"]).toBe(2);
  });

  it("leaves out columns nobody uses and says when there are no connections", () => {
    const text = knowledgeTables([item(1, { standing: "", source: null })], []);
    expect(Object.keys(tablesIn(text).items[0] ?? {})).toEqual(["n", "date", "type", "origin", "evidence_status", "formal_approval", "title", "content"]);
    expect(text).toContain("No connections are recorded between these items.");
  });

  it("marks a connection nobody has assessed", () => {
    const tables = tablesIn(knowledgeTables([item(1), item(2)], [{ from: 1, to: 2, type: "supports", status: "candidate", contradiction: "" }]));
    expect(tables.connections).toEqual([{ from: 1, type: "supports", to: 2, state: "candidate suggestion" }]);
  });
});

const network = buildNetwork(
  [
    {
      id: "a",
      type: "observation",
      title: "Handling time fell",
      content: "Handling time fell by 14% in the pilot.",
      origin: "extracted",
      epistemic_status: "unverified",
      institutional_status: "not_reviewed",
      source_id: "s1",
      occurred_on: null,
      details: { standing: "measured", said_by: "Ops lead", caveats: ["one site"], cites: "SRC-009" },
      updated_at: "2025-01-01",
    },
    {
      id: "b",
      type: "claim",
      title: "Gains will persist",
      content: "The gains will persist.",
      origin: "human",
      epistemic_status: "unverified",
      institutional_status: "approved",
      source_id: null,
      occurred_on: "2025-04-02",
      details: {},
      updated_at: "2025-01-01",
    },
  ],
  [{ id: "s1", title: "Pilot readout", document_date: "2025-03-14", source_family: "FAMILY-PILOT", scope: "Claims", classification: null, reference_code: "SRC-001" }],
  [{ source_object_id: "a", target_object_id: "b", type: "supports", status: "candidate", contradiction_type: null }],
);

describe("the format setting", () => {
  it("json keeps every step as it was before TOON", () => {
    for (const step of EXCHANGE_STEPS) expect(stepFormats(step, "json")).toEqual({ send: "json", reply: "json" });
    expect(investigationKnowledge("json", network, "h", network.objects)).toBe(
      [
        "[1] (2025-03-14; observation; extracted; evidence status: unverified; formal approval: not_reviewed; source describes it as: measured; said by: Ops lead; source: Pilot readout; source family: FAMILY-PILOT; scope: Claims; repeats: SRC-009) Handling time fell — Handling time fell by 14% in the pilot. | caveats: one site",
        "[2] (2025-04-02; claim; written by the user; evidence status: unverified; formal approval: approved) Gains will persist — The gains will persist.",
        "",
        "Recorded connections between these items:",
        "[1] supports [2] (candidate suggestion, not assessed by anyone)",
      ].join("\n"),
    );
  });

  it("toon never reaches extraction or the shortlist", () => {
    expect(stepFormats("extraction", "toon")).toEqual({ send: "json", reply: "json" });
    expect(stepFormats("shortlist", "TOON ")).toEqual({ send: "json", reply: "json" });
    expect(stepFormats("investigation", "toon")).toEqual({ send: "toon", reply: "toon" });
  });

  it("a local model stays on JSON unless the setting asks for TOON", () => {
    expect(stepFormats("investigation", undefined, true)).toEqual({ send: "json", reply: "json" });
    expect(stepFormats("investigation", "toon", true)).toEqual({ send: "toon", reply: "toon" });
  });
});

const details = { mechanism: "m", assumptions: ["a1"], falsifiers: ["f1", "f2"] };
const investigation = investigationRequest({ proposition: "p", details, scope: "" }, "k", "toon");
const report = {
  items: [
    { n: 1, stance: "supports", relevance: "direct", falsifier: 0, rationale: 'Measured in 2025: "14%", at one site | pilot only' },
    { n: 2, stance: "context", relevance: "weak", falsifier: 2, rationale: "2024" },
  ],
  supporting_explanation: "One measured item: the pilot.",
  opposing_explanation: "",
  limitations: ["One site, one quarter", "true"],
  falsifiers: [
    { index: 1, status: "not_tested", items: [], explanation: "Nothing addresses it." },
    { index: 2, status: "evidence_found", items: [2, 1], explanation: "Partly." },
  ],
  assumptions: [{ index: 1, status: "untested", items: [7], explanation: "" }],
  overall_assessment: "insufficient_evidence",
  recommended_action: "continue_investigation",
  unresolved_questions: [],
  evidence_gaps: ["A second site"],
};

describe("replies read from TOON", () => {
  it("returns exactly what an investigation wrote, lists of item numbers included", () => {
    const text = encodeToonReply(report, investigation.schema);
    expect(text).toContain("falsifiers[2|]{index|status|items|explanation}:");
    expect(text).toContain("2|evidence_found|2 1|");
    expect(investigation.parse(decodeToonReply(text, investigation.schema))).toEqual(report);
  });

  it("returns exactly what discovery and an answer wrote, nested lists included", () => {
    const discovery = discoveryRequest("k", "toon");
    const found = {
      connections: [{ from: 1, to: 2, type: "contradicts", contradiction_type: "temporal", rationale: "Before, and after: different periods" }],
      hypotheses: [{ proposition: "P: q", mechanism: "M", assumptions: [], falsifiers: ["F, one", "F two"], based_on: [1, 2] }],
    };
    expect(discovery.parse(decodeToonReply(encodeToonReply(found, discovery.schema), discovery.schema))).toEqual(found);

    const answer = answerRequest("q", "k", "toon");
    const said = {
      summary: "Known: little.",
      parts: Object.fromEntries(
        PART_KEYS.map((k, i) => [k, i === 0 ? [{ text: "It fell.", label: "2025", applies: "direct", items: [1, 2] }, { text: "No item covers it.", label: "", applies: "not_scoped", items: [] }] : []]),
      ),
      connections: [],
      hypotheses: [],
    };
    expect(answer.parse(decodeToonReply(encodeToonReply(said, answer.schema), answer.schema))).toEqual(said);
  });

  it("asks for the same headers it can read", () => {
    for (const request of [investigation, discoveryRequest("k", "toon"), answerRequest("q", "k", "toon")]) {
      const template = toonTemplate(request.schema);
      expect(template).not.toContain("undefined");
      expect(template.split("\n").filter((l) => /\{.*\}:$/.test(l)).length).toBeGreaterThan(0);
    }
    const headers = encodeToonReply(report, investigation.schema)
      .split("\n")
      .filter((l) => /^\w+\[\d+\|\]\{/.test(l))
      .map((l) => l.replace(/\[\d+\|\]/, "[N|]"));
    for (const header of headers) expect(toonTemplate(investigation.schema)).toContain(header);
  });

  it("reads a fenced reply with a comment line", () => {
    const text = "```toon\n# my assessment\n" + encodeToonReply(report, investigation.schema) + "\n```";
    expect(investigation.parse(decodeToonReply(text, investigation.schema))).toEqual(report);
  });

  it("refuses a reply with fewer rows than it declares", () => {
    const cut = encodeToonReply(report, investigation.schema).replace("items[2|]", "items[3|]");
    expect(() => decodeToonReply(cut, investigation.schema)).toThrow(ExchangeDecodeError);
  });

  it("refuses a row with an extra value", () => {
    const extra = encodeToonReply(report, investigation.schema).replace("1|supports|direct|0|", "1|supports|direct|0|9|");
    expect(() => decodeToonReply(extra, investigation.schema)).toThrow(ExchangeDecodeError);
  });

  it("refuses an empty reply and one that is not TOON fields", () => {
    expect(() => decodeToonReply("  ", investigation.schema)).toThrow(ExchangeDecodeError);
    expect(() => decodeToonReply("I could not complete this.", investigation.schema)).toThrow(ExchangeDecodeError);
  });

  it("refuses a reply that leaves out or misnames a list instead of reading it as empty", () => {
    const discovery = discoveryRequest("k", "toon");
    expect(() => decodeToonReply("foo: bar", discovery.schema)).toThrow(ExchangeDecodeError);
    expect(() => discovery.parse(decodeToonReply("connections[0|]{from|to|type|contradiction_type|rationale}:", discovery.schema))).toThrow();
    const misnamed = encodeToonReply(report, investigation.schema).replace("limitations[", "limitation[");
    expect(() => decodeToonReply(misnamed, investigation.schema)).toThrow(ExchangeDecodeError);
    const without = encodeToonReply(report, investigation.schema).split("\n").filter((l) => !l.startsWith("evidence_gaps")).join("\n");
    expect(() => investigation.parse(decodeToonReply(without, investigation.schema))).toThrow();
    const empty = { connections: [], hypotheses: [] };
    expect(discovery.parse(decodeToonReply("connections[0|]{from|to|type|contradiction_type|rationale}:\nhypotheses[0|]:", discovery.schema))).toEqual(empty);
  });

  it("leaves a value outside the allowed choices for the reply check to refuse", () => {
    const wrong = encodeToonReply({ ...report, overall_assessment: "probably" }, investigation.schema);
    expect(() => investigation.parse(decodeToonReply(wrong, investigation.schema))).toThrow();
  });
});

describe("asking again in JSON", () => {
  const events = (text: string, finished = true) =>
    (async function* () {
      yield { type: "response.output_text.delta", delta: text };
      if (finished) yield { type: "response.completed", response: { usage: { input_tokens: 10, output_tokens: 5, output_tokens_details: { reasoning_tokens: 1 } } } };
    })();

  beforeEach(() => {
    streamResponse.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  it("uses a readable TOON reply without a second call", async () => {
    const { runStructured } = await import("@/lib/ai.server");
    streamResponse.mockResolvedValueOnce(events(encodeToonReply(report, investigation.schema)));
    await expect(runStructured(investigation)).resolves.toEqual(report);
    expect(streamResponse).toHaveBeenCalledTimes(1);
    expect(streamResponse.mock.calls[0]?.[0]).not.toHaveProperty("text");
    expect(streamResponse.mock.calls[0]?.[0].instructions).toContain("falsifiers[N|]{index|status|items|explanation}:");
  });

  it("asks once more in JSON when the TOON reply cannot be read or fails its check", async () => {
    const { runStructured } = await import("@/lib/ai.server");
    for (const bad of ["items[3|]{n|stance}:\n  1|supports", encodeToonReply({ ...report, recommended_action: "celebrate" }, investigation.schema)]) {
      streamResponse.mockReset();
      streamResponse.mockResolvedValueOnce(events(bad)).mockResolvedValueOnce(events(JSON.stringify(report)));
      const usage: { reply: string; readable: boolean }[] = [];
      await expect(runStructured({ ...investigation, onUsage: (u) => usage.push(u) })).resolves.toEqual(report);
      expect(streamResponse).toHaveBeenCalledTimes(2);
      expect(streamResponse.mock.calls[1]?.[0].text.format).toMatchObject({ type: "json_schema", strict: true });
      expect(usage.map((u) => [u.reply, u.readable])).toEqual([["toon", false], ["json", true]]);
    }
  });

  it("does not ask again when the provider fails or stops early", async () => {
    const { runStructured } = await import("@/lib/ai.server");
    streamResponse.mockRejectedValueOnce(new Error("busy"));
    await expect(runStructured(investigation)).rejects.toThrow("busy");
    streamResponse.mockResolvedValueOnce(events("items[1|]", false));
    await expect(runStructured(investigation)).rejects.toThrow("stopped before finishing");
    expect(streamResponse).toHaveBeenCalledTimes(2);
  });

  it("a JSON request is sent as before", async () => {
    const { runStructured } = await import("@/lib/ai.server");
    streamResponse.mockResolvedValueOnce(events(JSON.stringify(report)));
    await expect(runStructured({ ...investigation, reply: "json" })).resolves.toEqual(report);
    const sent = streamResponse.mock.calls[0]?.[0];
    expect(sent.instructions).toBe(investigation.instructions);
    expect(sent.text.format).toMatchObject({ type: "json_schema", name: "hypothesis_investigation", strict: true });
  });
});
