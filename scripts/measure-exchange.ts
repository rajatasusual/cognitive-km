// Measures what each model exchange costs in today's format and in TOON, from a saved copy of a
// knowledge network. Reads only; nothing is written to the database.
//
//   bun scripts/measure-exchange.ts <snapshot.json>          sizes only, no model calls
//   bun scripts/measure-exchange.ts <snapshot.json> --run    also runs each step in both formats (uses AI credits)
//
// The snapshot is { objects, sources, links } with the columns loadNetwork reads. Token counts use
// the tokenizer named by TOKENIZER (a path or package exporting `encode`), else characters ÷ 4.
import { readFileSync, writeFileSync } from "node:fs";

import { runStructured, type ModelUsage } from "../src/lib/ai.server";
import { readHypothesisDetails } from "../src/lib/km";
import { encodeToonReply, toonReplyGuide, type ExchangeFormat } from "../src/lib/km-exchange";
import { buildNetwork, visibleObjects } from "../src/lib/km-network";
import {
  answerKnowledge,
  answerRequest,
  discoveryKnowledge,
  discoveryRequest,
  discoverySelection,
  expandShortlist,
  investigationKnowledge,
  investigationRequest,
  investigationSelection,
  shortlistRequest,
  shortlistSelection,
  type ModelRequest,
} from "../src/lib/km-prompts";

const [file, ...flags] = process.argv.slice(2);
if (!file) throw new Error("Give the path of a snapshot file.");
const run = flags.includes("--run");
const snapshot = JSON.parse(readFileSync(file, "utf8"));
const network = buildNetwork(snapshot.objects, snapshot.sources, snapshot.links);
const { kept } = visibleObjects(network, false);
const QUESTION =
  process.env["QUESTION"] ?? "What do we know about how the operating model affects productivity, and what is still unproven?";

let tokens = (text: string) => Math.ceil(text.length / 4);
let counter = "characters ÷ 4 (estimate)";
try {
  const mod = await import(process.env["TOKENIZER"] ?? "gpt-tokenizer");
  tokens = (text: string) => mod.encode(text).length;
  counter = "o200k tokenizer";
} catch {
  // keep the estimate
}

const FORMATS: ExchangeFormat[] = ["json", "toon"];
const sizes: Record<string, unknown>[] = [];
function size(step: string, build: (format: ExchangeFormat) => ModelRequest<unknown>, items: number) {
  const sent = Object.fromEntries(FORMATS.map((f) => [f, tokens(build(f).instructions) + tokens(build(f).input)]));
  const schema = build("json").schema;
  sizes.push({
    step,
    items,
    sent_today: sent["json"],
    sent_toon: sent["toon"],
    sent_saving: `${(((sent["json"] ?? 0) - (sent["toon"] ?? 0)) / (sent["json"] ?? 1) * 100).toFixed(1)}%`,
    reply_schema_json: tokens(JSON.stringify(schema)),
    reply_guide_toon: tokens(toonReplyGuide(schema)),
  });
}

// Investigation: the hypotheses that already have a testable form, most connected first.
const hypotheses = kept
  .filter((o) => o.type === "hypothesis")
  .map((o) => ({ o, details: readHypothesisDetails(o.details) }))
  .filter((h) => h.details.mechanism && h.details.falsifiers.length > 0)
  .map((h) => ({ ...h, evidence: investigationSelection(network, h.o, h.details, kept.filter((k) => k.id !== h.o.id), "") }))
  .filter((h) => h.evidence.length > 0)
  .sort((a, b) => b.evidence.length - a.evidence.length || a.o.id.localeCompare(b.o.id));
const wanted = (process.env["HYPOTHESES"] ?? "").split(",").filter((x) => x.length > 0);
const chosenHypotheses = (wanted.length ? hypotheses.filter((h) => wanted.includes(h.o.id)) : hypotheses).slice(0, Number(process.env["COUNT"] ?? 4));
const investigation = (h: (typeof hypotheses)[number]) => (send: ExchangeFormat, reply: ExchangeFormat = send) =>
  investigationRequest(
    { proposition: h.o.content || h.o.title, details: h.details, scope: "" },
    investigationKnowledge(send, network, h.o.id, h.evidence),
    reply,
  );
for (const h of chosenHypotheses) size(`investigation: ${h.o.title.slice(0, 60)}`, investigation(h), h.evidence.length);

const discovered = discoverySelection(network, kept);
const discovery = (send: ExchangeFormat, reply: ExchangeFormat = send) => discoveryRequest(discoveryKnowledge(send, network, discovered), reply);
size("discovery", discovery, discovered.length);

const byDate = [...kept].sort((a, b) => (network.dateOf(a) ?? "9999").localeCompare(network.dateOf(b) ?? "9999"));
const shortlist = shortlistSelection(network, byDate, QUESTION);
// Without a model call the answer is sized on the first 90 shortlisted items, which is what it reads at most.
let chosen = shortlist.slice(0, 90);
const answer = (send: ExchangeFormat, reply: ExchangeFormat = send) => answerRequest(QUESTION, answerKnowledge(send, network, chosen, new Map()), reply);

const out: Record<string, unknown> = { counter, items: kept.length, sizes };

