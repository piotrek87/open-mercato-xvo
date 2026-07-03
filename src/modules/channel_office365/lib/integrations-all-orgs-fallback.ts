/**
 * Wrapper overrides for the core `integrations` API routes (list/detail/credentials/
 * logs/state/version/health).
 *
 * WHY: every core integrations route responds 401 when the session has no active
 * organization — i.e. the "All organizations" mode of the org switcher (`auth.orgId`
 * null). That mode is offered to EVERY principal with unrestricted organization
 * visibility (superadmins, but also admins/employees without a visibility list —
 * see all-orgs-session.ts). The shared `apiFetch` treats ANY 401 as an expired
 * session, so /backend/integrations in all-orgs mode fell into an endless
 * "Session expired → /api/auth/session/refresh" redirect loop instead of rendering
 * (observed live on localhost and beta, 2026-07-03).
 *
 * FIX: when the caller is a legitimate all-orgs session (see
 * resolveUnrestrictedAllOrgsAuth), pin the request to the tenant's canonical
 * organization — its earliest-created one, the SAME deterministic rule as the O365
 * tenant-wide credentials wrapper in ../di.ts — via `attachTrustedAuthContext`, then
 * call the core handler unchanged. Sessions with a concrete organization pass through
 * untouched, as do restricted principals (who keep core's fail-closed 401).
 * For channel_office365 credentials this is semantically a no-op (di.ts already
 * canonicalizes the org); for other integrations it yields a deterministic default
 * ("all orgs" shows/edits the canonical org's config) instead of a crash loop.
 */
import type { EntityManager } from '@mikro-orm/postgresql'
import { attachTrustedAuthContext } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { Organization } from '@open-mercato/core/modules/directory/data/entities'
import { resolveUnrestrictedAllOrgsAuth } from './all-orgs-session'

// Deep imports into core (valid at runtime; bracket subpaths resolve against dist —
// mirrors person-detail-counts-override.ts).
const loadList = () => import('@open-mercato/core/modules/integrations/api/route')
const loadDetail = () => import('@open-mercato/core/modules/integrations/api/[id]/route')
const loadCredentials = () => import('@open-mercato/core/modules/integrations/api/[id]/credentials/route')
const loadLogs = () => import('@open-mercato/core/modules/integrations/api/logs/route')
const loadState = () => import('@open-mercato/core/modules/integrations/api/[id]/state/route')
const loadVersion = () => import('@open-mercato/core/modules/integrations/api/[id]/version/route')
const loadHealth = () => import('@open-mercato/core/modules/integrations/api/[id]/health/route')

type ListHandler = (req: Request) => Promise<Response>
type DetailHandler = (req: Request, ctx: { params: { id: string } }) => Promise<Response>

async function resolveCanonicalOrganizationId(em: EntityManager, tenantId: string): Promise<string | null> {
  const rows = await em.find(Organization, { tenant: tenantId, deletedAt: null } as never, {
    orderBy: { createdAt: 'ASC', id: 'ASC' } as never,
    limit: 1,
  })
  return (rows[0] as { id: string } | undefined)?.id ?? null
}

/**
 * Returns the request with a trusted auth context pinned to the canonical org when the
 * caller is a legitimate all-orgs session (superadmin OR unrestricted org visibility —
 * the same rule the org switcher uses to offer "All organizations"); otherwise returns
 * the request unchanged. Fail-safe: on any resolution error the original request is
 * returned and the core handler responds exactly as before (401) — never worse than
 * the status quo.
 */
async function withCanonicalOrgFallback(req: Request): Promise<Request> {
  try {
    const auth = await resolveUnrestrictedAllOrgsAuth(req)
    if (!auth) return req
    const container = await createRequestContainer()
    const em = container.resolve('em') as EntityManager
    const canonicalOrgId = await resolveCanonicalOrganizationId(em, auth.tenantId)
    if (!canonicalOrgId) return req
    return attachTrustedAuthContext(req, { auth: { ...auth, orgId: canonicalOrgId } })
  } catch {
    return req
  }
}

function idCtx(req: Request): { params: { id: string } } {
  // Match the id segment independent of the `/api` prefix (mirrors channel-delete-guard).
  const match = new URL(req.url).pathname.match(/\/integrations\/([^/?#]+)/)
  return { params: { id: match ? decodeURIComponent(match[1]) : '' } }
}

export async function listGET(req: Request): Promise<Response> {
  const core = (await loadList()) as { GET: ListHandler }
  return core.GET(await withCanonicalOrgFallback(req))
}

export async function detailGET(req: Request): Promise<Response> {
  const core = (await loadDetail()) as { GET: DetailHandler }
  return core.GET(await withCanonicalOrgFallback(req), idCtx(req))
}

export async function credentialsGET(req: Request): Promise<Response> {
  const core = (await loadCredentials()) as { GET: DetailHandler }
  return core.GET(await withCanonicalOrgFallback(req), idCtx(req))
}

export async function credentialsPUT(req: Request): Promise<Response> {
  const core = (await loadCredentials()) as { PUT: DetailHandler }
  return core.PUT(await withCanonicalOrgFallback(req), idCtx(req))
}

export async function logsGET(req: Request): Promise<Response> {
  const core = (await loadLogs()) as { GET: ListHandler }
  return core.GET(await withCanonicalOrgFallback(req))
}

export async function statePUT(req: Request): Promise<Response> {
  const core = (await loadState()) as { PUT: DetailHandler }
  return core.PUT(await withCanonicalOrgFallback(req), idCtx(req))
}

export async function versionPUT(req: Request): Promise<Response> {
  const core = (await loadVersion()) as { PUT: DetailHandler }
  return core.PUT(await withCanonicalOrgFallback(req), idCtx(req))
}

export async function healthPOST(req: Request): Promise<Response> {
  const core = (await loadHealth()) as { POST: DetailHandler }
  return core.POST(await withCanonicalOrgFallback(req), idCtx(req))
}
