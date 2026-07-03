import type { EntityManager } from '@mikro-orm/postgresql'
import { attachTrustedAuthContext } from '@open-mercato/shared/lib/auth/server'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { CommunicationChannel } from '@open-mercato/core/modules/communication_channels/data/entities'
import { O365_PROVIDER_KEY } from './credentials'
import { resolveUnrestrictedAllOrgsAuth } from './all-orgs-session'

/**
 * Wraps GET /api/communication_channels/me/channels.
 *
 * (1) Calendar-channel filter — the O365 connection creates TWO channels: the calendar channel
 * (providerKey 'office365') and the mail channel (providerKey 'office365_mail'). The CRM
 * "compose / reply" dialog builds its "Send as" picker from this endpoint and lists EVERY
 * connected channel — so the calendar channel showed up as a send option even though it cannot
 * send email (no sendMessage), confusing the user with two near-identical entries.
 * Default behavior: hide the O365 calendar channel from this list — it is not an email sender and
 * is managed from the Microsoft 365 settings page. The mail channel stays (compose needs it).
 * Our own surfaces that genuinely need the calendar channel (the M365 settings page, the connect
 * widget) pass `?includeCalendar=1` to get the unfiltered list.
 *
 * (2) All-orgs aggregation — the core handler filters channels by
 * `organizationId = auth.orgId ?? null`, so in "All organizations" mode (orgId null) it looks
 * for rows with organization_id IS NULL and finds NOTHING: the M365 settings page showed
 * "not connected" even though the user's mailbox WAS connected (under a concrete org). For a
 * legitimate all-orgs session (see all-orgs-session.ts) we discover the organizations that
 * actually hold the user's channels and merge the core handler's results across them — the
 * user sees their real connections regardless of the selected mode. Restricted principals and
 * concrete-org sessions delegate to core unchanged.
 */
export async function GET(req: Request): Promise<Response> {
  const res = await listChannels(req)

  if (new URL(req.url).searchParams.get('includeCalendar') === '1') return res

  let data: { items?: Array<{ providerKey?: string }>; total?: number }
  try {
    data = await res.clone().json()
  } catch {
    return res
  }
  const items = (data.items ?? []).filter((c) => c.providerKey !== O365_PROVIDER_KEY)
  return new Response(JSON.stringify({ ...data, items, total: items.length }), {
    status: res.status,
    headers: { 'content-type': 'application/json' },
  })
}

async function listChannels(req: Request): Promise<Response> {
  try {
    const auth = await resolveUnrestrictedAllOrgsAuth(req)
    if (auth) {
      const container = await createRequestContainer()
      const em = (container.resolve('em') as EntityManager).fork()
      const rows = await em.find(CommunicationChannel, {
        tenantId: auth.tenantId,
        userId: auth.sub,
        deletedAt: null,
      })
      const orgIds = [...new Set(
        rows
          .map((row) => (row as { organizationId?: string | null }).organizationId ?? null)
          .filter((id): id is string => typeof id === 'string' && id.length > 0),
      )]
      if (orgIds.length > 0) {
        // One core call per org (plus the original null-org call, which returns any
        // legacy rows with organization_id IS NULL), merged into a single payload.
        const responses = await Promise.all([
          callCoreHandler(req),
          ...orgIds.map((orgId) => {
            const clone = attachTrustedAuthContext(
              new Request(req.url, { headers: req.headers }),
              { auth: { ...auth, orgId } },
            )
            return callCoreHandler(clone)
          }),
        ])
        const merged: unknown[] = []
        for (const orgRes of responses) {
          if (!orgRes.ok) continue
          try {
            const body = (await orgRes.json()) as { items?: unknown[] }
            merged.push(...(body.items ?? []))
          } catch {
            // Skip unparseable partials; the merged list stays best-effort.
          }
        }
        return Response.json({ items: merged, total: merged.length })
      }
    }
  } catch {
    // Fall through to the unmodified core handler — never worse than the status quo.
  }
  return callCoreHandler(req)
}

async function callCoreHandler(req: Request): Promise<Response> {
  const original = await import(
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — deep import into core package; valid at runtime
    '@open-mercato/core/modules/communication_channels/api/get/me/channels/route'
  )
  const handler: (req: Request) => Promise<Response> = original.GET ?? original.default
  return handler(req)
}
