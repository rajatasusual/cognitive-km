import { Link } from "@tanstack/react-router";

import { CollapsiblePanel } from "@/components/collapsible-panel";
import { Notice, Panel, Tag } from "@/design-system/design-system---cognitive-km-83294a";

export const CYCLE_STEPS = [
  {
    n: "01",
    title: "Capture",
    text: "Bring in a document, transcript or note. The app reads it, pulls out statements and keeps the passage each one came from.",
  },
  {
    n: "02",
    title: "Review",
    text: "Decide what to do with proposed items and candidate connections. Nothing generated becomes accepted knowledge on its own.",
  },
  {
    n: "03",
    title: "Knowledge",
    text: "Your reviewed items form a connected register. Open any item to see its evidence, relationships, scope and history.",
  },
  {
    n: "04",
    title: "Ask",
    text: "Ask across your recorded knowledge. Answers point to the items behind each statement and say what was left out.",
  },
  {
    n: "05",
    title: "History",
    text: "Every material change is kept on record, so you can see who decided what, when, and what changed.",
  },
] as const;

/** A visual, list-based alternative to a tour: the same five steps work on every screen size. */
export function KnowledgeCycleDiagram() {
  return (
    <ol className="km-cycle" aria-label="The knowledge cycle">
      {CYCLE_STEPS.map((step, index) => (
        <li key={step.n}>
          <Panel
            title={step.title}
            headingLevel={3}
            variant={index === 0 ? "raised" : "default"}
            padding="md"
            actions={<Tag variant="outline">{step.n}</Tag>}
          >
            <p className="ckm-body">{step.text}</p>
          </Panel>
        </li>
      ))}
    </ol>
  );
}

const INGESTION_STEPS = [
  {
    title: "Read the material",
    text: "Your browser turns the uploaded file or pasted text into readable text. The source stays attached to what comes from it.",
  },
  {
    title: "Find knowledge objects",
    text: "The system identifies things such as observations, claims, decisions, risks, questions, lessons and hypotheses.",
  },
  {
    title: "Keep the evidence beside each item",
    text: "Each extracted item keeps its source and passage, so you can check what was actually said rather than trusting a summary.",
  },
  {
    title: "Check that hypotheses can be tested",
    text: "An extracted hypothesis needs a mechanism — how it is meant to work — and at least one falsifier: something that would prove it wrong. Without those, it is kept as a claim.",
  },
  {
    title: "Send proposals to Review",
    text: "New items and suggested connections start as proposals or candidates. They do not become verified knowledge automatically.",
  },
] as const;

const DISCOVERY_STEPS = [
  {
    title: "Read across the collection",
    text: "Discovery looks across your recorded items, not just one document, starting from live hypotheses and open questions.",
  },
  {
    title: "Look for useful relationships",
    text: "It looks for items that support, contradict, qualify or explain one another, and for patterns that might suggest a new hypothesis.",
  },
  {
    title: "Respect the boundaries",
    text: "Restricted material is left out by default. A suggested connection is still only a suggestion until you assess it.",
  },
  {
    title: "Put the results in Review",
    text: "New hypotheses and candidate connections wait in Review. Nothing is silently confirmed, merged or promoted.",
  },
] as const;

const INVESTIGATION_STEPS = [
  {
    title: "Start with a testable hypothesis",
    text: "Before an investigation, record the proposed mechanism and at least one thing that would prove the hypothesis wrong.",
  },
  {
    title: "Gather evidence for and against",
    text: "The system reads the recorded items closest to the hypothesis and sorts what supports it from what challenges it.",
  },
  {
    title: "Check independence",
    text: "Support is counted by independent source family, not by the number of documents. Several copies of one report are still one voice.",
  },
  {
    title: "Test the falsifiers",
    text: "The investigation looks for evidence that something which would prove the hypothesis wrong has actually happened.",
  },
  {
    title: "Save an advisory report",
    text: "The report records findings, gaps and suggested connections. It never changes the hypothesis status by itself.",
  },
  {
    title: "Make the decision yourself",
    text: "You decide whether to mark it supported, contested, unresolved, rejected or another allowed state, with a reason where required.",
  },
] as const;

const HYPOTHESIS_GUIDE = [
  ["Proposed", "A new idea waiting for a first decision."],
  ["Under investigation", "Evidence is being gathered and tested."],
  ["Supported", "Confirmed support meets the evidence rule, normally two independent origins and no triggered falsifier."],
  ["Contested", "There is confirmed opposing evidence or a confirmed contradicting connection."],
  ["Unresolved", "The evidence is not enough for a clear decision yet."],
  ["Accepted within scope", "Accepted for a written boundary, with a reason and a recorded scope."],
  ["Rejected", "Disproven or not accepted. Kept for learning, not offered as settled knowledge."],
  ["Reopened", "A rejected hypothesis has been brought back for another investigation."],
  ["Superseded", "Replaced by a newer decision or hypothesis; the earlier one stays in history."],
  ["Archived", "Set aside as no longer active; kept for history."],
] as const;

