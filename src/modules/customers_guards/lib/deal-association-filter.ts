/**
 * Re-apply the person/company association filter on the core deals list endpoint.
 *
 * THE BUG WE ARE FIXING (core, @open-mercato/core 0.6.6)
 * -----------------------------------------------------
 * `customers/api/deals/route.ts` narrows the list by `?personId=` / `?companyId=`
 * (and the legacy `?personEntityId=` / `?companyEntityId=`) through
 * `fetchDealIdsMatchingAssociations()`. That helper hard-codes `organization_id = ?`,
 * so the route only calls it inside:
 *
 *     const organizationId = ctx.auth?.orgId
 *     if (typeof tenantId === 'string' && typeof organizationId === 'string') { ... }
 *
 * In the "All organizations" mode `auth.orgId` is null, the `typeof` check fails and the
 * whole association filter is **silently skipped** — the endpoint then answers with every
 * deal in the tenant. It is a fail-OPEN: a person detail page shows deals belonging to
 * completely unrelated companies. The client sends `personEntityId` correctly; the bug is
 * entirely server-side. Sibling routes (`people`, `companies`, `comments`) use the more
 * careful `ctx.selectedOrganizationId ?? ctx.auth?.orgId ?? null`, so this is an
 * inconsistency inside the same module rather than a deliberate design.
 *
 * WHY AN INTERCEPTOR AND NOT AN EJECT
 * -----------------------------------
 * Ejecting `customers` means 466 files and 23 migrations. The sanctioned extension point
 * for narrowing a CRUD list is rewriting `query.ids` from a `before` interceptor
 * (`.ai/guides/core.md` → API Interceptors: "For CRUD list narrowing prefer writing
 * query.ids"). The CRUD factory then intersects our ids with any existing `id` filter.
 *
 * WE RUN UNCONDITIONALLY — ON PURPOSE
 * -----------------------------------
 * It is tempting to run only when the request has no organization in scope. We cannot:
 * `InterceptorContext.organizationId` is `ctx.selectedOrganizationId ?? ctx.auth.orgId ?? ''`
 * (factory `buildInterceptorContextInner`), while the buggy branch reads *only*
 * `ctx.auth.orgId`. A superadmin who picked one organization via the cookie override has a
 * non-empty `organizationId` here yet still a null `auth.orgId` there — so keying off our
 * value would leave exactly that case broken. Running always costs one indexed
 * `SELECT id` and is idempotent: when core also filters, both sides compute the same set
 * and the intersection is a no-op.
 */

/** Mirrors the UUID shape accepted by `@open-mercato/shared/lib/crud/ids`. */
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Stand-in for "nothing matched".
 *
 * `mergeIdFilter()` returns the filters untouched when the parsed id list is empty, so
 * writing `ids=''` would re-open the very hole we are closing: zero matches would answer
 * with every deal. We therefore send one syntactically valid UUID that cannot exist as a
 * primary key, which collapses the page to zero rows and keeps `total` correct.
 * Valid per UUID_REGEX: version nibble `4`, variant nibble `8`.
 */
export const NO_MATCH_SENTINEL_ID = '00000000-0000-4000-8000-000000000000'

/**
 * The factory reads `ids` with `parseIdsParam(queryParams.ids)`, whose default cap is
 * `MAX_IDS_PER_REQUEST` (200) — anything beyond that is truncated. Truncating would drop
 * real matches, so above this many matches we decline to narrow instead of narrowing
 * wrongly (see `resolveIdsQueryValue`).
 */
export const MAX_NARROWED_IDS = 200

export type AssociationFilterIds = {
  personIds: string[]
  companyIds: string[]
}

function normalizeUuidList(values: readonly unknown[]): string[] {
  const unique = new Set<string>()
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit)
      return
    }
    if (typeof value !== 'string') return
    for (const token of value.split(',')) {
      const trimmed = token.trim()
      if (trimmed && UUID_REGEX.test(trimmed)) unique.add(trimmed)
    }
  }
  values.forEach(visit)
  return Array.from(unique)
}

