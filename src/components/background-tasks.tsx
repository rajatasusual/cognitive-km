import { useIsMutating, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Notice } from "@/design-system/";
import { useBrowserNotification } from "@/hooks/useBrowserNotification";

/** Shown wherever a long task is running, so the wording about leaving the page is the same everywhere. */
export const KEEP_TAB_OPEN =
  "You can move to other pages while this runs; it stops only if you close or reload this tab.";

/**
 * Options for a mutation that runs for a long time on the server. The key makes the task visible to every
 * page: it carries on after its screen is left, so its status must not live in that screen alone.
 */
export function longTask(
  name: string,
  label: string,
  home: string,
  homeLabel: string,
  extra: { id?: string; quiet?: boolean } = {}
) {
  const quiet = extra.quiet ?? false;

  return {
    mutationKey: extra.id ? ["task", name, extra.id] : ["task", name],
    meta: {
      label,
      home,
      homeLabel,
      quiet,
      // Automatically wire up OS browser notifications via MutationCache in __root.tsx
      ...(quiet
        ? {}
        : {
            notifyOnSuccess: {
              title: `${label}: finished`,
              body: `Ready to view in ${homeLabel}.`,
              onlyWhenHidden: true,
              navigateTo: home,
            },
            notifyOnError: {
              title: `${label}: did not finish`,
              body: `Something went wrong. Return to ${homeLabel} to review.`,
              onlyWhenHidden: true,
              navigateTo: home,
            },
          }),
    },
  };
}

/** True while the named task is running, whichever screen started it. */
export function useTaskRunning(name: string, id?: string) {
  return useIsMutating({ mutationKey: id ? ["task", name, id] : ["task", name] }) > 0;
}

/**
 * The outcome of a long task, kept outside the screen that started it so that it is still shown
 * when the person comes back after the task ended.
 */
export function useTaskResult<T>(name: string) {
  const queryClient = useQueryClient();
  const queryKey = ["task-result", name];
  const { data } = useQuery<T | null>({
    queryKey,
    queryFn: () => null,
    enabled: false,
    initialData: null,
    staleTime: Infinity,
    gcTime: Infinity,
  });
  return [data, (value: T | null) => void queryClient.setQueryData<T | null>(queryKey, value)] as const;
}

/** Reports long tasks that are running on another page, warns before the tab is closed, and says when they end. */
export function BackgroundTasks() {
  const router = useRouter();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { permission, requestPermission } = useBrowserNotification();

  const tasks = useMutationState({
    filters: { mutationKey: ["task"] },
    select: (m) => ({
      id: m.mutationId,
      status: m.state.status,
      label: String(m.options.meta?.["label"] ?? "A task"),
      home: String(m.options.meta?.["home"] ?? "/"),
      homeLabel: String(m.options.meta?.["homeLabel"] ?? "it"),
      quiet: m.options.meta?.["quiet"] === true,
    }),
  });
  const running = tasks.filter((t) => t.status === "pending");
  const busy = running.length > 0;
  const seen = useRef(new Set<number>());

  useEffect(() => {
    if (!busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  useEffect(() => {
    for (const t of tasks) {
      if (t.status === "pending") {
        seen.current.add(t.id);
        continue;
      }
      if (!seen.current.delete(t.id) || t.quiet || pathname === t.home) continue;

      // Skip in-app toast if the OS browser notification already fired while the tab was hidden
      const notifiedByBrowser =
        typeof document !== "undefined" &&
        document.visibilityState === "hidden" &&
        permission === "granted";

      if (notifiedByBrowser) continue;

      const action = { label: `Open ${t.homeLabel}`, onClick: () => router.history.push(t.home) };
      if (t.status === "error") toast.error(`${t.label}: this did not finish.`, { action });
      else toast.success(`${t.label}: finished.`, { action });
    }
  }, [tasks, pathname, router, permission]);

  const elsewhere = running.filter((t) => t.home !== pathname);
  const first = elsewhere[0];
  if (!first) return null;

  return (
    <div className="km-header-placement" role="status">
      <Notice
        title={`Still working: ${[...new Set(elsewhere.map((t) => t.label))].join(", ")}`}
        action={
          <div className="flex items-center gap-2">
            {permission === "default" && (
              <Button size="sm" variant="secondary" onClick={() => void requestPermission()}>
                Enable desktop alerts
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => router.history.push(first.home)}>
              Back to {first.homeLabel}
            </Button>
          </div>
        }
      >
        {KEEP_TAB_OPEN} The result will be waiting in {first.homeLabel}.
      </Notice>
    </div>
  );
}
