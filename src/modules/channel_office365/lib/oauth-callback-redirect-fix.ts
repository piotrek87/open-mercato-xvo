import { toAbsoluteUrl } from '@open-mercato/shared/lib/url'

/**
 * Wraps GET /api/communication_channels/oauth/[provider]/callback.
 *
 * WHY: the core callback finishes with `redirectWithFlash`, which builds the final
 * browser redirect from the RAW request origin (`new URL(req.url).origin`). Behind a
 * reverse proxy that origin is the container's internal address (observed live on
 * beta: `http://localhost:3000`), so after a fully successful OAuth flow the browser
 * was bounced off the site onto the user's own machine. The core `initiate` route
 * already solves this exact problem for the redirect_uri via `toAbsoluteUrl(req, ...)`
 * ("derive the origin from the configured app URL / forwarded headers rather than the
 * raw request origin") — the callback simply never got the same treatment.
 *
 * FIX: call the core handler unchanged, then, if it responded with a redirect whose
 * origin differs from the canonical one (`toAbsoluteUrl` — APP_URL/forwarded headers),
 * re-point ONLY the origin of the Location header, preserving path, query (flash/
 * provider/channelId params) and every other header — including the flash cookie the
 * core handler sets. Non-redirect responses and already-correct origins pass through
 * untouched, so local dev (where raw origin == APP_URL) is a no-op.
 */
export async function GET(req: Request, ctx?: unknown): Promise<Response> {
  const original = await import(
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — deep import into core package; valid at runtime
    '@open-mercato/core/modules/communication_channels/api/get/oauth/[provider]/callback/route'
  )
  const handler: (req: Request, ctx: { params: Promise<{ provider: string }> }) => Promise<Response> =
    original.GET ?? original.default

  const provider = extractProvider(req.url)
  const res = await handler(req, (ctx as { params: Promise<{ provider: string }> } | undefined) ?? {
    params: Promise.resolve({ provider }),
  })

  if (res.status < 300 || res.status >= 400) return res
  const location = res.headers.get('location')
  if (!location) return res

  try {
    const canonicalOrigin = new URL(toAbsoluteUrl(req, '/')).origin
    const target = new URL(location, canonicalOrigin)
    if (target.origin === canonicalOrigin) return res

    const fixed = new URL(target.pathname + target.search + target.hash, canonicalOrigin)
    const headers = new Headers(res.headers)
    headers.set('location', fixed.toString())
    return new Response(null, { status: res.status, headers })
  } catch {
    // Fail-safe: never break a completed OAuth flow over redirect cosmetics.
    return res
  }
}

function extractProvider(rawUrl: string): string {
  const match = new URL(rawUrl).pathname.match(/\/oauth\/([^/?#]+)\/callback/)
  return match ? decodeURIComponent(match[1]) : ''
}
