import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";

import { emptyScopeDraft, ScopeForm, scopeFromDraft } from "@/components/scope-form";
import { StatusBadge } from "@/components/status-badge";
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
import { Textarea } from "@/components/ui/textarea";
import { Notice } from "@/design-system/design-system---cognitive-km-83294a";
import { label, type HypothesisState } from "@/lib/km";
import { RATIONALE_REQUIRED, validateHypothesisTransition } from "@/lib/km-governance";
import { transitionHypothesisState } from "@/lib/km-hypothesis.functions";

export interface EvidenceFacts {
  independentSupport: number;
  triggeredFalsifier: boolean;
  hasOpposingEvidence: boolean;
  hasCompletedInvestigation: boolean;
  /** The latest completed investigation, recorded with the decision. */
  investigationId?: string | undefined;
}

export function TransitionDialog({
  hypothesis,
  target,
  facts,
  onClose,
}: {
  hypothesis: { id: string; epistemic_status: string; details: unknown };
  target: HypothesisState;
  facts: EvidenceFacts;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const transition = useServerFn(transitionHypothesisState);
  const [rationale, setRationale] = useState("");
  const [exception, setException] = useState("");
  const [scope, setScope] = useState(() => emptyScopeDraft());

  const needsScope = target === "accepted_within_scope";
  const check = validateHypothesisTransition({
    current: hypothesis.epistemic_status,
    target,
    details: hypothesis.details,
    ...facts,
    rationale,
    scope: needsScope ? scopeFromDraft(scope) : undefined,
    exception,
  });

  const save = useMutation({
    mutationFn: () =>
      transition({
        data: {
          hypothesisId: hypothesis.id,
          expected: hypothesis.epistemic_status as HypothesisState,
          targetState: target,
          rationale: rationale.trim(),
          scope: needsScope ? scopeFromDraft(scope) : undefined,
          investigationId: facts.investigationId,
          exception: check.exceptionUsed ? exception.trim() : "",
        },
      }),
    onSuccess: async (result) => {
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["objects"] }),
        queryClient.invalidateQueries({ queryKey: ["events"] }),
        queryClient.invalidateQueries({ queryKey: ["scopes"] }),
      ]);
      toast.success(`Marked ${label(target).toLowerCase()}`);
      onClose();
    },
    onError: () => toast.error("That change could not be saved."),
  });

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent className="max-h-screen overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Mark {label(target).toLowerCase()}</DialogTitle>
          <DialogDescription>
            This changes the evidence status and is recorded in the history. Formal approval is separate.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (check.allowed) save.mutate();
          }}
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge status={hypothesis.epistemic_status} />
            <span aria-hidden="true" className="text-muted-foreground">→</span>
            <StatusBadge status={target} />
          </div>

          {check.reasons.length > 0 ? (
            <Notice variant="warning" title="Needed before this can be saved">
              <ul className="list-disc pl-5">
                {check.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </Notice>
          ) : null}
          {check.warnings.length > 0 ? (
            <Notice variant="info" title="Worth knowing">
              <ul className="list-disc pl-5">
                {check.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </Notice>
          ) : null}

          {needsScope ? <ScopeForm draft={scope} onChange={setScope} idPrefix="td-scope" /> : null}

          {check.exceptionAvailable || check.exceptionUsed ? (
            <div className="grid gap-1.5">
              <Label htmlFor="td-exception">Justification for overriding the evidence rule</Label>
              <Textarea id="td-exception" rows={3} value={exception} onChange={(e) => setException(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                For example, a direct measurement that is authoritative on its own within a clear scope. The
                override is recorded separately in the history.
              </p>
            </div>
          ) : null}

          <div className="grid gap-1.5">
            <Label htmlFor="td-rationale">
              {RATIONALE_REQUIRED.includes(target) ? "Reason for this decision" : "Reason (optional)"}
            </Label>
            <Textarea id="td-rationale" rows={3} value={rationale} onChange={(e) => setRationale(e.target.value)} />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={!check.allowed || save.isPending}>
              {save.isPending ? "Saving…" : `Mark ${label(target).toLowerCase()}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
