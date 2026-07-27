/*
 * Make locale-less JS date/number formatting follow the app's active locale.
 *
 * Many core components format dates with `toLocaleDateString(undefined, …)` /
 * `new Intl.DateTimeFormat(undefined, …)` — no locale argument — which falls back
 * to the *browser's* locale. On an English browser that renders "June 2026" and
 * English weekday names even though the app is running in Polish. Those ~30
 * components live in @open-mercato/core, so we cannot reach them from our
 * dictionary layer, and ejecting the module just for this is a bad trade.
 *
 * Instead: when NO explicit locale is passed, default it to the locale the server
 * already decided for this render. We read it from <html lang="…">, which the root
 * layout sets from detectLocale() — so this follows the user's language choice
 * (the switcher writes the `locale` cookie, the server re-renders with a new lang)
 * instead of hardcoding Polish. Calls that DO pass a locale (e.g. useLocale() ->
 * 'pl') are untouched.
 *
 * Runs pre-hydration (strategy="beforeInteractive") so the very first client
 * render already formats correctly and no hydration mismatch appears.
 */
(function () {
  try {
    if (typeof window === 'undefined') return

    // <html lang> carries the server's detectLocale() result. Map the short code
    // to a full BCP 47 tag so month/weekday names and number separators are right.
    var REGIONS = { pl: 'pl-PL', en: 'en-US', es: 'es-ES', de: 'de-DE' }
    var lang = (document.documentElement.getAttribute('lang') || '').toLowerCase()
    var L = REGIONS[lang] || (lang ? lang : 'pl-PL')

    var dp = Date.prototype
    ;['toLocaleDateString', 'toLocaleTimeString', 'toLocaleString'].forEach(function (fn) {
      var orig = dp[fn]
      if (!orig || orig.__omLocalePatched) return
      var patched = function (locale, opts) {
        return orig.call(this, locale == null ? L : locale, opts)
      }
      patched.__omLocalePatched = true
      dp[fn] = patched
    })

    if (typeof Intl !== 'undefined' && Intl.DateTimeFormat && !Intl.DateTimeFormat.__omLocalePatched) {
      var OrigDTF = Intl.DateTimeFormat
      var Patched = function (locale, opts) {
        // Support both `new Intl.DateTimeFormat(...)` and the call form.
        return new OrigDTF(locale == null ? L : locale, opts)
      }
      Patched.prototype = OrigDTF.prototype
      Patched.supportedLocalesOf = OrigDTF.supportedLocalesOf
      Patched.__omLocalePatched = true
      Intl.DateTimeFormat = Patched
    }
  } catch (e) {
    /* no-op: dates fall back to the browser locale if patching fails */
  }
})();
