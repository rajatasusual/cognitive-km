import { createContext, useContext, type ReactNode } from "react";

import { cn } from "@/lib/utils";

export const navLink = "block whitespace-nowrap rounded-sm px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground";
export const navLinkActive = { className: "bg-accent! text-foreground! font-medium" };

/** Sidebar layout shared by the platform and organisation administration workspaces. */
export function Workspace({
  kind,
  title,
  subtitle,
  nav,
  sidebarExtra,
  children,
}: {
  kind: "platform" | "organisation";
  title: string;
  subtitle: string;
  nav: ReactNode;
  sidebarExtra?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="lg:grid lg:grid-cols-[13.5rem_minmax(0,1fr)] lg:gap-8">
      <aside className="mb-6 lg:mb-0">
        <div className={cn("rounded-md border-l-4 bg-card px-3 py-3", kind === "platform" ? "border-primary" : "border-info")}>
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">{title}</p>
          <p className="mt-1 truncate text-sm font-medium">{subtitle}</p>
          {sidebarExtra}
        </div>
        <nav aria-label={title} className="mt-3 flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
          {nav}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        <h1 className="text-3xl font-medium">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap justify-end gap-2">{actions}</div> : null}
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-muted-foreground">{title}</h2>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** Dense figure grid. Each figure can carry a link to the screen that manages it. */
export function StatGrid({ items }: { items: readonly { label: string; value: ReactNode; link?: ReactNode }[] }) {
  return (
    <dl className="grid grid-cols-2 overflow-hidden rounded-md border border-border bg-card sm:grid-cols-3 xl:grid-cols-4">
      {items.map((i) => (
        <div key={i.label} className="-mr-px -mb-px border-r border-b border-border px-4 py-3">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className="mt-1 font-serif text-2xl">{i.value}</dd>
          {i.link ? <div className="mt-1 text-xs text-primary underline underline-offset-4">{i.link}</div> : null}
        </div>
      ))}
    </dl>
  );
}

export function DetailList({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 break-words text-sm">{v === "" || v === null || v === undefined ? "—" : v}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface AdminTenant {
  id: string;
  name: string;
  role: string;
  can: (permission: string) => boolean;
}

const TenantContext = createContext<AdminTenant | null>(null);
export const AdminTenantProvider = TenantContext.Provider;

export function useAdminTenant(): AdminTenant {
  const tenant = useContext(TenantContext);
  if (!tenant) throw new Error("Organisation administration screens must sit inside the Admin workspace.");
  return tenant;
}
