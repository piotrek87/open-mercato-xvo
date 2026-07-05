// Central place to enable modules and their source.
// - id: module id (plural snake_case; special cases: 'auth')
// - from: '@open-mercato/core' | '@app' | custom alias/path in future
// - overrides: optional unified per-app override surface — replace or
//   disable any contract a module presents: AI, routes, events, workers,
//   widgets, notifications, interceptors, setup, ACL, DI, encryption, etc.
//   See `.ai/specs/2026-05-04-modules-ts-unified-overrides.md` and
//   `apps/docs/docs/framework/modules/overrides.mdx`.
import { parseBooleanWithDefault } from '@open-mercato/shared/lib/boolean'
import type { ModuleOverrides } from '@open-mercato/shared/modules/overrides'
import { officialModuleEntries } from './official-modules.generated'
import { salesReadAccessApiOverrides } from './lib/sales-read-access-overrides'

export type ModuleEntry = {
  id: string
  from?: '@open-mercato/core' | '@app' | string
  overrides?: ModuleOverrides
}

/**
 * Copyable examples for every wired `entry.overrides` domain.
 *
 * This object is intentionally not assigned to any enabled module. Use it as
 * a reference when a downstream app needs to disable or replace contracts
 * from a package-backed module without editing that module's source.
 */
export const moduleOverrideExamples: ModuleOverrides = {
  ai: {
    agents: { 'catalog.catalog_assistant': null },
    tools: { inbox_ops_accept_action: null },
  },
  routes: {
    api: { 'DELETE /api/example/items': null },
    pages: { '/backend/example/reports': null },
  },
  events: {
    subscribers: { 'example.todo.audit': null },
  },
  workers: { 'example:sync': null },
  widgets: {
    injection: { 'example.sidebar': null },
    components: { 'page:/backend/example': null },
    dashboard: { 'example.kpi': null },
  },
  notifications: {
    types: { 'example.notice': null },
    handlers: { 'example.notice.toast': null },
  },
  interceptors: { 'example.items.interceptor': null },
  commandInterceptors: { 'example.command.interceptor': null },
  enrichers: { 'example.items.enricher': null },
  guards: { 'example.backend.guard': null },
  cli: { 'example seed': null },
  setup: {
    seedExamples: false,
  },
  acl: {
    features: { 'example.manage': null },
  },
  di: { exampleService: null },
  encryption: {
    maps: { 'example:item': null },
  },
}

