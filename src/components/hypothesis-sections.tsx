import { KEEP_TAB_OPEN, longTask, useTaskRunning } from "@/components/background-tasks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { InvestigationReport } from "@/components/investigation-report";
import { emptyScopeDraft, ScopeForm, scopeFromDraft } from "@/components/scope-form";
import { formatWhen, StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Notice, Panel } from "@/design-system/design-system---cognitive-km-83294a";
import { linesToList, readHypothesisDetails } from "@/lib/km";
import { readInvestigationResult } from "@/lib/km-evidence";
import { readScopeDefinition, scopeLines } from "@/lib/km-governance";
import { investigateHypothesis, reviseScope } from "@/lib/km-hypothesis.functions";
import {
  Refused,
  updateHypothesisDetails,
  type Investigation,
  type KnowledgeObject,
  type ScopeVersion,
} from "@/lib/km-data";


export function HypothesisDetailsDialog({ object, onClose }: { object: KnowledgeObject; onClose: () => void }) {
  const queryClient = useQueryClient();
  const current = readHypothesisDetails(object.details);
  const [mechanism, setMechanism] = useState(current.mechanism);
  const [assumptions, setAssumptions] = useState(current.assumptions.join("\n"));
  const [falsifiers, setFalsifiers] = useState(current.falsifiers.join("\n"));
  const save = useMutation({
    mutationFn: () =>
      updateHypothesisDetails(object, {
        mechanism: mechanism.trim(),
        assumptions: linesToList(assumptions),
        falsifiers: linesToList(falsifiers),
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["objects"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Hypothesis details saved");
      onClose();
    },
    onError: (e) => toast.error(e instanceof Refused ? e.message : "That could not be saved. Please try again."),
  });
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit hypothesis details</DialogTitle>
          <DialogDescription>
            A mechanism and at least one thing that would prove it wrong are needed before it can be investigated.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="hd-mechanism">Proposed mechanism</Label>
            <Textarea id="hd-mechanism" rows={3} value={mechanism} onChange={(e) => setMechanism(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="hd-assumptions">Assumptions (one per line)</Label>
            <Textarea id="hd-assumptions" rows={3} value={assumptions} onChange={(e) => setAssumptions(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="hd-falsifiers">What would prove it wrong (one per line)</Label>
            <Textarea id="hd-falsifiers" rows={3} value={falsifiers} onChange={(e) => setFalsifiers(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? "Saving…" : "Save details"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function InvestigationSection({ object, investigations }: { object: KnowledgeObject; investigations: Investigation[] }) {
  const queryClient = useQueryClient();
  const investigate = useServerFn(investigateHypothesis);
  const [includeRestricted, setIncludeRestricted] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const completed = investigations.filter((i) => i.status === "completed");
  const latest = completed[0];
  const visible = completed.find((i) => i.id === shown) ?? latest;
  const lastFailed = investigations[0]?.status === "failed" ? investigations[0] : null;

  const investigating = useTaskRunning("investigation", object.id);
  const run = useMutation({
    ...longTask("investigation", "Investigation", `/knowledge/${object.id}`, "the hypothesis", { id: object.id, quiet: true }),
    mutationFn: (forceRefresh: boolean) =>
      investigate({ data: { hypothesisId: object.id, includeRestricted, forceRefresh } }),
    // A run can finish on the server even when its reply is lost, so always reload what was saved.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["investigations"] }),
        queryClient.invalidateQueries({ queryKey: ["relationships"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]),
    onSuccess: (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setShown(result.id);
      toast.success(
        result.reused
          ? "Nothing has changed since the last report, so it is shown again."
          : `Investigation finished${result.suggested ? `; ${result.suggested} ${result.suggested === 1 ? "connection is" : "connections are"} waiting in Review` : ""}${result.held ? `; ${result.held} more ${result.held === 1 ? "is" : "are"} listed in the report only` : ""}.`,
      );
    },
    onError: () => toast.error("The investigation did not finish. The hypothesis is unchanged."),
  });

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
        <p className="text-sm text-muted-foreground">
          Reads the recorded items closest to this hypothesis, sorts them into evidence for and against, and checks
          each thing that would prove it wrong. It can take up to a minute and never changes the status.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => run.mutate(false)} disabled={investigating}>
            {latest ? "Investigate again" : "Investigate"}
          </Button>
          {latest ? (
            <Button variant="outline" onClick={() => run.mutate(true)} disabled={investigating}>
              Force a fresh run
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex items-center gap-2 text-sm">
        <Switch id="inv-restricted" checked={includeRestricted} onCheckedChange={setIncludeRestricted} />
        <Label htmlFor="inv-restricted">Include restricted material</Label>
      </div>

      {investigating ? (
        <div role="status">
          <Notice title="Investigation is running…">
            Sorting the recorded items into evidence for and against and checking each thing that would prove this
            wrong. This can take up to a minute. {KEEP_TAB_OPEN} The report appears here and the status does not change.
          </Notice>
        </div>
      ) : null}
      {lastFailed && !investigating ? (
        <Notice variant="warning" title={`Run ${lastFailed.run_number} did not finish`}>
          {lastFailed.error ?? "No report was produced."} The hypothesis is unchanged.
        </Notice>
      ) : null}

      {visible ? <InvestigationReport investigation={visible} /> : null}

      {completed.length > 1 ? (
        <Panel title="Earlier runs" headingLevel={3}>
          <ul className="grid gap-2 text-sm">
            {completed.map((i) => {
              const result = readInvestigationResult(i.result);
              return (
                <li key={i.id} className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="ghost" disabled={i.id === visible?.id} onClick={() => setShown(i.id)}>
                    Run {i.run_number}
                  </Button>
                  {result ? <StatusBadge status={result.overall_assessment} /> : null}
                  <span className="text-muted-foreground">{i.completed_at ? formatWhen(i.completed_at) : ""}</span>
                </li>
              );
            })}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}

function ReviseScopeDialog({ object, current, onClose }: { object: KnowledgeObject; current: ScopeVersion; onClose: () => void }) {
  const queryClient = useQueryClient();
  const revise = useServerFn(reviseScope);
  const [draft, setDraft] = useState(() => emptyScopeDraft(readScopeDefinition(current.scope_definition)));
  const [rationale, setRationale] = useState("");
  const scope = scopeFromDraft(draft);
  const ready = !!readScopeDefinition(scope) && rationale.trim().length >= 3;
  const save = useMutation({
    mutationFn: () => revise({ data: { hypothesisId: object.id, scope, rationale: rationale.trim() } }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["scopes"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
      ]);
      toast.success("Scope revised; the earlier version is kept");
      onClose();
    },
    onError: () => toast.error("That could not be saved. Please try again."),
  });
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Revise the scope</DialogTitle>
          <DialogDescription>Saved as version {current.version + 1}. Version {current.version} stays on record.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) save.mutate();
          }}
        >
          <ScopeForm draft={draft} onChange={setDraft} idPrefix="rs-scope" />
          <div className="grid gap-1.5">
            <Label htmlFor="rs-rationale">Reason for the change</Label>
            <Textarea id="rs-rationale" rows={2} value={rationale} onChange={(e) => setRationale(e.target.value)} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!ready || save.isPending}>
              {save.isPending ? "Saving…" : "Save new version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function ScopeSection({ object, versions }: { object: KnowledgeObject; versions: ScopeVersion[] }) {
  const [revising, setRevising] = useState(false);
  const current = versions.find((v) => v.superseded_at === null) ?? null;
  const earlier = versions.filter((v) => v.superseded_at !== null);
  const accepted = object.epistemic_status === "accepted_within_scope";
  const lines = (v: ScopeVersion) => {
    const scope = readScopeDefinition(v.scope_definition);
    return scope ? scopeLines(scope) : ["This version could not be read."];
  };
  return (
    <div className="grid gap-4">
      {current ? (
        <Panel
          title={`${accepted ? "Accepted within this scope" : "Scope it was last accepted within"} (version ${current.version})`}
          headingLevel={3}
          actions={
            accepted ? (
              <Button size="sm" variant="outline" onClick={() => setRevising(true)}>
                Revise scope
              </Button>
            ) : undefined
          }
        >
          <ul className="grid gap-1 text-sm">
            {lines(current).map((l, i) => (
              <li key={l} className={i === 0 ? "font-medium" : "text-muted-foreground"}>
                {l}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">
            Recorded {formatWhen(current.created_at)}
            {current.rationale ? ` · ${current.rationale}` : ""}. Outside this scope the hypothesis has not been shown to hold.
          </p>
        </Panel>
      ) : null}
      {earlier.length > 0 ? (
        <Panel title="Earlier versions" headingLevel={3}>
          <ol className="grid gap-3 text-sm">
            {earlier.map((v) => (
              <li key={v.id}>
                <p className="font-medium">Version {v.version}</p>
                <ul className="text-muted-foreground">
                  {lines(v).map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">
                  {formatWhen(v.created_at)}
                  {v.superseded_at ? ` to ${formatWhen(v.superseded_at)}` : ""}
                  {v.rationale ? ` · ${v.rationale}` : ""}
                </p>
              </li>
            ))}
          </ol>
        </Panel>
      ) : null}
      {revising && current ? <ReviseScopeDialog object={object} current={current} onClose={() => setRevising(false)} /> : null}
    </div>
  );
}