const CONNECTION_GUIDE = [
  ["Candidate", "Suggested by the system and waiting for review."],
  ["Assessed", "Reviewed by a person and allowed to count as evidence."],
  ["Supported", "Accepted as a confirmed connection."],
  ["Contested", "Challenged or disputed."],
  ["Rejected", "Declined by a reviewer."],
  ["Superseded", "Replaced by a newer connection."],
] as const;

function NumberedSteps({ steps }: { steps: readonly { title: string; text: string }[] }) {
  return (
    <ol className="km-guide-list">
      {steps.map((step) => (
        <li key={step.title}>
          <p className="ckm-body">
            <strong>{step.title}.</strong> {step.text}
          </p>
        </li>
      ))}
    </ol>
  );
}

function StateList({ items }: { items: readonly (readonly [string, string])[] }) {
  return (
    <ul className="km-state-list">
      {items.map(([state, description]) => (
        <li key={state}>
          <div><Tag variant="outline">{state}</Tag></div>
          <p className="ckm-body">{description}</p>
        </li>
      ))}
    </ul>
  );
}

export function KnowledgeCycleGuide() {
  return (
    <div className="km-flow">
      <Notice title="The one rule to remember">
        The system can extract, suggest and investigate. A person decides what is accepted, and every decision stays in History.
      </Notice>

      <section className="km-flow" aria-labelledby="guide-cycle">
        <div>
          <h2 id="guide-cycle" className="ckm-heading">The five-step knowledge cycle</h2>
          <p className="ckm-body">Move from raw material to reviewed knowledge, then use it and keep the record of how it changed.</p>
        </div>
        <KnowledgeCycleDiagram />
      </section>

      <CollapsiblePanel
        title="1. When a document is ingested"
        defaultOpen
        hint="From file or pasted text to sourced proposals in Review."
      >
        <NumberedSteps steps={INGESTION_STEPS} />
      </CollapsiblePanel>

      <CollapsiblePanel
        title="2. When a discovery is run"
        hint="Find connections and possible explanations across the collection."
      >
        <NumberedSteps steps={DISCOVERY_STEPS} />
      </CollapsiblePanel>

      <CollapsiblePanel
        title="3. When an investigation is run"
        hint="Test one hypothesis against evidence, counter-evidence and independent sources."
      >
        <NumberedSteps steps={INVESTIGATION_STEPS} />
      </CollapsiblePanel>

      <CollapsiblePanel
        title="4. States and workflows"
        hint="The meanings of hypothesis states, connection states and the main paths between them."
      >
        <div className="km-flow">
          <section aria-labelledby="hypothesis-states">
            <h3 id="hypothesis-states" className="ckm-subheading">Hypotheses</h3>
            <p className="ckm-body">
              The typical path is Proposed → Under investigation → Supported → Accepted within scope. Other paths lead to Contested, Unresolved, Rejected, Reopened, Superseded or Archived, depending on the evidence and your decision.
            </p>
            <StateList items={HYPOTHESIS_GUIDE} />
          </section>
          <section aria-labelledby="connection-states">
            <h3 id="connection-states" className="ckm-subheading">Connections</h3>
            <p className="ckm-body">A connection is a meaningful claim such as “supports”, “contradicts” or “explains”. Its state tells you whether a person has assessed it.</p>
            <StateList items={CONNECTION_GUIDE} />
          </section>
          <section aria-labelledby="other-states">
            <h3 id="other-states" className="ckm-subheading">Other knowledge items</h3>
            <p className="ckm-body">Observations, claims, decisions and other items can be unverified, supported, contested or superseded. Formal approval is separate: not reviewed, approved or declined. A source saying “approved” does not make the item approved in Cognitive KM.</p>
          </section>
        </div>
      </CollapsiblePanel>

      <CollapsiblePanel
        title="5. Rules that keep knowledge trustworthy"
        hint="Independent evidence, recorded scope, restricted material and immutable history."
      >
        <ul className="km-guide-list">
          <li><p className="ckm-body"><strong>People decide.</strong> AI suggestions and investigation reports are advice, not verdicts.</p></li>
          <li><p className="ckm-body"><strong>Independent voices matter.</strong> “Supported” normally needs confirmed support from two independent source families and no triggered falsifier. An owner can record a written exception.</p></li>
          <li><p className="ckm-body"><strong>Scope is explicit.</strong> “Accepted within scope” needs a written boundary and reason; later scope changes are saved as new versions.</p></li>
          <li><p className="ckm-body"><strong>Settled wording is protected.</strong> A settled hypothesis keeps its wording, mechanism, assumptions and falsifiers until it is reopened or contested.</p></li>
          <li><p className="ckm-body"><strong>Answers show their working.</strong> Statements point to recorded items, and restricted material is excluded unless you choose to include it.</p></li>
          <li><p className="ckm-body"><strong>History is kept.</strong> Material changes are recorded and cannot be edited, so past decisions remain visible.</p></li>
        </ul>
      </CollapsiblePanel>

      <p className="ckm-body">
        Ready to try it? <Link to="/capture" className="ckm-link">Capture a source</Link> or <Link to="/review" className="ckm-link">open Review</Link>.
      </p>
    </div>
  );
}