export const enabledModules: ModuleEntry[] = [
  { id: 'dashboards', from: '@open-mercato/core' },
  { id: 'auth', from: '@open-mercato/core' },
  { id: 'directory', from: '@open-mercato/core' },
  { id: 'customers', from: '@open-mercato/core' },
  { id: 'perspectives', from: '@open-mercato/core' },
  { id: 'entities', from: '@open-mercato/core' },
  { id: 'configs', from: '@open-mercato/core' },
  { id: 'query_index', from: '@open-mercato/core' },
  { id: 'audit_logs', from: '@open-mercato/core' },
  { id: 'attachments', from: '@open-mercato/core' },
  { id: 'catalog', from: '@open-mercato/core' },
  {
    id: 'sales',
    from: '@open-mercato/core',
    // Read/write split for config-dictionary GETs (statuses, methods, tax rates,
    // channels…): core gates these reads behind *.manage, but the sales UI needs
    // them just to render lists/details — employees with sales.orders.view got
    // "Access denied" toasts. See src/lib/sales-read-access-overrides.ts.
    overrides: { routes: { api: salesReadAccessApiOverrides } },
  },
  { id: 'api_keys', from: '@open-mercato/core' },
  { id: 'dictionaries', from: '@open-mercato/core' },
  { id: 'content', from: '@open-mercato/content' },
  { id: 'onboarding', from: '@open-mercato/onboarding' },
  { id: 'api_docs', from: '@open-mercato/core' },
  { id: 'business_rules', from: '@open-mercato/core' },
  { id: 'feature_toggles', from: '@open-mercato/core' },
  { id: 'workflows', from: '@open-mercato/core' },
  { id: 'search', from: '@open-mercato/search' },
  { id: 'currencies', from: '@open-mercato/core' },
  { id: 'planner', from: '@open-mercato/core' },
  { id: 'resources', from: '@open-mercato/core' },
  { id: 'staff', from: '@open-mercato/core' },
  { id: 'events', from: '@open-mercato/events' },
  { id: 'notifications', from: '@open-mercato/core' },
  { id: 'progress', from: '@open-mercato/core' },
  { id: 'integrations', from: '@open-mercato/core' },
  { id: 'data_sync', from: '@open-mercato/core' },
  { id: 'sync_excel', from: '@open-mercato/core' },
  { id: 'messages', from: '@open-mercato/core' },
  // Communication channels hub (SPEC-045d) — bridges external chat/email channels
  // (Slack, WhatsApp, Email) to the unified Messages inbox. Provider packages
  // (channel-slack, channel-whatsapp, future email providers) register adapters here.
  { id: 'communication_channels', from: '@open-mercato/core' },
  { id: 'ai_assistant', from: '@open-mercato/ai-assistant' },
  { id: 'translations', from: '@open-mercato/core' },
  { id: 'scheduler', from: '@open-mercato/scheduler' },
  { id: 'inbox_ops', from: '@open-mercato/core' },
  { id: 'payment_gateways', from: '@open-mercato/core' },
  { id: 'checkout', from: '@open-mercato/checkout' },
  { id: 'gateway_stripe', from: '@open-mercato/gateway-stripe' },
  // Per-user email channels for the Communications Hub (SPEC-045d / email
  // integration spec). Each provider package registers its `ChannelAdapter`
  // at import time via `setup.ts`; the hub picks them up by `providerKey`.
  { id: 'channel_imap', from: '@open-mercato/channel-imap' },
  { id: 'channel_gmail', from: '@open-mercato/channel-gmail' },
  { id: 'sync_akeneo', from: '@open-mercato/sync-akeneo' },
  { id: 'shipping_carriers', from: '@open-mercato/core' },
  { id: 'webhooks', from: '@open-mercato/webhooks' },
  { id: 'customer_accounts', from: '@open-mercato/core' },
  { id: 'portal', from: '@open-mercato/core' },
  { id: 'mail_attachments', from: '@app' },
  { id: 'activities', from: '@app' },
  {
    id: 'channel_office365',
    from: '@app',
    overrides: {
      routes: {
        api: {
          'GET /api/customers/interactions': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/interactions-get-override')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.interactions.view'] },
          },
          'GET /api/customers/interactions/counts': {
            handler: async (req: Request) => {
              const { getInteractionCounts } = await import('./modules/channel_office365/lib/interactions-get-override')
              return getInteractionCounts(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.interactions.view'] },
          },
          // Person-detail "Aktywności" tab badge (counts.activities) dedup: the core detail endpoint
          // counts extMsg-CI (the O365 "E-maile"-tab rows) alongside source-CI, so the mailbox owner
          // sees a doubled badge (e.g. 14) vs the 7 the timeline shows. This wrapper recomputes the
          // badge from getInteractionCounts (same deduped logic as the list) so badge == list.
          'GET /api/customers/people/[id]': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/person-detail-counts-override')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.people.view'] },
          },
          // Hide the O365 calendar channel from the generic "my channels" list (and thus from the
          // CRM compose "Send as" picker, which can't send email through a calendar channel and
          // showed two confusing near-identical entries). The mail channel stays so compose can
          // pick it. Our M365 settings page + connect widget pass ?includeCalendar=1 for the
          // unfiltered list.
          'GET /api/communication_channels/me/channels': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/channel-list-filter')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
          // Guard deleting the office365_mail sibling channel from the generic channels list:
          // it must be removed via "Disconnect" on the Microsoft 365 settings page (cascade
          // cleanup), not deleted directly (which would break email sync). The channel is
          // intentionally NOT hidden from /me/channels anymore — the CRM compose/reply dialog
          // needs it there to pick it as the outbound send channel.
          'DELETE /api/communication_channels/channels/[id]': {
            handler: async (req: Request) => {
              const { DELETE } = await import('./modules/channel_office365/lib/channel-delete-guard')
              return DELETE(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
          // When user already has an active office365 channel, redirect to M365
          // settings page instead of starting a new OAuth flow (prevents
          // mailbox_already_connected errors from the generic channels page).
          // Key must use [provider] to match the framework's dynamic route pattern.
          'POST /api/communication_channels/oauth/[provider]/initiate': {
            handler: async (req: Request) => {
              const { POST } = await import('./modules/channel_office365/lib/oauth-initiate-guard')
              return POST(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
          // The core OAuth callback builds its final browser redirect from the RAW
          // request origin — behind a reverse proxy that's the container-internal
          // address (seen live on beta: localhost:3000), bouncing the user off the
          // site after a SUCCESSFUL connect. This wrapper re-points only the Location
          // origin to the canonical one (toAbsoluteUrl/APP_URL), preserving the flash
          // params and cookies. See oauth-callback-redirect-fix.ts.
          'GET /api/communication_channels/oauth/[provider]/callback': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/oauth-callback-redirect-fix')
              return GET(req)
            },
            // Mirror core: no feature gate — the OAuth state cookie carries identity;
            // the core handler itself verifies the session to bind the callback.
            metadata: { GET: { requireAuth: true } },
          },
          // Core integrations routes 401 in "All organizations" mode (no active orgId —
          // available to EVERY principal with unrestricted org visibility, not only
          // superadmins), which apiFetch turns into an endless "Session expired" redirect
          // loop on /backend/integrations. These wrappers pin such sessions to the tenant's
          // canonical organization (same rule as the O365 tenant-wide credentials wrapper
          // in di.ts) and delegate to the unchanged core handlers.
          // See integrations-all-orgs-fallback.ts + all-orgs-session.ts.
          'GET /api/integrations': {
            handler: async (req: Request) => {
              const { listGET } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return listGET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.view'] },
          },
          'GET /api/integrations/[id]': {
            handler: async (req: Request) => {
              const { detailGET } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return detailGET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.view'] },
          },
          'GET /api/integrations/[id]/credentials': {
            handler: async (req: Request) => {
              const { credentialsGET } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return credentialsGET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.credentials.manage'] },
          },
          'PUT /api/integrations/[id]/credentials': {
            handler: async (req: Request) => {
              const { credentialsPUT } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return credentialsPUT(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.credentials.manage'] },
          },
          'GET /api/integrations/logs': {
            handler: async (req: Request) => {
              const { logsGET } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return logsGET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.manage'] },
          },
          'PUT /api/integrations/[id]/state': {
            handler: async (req: Request) => {
              const { statePUT } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return statePUT(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.manage'] },
          },
          'PUT /api/integrations/[id]/version': {
            handler: async (req: Request) => {
              const { versionPUT } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return versionPUT(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.manage'] },
          },
          'POST /api/integrations/[id]/health': {
            handler: async (req: Request) => {
              const { healthPOST } = await import('./modules/channel_office365/lib/integrations-all-orgs-fallback')
              return healthPOST(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['integrations.manage'] },
          },
        },
      },
    },
  },
  { id: 'companies_pl', from: '@app' },
  {
    id: 'example',
    from: '@app',
    overrides: {
      routes: {
        api: {
          'GET /api/example/override-probe': {
            handler: async () => Response.json({
              ok: true,
              source: 'modules.ts override',
              route: 'example.override-probe',
            }),
            metadata: { requireAuth: false },
          },
        },
      },
    },
  },
  { id: 'mail_attachments', from: '@app' },
  { id: 'activities', from: '@app' },
  {
    id: 'channel_office365',
    from: '@app',
    overrides: {
      routes: {
        api: {
          'GET /api/customers/interactions': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/interactions-get-override')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.interactions.view'] },
          },
          'GET /api/customers/interactions/counts': {
            handler: async (req: Request) => {
              const { getInteractionCounts } = await import('./modules/channel_office365/lib/interactions-get-override')
              return getInteractionCounts(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.interactions.view'] },
          },
          // Person-detail "Aktywności" tab badge (counts.activities) dedup: the core detail endpoint
          // counts extMsg-CI (the O365 "E-maile"-tab rows) alongside source-CI, so the mailbox owner
          // sees a doubled badge (e.g. 14) vs the 7 the timeline shows. This wrapper recomputes the
          // badge from getInteractionCounts (same deduped logic as the list) so badge == list.
          'GET /api/customers/people/[id]': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/person-detail-counts-override')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['customers.people.view'] },
          },
          // Hide the O365 calendar channel from the generic "my channels" list (and thus from the
          // CRM compose "Send as" picker, which can't send email through a calendar channel and
          // showed two confusing near-identical entries). The mail channel stays so compose can
          // pick it. Our M365 settings page + connect widget pass ?includeCalendar=1 for the
          // unfiltered list.
          'GET /api/communication_channels/me/channels': {
            handler: async (req: Request) => {
              const { GET } = await import('./modules/channel_office365/lib/channel-list-filter')
              return GET(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
          // Guard deleting the office365_mail sibling channel from the generic channels list:
          // it must be removed via "Disconnect" on the Microsoft 365 settings page (cascade
          // cleanup), not deleted directly (which would break email sync). The channel is
          // intentionally NOT hidden from /me/channels anymore — the CRM compose/reply dialog
          // needs it there to pick it as the outbound send channel.
          'DELETE /api/communication_channels/channels/[id]': {
            handler: async (req: Request) => {
              const { DELETE } = await import('./modules/channel_office365/lib/channel-delete-guard')
              return DELETE(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
          // When user already has an active office365 channel, redirect to M365
          // settings page instead of starting a new OAuth flow (prevents
          // mailbox_already_connected errors from the generic channels page).
          // Key must use [provider] to match the framework's dynamic route pattern.
          'POST /api/communication_channels/oauth/[provider]/initiate': {
            handler: async (req: Request) => {
              const { POST } = await import('./modules/channel_office365/lib/oauth-initiate-guard')
              return POST(req)
            },
            metadata: { requireAuth: true, requireFeatures: ['communication_channels.connect_user_channel'] },
          },
        },
      },
    },
  },
  { id: 'ratelimit_probe', from: '@app' },
]

// Official modules activated via official-modules.json / official-modules.local.json
// (managed by `yarn official-modules`; backed by the external/official-modules submodule).
for (const entry of officialModuleEntries) {
  if (!enabledModules.some((existing) => existing.id === entry.id)) enabledModules.push(entry)
}

if (enabledModules.some((entry) => entry.id === 'example')) {
  enabledModules.push({ id: 'example_customers_sync', from: '@app' })
}

if (parseBooleanWithDefault(process.env.OM_ENABLE_STORAGE_S3, false)) {
  enabledModules.push({ id: 'storage_s3', from: '@open-mercato/storage-s3' })
}

// When CUSTOMER_INTERACTION_DEPRECATED=true:
// - Hides the built-in CustomerInteraction list page (/backend/customer-interactions)
//   from the navigation (the redirect page in activities module handles the URL).
// - CI tab on customer detail pages can be separately hidden via customers module overrides
//   once the data migration is confirmed complete.
if (parseBooleanWithDefault(process.env.CUSTOMER_INTERACTION_DEPRECATED, false)) {
  const customersEntry = enabledModules.find((m) => m.id === 'customers')
  if (customersEntry) {
    customersEntry.overrides = {
      ...customersEntry.overrides,
      routes: {
        ...customersEntry.overrides?.routes,
        pages: {
          ...customersEntry.overrides?.routes?.pages,
          '/backend/customer-interactions': null,
        },
      },
    }
  }
}

const enterpriseModulesEnabled = parseBooleanWithDefault(process.env.OM_ENABLE_ENTERPRISE_MODULES, false)
const enterpriseSsoEnabled = parseBooleanWithDefault(process.env.OM_ENABLE_ENTERPRISE_MODULES_SSO, false)
const enterpriseSecurityEnabled = parseBooleanWithDefault(process.env.OM_ENABLE_ENTERPRISE_MODULES_SECURITY, false)

if (enterpriseModulesEnabled) {
  enabledModules.push(
    { id: 'record_locks', from: '@open-mercato/enterprise' },
    { id: 'system_status_overlays', from: '@open-mercato/enterprise' },
  )
}

if (enterpriseModulesEnabled && enterpriseSsoEnabled) {
  enabledModules.push({ id: 'sso', from: '@open-mercato/enterprise' })
}

if (enterpriseModulesEnabled && enterpriseSecurityEnabled) {
  enabledModules.push({ id: 'security', from: '@open-mercato/enterprise' })
}
