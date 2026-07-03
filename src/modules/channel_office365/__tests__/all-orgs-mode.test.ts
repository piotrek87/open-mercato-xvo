/**
 * Unit tests for the "All organizations" mode handling (commit cc5e5a6).
 *
 * Assumptions under test:
 *  1. all-orgs-session: only a superadmin OR a principal with unrestricted org
 *     visibility (allowedIds === null — the org switcher's own rule) is treated
 *     as a legitimate all-orgs session; concrete-org sessions and restricted
 *     principals are not.
 *  2. integrations-all-orgs-fallback: a legitimate all-orgs session is pinned to
 *     the tenant's canonical (earliest-created) organization via the trusted auth
 *     context; concrete-org sessions pass through untouched.
 *  3. oauth-initiate-guard: connecting O365 in a true all-orgs session is refused
 *     up front (409 select_organization) BEFORE any channel cleanup — never
 *     soft-deletes healthy channels, never lets the callback create an orphan.
 *     Concrete-org sessions (e.g. every employee — their server-side orgId is
 *     always the token org) proceed normally.
 *  4. channel-delete-guard: disconnect in a true all-orgs session is refused with
 *     the same translated, actionable message.
 *  5. provision-email-channel: the healing endpoint refuses without an active org
 *     so it can never re-point an existing mail channel to organization_id NULL.
 *  6. channel-list-filter: in a legitimate all-orgs session the user's channels
 *     are aggregated across the organizations that actually hold them (plus any
 *     legacy org-NULL rows); the O365 calendar channel stays hidden unless
 *     ?includeCalendar=1.
 */

const TRUSTED = Symbol.for('open-mercato.auth.trustedContext')

const getAuthFromRequest = jest.fn()
const createRequestContainer = jest.fn()
const resolveOrganizationScopeForRequest = jest.fn()

jest.mock('@open-mercato/shared/lib/auth/server', () => ({
  getAuthFromRequest: (req: Request) => getAuthFromRequest(req),
  attachTrustedAuthContext: (req: Request, envelope: unknown) => {
    ;(req as unknown as Record<symbol, unknown>)[TRUSTED] = envelope
    return req
  },
}))
jest.mock('@open-mercato/shared/lib/di/container', () => ({
  createRequestContainer: () => createRequestContainer(),
}))
jest.mock('@open-mercato/shared/lib/i18n/server', () => ({
  resolveTranslations: async () => ({
    translate: (_key: string, fallback: string) => fallback,
  }),
}))
jest.mock('@open-mercato/core/modules/directory/utils/organizationScope', () => ({
  resolveOrganizationScopeForRequest: (args: unknown) => resolveOrganizationScopeForRequest(args),
}))
jest.mock('@open-mercato/core/modules/directory/data/entities', () => ({
  Organization: class Organization {},
}))
jest.mock('@open-mercato/core/modules/communication_channels/data/entities', () => ({
  CommunicationChannel: class CommunicationChannel {},
}))

// Core route modules reached via dynamic import — one jest.fn per handler.
const coreIntegrationsListGET = jest.fn()
const coreMeChannelsGET = jest.fn()
const coreInitiatePOST = jest.fn()
const coreChannelDELETE = jest.fn()
jest.mock('@open-mercato/core/modules/integrations/api/route', () => ({
  GET: (req: Request) => coreIntegrationsListGET(req),
}))
jest.mock(
  '@open-mercato/core/modules/communication_channels/api/get/me/channels/route',
  () => ({ GET: (req: Request) => coreMeChannelsGET(req) }),
)
jest.mock(
  '@open-mercato/core/modules/communication_channels/api/post/oauth/[provider]/initiate/route',
  () => ({ POST: (req: Request, ctx: unknown) => coreInitiatePOST(req, ctx) }),
)
jest.mock(
  '@open-mercato/core/modules/communication_channels/api/delete/channels/[id]/route',
  () => ({ DELETE: (req: Request, ctx: unknown) => coreChannelDELETE(req, ctx) }),
)

