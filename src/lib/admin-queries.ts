// Browser-side query definitions for the administration screens. Every one calls a permission-checked server function.
import { queryOptions } from "@tanstack/react-query";

import { getMyAccess, listInvitations, listRoles, tenantOptions } from "./admin.functions";

export const accessQuery = queryOptions({
  queryKey: ["access"],
  queryFn: () => getMyAccess(),
  staleTime: 30_000,
});

export const optionsQuery = (tenantId: string) =>
  queryOptions({
    queryKey: ["admin", "options", tenantId],
    queryFn: () => tenantOptions({ data: { tenantId } }),
  });

export const rolesQuery = (tenantId: string | null) =>
  queryOptions({
    queryKey: ["admin", "roles", tenantId],
    queryFn: () => listRoles({ data: { tenantId } }),
  });

export const invitationsQuery = (tenantId: string) =>
  queryOptions({
    queryKey: ["admin", "invitations", tenantId],
    queryFn: () => listInvitations({ data: { tenantId } }),
  });
