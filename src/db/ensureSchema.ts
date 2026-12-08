import fs from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { buildPgPoolConfig } from './poolConfig.ts';

/**
 * Converts a single Drizzle-generated PostgreSQL DDL statement into an
 * idempotent statement safe to execute against an empty OR partially migrated DB.
 */
export function toIdempotentPgDdl(rawStatement: string): string {
  const stmt = rawStatement.trim().replace(/;+$/, '');
  if (!stmt) return '';

  if (/^CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/i.test(stmt)) {
    return `${stmt.replace(/^CREATE\s+TABLE\s+/i, 'CREATE TABLE IF NOT EXISTS ')};`;
  }

  if (/^CREATE\s+UNIQUE\s+INDEX\s+(?!IF\s+NOT\s+EXISTS)/i.test(stmt)) {
    return `${stmt.replace(/^CREATE\s+UNIQUE\s+INDEX\s+/i, 'CREATE UNIQUE INDEX IF NOT EXISTS ')};`;
  }

  if (/^CREATE\s+INDEX\s+(?!IF\s+NOT\s+EXISTS)/i.test(stmt)) {
    return `${stmt.replace(/^CREATE\s+INDEX\s+/i, 'CREATE INDEX IF NOT EXISTS ')};`;
  }

  if (/^ALTER\s+TABLE\s+.+?\s+ADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)/i.test(stmt)) {
    return `${stmt.replace(/\s+ADD\s+COLUMN\s+/i, ' ADD COLUMN IF NOT EXISTS ')};`;
  }

  if (/^ALTER\s+TABLE\s+.+?\s+ADD\s+CONSTRAINT\s+/i.test(stmt)) {
    return [
      'DO $$',
      'BEGIN',
      `  ${stmt};`,
      'EXCEPTION',
      '  WHEN duplicate_object THEN NULL;',
      '  WHEN duplicate_table THEN NULL;',
      'END $$;',
    ].join('\n');
  }

  return `${stmt};`;
}

export function extractIdempotentStatementsFromSql(sqlContent: string): string[] {
  return sqlContent
    .split('--> statement-breakpoint')
    .map((chunk) => toIdempotentPgDdl(chunk))
    .filter((chunk) => chunk.length > 0);
}

const BENIGN_PG_SCHEMA_CODES = new Set([
  '42710', // duplicate_object
  '42P07', // duplicate_table
  '42701', // duplicate_column
]);

export interface EnsureSchemaResult {
  alreadyUpToDate: boolean;
  executedStatements: number;
  skippedNoDbConfig?: boolean;
}

export async function ensureDatabaseSchema(
  env: Record<string, string | undefined> = process.env,
): Promise<EnsureSchemaResult> {
  if (!env.DATABASE_URL && !env.SQL_HOST) {
    return { alreadyUpToDate: true, executedStatements: 0, skippedNoDbConfig: true };
  }

  const probePool = new Pool(
    buildPgPoolConfig(env, { preferAdminCredentials: true, preferDirectUrl: true }),
  );

  try {
    const probe = await probePool.query<{
      has_roles: boolean;
      has_notifications: boolean;
      has_ws_settings: boolean;
      has_jobs: boolean;
      has_logs: boolean;
      has_prefs: boolean;
      has_event_key: boolean;
      has_delivered_at: boolean;
      has_object_key: boolean;
      has_idempotency_key: boolean;
      has_item_desc: boolean;
      has_item_sort_order: boolean;
    }>(`
      SELECT
        (to_regclass('public.roles') IS NOT NULL) AS has_roles,
        (to_regclass('public.customer_notifications') IS NOT NULL) AS has_notifications,
        (to_regclass('public.whatsapp_settings') IS NOT NULL) AS has_ws_settings,
        (to_regclass('public.media_deletion_jobs') IS NOT NULL) AS has_jobs,
        (to_regclass('public.media_deletion_logs') IS NOT NULL) AS has_logs,
        (to_regclass('public.notification_preferences') IS NOT NULL) AS has_prefs,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'customer_notifications' AND column_name = 'event_key'
        ) AS has_event_key,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'delivered_at'
        ) AS has_delivered_at,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'order_photos' AND column_name = 'object_key'
        ) AS has_object_key,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'whatsapp_messages' AND column_name = 'idempotency_key'
        ) AS has_idempotency_key,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'service_items' AND column_name = 'description_ar'
        ) AS has_item_desc,
        EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'service_items' AND column_name = 'sort_order'
        ) AS has_item_sort_order
    `);

    const row = probe.rows[0];
    if (
      row &&
      row.has_roles &&
      row.has_notifications &&
      row.has_ws_settings &&
      row.has_jobs &&
      row.has_logs &&
      row.has_prefs &&
      row.has_event_key &&
      row.has_delivered_at &&
      row.has_object_key &&
      row.has_idempotency_key &&
      row.has_item_desc &&
      row.has_item_sort_order
    ) {
      return { alreadyUpToDate: true, executedStatements: 0 };
    }

    const drizzleDir = path.resolve(process.cwd(), 'drizzle');
    if (!fs.existsSync(drizzleDir)) {
      return { alreadyUpToDate: false, executedStatements: 0 };
    }

    const sqlFiles = fs
      .readdirSync(drizzleDir)
      .filter((name) => name.endsWith('.sql'))
      .sort((a, b) => a.localeCompare(b));

    let executedStatements = 0;
    const client = await probePool.connect();
    try {
      await client.query('SELECT pg_advisory_lock(78420911)');
      try {
        for (const fileName of sqlFiles) {
          const content = fs.readFileSync(path.resolve(drizzleDir, fileName), 'utf8');
          const statements = extractIdempotentStatementsFromSql(content);
          for (const stmt of statements) {
            try {
              await client.query(stmt);
              executedStatements += 1;
            } catch (err: unknown) {
              const pgErr = err as { code?: string };
              if (pgErr?.code && BENIGN_PG_SCHEMA_CODES.has(pgErr.code)) {
                continue;
              }
              throw err;
            }
          }
        }

        // Ensure runtime SQL_USER receives privileges on newly created tables/sequences (Cloud SQL discrete credentials mode)
        const usingUrlConnection = Boolean(env.DIRECT_DATABASE_URL?.trim() || env.DATABASE_URL?.trim());
        const appUser = env.SQL_USER?.trim();
        const adminUser = env.SQL_ADMIN_USER?.trim();
        if (!usingUrlConnection && appUser && adminUser && appUser !== adminUser && /^[a-zA-Z0-9_.-]+$/.test(appUser)) {
          const quotedUser = `"${appUser.replace(/"/g, '""')}"`;
          try {
            await client.query(`GRANT USAGE ON SCHEMA public TO ${quotedUser}`);
            await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${quotedUser}`);
            await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${quotedUser}`);
          } catch (grantErr: unknown) {
            const pgErr = grantErr as { code?: string };
            if (pgErr?.code !== '42704') throw grantErr; // ignore undefined_object if role not present
          }
        }
      } finally {
        await client.query('SELECT pg_advisory_unlock(78420911)').catch(() => {});
      }
    } finally {
      client.release();
    }

    return { alreadyUpToDate: false, executedStatements };
  } finally {
    await probePool.end().catch(() => {});
  }
}
