import { createContext, useContext, type ReactNode } from "react";

import { ContextHeader, Panel, Tag } from "@/design-system/design-system---cognitive-km-83294a";

export const navLink = "ckm-nav__item";
export const navLinkActive = { className: "ckm-nav__item--active" };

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
    <div className="km-workspace">
      <Panel title={title} headingLevel={2} variant="muted" actions={<Tag variant="info">{kind === "platform" ? "Platform" : "Organisation"}</Tag>}>
        <p className="ckm-body">{subtitle}</p>
        {sidebarExtra}
        <nav aria-label={title} className="km-admin-nav">{nav}</nav>
      </Panel>
      <div className="km-text-container">{children}</div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description: string; actions?: ReactNode }) {
  return <ContextHeader breadcrumbs={[]} title={title} description={description} {...(actions ? { actions } : {})} className="km-header-placement" />;
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="km-section">
      <ContextHeader breadcrumbs={[]} title={title} headingLevel={2} {...(actions ? { actions } : {})} className="km-header-placement" />
      {children}
    </section>
  );
}

/** Dense figure grid. Each figure can carry a link to the screen that manages it. */
export function StatGrid({ items }: { items: readonly { label: string; value: ReactNode; link?: ReactNode }[] }) {
  return (
    <dl className="km-stats">
      {items.map((i) => (
        <Panel key={i.label} variant="muted">
          <dt className="ckm-caption">{i.label}</dt>
          <dd className="ckm-title">{i.value}</dd>
          {i.link ? <div className="ckm-link">{i.link}</div> : null}
        </Panel>
      ))}
    </dl>
  );
}

export function DetailList({ items }: { items: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="km-details">
      {items.map(([k, v]) => (
        <div key={k} className="km-text-container">
          <dt className="ckm-caption">{k}</dt>
          <dd className="ckm-body">{v === "" || v === null || v === undefined ? "—" : v}</dd>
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
