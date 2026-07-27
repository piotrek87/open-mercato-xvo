import type { NextRequest } from 'next/server'
import { NextResponse } from 'next/server'

// App-wide DEFAULT locale for visitors who have not explicitly picked a
// language. The framework's detectLocale() resolves cookie `locale` ->
// Accept-Language -> hardcoded `en`, with no tenant/user default; without this,
// a cookie-less / non-Polish browser renders English even though the Polish
// dictionaries are complete.
//
// This is deliberately a *soft* default rather than `OM_FORCE_LOCALE=pl`: the
// env pin short-circuits detectLocale() before the cookie is read, which turns
// the language switcher into a dead control (it writes the cookie, the server
// ignores it). Here the switcher (/api/auth/locale) writes the same cookie and
// always wins, so users can change language whenever they want and only the
// first, choice-less render is defaulted.
//
// Skipped under integration tests (mirrors OM_INTEGRATION_TEST handling in the
// layout).
const DEFAULT_LOCALE = 'pl'
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

// Do NOT import bootstrap here — proxy runs in the Edge runtime and
// cannot use Node.js-only modules like MikroORM. Bootstrap runs in layouts.
export function proxy(req: NextRequest) {
  const applyDefaultLocale =
    !req.cookies.has('locale') && process.env.OM_INTEGRATION_TEST !== 'true'

  // Inject the default into the *current* request so this very render is already
  // Polish — RSC/route handlers read cookies() from the forwarded request.
  if (applyDefaultLocale) req.cookies.set('locale', DEFAULT_LOCALE)

  const requestHeaders = new Headers(req.headers)
  requestHeaders.set('x-next-url', req.nextUrl.pathname)
  // Keep the forwarded `cookie` header in sync with the injected default.
  if (applyDefaultLocale) requestHeaders.set('cookie', req.cookies.toString())

  const response = NextResponse.next({ request: { headers: requestHeaders } })

  // Persist the default so subsequent requests skip this branch.
  if (applyDefaultLocale) {
    response.cookies.set('locale', DEFAULT_LOCALE, {
      path: '/',
      maxAge: ONE_YEAR_SECONDS,
      sameSite: 'lax',
    })
  }

  return response
}

// Match app routes while skipping Next internals, API routes, and static assets.
// The x-next-url header lets server layouts above dynamic segments resolve the
// request pathname without receiving params, preventing full client-tree
// remounts on navigation (see issue #1083).
export const config = {
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|webp|ico|css|js|map|txt|xml|json|woff|woff2|ttf|eot)$).*)'],
}
