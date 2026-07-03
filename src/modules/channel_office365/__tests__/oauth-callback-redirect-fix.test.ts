/**
 * Unit tests for the OAuth callback redirect-origin fix.
 *
 * The core callback builds its final browser redirect from the RAW request origin,
 * which behind a reverse proxy is the container-internal address (observed live on
 * beta: localhost:3000 after a fully successful connect). The wrapper re-points only
 * the Location origin to the canonical one (toAbsoluteUrl/APP_URL), preserving the
 * flash params and every other header (including the flash cookie).
 */

const toAbsoluteUrl = jest.fn()
jest.mock('@open-mercato/shared/lib/url', () => ({
  toAbsoluteUrl: (req: Request, path: string) => toAbsoluteUrl(req, path),
}))

const coreCallbackGET = jest.fn()
jest.mock(
  '@open-mercato/core/modules/communication_channels/api/get/oauth/[provider]/callback/route',
  () => ({ GET: (req: Request, ctx: unknown) => coreCallbackGET(req, ctx) }),
)

import { GET as callbackGET } from '../lib/oauth-callback-redirect-fix'

const CALLBACK_URL = 'http://localhost:3000/api/communication_channels/oauth/office365/callback?code=abc&state=xyz'

beforeEach(() => {
  jest.clearAllMocks()
  toAbsoluteUrl.mockReturnValue('https://mercato.dev.xvo/')
})

describe('oauth-callback-redirect-fix', () => {
  it('re-points a wrong-origin redirect to the canonical origin, preserving path/query and cookies', async () => {
    coreCallbackGET.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: {
          location:
            'http://localhost:3000/backend/profile/communication-channels?flash=connected&provider=office365&channelId=chan-1',
          'set-cookie': 'om_flash=connected; Path=/; HttpOnly',
        },
      }),
    )

    const res = await callbackGET(new Request(CALLBACK_URL))
    expect(res.status).toBe(302)
    expect(res.headers.get('location')).toBe(
      'https://mercato.dev.xvo/backend/profile/communication-channels?flash=connected&provider=office365&channelId=chan-1',
    )
    // Every other header — notably the flash cookie — must survive the rewrite.
    expect(res.headers.get('set-cookie')).toBe('om_flash=connected; Path=/; HttpOnly')
  })

  it('leaves a redirect already on the canonical origin untouched (local dev no-op)', async () => {
    toAbsoluteUrl.mockReturnValue('http://localhost:3000/')
    const original = new Response(null, {
      status: 302,
      headers: { location: 'http://localhost:3000/backend/profile/communication-channels?flash=connected' },
    })
    coreCallbackGET.mockResolvedValue(original)

    const res = await callbackGET(new Request(CALLBACK_URL))
    expect(res).toBe(original)
  })

  it('resolves a relative Location against the canonical origin', async () => {
    coreCallbackGET.mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: '/backend/profile/communication-channels?flash=connected' },
      }),
    )

    const res = await callbackGET(new Request(CALLBACK_URL))
    // Relative Location resolved against canonical origin == canonical already → passthrough.
    expect(res.headers.get('location')).toBe('/backend/profile/communication-channels?flash=connected')
  })

  it('passes non-redirect responses through untouched', async () => {
    const original = Response.json({ error: 'Nieautoryzowany' }, { status: 401 })
    coreCallbackGET.mockResolvedValue(original)
    const res = await callbackGET(new Request(CALLBACK_URL))
    expect(res).toBe(original)
  })

  it('fails safe: a broken canonical-origin resolution never breaks the completed flow', async () => {
    toAbsoluteUrl.mockImplementation(() => {
      throw new Error('boom')
    })
    const original = new Response(null, {
      status: 302,
      headers: { location: 'http://localhost:3000/backend/x?flash=connected' },
    })
    coreCallbackGET.mockResolvedValue(original)
    const res = await callbackGET(new Request(CALLBACK_URL))
    expect(res).toBe(original)
  })

  it('extracts the provider from the URL when the framework passes no ctx', async () => {
    coreCallbackGET.mockResolvedValue(Response.json({ ok: true }))
    await callbackGET(new Request(CALLBACK_URL))
    const ctx = coreCallbackGET.mock.calls[0][1] as { params: Promise<{ provider: string }> }
    expect(await ctx.params).toEqual({ provider: 'office365' })
  })
})