if (run) {
  const usage: (ModelUsage & { label: string })[] = [];
  const call = async <T,>(label: string, request: ModelRequest<T>): Promise<T | null> => {
    try {
      return await runStructured({ ...request, onUsage: (u) => usage.push({ ...u, label }) });
    } catch (e) {
      console.error(label, e instanceof Error ? e.message : e);
      return null;
    }
  };
  const jaccard = (a: Set<string | number>, b: Set<string | number>) => {
    const all = new Set([...a, ...b]);
    return all.size === 0 ? 1 : [...a].filter((x) => b.has(x)).length / all.size;
  };
  const replySize = (value: unknown, schema: Record<string, unknown>) => ({
    as_json: tokens(JSON.stringify(value)),
    as_toon: tokens(encodeToonReply(value, schema)),
  });

  // Investigations: both formats for each hypothesis, and today's format twice for the first one,
  // to show how much two runs differ when nothing but chance changes.
  const compared: Record<string, unknown>[] = [];
  await Promise.all(
    chosenHypotheses.map(async (h, i) => {
      const build = investigation(h);
      const [a, b, again] = await Promise.all([
        call(`investigation ${i + 1} json`, build("json")),
        call(`investigation ${i + 1} toon`, build("toon")),
        i === 0 ? call(`investigation ${i + 1} json again`, build("json")) : Promise.resolve(null),
      ]);
      const agree = (x: typeof a, y: typeof a) => {
        if (!x || !y) return null;
        const bearing = (r: NonNullable<typeof a>) => new Map(r.items.filter((it) => it.stance !== "irrelevant").map((it) => [it.n, it.stance]));
        const mx = bearing(x);
        const my = bearing(y);
        const shared = [...mx.keys()].filter((n) => my.has(n));
        const falsifiers = (r: NonNullable<typeof a>) => new Map(r.falsifiers.map((f) => [f.index, f.status]));
        const fx = falsifiers(x);
        const fy = falsifiers(y);
        return {
          items_assessed: [mx.size, my.size],
          same_items: Number(jaccard(new Set(mx.keys()), new Set(my.keys())).toFixed(2)),
          same_stance_on_shared: shared.length ? Number((shared.filter((n) => mx.get(n) === my.get(n)).length / shared.length).toFixed(2)) : null,
          falsifiers_same: `${[...fx.keys()].filter((k) => fx.get(k) === fy.get(k)).length} of ${fx.size}`,
          overall: [x.overall_assessment, y.overall_assessment],
          action: [x.recommended_action, y.recommended_action],
          out_of_range_items: [x, y].map((r) => r.items.filter((it) => it.n < 1 || it.n > h.evidence.length).length),
        };
      };
      compared.push({
        hypothesis: h.o.title.slice(0, 80),
        evidence_items: h.evidence.length,
        json_vs_toon: agree(a, b),
        ...(i === 0 ? { json_vs_json_again: agree(a, again) } : {}),
        reply_size: a ? replySize(a, build("json").schema) : null,
      });
    }),
  );
  out["investigations"] = compared;

  const [dj, dt] = await Promise.all([call("discovery json", discovery("json")), call("discovery toon", discovery("toon"))]);
  const validLinks = (d: typeof dj) =>
    new Set((d?.connections ?? []).filter((c) => discovered[c.from - 1] && discovered[c.to - 1] && c.from !== c.to).map((c) => `${c.from}>${c.to}`));
  out["discovery"] = {
    connections: [dj?.connections.length ?? null, dt?.connections.length ?? null],
    valid_connections: [validLinks(dj).size, validLinks(dt).size],
    hypotheses: [dj?.hypotheses.length ?? null, dt?.hypotheses.length ?? null],
    testable_hypotheses: [dj, dt].map((d) => d?.hypotheses.filter((h) => h.mechanism.trim() && h.falsifiers.length > 0).length ?? null),
    reply_size: dj ? replySize(dj, discovery("json").schema) : null,
  };

  const picked = await call("shortlist", shortlistRequest(network, shortlist, QUESTION));
  if (picked) chosen = expandShortlist(network, byDate, shortlist, picked.items);
  size("answer", answer, chosen.length);
  const [aj, at] = await Promise.all([call("answer json", answer("json")), call("answer toon", answer("toon"))]);
  const statements = (a: typeof aj) => Object.values(a?.parts ?? {}).flat();
  const cited = (a: typeof aj) => new Set(statements(a).flatMap((s) => s.items));
  out["answer"] = {
    items_read: chosen.length,
    statements: [statements(aj).length, statements(at).length],
    cited_items: [cited(aj).size, cited(at).size],
    same_cited_items: Number(jaccard(cited(aj), cited(at)).toFixed(2)),
    citations_out_of_range: [aj, at].map((a) => statements(a).flatMap((s) => s.items).filter((n) => n < 1 || n > chosen.length).length),
    statements_without_items: [aj, at].map((a) => statements(a).filter((s) => s.items.length === 0).length),
    proposals: [aj, at].map((a) => (a ? a.connections.length + a.hypotheses.length : null)),
    reply_size: aj ? replySize(aj, answer("json").schema) : null,
  };
  out["usage"] = usage.sort((x, y) => x.label.localeCompare(y.label));
} else {
  size("answer (first 90 shortlisted items)", answer, chosen.length);
}

const text = JSON.stringify(out, null, 2);
if (process.env["OUT"]) writeFileSync(process.env["OUT"], text);
console.log(text);
