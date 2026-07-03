import { Migration } from '@mikro-orm/migrations'

/**
 * Re-ensure the O365 CustomerInteraction dedup index.
 *
 * Migration20260619_o365_ci_dedup guards its CREATE INDEX behind
 * `IF EXISTS customer_interactions` so it is safe on fresh installs — but that guard
 * is a trap: when it no-ops (table not there yet at execution time), the migration is
 * still recorded as applied and NEVER re-runs, leaving the environment permanently
 * without the index. Observed live on beta (2026-07-03): the migration row existed,
 * the index did not, and every `ON CONFLICT (entity_id, source, organization_id)`
 * insert — the history backfill's source-CI step included — failed with "there is no
 * unique or exclusion constraint matching the ON CONFLICT specification", so synced
 * emails never appeared on the person's Aktywności tab.
 *
 * This re-ensure migration repeats the exact same guarded, idempotent DDL at a later
 * timestamp: environments where the original ran correctly no-op (IF NOT EXISTS);
 * environments hit by the trap get the index now. If customer_interactions STILL does
 * not exist here, the same trap technically remains — accepted, since every deployment
 * of this module postdates the customers module in practice, and the runtime error it
 * would cause is now documented above.
 */
export class Migration20260703_o365_ci_dedup_reensure extends Migration {

  override async up(): Promise<void> {
    this.addSql(`
      DO $$
      BEGIN
        IF EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'customer_interactions'
        ) THEN
          CREATE UNIQUE INDEX IF NOT EXISTS customer_interactions_o365_dedup_idx
            ON customer_interactions (entity_id, source, organization_id)
            WHERE source LIKE 'office365:%' AND deleted_at IS NULL;
        END IF;
      END;
      $$;
    `)
  }

  override async down(): Promise<void> {
    // Intentionally empty: the index is owned by Migration20260619_o365_ci_dedup's down().
  }

}