const provisionEmailChannel = jest.fn()
jest.mock('../lib/email-channel-provisioner', () => ({
  provisionEmailChannel: (args: unknown) => provisionEmailChannel(args),
}))

import { resolveUnrestrictedAllOrgsAuth } from '../lib/all-orgs-session'
import { listGET } from '../lib/integrations-all-orgs-fallback'
import { GET as meChannelsGET } from '../lib/channel-list-filter'
import { POST as initiatePOST } from '../lib/oauth-initiate-guard'
import { DELETE as channelDeleteDELETE } from '../lib/channel-delete-guard'
import { POST as provisionPOST } from '../api/channel_office365/provision-email-channel/route'

const SUPERADMIN_ALL_ORGS = { sub: 'user-sa', tenantId: 't-1', orgId: null, isSuperAdmin: true }
const EMPLOYEE_CONCRETE = { sub: 'user-emp', tenantId: 't-1', orgId: 'org-acme', isSuperAdmin: false }
const UNRESTRICTED_ALL_ORGS = { sub: 'user-adm', tenantId: 't-1', orgId: null, isSuperAdmin: false }

function makeEm(overrides: Partial<Record<'find' | 'flush', jest.Mock>> = {}) {
  const em: Record<string, unknown> = {
    find: overrides.find ?? jest.fn(async () => []),
    flush: overrides.flush ?? jest.fn(async () => undefined),
  }
  em.fork = () => em
  return em
}

function containerWith(em: unknown) {
  return { resolve: (name: string) => (name === 'em' ? em : undefined) }
}

function trustedOrgId(req: Request): string | null | undefined {
  const envelope = (req as unknown as Record<symbol, { auth?: { orgId?: string | null } }>)[TRUSTED]
  return envelope?.auth?.orgId
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('resolveUnrestrictedAllOrgsAuth (assumption 1)', () => {
  const req = new Request('http://x/api/anything')

  it('returns null for a concrete-org session without touching scope resolution', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    expect(await resolveUnrestrictedAllOrgsAuth(req)).toBeNull()
    expect(resolveOrganizationScopeForRequest).not.toHaveBeenCalled()
    expect(createRequestContainer).not.toHaveBeenCalled()
  })

  it('returns the auth for a superadmin all-orgs session without a visibility lookup', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    expect(await resolveUnrestrictedAllOrgsAuth(req)).toBe(SUPERADMIN_ALL_ORGS)
    expect(resolveOrganizationScopeForRequest).not.toHaveBeenCalled()
  })

  it('returns the auth for a non-superadmin with unrestricted visibility (allowedIds null)', async () => {
    getAuthFromRequest.mockResolvedValue(UNRESTRICTED_ALL_ORGS)
    createRequestContainer.mockResolvedValue({})
    resolveOrganizationScopeForRequest.mockResolvedValue({ allowedIds: null })
    expect(await resolveUnrestrictedAllOrgsAuth(req)).toBe(UNRESTRICTED_ALL_ORGS)
  })

  it('returns null for a restricted principal even with orgId missing', async () => {
    getAuthFromRequest.mockResolvedValue(UNRESTRICTED_ALL_ORGS)
    createRequestContainer.mockResolvedValue({})
    resolveOrganizationScopeForRequest.mockResolvedValue({ allowedIds: ['org-acme'] })
    expect(await resolveUnrestrictedAllOrgsAuth(req)).toBeNull()
  })

  it('returns null for anonymous sessions', async () => {
    getAuthFromRequest.mockResolvedValue(null)
    expect(await resolveUnrestrictedAllOrgsAuth(req)).toBeNull()
  })
})

