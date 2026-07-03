/**
 * Shared detector for the "All organizations" session mode.
 *
 * A session is in all-orgs mode when it is authenticated for a tenant but carries no
 * active organization (`auth.orgId` null). The org switcher offers that mode to every
 * principal with UNRESTRICTED organization visibility — not only superadmins (see
 * `canViewAllOrganizations = accessible === null` in core's organization-switcher
 * route and the `isSuperAdmin || scope.allowedIds === null` bypass in core's
 * organizationScopeGuard). A restricted principal never legitimately reaches
 * orgId=null, so for them we return null and callers keep core's fail-closed
 * behaviour unchanged.
 */
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { getAuthFromRequest } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { resolveOrganizationScopeForRequest } from '@open-mercato/core/modules/directory/utils/organizationScope'

type AuthenticatedContext = Exclude<AuthContext, null> & { tenantId: string }

/**
 * Returns the auth context when the request is an all-orgs session of a principal
 * who is actually ALLOWED to view all organizations (superadmin or unrestricted
 * visibility); null otherwise (including every session with a concrete org).
 *
 * Sessions with a concrete organization exit after the cheap auth parse — the DI
 * container (needed only for the visibility check) is created lazily, so the hot
 * path pays nothing extra.
 */
export async function resolveUnrestrictedAllOrgsAuth(req: Request): Promise<AuthenticatedContext | null> {
  const auth = await getAuthFromRequest(req)
  if (!auth?.tenantId || auth.orgId) return null
  if ((auth as Record<string, unknown>).isSuperAdmin === true) return auth as AuthenticatedContext
  const container = await createRequestContainer()
  const scope = await resolveOrganizationScopeForRequest({ container, auth, request: req })
  return scope.allowedIds === null ? (auth as AuthenticatedContext) : null
}