/**
 * Collect the person/company filters the same way core does: canonical `personId` /
 * `companyId` plus the legacy `personEntityId` / `companyEntityId` aliases, read from both
 * the parsed query object and the raw URL (repeated params only survive in the URL).
 */
export function collectAssociationFilterIds(
  query: Record<string, unknown> | undefined,
  url: string | undefined,
): AssociationFilterIds {
  const personCandidates: unknown[] = [query?.personId, query?.personEntityId]
  const companyCandidates: unknown[] = [query?.companyId, query?.companyEntityId]

  if (url) {
    try {
      const params = new URL(url).searchParams
      personCandidates.push(params.getAll('personId'), params.getAll('personEntityId'))
      companyCandidates.push(params.getAll('companyId'), params.getAll('companyEntityId'))
    } catch {
      // Malformed URL — the parsed query object above is still authoritative.
    }
  }

  return {
    personIds: normalizeUuidList(personCandidates),
    companyIds: normalizeUuidList(companyCandidates),
  }
}

export type DealAssociationQuery = {
  sql: string
  values: string[]
}

/**
 * Same semantics as core's `fetchDealIdsMatchingAssociations`: OR inside a category (any
 * selected person/company matches), AND across categories. The one difference is that
 * `organizationId` is optional — when the request has no concrete organization we scope by
 * tenant alone, which is what makes the filter work in "All organizations" mode.
 *
 * Tenant scoping is never optional: `tenantId` is required by the signature.
 */
export function buildDealAssociationQuery(args: {
  tenantId: string
  organizationId?: string | null
  personIds: readonly string[]
  companyIds: readonly string[]
}): DealAssociationQuery | null {
  const { tenantId, organizationId, personIds, companyIds } = args
  if (!tenantId) return null
  if (personIds.length === 0 && companyIds.length === 0) return null

  const where: string[] = ['tenant_id = ?', 'deleted_at IS NULL']
  const values: string[] = [tenantId]

  if (organizationId) {
    where.push('organization_id = ?')
    values.push(organizationId)
  }

  if (personIds.length > 0) {
    const placeholders = personIds.map(() => '?').join(',')
    where.push(
      `EXISTS (SELECT 1 FROM customer_deal_people dp WHERE dp.deal_id = customer_deals.id AND dp.person_entity_id IN (${placeholders}))`,
    )
    values.push(...personIds)
  }

  if (companyIds.length > 0) {
    const placeholders = companyIds.map(() => '?').join(',')
    where.push(
      `EXISTS (SELECT 1 FROM customer_deal_companies dc WHERE dc.deal_id = customer_deals.id AND dc.company_entity_id IN (${placeholders}))`,
    )
    values.push(...companyIds)
  }

  return {
    sql: `SELECT id FROM customer_deals WHERE ${where.join(' AND ')}`,
    values,
  }
}

export type ResolveIdsResult =
  | { action: 'narrow'; ids: string }
  | { action: 'skip'; reason: 'too-many-matches' }

/**
 * Turn the matched deal ids into the `ids` query value.
 *
 * - no matches            → sentinel, so the response is empty instead of unfiltered
 * - caller already sent ids → intersect, never widen someone else's narrowing
 * - more than the cap     → skip, because the factory would truncate to 200 and silently
 *                           drop real matches; leaving core's behaviour intact is the
 *                           lesser evil and the caller gets a logged warning
 */
export function resolveIdsQueryValue(args: {
  matchedIds: readonly string[]
  existingIds?: readonly string[]
  maxIds?: number
}): ResolveIdsResult {
  const maxIds = args.maxIds ?? MAX_NARROWED_IDS
  const matched = new Set(args.matchedIds)
  const existing = args.existingIds ?? []

  const effective = existing.length > 0
    ? existing.filter((id) => matched.has(id))
    : Array.from(matched)

  if (effective.length === 0) return { action: 'narrow', ids: NO_MATCH_SENTINEL_ID }
  if (effective.length > maxIds) return { action: 'skip', reason: 'too-many-matches' }
  return { action: 'narrow', ids: effective.join(',') }
}