describe('integrations-all-orgs-fallback (assumption 2)', () => {
  it('pins a superadmin all-orgs session to the canonical (earliest) organization', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const find = jest.fn(async () => [{ id: 'org-canonical' }])
    createRequestContainer.mockResolvedValue(containerWith(makeEm({ find })))
    coreIntegrationsListGET.mockImplementation(async (req: Request) => Response.json({ seenOrg: trustedOrgId(req) ?? null }))

    const res = await listGET(new Request('http://x/api/integrations?sort=title'))
    expect(await res.json()).toEqual({ seenOrg: 'org-canonical' })
    // The canonical org comes from the earliest-created organization of the tenant.
    expect(find).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ tenant: 't-1', deletedAt: null }),
      expect.objectContaining({ orderBy: { createdAt: 'ASC', id: 'ASC' }, limit: 1 }),
    )
  })

  it('passes a concrete-org session through with no trusted-context pinning', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    coreIntegrationsListGET.mockImplementation(async (req: Request) => Response.json({ seenOrg: trustedOrgId(req) ?? 'untouched' }))

    const res = await listGET(new Request('http://x/api/integrations'))
    expect(await res.json()).toEqual({ seenOrg: 'untouched' })
    expect(createRequestContainer).not.toHaveBeenCalled()
  })

  it('fails safe: any resolution error falls back to the unmodified core handler', async () => {
    getAuthFromRequest.mockRejectedValue(new Error('boom'))
    coreIntegrationsListGET.mockImplementation(async () => Response.json({ ok: true }))
    const res = await listGET(new Request('http://x/api/integrations'))
    expect(await res.json()).toEqual({ ok: true })
  })
})

describe('oauth-initiate-guard (assumption 3)', () => {
  const initiateUrl = 'http://x/api/communication_channels/oauth/office365/initiate'

  it('refuses a true all-orgs session BEFORE any side effect', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const flush = jest.fn()
    createRequestContainer.mockResolvedValue(containerWith(makeEm({ flush })))

    const res = await initiatePOST(new Request(initiateUrl, { method: 'POST' }))
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.code).toBe('select_organization')
    expect(typeof body.error).toBe('string')
    expect(coreInitiatePOST).not.toHaveBeenCalled()
    expect(flush).not.toHaveBeenCalled() // no stale-cleanup soft-delete happened
  })

  it('lets a concrete-org session (every employee) proceed to the framework handler', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    createRequestContainer.mockResolvedValue(containerWith(makeEm()))
    coreInitiatePOST.mockResolvedValue(Response.json({ authorizeUrl: 'https://login.microsoftonline.com/...' }))

    const res = await initiatePOST(new Request(initiateUrl, { method: 'POST' }))
    expect((await res.json()).authorizeUrl).toContain('login.microsoftonline.com')
    expect(coreInitiatePOST).toHaveBeenCalledTimes(1)
  })

  it('does not guard other providers', async () => {
    coreInitiatePOST.mockResolvedValue(Response.json({ authorizeUrl: 'gmail' }))
    const res = await initiatePOST(
      new Request('http://x/api/communication_channels/oauth/gmail/initiate', { method: 'POST' }),
    )
    expect((await res.json()).authorizeUrl).toBe('gmail')
    expect(getAuthFromRequest).not.toHaveBeenCalled()
  })
})

describe('channel-delete-guard (assumption 4)', () => {
  const deleteUrl = 'http://x/api/communication_channels/channels/chan-1'

  it('refuses disconnect in a true all-orgs session with an actionable message', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const res = await channelDeleteDELETE(new Request(deleteUrl, { method: 'DELETE' }))
    expect(res.status).toBe(409)
    const body = await res.json()
    expect(body.code).toBe('select_organization')
    expect(body.error).toContain('organization')
    expect(coreChannelDELETE).not.toHaveBeenCalled()
  })

  it('delegates a concrete-org delete of a non-mail channel to the core handler', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    const em = makeEm()
    ;(em as { findOne?: jest.Mock }).findOne = jest.fn(async () => ({ providerKey: 'office365' }))
    createRequestContainer.mockResolvedValue(containerWith(em))
    coreChannelDELETE.mockResolvedValue(Response.json({ ok: true }))

    const res = await channelDeleteDELETE(new Request(deleteUrl, { method: 'DELETE' }))
    expect((await res.json()).ok).toBe(true)
    expect(coreChannelDELETE).toHaveBeenCalledTimes(1)
  })
})

