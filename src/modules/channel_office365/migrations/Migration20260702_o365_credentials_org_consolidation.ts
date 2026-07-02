import { Migration } from '@mikro-orm/migrations'

/**
 * Consolidate divergent per-organization rows for the O365 Azure app registration
 * (clientId/clientSecret/tenantId) into a single, tenant-wide row.
 *
 * `channel_office365`'s admin-level credentials (user_id IS NULL) are documented as
 * "tenant scope" (see lib/credentials.ts), configured once by an admin and shared by
 * every user in the tenant. But the generic core credentials API always scoped reads
 * and writes by (tenant_id, organization_id) using whichever organization the saving
 * admin happened to have active — so admins working in different organizations ended
 * up creating SEPARATE, independently-drifting rows for the same tenant. Symptom
 * observed live: a superadmin in one org saw a stale Azure app config, while the same
 * user as admin (different org) saw the current one; a colleague's OAuth connect
 * attempt failed with AADSTS50011 (redirect URI mismatch) because his session resolved
 * the stale row's outdated Client ID.
 *
 * This migration keeps the MOST RECENTLY UPDATED row per tenant (the one an admin most
 * recently saved) and re-points it to that tenant's canonical organization (its
 * earliest-created, non-deleted org — a stable, deterministic choice that never changes
 * as new orgs are added later). All other divergent rows for that tenant are removed.
 * The paired code fix (di.ts) makes every future read/write for this integration's
 * admin-level credentials converge on that same canonical organization, so this
 * divergence cannot reoccur.
 *
 * SAFE TO RE-RUN: tenants with 0 or 1 admin-level row are skipped (no-op).
 */
export class Migration20260702_o365_credentials_org_consolidation extends Migration {

  override async up(): Promise<void> {
    this.addSql(`
      DO $$
      DECLARE
        rec RECORD;
        canonical_org UUID;
        keeper_id UUID;
      BEGIN
        IF NOT EXISTS (
          SELECT FROM information_schema.tables
          WHERE table_schema = 'public' AND table_name = 'integration_credentials'
        ) THEN
          RETURN;
        END IF;

        FOR rec IN
          SELECT tenant_id
          FROM integration_credentials
          WHERE integration_id = 'channel_office365'
            AND user_id IS NULL
            AND deleted_at IS NULL
          GROUP BY tenant_id
          HAVING COUNT(DISTINCT organization_id) > 1
        LOOP
          SELECT id INTO keeper_id
            FROM integration_credentials
            WHERE integration_id = 'channel_office365'
              AND user_id IS NULL
              AND deleted_at IS NULL
              AND tenant_id = rec.tenant_id
            ORDER BY updated_at DESC
            LIMIT 1;

          -- Drop every other divergent row FIRST, so re-pointing the keeper's
          -- organization_id below can never collide with a row already sitting
          -- at the canonical organization.
          DELETE FROM integration_credentials
            WHERE integration_id = 'channel_office365'
              AND user_id IS NULL
              AND deleted_at IS NULL
              AND tenant_id = rec.tenant_id
              AND id <> keeper_id;

          SELECT id INTO canonical_org
            FROM organizations
            WHERE tenant_id = rec.tenant_id
              AND deleted_at IS NULL
            ORDER BY created_at ASC, id ASC
            LIMIT 1;

          IF canonical_org IS NOT NULL THEN
            UPDATE integration_credentials
              SET organization_id = canonical_org
              WHERE id = keeper_id;
          END IF;
        END LOOP;
      END;
      $$;
    `)
  }

  override async down(): Promise<void> {
    // Consolidation only removes stale duplicate rows and re-points the remaining one —
    // no data to restore (the deleted rows were divergent/stale copies, not unique data).
  }

}
