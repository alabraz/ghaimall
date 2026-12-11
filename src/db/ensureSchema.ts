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

const NETWORK_FALLBACK_CODES = new Set([
  'ENETUNREACH',
  'EHOSTUNREACH',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ECONNRESET',
]);

export function isNetworkFallbackError(err: unknown): boolean {
  const e = err as { code?: string; message?: string; cause?: { code?: string } };
  const code = e?.code || e?.cause?.code || '';
  if (code && NETWORK_FALLBACK_CODES.has(code)) return true;
  const msg = (e?.message || '').toLowerCase();
  return (
    msg.includes('timeout') ||
    msg.includes('enetunreach') ||
    msg.includes('econnrefused') ||
    msg.includes('connection terminated')
  );
}

export interface EnsureSchemaResult {
  alreadyUpToDate: boolean;
  executedStatements: number;
  skippedNoDbConfig?: boolean;
  usedPoolerFallback?: boolean;
}

const PROBE_SQL = `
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
    ) AS has_item_sort_order,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'profiles' AND column_name = 'supabase_user_id'
    ) AS has_supabase_user_id,
    (to_regclass('public.fabrics') IS NOT NULL) AS has_fabrics,
    (to_regclass('public.item_fabrics') IS NOT NULL) AS has_item_fabrics,
    (to_regclass('public.service_options') IS NOT NULL) AS has_service_options,
    (to_regclass('public.service_availability') IS NOT NULL) AS has_service_availability,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'order_items' AND column_name = 'fabric_id'
    ) AS has_order_item_fabric,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'whatsapp_messages' AND column_name = 'attempts'
    ) AS has_whatsapp_attempts,
    (to_regclass('public.push_subscriptions') IS NOT NULL) AS has_push_subscriptions,
    (to_regclass('public.customer_reminders') IS NOT NULL) AS has_customer_reminders,
    (to_regclass('public.catalog_media_assets') IS NOT NULL) AS has_catalog_media_assets,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'customer_notifications' AND column_name = 'notification_type'
    ) AS has_notif_status,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'client_idempotency_key'
    ) AS has_order_idempotency,
    (to_regclass('public.pwa_settings') IS NOT NULL) AS has_pwa_settings,
    (to_regclass('public.whatsapp_connections') IS NOT NULL) AS has_wa_connections,
    (to_regclass('public.whatsapp_conversations') IS NOT NULL) AS has_wa_conversations,
    (to_regclass('public.whatsapp_message_templates') IS NOT NULL) AS has_wa_templates,
    (to_regclass('public.whatsapp_outbox') IS NOT NULL) AS has_wa_outbox,
    (to_regclass('public.whatsapp_customer_consents') IS NOT NULL) AS has_wa_consents,
    EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'whatsapp_messages' AND column_name = 'conversation_id'
    ) AS has_wa_msg_conversation_id
`;

export async function ensureDatabaseSchema(
  env: Record<string, string | undefined> = process.env,
): Promise<EnsureSchemaResult> {
  if (!env.SUPABASE_DATABASE_URL && !env.SUPABASE_DIRECT_DATABASE_URL && !env.DATABASE_URL && !env.SQL_HOST) {
    return { alreadyUpToDate: true, executedStatements: 0, skippedNoDbConfig: true };
  }

  const directConfig = buildPgPoolConfig(env, { preferAdminCredentials: true, preferDirectUrl: true });
  const poolerConfig = buildPgPoolConfig(env, { preferAdminCredentials: true, preferDirectUrl: false });
  const hasDistinctPoolerFallback = Boolean(
    poolerConfig.connectionString &&
      directConfig.connectionString &&
      poolerConfig.connectionString !== directConfig.connectionString,
  );

  let activePool = new Pool(directConfig);
  let usedPoolerFallback = false;

  try {
    let probe: { rows: Array<Record<string, boolean>> };
    try {
      probe = await activePool.query<Record<string, boolean>>(PROBE_SQL);
    } catch (directErr) {
      if (hasDistinctPoolerFallback && isNetworkFallbackError(directErr)) {
        await activePool.end().catch(() => {});
        activePool = new Pool(poolerConfig);
        usedPoolerFallback = true;
        probe = await activePool.query<Record<string, boolean>>(PROBE_SQL);
      } else {
        throw directErr;
      }
    }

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
      row.has_item_sort_order &&
      row.has_supabase_user_id &&
      row.has_fabrics &&
      row.has_item_fabrics &&
      row.has_service_options &&
      row.has_service_availability &&
      row.has_order_item_fabric &&
      row.has_whatsapp_attempts &&
      row.has_push_subscriptions &&
      row.has_customer_reminders &&
      row.has_catalog_media_assets &&
      row.has_notif_status &&
      row.has_order_idempotency &&
      row.has_pwa_settings &&
      row.has_wa_connections &&
      row.has_wa_conversations &&
      row.has_wa_templates &&
      row.has_wa_outbox &&
      row.has_wa_consents &&
      row.has_wa_msg_conversation_id
    ) {
      return { alreadyUpToDate: true, executedStatements: 0, usedPoolerFallback };
    }

    const drizzleDir = path.resolve(process.cwd(), 'drizzle');
    const supabaseMigrationsDir = path.resolve(process.cwd(), 'supabase', 'migrations');

    let executedStatements = 0;
    const client = await activePool.connect();
    try {
      let locked = false;
      try {
        await client.query('SELECT pg_advisory_lock(78420911)');
        locked = true;
      } catch {
        // Transaction-mode PgBouncer may disallow session advisory locks; proceed safely with IF NOT EXISTS DDL.
      }
      try {
        if (fs.existsSync(drizzleDir)) {
          const sqlFiles = fs
            .readdirSync(drizzleDir)
            .filter((name) => name.endsWith('.sql'))
            .sort((a, b) => a.localeCompare(b));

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
        }

        if (fs.existsSync(supabaseMigrationsDir)) {
          const migFiles = fs
            .readdirSync(supabaseMigrationsDir)
            .filter((name) => name.endsWith('.sql'))
            .sort((a, b) => a.localeCompare(b));

          for (const fileName of migFiles) {
            const content = fs.readFileSync(path.resolve(supabaseMigrationsDir, fileName), 'utf8').trim();
            if (!content) continue;
            try {
              await client.query(content);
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

        const usingUrlConnection = Boolean(
          env.SUPABASE_DIRECT_DATABASE_URL?.trim() ||
            env.DIRECT_DATABASE_URL?.trim() ||
            env.SUPABASE_DATABASE_URL?.trim() ||
            env.DATABASE_URL?.trim(),
        );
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
            if (pgErr?.code !== '42704') throw grantErr;
          }
        }
      } finally {
        if (locked) {
          await client.query('SELECT pg_advisory_unlock(78420911)').catch(() => {});
        }
      }
    } finally {
      client.release();
    }

    return { alreadyUpToDate: false, executedStatements, usedPoolerFallback };
  } finally {
    await activePool.end().catch(() => {});
  }
}
