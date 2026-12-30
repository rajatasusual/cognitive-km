import { useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { KEEP_TAB_OPEN, longTask } from "@/components/background-tasks";
import { Notice } from "@/design-system/";
import { activeInvestigationsQuery } from "@/lib/km-data";
import { investigateHypothesis } from "@/lib/km-hypothesis.functions";

export interface RunningInvestigation {
  /** When the run was started, in milliseconds. */
  startedAt: number;
  /** Known once the server has gathered the evidence and opened the run. */
  runNumber: number | null;
}

const TASK_KEY = ["task", "investigation"] as const;
/** The server closes a run left open this long as interrupted, so the screen stops showing it as running. */
const RUN_EXPIRES_MS = 10 * 60 * 1000;

/**
 * Starts an investigation that belongs to the app, not to the screen that asked for it: it carries on
 * and reports its outcome whichever page is open, and a second request for the same hypothesis is ignored.
 */
export function useStartInvestigation() {
  const queryClient = useQueryClient();
  const investigate = useServerFn(investigateHypothesis);
  return useCallback(
    (hypothesisId: string, options: { includeRestricted?: boolean; forceRefresh?: boolean } = {}) => {
      if (queryClient.isMutating({ mutationKey: [...TASK_KEY, hypothesisId] }) > 0) return;
      const reload = () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: ["investigations"] }),
          queryClient.invalidateQueries({ queryKey: ["relationships"] }),
          queryClient.invalidateQueries({ queryKey: ["events"] }),
        ]);
      const mutation = queryClient.getMutationCache().build(queryClient, {
        ...longTask("investigation", "Investigation", `/knowledge/${hypothesisId}`, "the hypothesis", {
          id: hypothesisId,
          quiet: true,
        }),
        mutationFn: () =>
          investigate({
            data: {
              hypothesisId,
              includeRestricted: options.includeRestricted ?? false,
              forceRefresh: options.forceRefresh ?? false,
            },
          }),
        // A run can finish on the server even when its reply is lost, so always reload what was saved.
        onSettled: reload,
        onSuccess: (result) => {
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          if (result.embeddingUnavailable) {
            toast.warning("Semantic embedding is unavailable; this investigation may be less relevant.");
          }
          toast.success(
            result.reused
              ? "Nothing has changed since the last report, so it is shown again."
              : `Investigation finished${result.suggested ? `; ${result.suggested} ${result.suggested === 1 ? "connection is" : "connections are"} waiting in Review` : ""}${result.held ? `; ${result.held} more ${result.held === 1 ? "is" : "are"} listed in the report only` : ""}.`,
          );
        },
        onError: () => toast.error("The investigation did not finish. The hypothesis is unchanged."),
      });
      void mutation.execute(undefined).catch(() => undefined);
    },
    [queryClient, investigate],
  );
}

/**
 * Every investigation that is running, by hypothesis: those started in this tab and those the server
 * has recorded as open, so a run is still shown after moving between pages or reloading.
 */
export function useRunningInvestigations(): Map<string, RunningInvestigation> {
  const queryClient = useQueryClient();
  const local = useMutationState({
    filters: { mutationKey: [...TASK_KEY], status: "pending" },
    select: (m) => ({ id: String(m.options.mutationKey?.[2] ?? ""), startedAt: m.state.submittedAt || Date.now() }),
  });
  const { data: rows } = useQuery({
    ...activeInvestigationsQuery,
    refetchInterval: (query) => (local.length > 0 || (query.state.data?.length ?? 0) > 0 ? 4000 : false),
  });

  const running = new Map<string, RunningInvestigation>();
  for (const row of rows ?? []) {
    const startedAt = new Date(row.created_at).getTime();
    if (Date.now() - startedAt < RUN_EXPIRES_MS) running.set(row.hypothesis_id, { startedAt, runNumber: row.run_number });
  }
  for (const task of local) {
    if (task.id && !running.has(task.id)) running.set(task.id, { startedAt: task.startedAt, runNumber: null });
  }

  // When a run this tab did not start comes to an end, reload what it saved.
  const ids = [...running.keys()].sort().join(",");
  const previous = useRef(ids);
  useEffect(() => {
    const before = previous.current.split(",").filter(Boolean);
    previous.current = ids;
    const now = new Set(ids.split(",").filter(Boolean));
    if (!before.some((id) => !now.has(id))) return;
    void queryClient.invalidateQueries({ queryKey: ["investigations"] });
    void queryClient.invalidateQueries({ queryKey: ["relationships"] });
    void queryClient.invalidateQueries({ queryKey: ["events"] });
  }, [ids, queryClient]);

  return running;
}

function useElapsed(startedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.round((now - startedAt) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function stepOf(run: RunningInvestigation) {
  return run.runNumber === null
    ? "Step 1 of 2: gathering the recorded items closest to this hypothesis"
    : `Step 2 of 2: run ${run.runNumber} is weighing the evidence for and against`;
}

/** One line saying a run is under way, for lists. */
export function InvestigationRunningLine({ run }: { run: RunningInvestigation }) {
  const elapsed = useElapsed(run.startedAt);
  return (
    <p role="status" className="ckm-caption" data-testid="investigation-running">
      Investigation running · {stepOf(run)} · {elapsed}
    </p>
  );
}

/** The full status of a run that is under way, for the hypothesis's own page. */
export function InvestigationProgress({ run }: { run: RunningInvestigation }) {
  const elapsed = useElapsed(run.startedAt);
  return (
    <div role="status" data-testid="investigation-running">
      <Notice title={`Investigation is running · ${elapsed}`}>
        {stepOf(run)}. This can take up to a minute. {KEEP_TAB_OPEN} The report appears here when it is saved, and
        the status does not change.
      </Notice>
    </div>
  );
}
