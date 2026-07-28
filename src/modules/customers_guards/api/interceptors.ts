import type { EntityManager } from '@mikro-orm/postgresql'
import type { ApiInterceptor } from '@open-mercato/shared/lib/crud/api-interceptor'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { parseIdsParam } from '@open-mercato/shared/lib/crud/ids'
import {
  buildDealAssociationQuery,
  collectAssociationFilterIds,
  resolveIdsQueryValue,
} from '../lib/deal-association-filter'

const logger = createLogger('customers_guards')

/**
 * Close the fail-open association filter on the core deals list endpoint.
 *
 * Root cause, the reason we run unconditionally, and why `ids=''` is unsafe are all
 * documented in ../lib/deal-association-filter.ts — read that first.
 *
 * `targetRoute` is the pathname with the `/api/` prefix stripped (factory
 * `normalizeInterceptorRoutePath`), hence 'customers/deals' rather than '/api/customers/deals'.
 */
const dealsAssociationFilter: ApiInterceptor = {
  id: 'customers_guards.deals-association-filter',
  targetRoute: 'customers/deals',
  methods: ['GET'],
  // Run before anything that might rewrite `ids` for other reasons, so our intersection
  // sees the caller's original narrowing.
  priority: 100,
  timeoutMs: 5000,

  async before(request, context) {
    const { personIds, companyIds } = collectAssociationFilterIds(request.query, request.url)
    if (personIds.length === 0 && companyIds.length === 0) return { ok: true }

    const query = buildDealAssociationQuery({
      tenantId: context.tenantId,
      // Empty string means "no concrete organization in scope" (All organizations) — then we
      // scope by tenant alone. Any non-empty value narrows exactly like core does.
      organizationId: context.organizationId || null,
      personIds,
      companyIds,
    })
    // No tenant in context: we cannot scope safely, so we must not narrow. Core does not
    // filter either in that case, and inventing a tenant-less query would risk crossing
    // tenants — far worse than the bug we are fixing.
    if (!query) return { ok: true }

    let matchedIds: string[]
    try {
      const em = context.em as EntityManager
      const rows = await em
        .getConnection()
        .execute<Array<{ id: string }>>(query.sql, query.values)
      matchedIds = rows.map((row) => row.id)
    } catch (err) {
      // Fail open rather than break the page: this interceptor is a correctness patch, not
      // an authorization boundary (tenant/org scoping still happens in the factory).
      logger.warn('Deal association filter query failed; leaving the request untouched', {
        err,
        personIds: personIds.length,
        companyIds: companyIds.length,
      })
      return { ok: true }
    }

    const resolved = resolveIdsQueryValue({
      matchedIds,
      existingIds: parseIdsParam(request.query?.ids),
    })

    if (resolved.action === 'skip') {
      logger.warn(
        'Deal association filter matched more deals than the ids query param can carry; leaving narrowing to core',
        { matched: matchedIds.length, reason: resolved.reason },
      )
      return { ok: true }
    }

    return { ok: true, query: { ...(request.query ?? {}), ids: resolved.ids } }
  },
}

export const interceptors: ApiInterceptor[] = [dealsAssociationFilter]