describe('provision-email-channel route (assumption 5)', () => {
  const provisionUrl = 'http://x/api/channel_office365/channel_office365/provision-email-channel'

  it('refuses without an active org so healing can never orphan the mail channel', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const res = await provisionPOST(new Request(provisionUrl, { method: 'POST' }))
    expect(res.status).toBe(409)
    expect((await res.json()).error).toBe('select_organization')
    expect(provisionEmailChannel).not.toHaveBeenCalled()
  })

  it('provisions with the session organization when one is active', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    createRequestContainer.mockResolvedValue(containerWith(makeEm()))
    provisionEmailChannel.mockResolvedValue({ channelId: 'chan-mail', created: true })

    const res = await provisionPOST(new Request(provisionUrl, { method: 'POST' }))
    expect(await res.json()).toEqual({ channelId: 'chan-mail', created: true })
    expect(provisionEmailChannel).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-emp',
        scope: { tenantId: 't-1', organizationId: 'org-acme' },
      }),
    )
  })
})

describe('channel-list-filter (assumption 6)', () => {
  const listUrl = 'http://x/api/communication_channels/me/channels'

  function mockCoreByOrg(itemsByOrg: Record<string, Array<{ id: string; providerKey: string }>>) {
    coreMeChannelsGET.mockImplementation(async (req: Request) => {
      const org = trustedOrgId(req) ?? '__null__'
      return Response.json({ items: itemsByOrg[org] ?? [], total: (itemsByOrg[org] ?? []).length })
    })
  }

  it('aggregates channels across the organizations that hold them in all-orgs mode', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const find = jest.fn(async () => [
      { organizationId: 'org-a' },
      { organizationId: 'org-b' },
      { organizationId: 'org-a' }, // duplicate org must be queried once
    ])
    createRequestContainer.mockResolvedValue(containerWith(makeEm({ find })))
    mockCoreByOrg({
      __null__: [{ id: 'legacy', providerKey: 'office365_mail' }],
      'org-a': [
        { id: 'a-mail', providerKey: 'office365_mail' },
        { id: 'a-cal', providerKey: 'office365' },
      ],
      'org-b': [{ id: 'b-mail', providerKey: 'office365_mail' }],
    })

    const res = await meChannelsGET(new Request(listUrl))
    const body = await res.json()
    const ids = (body.items as Array<{ id: string }>).map((i) => i.id).sort()
    // Merged across null-org + org-a + org-b; the calendar channel is filtered out.
    expect(ids).toEqual(['a-mail', 'b-mail', 'legacy'])
    expect(body.total).toBe(3)
    expect(coreMeChannelsGET).toHaveBeenCalledTimes(3) // null + 2 distinct orgs
  })

  it('keeps the calendar channel when includeCalendar=1', async () => {
    getAuthFromRequest.mockResolvedValue(SUPERADMIN_ALL_ORGS)
    const find = jest.fn(async () => [{ organizationId: 'org-a' }])
    createRequestContainer.mockResolvedValue(containerWith(makeEm({ find })))
    mockCoreByOrg({
      __null__: [],
      'org-a': [
        { id: 'a-mail', providerKey: 'office365_mail' },
        { id: 'a-cal', providerKey: 'office365' },
      ],
    })

    const res = await meChannelsGET(new Request(`${listUrl}?includeCalendar=1`))
    const body = await res.json()
    expect((body.items as Array<{ id: string }>).map((i) => i.id).sort()).toEqual(['a-cal', 'a-mail'])
  })

  it('delegates a concrete-org session to a single core call (calendar still filtered)', async () => {
    getAuthFromRequest.mockResolvedValue(EMPLOYEE_CONCRETE)
    coreMeChannelsGET.mockResolvedValue(
      Response.json({
        items: [
          { id: 'mail', providerKey: 'office365_mail' },
          { id: 'cal', providerKey: 'office365' },
        ],
        total: 2,
      }),
    )

    const res = await meChannelsGET(new Request(listUrl))
    const body = await res.json()
    expect((body.items as Array<{ id: string }>).map((i) => i.id)).toEqual(['mail'])
    expect(body.total).toBe(1)
    expect(coreMeChannelsGET).toHaveBeenCalledTimes(1)
  })
})
