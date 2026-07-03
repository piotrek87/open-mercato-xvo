/**
 * Regression tests for the O365 history backfill — pins the two beta incidents of 2026-07-03:
 *
 * 1. WRONG PRIVATE AUTHOR: the mailbox-owner lookup matched a SOFT-DELETED channel of another
 *    user (missing `deletedAt: null` filter), stamping foreign authorship on the private
 *    "E-maile" thread rows — invisible to the real owner and to everyone else. The tests
 *    emulate a DB where an unfiltered findOne would return the deleted foreign channel and
 *    assert the inserted rows carry the ACTIVE channel's owner (or 'shared' when none).
 *
 * 2. ON CONFLICT / INDEX DRIFT: the source-CI insert failed on beta with "no unique or
 *    exclusion constraint matching the ON CONFLICT specification" because the guarded
 *    Migration20260619_o365_ci_dedup recorded itself as applied WITHOUT creating the index.
 *    The contract tests assert that every ON CONFLICT target in the module's SQL matches the
 *    index definition shipped by the migrations (including the re-ensure one) — if either
 *    side drifts, these fail at unit-test time instead of silently at runtime.
 */

import * as fs from 'fs'
import * as path from 'path'

jest.mock('@open-mercato/core/modules/communication_channels/data/entities', () => ({
  CommunicationChannel: class CommunicationChannel {},
  ExternalMessage: class ExternalMessage {},
}))

const autoLinkActivityToCustomers = jest.fn()
jest.mock('../lib/customer-linker', () => ({
  autoLinkActivityToCustomers: (...args: unknown[]) => autoLinkActivityToCustomers(...args),
}))

import type { EntityManager } from '@mikro-orm/postgresql'
import { backfillO365HistoryForPerson } from '../lib/o365-history-backfill'
import { O365_EXTERNAL_PROVIDER_MAIL } from '../lib/credentials'

const SCOPE = { tenantId: 't-1', organizationId: 'org-1' }
const NOW = new Date('2026-07-03T12:00:00.000Z')

type EmMockOptions = {
  /** The org's LIVE office365_mail channel (what a deletedAt:null-filtered findOne returns). */
  activeChannel?: { userId: string | null } | null
  /** What an UNFILTERED findOne would match first (e.g. a soft-deleted foreign channel). */
  anyChannelIncludingDeleted?: { userId: string | null } | null
  emailLinks?: unknown[]
  activityRows?: unknown[]
}

function makeEm(opts: EmMockOptions) {
  const inserts: Array<{ sql: string; params: unknown[] }> = []
  const readExecute = jest.fn(async (sql: string) => {
    if (sql.includes('FROM message_channel_links') && sql.includes('NOT EXISTS')) {
      return [] // hub rebuild candidates — not under test here
    }
    if (sql.includes('FROM message_channel_links')) return opts.emailLinks ?? []
    if (sql.includes('FROM activities')) return opts.activityRows ?? []
    return []
  })
  const writeExecute = jest.fn(async (sql: string, params: unknown[]) => {
    if (sql.includes('INSERT INTO')) inserts.push({ sql, params })
    return []
  })
  const em = {
    getConnection: (kind?: string) => ({ execute: kind === 'read' ? readExecute : writeExecute }),
    // Emulates the real DB shape from beta: the org holds BOTH a soft-deleted foreign channel
    // and the live one. Only a where-clause with `deletedAt: null` may see the live channel.
    findOne: jest.fn(async (_entity: unknown, where: Record<string, unknown>) => {
      if (where.deletedAt === null) return opts.activeChannel ?? null
      return opts.anyChannelIncludingDeleted ?? opts.activeChannel ?? null
    }),
    find: jest.fn(async () => []),
  }
  return { em: em as unknown as EntityManager, inserts }
}

const EMAIL_LINK = {
  id: 'mcl-1',
  direction: 'inbound',
  provider_key: 'office365_mail',
  channel_payload: {
    from: 'rafal.szyszko@xentivo.pl',
    to: ['piotr.kowalczyk@xentivo.pl'],
    subject: 'Oferta',
    body: 'Treść',
  },
  created_at: new Date('2026-06-15T10:00:00.000Z'),
}

beforeEach(() => jest.clearAllMocks())

