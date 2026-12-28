import { label, toneOf, type Tone } from "@/lib/km";
import { StatusTag, Tag as CognitiveTag } from "@/design-system/design-system---cognitive-km-83294a";

const TONES: Record<Tone, "neutral" | "verified" | "review" | "disputed" | "info"> = {
  neutral: "neutral", positive: "verified", warning: "review", negative: "disputed", info: "info",
};
const STATES = new Set(["verified", "inferred", "proposed", "disputed", "superseded", "unknown"]);

export type KnowledgeStatus = "verified" | "inferred" | "proposed" | "disputed" | "superseded" | "unknown";

/** Maps the app's richer lifecycle onto the library's six visual states without hiding the exact label. */
export function knowledgeStatus(status: string): KnowledgeStatus {
  switch (status) {
    case "verified":
    case "supported":
    case "accepted_within_scope":
    case "approved":
    case "assessed":
      return "verified";
    case "inferred":
    case "candidate":
      return "inferred";
    case "proposed":
    case "under_investigation":
    case "reopened":
      return "proposed";
    case "disputed":
    case "contested":
    case "unresolved":
    case "rejected":
      return "disputed";
    case "superseded":
    case "archived":
      return "superseded";
    default:
      return "unknown";
  }
}

export function StatusBadge({ status, label: text }: { status: string; className?: string; label?: string | undefined }) {
  if (text) return <CognitiveTag variant={TONES[toneOf(status)]}>{text}</CognitiveTag>;
  if (STATES.has(status)) return <StatusTag status={status as "verified" | "inferred" | "proposed" | "disputed" | "superseded" | "unknown"} />;
  return <CognitiveTag variant={TONES[toneOf(status)]}>{label(status)}</CognitiveTag>;
}
export function Tag({ children }: { children: React.ReactNode; className?: string }) {
  return <CognitiveTag variant="outline">{children}</CognitiveTag>;
}

export function formatWhen(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
