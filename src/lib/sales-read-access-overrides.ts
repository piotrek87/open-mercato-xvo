/**
 * Read-access relaxation for core `sales` configuration/dictionary GET endpoints.
 *
 * WHY: core gates several READ endpoints behind write-level features —
 * `sales.settings.manage` (status dictionaries, payment/shipping methods, tax
 * rates, delivery windows, order-editing settings) and `sales.channels.manage`
 * (channels, price kinds). But the sales UI needs those reads just to RENDER:
 * the orders list fetches channels + statuses for its columns/filters, the
 * document detail fetches order-editing settings and methods. An employee with
 * `sales.orders.view` opening /backend/sales/orders therefore got noisy
 * "Access denied: sales.settings.manage / sales.channels.manage" toasts on
 * every visit (observed live, 2026-07-05).
 *
 * Core itself already uses the intended convention on its newer routes —
 * `tags` and `adjustment-kinds` gate GET with `sales.orders.view` and writes
 * with manage — so these overrides simply extend that read/write split to the
 * remaining config reads. ONLY the GET method metadata is overridden (handler
 * delegates to the untouched core implementation); POST/PUT/DELETE keep their
 * original manage-level guards from the core route files.
 */
type RouteGetHandler = (req: Request, ctx?: unknown) => Promise<Response> | Response

type ApiRouteOverride = {
  handler: (req: Request, ctx?: unknown) => Promise<Response>
  metadata: { requireAuth: boolean; requireFeatures: string[] }
}

function relaxedGet(load: () => Promise<unknown>): ApiRouteOverride {
  return {
    handler: async (req: Request, ctx?: unknown) => {
      const mod = (await load()) as { GET: RouteGetHandler }
      return mod.GET(req, ctx)
    },
    metadata: { requireAuth: true, requireFeatures: ['sales.orders.view'] },
  }
}

export const salesReadAccessApiOverrides: Record<string, ApiRouteOverride> = {
  'GET /api/sales/channels': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/channels/route'),
  ),
  'GET /api/sales/price-kinds': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/price-kinds/route'),
  ),
  'GET /api/sales/order-statuses': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/order-statuses/route'),
  ),
  'GET /api/sales/order-line-statuses': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/order-line-statuses/route'),
  ),
  'GET /api/sales/payment-statuses': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/payment-statuses/route'),
  ),
  'GET /api/sales/shipment-statuses': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/shipment-statuses/route'),
  ),
  'GET /api/sales/payment-methods': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/payment-methods/route'),
  ),
  'GET /api/sales/shipping-methods': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/shipping-methods/route'),
  ),
  'GET /api/sales/tax-rates': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/tax-rates/route'),
  ),
  'GET /api/sales/delivery-windows': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/delivery-windows/route'),
  ),
  'GET /api/sales/settings/order-editing': relaxedGet(
    () => import('@open-mercato/core/modules/sales/api/settings/order-editing/route'),
  ),
}