describe('E-maile thread rows — mailbox-owner resolution (beta incident #1)', () => {
  it('stamps the LIVE channel owner as the private author, never a soft-deleted foreign channel', async () => {
    const { em, inserts } = makeEm({
      activeChannel: { userId: 'user-active' },
      anyChannelIncludingDeleted: { userId: 'user-foreign-deleted' },
      emailLinks: [EMAIL_LINK],
    })

    await backfillO365HistoryForPerson(em, SCOPE, 'person-1', 'Rafal.Szyszko@xentivo.pl', NOW)

    const ciInsert = inserts.find((i) => i.sql.includes('INSERT INTO customer_interactions'))
    expect(ciInsert).toBeDefined()
    expect(ciInsert!.params).toContain('user-active')
    expect(ciInsert!.params).toContain('private')
    // The regression: with the deletedAt filter missing, the foreign deleted owner leaks in.
    expect(ciInsert!.params).not.toContain('user-foreign-deleted')
  })

  it('falls back to shared visibility (no private author) when the org has no LIVE mail channel', async () => {
    const { em, inserts } = makeEm({
      activeChannel: null,
      anyChannelIncludingDeleted: { userId: 'user-foreign-deleted' },
      emailLinks: [EMAIL_LINK],
    })

    await backfillO365HistoryForPerson(em, SCOPE, 'person-1', 'rafal.szyszko@xentivo.pl', NOW)

    const ciInsert = inserts.find((i) => i.sql.includes('INSERT INTO customer_interactions'))
    expect(ciInsert).toBeDefined()
    expect(ciInsert!.params).toContain('shared')
    expect(ciInsert!.params).not.toContain('private')
    expect(ciInsert!.params).not.toContain('user-foreign-deleted')
  })

  it('uses the ON CONFLICT target of the email-dedupe unique index', async () => {
    const { em, inserts } = makeEm({ activeChannel: { userId: 'u' }, emailLinks: [EMAIL_LINK] })
    await backfillO365HistoryForPerson(em, SCOPE, 'person-1', 'rafal.szyszko@xentivo.pl', NOW)
    const ciInsert = inserts.find((i) => i.sql.includes('INSERT INTO customer_interactions'))
    expect(ciInsert!.sql).toContain('ON CONFLICT (entity_id, external_message_id)')
  })
})

describe('source-CI rows — Aktywności tab (beta incident #2)', () => {
  const ACTIVITY_ROW = {
    id: 'act-1',
    external_id: 'ext-msg-1',
    external_provider: O365_EXTERNAL_PROVIDER_MAIL,
    activity_type: 'email',
    subject: 'Oferta',
    notes: 'Treść',
    occurred_at: new Date('2026-06-15T10:00:00.000Z'),
    due_at: null,
    duration_minutes: null,
    location: null,
    all_day: false,
    owner_user_id: 'user-active',
    participants: [{ email: 'rafal.szyszko@xentivo.pl' }],
  }

  it('inserts team-visible source-CI rows with the dedup-index ON CONFLICT target', async () => {
    const { em, inserts } = makeEm({
      activeChannel: { userId: 'user-active' },
      emailLinks: [],
      activityRows: [ACTIVITY_ROW],
    })

    await backfillO365HistoryForPerson(em, SCOPE, 'person-1', 'rafal.szyszko@xentivo.pl', NOW)

    const sourceCi = inserts.find(
      (i) => i.sql.includes('INSERT INTO customer_interactions') && i.sql.includes("source LIKE 'office365:%'"),
    )
    expect(sourceCi).toBeDefined()
    expect(sourceCi!.sql).toContain('ON CONFLICT (entity_id, source, organization_id)')
    expect(sourceCi!.sql).toContain("WHERE source LIKE 'office365:%' AND deleted_at IS NULL")
    expect(sourceCi!.params).toContain('team')
    expect(sourceCi!.params).toContain('office365:mail:ext-msg-1')
  })
})

describe('ON CONFLICT ↔ index contract (drift guard for the migration trap)', () => {
  const read = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')

  const INDEX_TARGET = 'ON customer_interactions (entity_id, source, organization_id)'
  const INDEX_PREDICATE = "WHERE source LIKE 'office365:%' AND deleted_at IS NULL"
  const CONFLICT_TARGET = 'ON CONFLICT (entity_id, source, organization_id)'

  it.each([
    'migrations/Migration20260619_o365_ci_dedup.ts',
    'migrations/Migration20260703_o365_ci_dedup_reensure.ts',
  ])('%s ships the exact index the SQL relies on', (file) => {
    const src = read(file)
    expect(src).toContain('customer_interactions_o365_dedup_idx')
    expect(src).toContain(INDEX_TARGET)
    expect(src).toContain(INDEX_PREDICATE)
  })

  it.each([
    'lib/o365-history-backfill.ts',
    'lib/customer-linker.ts',
  ])('%s uses an ON CONFLICT clause matching that index', (file) => {
    const src = read(file)
    expect(src).toContain(CONFLICT_TARGET)
    expect(src).toContain(INDEX_PREDICATE)
  })

  it('the mailbox-owner lookups filter out soft-deleted channels', () => {
    const src = read('lib/o365-history-backfill.ts')
    const findOneBlocks = src.split('em.findOne(CommunicationChannel').slice(1)
    expect(findOneBlocks.length).toBeGreaterThanOrEqual(2)
    for (const block of findOneBlocks) {
      expect(block.slice(0, 200)).toContain('deletedAt: null')
    }
  })
})
