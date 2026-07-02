import { asFunction, asValue } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import {
  hasChannelAdapter,
  registerChannelAdapter,
} from '@open-mercato/core/modules/communication_channels/lib/adapter-registry-singleton'
import { createCredentialsService } from '@open-mercato/core/modules/integrations/lib/credentials-service'
import { Organization } from '@open-mercato/core/modules/directory/data/entities'
import { getO365CalendarAdapter } from './lib/adapter'
import { getO365EmailAdapter } from './lib/graph-mail-adapter'
import { channelOffice365HealthCheck } from './lib/health'
import { O365_PROVIDER_KEY, O365_MAIL_PROVIDER_KEY, O365_INTEGRATION_ID } from './lib/credentials'

type CredentialsScope = { tenantId: string; organizationId: string; userId?: string | null }
type CredentialsService = ReturnType<typeof createCredentialsService>

/**
 * The O365 Azure app registration (clientId/clientSecret/tenantId) is a single,
 * tenant-wide config set once by an admin — see the "tenant scope (userId=null)"
 * comment in lib/credentials.ts. The generic core integrations credentials service
 * scopes EVERY integration's admin credentials by (tenantId, organizationId) using
 * whichever organization is active on the current request, with no way to declare
 * "this integration's admin config is tenant-wide". That silently created a separate,
 * independently-drifting config row per organization: an admin working in org A saw a
 * different (stale) Azure app config than one in org B, and a user whose personal O365
 * mailbox channel lived in a different org than wherever the config was last saved got
 * a real AADSTS50011 (redirect URI mismatch) trying to connect — see
 * Migration20260702_o365_credentials_org_consolidation for the one-time data fix.
 *
 * This wraps the core service so ONLY channel_office365's admin-level (userId absent)
 * lookups are pinned to a single canonical organization per tenant (its earliest-created
 * one — stable and deterministic, never changes as new orgs are added later). Per-user
 * OAuth tokens (userId set) and every other integration's credentials pass through to
 * the original service untouched.
 */
function resolveCanonicalOrganizationId(em: EntityManager, tenantId: string): Promise<string | null> {
  return em
    .find(Organization, { tenant: tenantId, deletedAt: null } as never, {
      orderBy: { createdAt: 'ASC', id: 'ASC' } as never,
      limit: 1,
    })
    .then((rows) => (rows[0] as { id: string } | undefined)?.id ?? null)
}

function wrapCredentialsServiceForO365TenantScope(base: CredentialsService, em: EntityManager): CredentialsService {
  async function canonicalize(integrationId: string, scope: CredentialsScope): Promise<CredentialsScope> {
    if (integrationId !== O365_INTEGRATION_ID || scope.userId) return scope
    const canonicalOrgId = await resolveCanonicalOrganizationId(em, scope.tenantId)
    if (!canonicalOrgId || canonicalOrgId === scope.organizationId) return scope
    return { ...scope, organizationId: canonicalOrgId }
  }
  return {
    ...base,
    async getRaw(integrationId, scope) {
      return base.getRaw(integrationId, await canonicalize(integrationId, scope))
    },
    async resolve(integrationId, scope) {
      return base.resolve(integrationId, await canonicalize(integrationId, scope))
    },
    async save(integrationId, credentials, scope) {
      return base.save(integrationId, credentials, await canonicalize(integrationId, scope))
    },
    async saveField(integrationId, fieldKey, value, scope) {
      return base.saveField(integrationId, fieldKey, value, await canonicalize(integrationId, scope))
    },
  }
}

export function register(container: AppContainer): void {
  if (!hasChannelAdapter(O365_PROVIDER_KEY)) {
    registerChannelAdapter(getO365CalendarAdapter())
  }
  if (!hasChannelAdapter(O365_MAIL_PROVIDER_KEY)) {
    registerChannelAdapter(getO365EmailAdapter())
  }
  container.register({
    channelOffice365Adapter: asValue(getO365CalendarAdapter()),
    channelOffice365EmailAdapter: asValue(getO365EmailAdapter()),
    channelOffice365HealthCheck: asValue(channelOffice365HealthCheck),
    // Overrides core's registration of the same key (module registration order in
    // src/modules.ts puts channel_office365 after integrations/data_sync/
    // payment_gateways/shipping_carriers, so this wins via Awilix replace semantics —
    // see @open-mercato/shared/lib/di/container.js for the documented convention).
    integrationCredentialsService: asFunction(({ em }: { em: EntityManager }) =>
      wrapCredentialsServiceForO365TenantScope(createCredentialsService(em), em),
    )
      .scoped()
      .proxy(),
  })
}
