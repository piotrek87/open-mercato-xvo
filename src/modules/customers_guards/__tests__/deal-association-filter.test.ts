import {
  buildDealAssociationQuery,
  collectAssociationFilterIds,
  resolveIdsQueryValue,
  MAX_NARROWED_IDS,
  NO_MATCH_SENTINEL_ID,
} from '../lib/deal-association-filter'

const PERSON_A = '1e71b453-0000-4000-8000-000000000001'
const PERSON_B = '1e71b453-0000-4000-8000-000000000002'
const COMPANY_A = 'c0000000-0000-4000-8000-000000000001'
const TENANT = '3b6da7e4-a287-474e-a6ce-1061a6652c01'
const ORG = '06b4fc41-cfa4-46f3-b6c1-a6f0cc22b3bc'
const DEAL_A = 'd0000000-0000-4000-8000-000000000001'
const DEAL_B = 'd0000000-0000-4000-8000-000000000002'

describe('collectAssociationFilterIds', () => {
  it('reads the canonical personId/companyId params', () => {
    const result = collectAssociationFilterIds(
      { personId: PERSON_A, companyId: COMPANY_A },
      undefined,
    )
    expect(result).toEqual({ personIds: [PERSON_A], companyIds: [COMPANY_A] })
  })

  it('keeps the legacy personEntityId/companyEntityId aliases working', () => {
    // The deal section on the person detail page still sends personEntityId.
    const result = collectAssociationFilterIds({ personEntityId: PERSON_A }, undefined)
    expect(result.personIds).toEqual([PERSON_A])
  })

  it('picks up repeated params that only survive in the raw URL', () => {
    const result = collectAssociationFilterIds(
      {},
      `https://app.test/api/customers/deals?personId=${PERSON_A}&personId=${PERSON_B}`,
    )
    expect(result.personIds.sort()).toEqual([PERSON_A, PERSON_B].sort())
  })

  it('splits comma-separated lists and de-duplicates across sources', () => {
    const result = collectAssociationFilterIds(
      { personId: `${PERSON_A},${PERSON_B}`, personEntityId: PERSON_A },
      undefined,
    )
    expect(result.personIds.sort()).toEqual([PERSON_A, PERSON_B].sort())
  })

  it('drops non-UUID input instead of forwarding it into SQL', () => {
    const result = collectAssociationFilterIds(
      { personId: "not-a-uuid'; drop table customer_deals; --" },
      undefined,
    )
    expect(result.personIds).toEqual([])
  })

  it('survives a malformed url and still trusts the parsed query', () => {
    const result = collectAssociationFilterIds({ personId: PERSON_A }, 'not a url')
    expect(result.personIds).toEqual([PERSON_A])
  })
})

describe('buildDealAssociationQuery', () => {
  it('scopes by tenant alone when no organization is in scope (All organizations)', () => {
    // This is the whole point of the fix: core skips filtering entirely in this case.
    const query = buildDealAssociationQuery({
      tenantId: TENANT,
      organizationId: null,
      personIds: [PERSON_A],
      companyIds: [],
    })
    expect(query).not.toBeNull()
    expect(query!.sql).toContain('tenant_id = ?')
    expect(query!.sql).not.toContain('organization_id = ?')
    expect(query!.values).toEqual([TENANT, PERSON_A])
  })

  it('narrows by organization exactly like core when one is in scope', () => {
    const query = buildDealAssociationQuery({
      tenantId: TENANT,
      organizationId: ORG,
      personIds: [PERSON_A],
      companyIds: [],
    })
    expect(query!.sql).toContain('organization_id = ?')
    expect(query!.values).toEqual([TENANT, ORG, PERSON_A])
  })

  it('always excludes soft-deleted deals', () => {
    const query = buildDealAssociationQuery({
      tenantId: TENANT,
      personIds: [PERSON_A],
      companyIds: [],
    })
    expect(query!.sql).toContain('deleted_at IS NULL')
  })

  it('ANDs across categories and ORs within one (core semantics)', () => {
    const query = buildDealAssociationQuery({
      tenantId: TENANT,
      organizationId: ORG,
      personIds: [PERSON_A, PERSON_B],
      companyIds: [COMPANY_A],
    })
    expect(query!.sql).toContain('customer_deal_people')
    expect(query!.sql).toContain('customer_deal_companies')
    // Two person placeholders inside one IN (...) — OR within the category.
    expect(query!.sql).toContain('dp.person_entity_id IN (?,?)')
    expect(query!.values).toEqual([TENANT, ORG, PERSON_A, PERSON_B, COMPANY_A])
  })

  it('parameterises every id rather than interpolating it', () => {
    const query = buildDealAssociationQuery({
      tenantId: TENANT,
      personIds: [PERSON_A],
      companyIds: [COMPANY_A],
    })
    expect(query!.sql).not.toContain(PERSON_A)
    expect(query!.values).toContain(PERSON_A)
  })

  it('returns null when there is nothing to filter by', () => {
    expect(
      buildDealAssociationQuery({ tenantId: TENANT, personIds: [], companyIds: [] }),
    ).toBeNull()
  })

  it('returns null without a tenant, so we never build a cross-tenant query', () => {
    expect(
      buildDealAssociationQuery({ tenantId: '', personIds: [PERSON_A], companyIds: [] }),
    ).toBeNull()
  })
})

describe('resolveIdsQueryValue', () => {
  it('narrows to the matched ids', () => {
    const result = resolveIdsQueryValue({ matchedIds: [DEAL_A, DEAL_B] })
    expect(result).toEqual({ action: 'narrow', ids: `${DEAL_A},${DEAL_B}` })
  })

  it('sends the sentinel on zero matches instead of an empty ids param', () => {
    // Regression guard for the actual production symptom: mergeIdFilter() ignores an empty
    // id list, so `ids=''` would answer with every deal in the tenant.
    const result = resolveIdsQueryValue({ matchedIds: [] })
    expect(result).toEqual({ action: 'narrow', ids: NO_MATCH_SENTINEL_ID })
  })

  it('intersects with ids the caller already sent, never widening them', () => {
    const result = resolveIdsQueryValue({
      matchedIds: [DEAL_A, DEAL_B],
      existingIds: [DEAL_B],
    })
    expect(result).toEqual({ action: 'narrow', ids: DEAL_B })
  })

  it('collapses to the sentinel when the caller ids and the matches are disjoint', () => {
    const result = resolveIdsQueryValue({ matchedIds: [DEAL_A], existingIds: [DEAL_B] })
    expect(result).toEqual({ action: 'narrow', ids: NO_MATCH_SENTINEL_ID })
  })

  it('declines to narrow above the cap rather than silently truncating matches', () => {
    const many = Array.from(
      { length: MAX_NARROWED_IDS + 1 },
      (_, i) => `d0000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    )
    expect(resolveIdsQueryValue({ matchedIds: many })).toEqual({
      action: 'skip',
      reason: 'too-many-matches',
    })
  })

  it('still narrows exactly at the cap', () => {
    const many = Array.from(
      { length: MAX_NARROWED_IDS },
      (_, i) => `d0000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    )
    const result = resolveIdsQueryValue({ matchedIds: many })
    expect(result.action).toBe('narrow')
  })
})
