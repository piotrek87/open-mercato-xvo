import { NextResponse, type NextRequest } from 'next/server'

// Force Polish as the app-wide default locale for any visitor who has not
// explicitly picked a language yet.
//
// The framework's detectLocale() (@open-mercato/shared/lib/i18n/server)
// resolves the active locale as: cookie `locale` -> Accept-Language header ->
// hardcoded `en`. Without this middleware, a visitor with no `locale` cookie
// and a non-Polish browser renders English even though the Polish dictionaries
// (app + core modules) are complete — which is the main driver of the
// mixed-language UI on demos.
//
// We only set a default when the visitor has made no explicit choice: the
// LanguageSwitcher (POST /api/auth/locale) writes the same cookie and always
// wins, so switching to another language keeps working.
const DEFAULT_LOCALE = 'pl'
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365

export function middleware(request: NextRequest) {
  // Respect an explicit choice, and stay out of the way during integration
  // tests (mirrors the OM_INTEGRATION_TEST handling in the root layout).
  if (request.cookies.has('locale') || process.env.OM_INTEGRATION_TEST === 'true') {
    return NextResponse.next()
  }

  // Inject the cookie into the *current* request so this very render is already
  // Polish — RSC/route handlers read cookies() from the forwarded request —
  // and persist it in the response so subsequent requests skip this branch.
  request.cookies.set('locale', DEFAULT_LOCALE)
  const response = NextResponse.next({ request })
  response.cookies.set('locale', DEFAULT_LOCALE, {
    path: '/',
    maxAge: ONE_YEAR_SECONDS,
    sameSite: 'lax',
  })
  return response
}

export const config = {
  // Skip Next internals and static assets; everything else gets a default locale.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|open-mercato.svg|theme-init.js).*)'],
}
