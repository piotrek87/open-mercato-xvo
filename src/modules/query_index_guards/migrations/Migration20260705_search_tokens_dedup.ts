import { Migration } from '@mikro-orm/migrations'

/**
 * Harden the core `search_tokens` table against duplicate accumulation.
 *
 * NOTE ON LOCATION: this is a generic `query_index` hardening guard, NOT an O365
 * concern, so on `main` it lives in the module-neutral `query_index_guards` app
 * module. (On the `integration/o365` branch the same migration historically sat in
 * `channel_office365`, where the bloat was first diagnosed — the branches
 * intentionally diverge on this file.)
 *
 * Root cause (diagnosed 2026-07-05): the table grew to ~58M rows / 13 GB on the
 * local dev DB, and 99.7% of that was `messages:message` tokens — ~37.8k rows per
 * message. It was NOT organization/tenant scope drift: every duplicate shared the
 * same (organization_id, tenant_id). It was a WRITE RACE.
 *
 * A single message write fans out into several near-simultaneous re-index paths
 * (the `query_index.upsert_one` subscriber runs `reindexSearchTokensForRecord`
 * AND emits `search.index_record`, which re-runs the token strategy). Each path does
 * a DELETE-before-INSERT in its own transaction, but `search_tokens` has NO unique
 * constraint. At first-index there are no rows to lock, so under READ COMMITTED all
 * concurrent DELETEs see an empty set and every INSERT commits its full token set —
 * observed as exactly ~3 identical copies of each (entity_type, entity_id, field,
 * token_hash) within a ~1-2s window. Nothing ever prunes them.
 *
 * Fix WITHOUT touching core (`@open-mercato/core/query_index`, which owns the two
 * only INSERT sites in `lib/search-tokens.ts`): add a partial-safe UNIQUE index so
 * the database physically rejects duplicates. The losing racer's INSERT then fails
 * with a unique_violation, which every write path already catches (the deferred
 * rebuild is fire-and-forget with `recordIndexerError`; the strategy runs off the
 * event bus) — so the outcome is 1 clean copy with no user-visible impact.
 *
 * NULL org/tenant are collapsed via COALESCE to a sentinel UUID so that
 * scope-less rows are still deduplicated (a bare multi-column UNIQUE index treats
 * NULLs as distinct on PG < 15, which would let scope-less duplicates through).
 *
 * Safety: the CREATE is wrapped so that if the table still holds duplicates at
 * migration time (e.g. a not-yet-cleaned environment), it logs a NOTICE and skips
 * instead of aborting startup — mirroring the cautious style of
 * `Migration20260703_o365_ci_dedup_reensure`. On such environments: deduplicate
 * (or TRUNCATE + reindex) and the index will be picked up by IF NOT EXISTS on the
 * next run.
 */
export class Migration20260705_search_tokens_dedup extends Migration {

  override async up(): Promise<void> {
    this.addSql(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'search_tokens'
        ) THEN
          BEGIN
            CREATE UNIQUE INDEX IF NOT EXISTS search_tokens_dedup_uidx
              ON search_tokens (
                entity_type,
                entity_id,
                field,
                token_hash,
                COALESCE(organization_id, '00000000-0000-0000-0000-000000000000'::uuid),
                COALESCE(tenant_id, '00000000-0000-0000-0000-000000000000'::uuid)
              );
          EXCEPTION WHEN unique_violation THEN
            RAISE NOTICE 'search_tokens still contains duplicates; skipping search_tokens_dedup_uidx. Deduplicate (or TRUNCATE + reindex) then re-run migrations.';
          END;
        END IF;
      END;
      $$;
    `)
  }

  override async down(): Promise<void> {
    this.addSql(`DROP INDEX IF EXISTS search_tokens_dedup_uidx;`)
  }

}
