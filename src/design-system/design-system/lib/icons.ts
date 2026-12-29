import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Blocks,
  BookOpen,
  Building2,
  Check,
  CircleAlert,
  CircleDashed,
  CircleHelp,
  Cpu,
  FileText,
  FolderKanban,
  History,
  Inbox,
  Info,
  Layers,
  LoaderCircle,
  Menu,
  OctagonAlert,
  PackageCheck,
  PanelRight,
  Search,
  Shapes,
  ShieldAlert,
  Split,
  TriangleAlert,
  UserRound,
  Workflow,
  type LucideIcon,
} from "lucide-react";

import type { EntityKind, KnowledgeStatus } from "./types";

/** One icon per entity kind, so a decision looks like a decision wherever it appears. */
export const entityIcons: Record<EntityKind, LucideIcon> = {
  Programme: Layers,
  Project: FolderKanban,
  Workstream: Workflow,
  Decision: Split,
  Deliverable: PackageCheck,
  Risk: ShieldAlert,
  Issue: CircleAlert,
  Person: UserRound,
  Source: FileText,
  Capability: Blocks,
  Organisation: Building2,
  "Knowledge asset": BookOpen,
};

/** Used when an entity kind is not in the shared vocabulary. */
export const fallbackEntityIcon: LucideIcon = Shapes;

export const statusIcons: Record<KnowledgeStatus, LucideIcon> = {
  verified: BadgeCheck,
  inferred: Cpu,
  proposed: CircleDashed,
  disputed: TriangleAlert,
  superseded: History,
  unknown: CircleHelp,
};

export const interfaceIcons = {
  ArrowLeft,
  ArrowRight,
  Check,
  Inbox,
  Info,
  LoaderCircle,
  Menu,
  OctagonAlert,
  PanelRight,
  Search,
  TriangleAlert,
} satisfies Record<string, LucideIcon>;
