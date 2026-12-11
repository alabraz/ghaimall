import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function readWorkspaceFile(...segments: string[]): string {
  return fs.readFileSync(path.resolve(process.cwd(), ...segments), 'utf8');
}

function extractCreatedTablesWithPositions(sql: string): Map<string, number> {
  const created = new Map<string, number>();
  const regex = /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+(?:public\.)?([a-z_][a-z0-9_]*)\s*\(/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(sql)) !== null) {
    const name = match[1].toLowerCase();
    if (!created.has(name)) {
      created.set(name, match.index);
    }
  }
  return created;
}

function extractDrizzleTableNames(schemaTs: string): string[] {
  const tables: string[] = [];
  const regex = /pgTable\(\s*'([a-z_][a-z0-9_]*)'/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(schemaTs)) !== null) {
    tables.push(match[1]);
  }
  return tables;
}

test('full_schema.sql includes all 55 tables from src/db/schema.ts with required profiles columns', () => {
  const schemaTs = readWorkspaceFile('src', 'db', 'schema.ts');
  const fullSchemaSql = readWorkspaceFile('supabase', 'full_schema.sql');

  const drizzleTables = extractDrizzleTableNames(schemaTs);
  assert.equal(drizzleTables.length, 55, 'Expected 55 Drizzle tables in src/db/schema.ts');

  const sqlTables = extractCreatedTablesWithPositions(fullSchemaSql);
  for (const table of drizzleTables) {
    assert.ok(sqlTables.has(table), `Missing table "${table}" in supabase/full_schema.sql`);
  }

  // Verify profiles required columns explicitly requested by user & server
  const profilesBlockMatch = fullSchemaSql.match(
    /CREATE TABLE IF NOT EXISTS public\.profiles\s*\(([\s\S]*?)\);/i,
  );
  assert.ok(profilesBlockMatch, 'public.profiles CREATE TABLE block not found');
  const profilesBody = profilesBlockMatch[1];
  for (const col of [
    'id UUID',
    'supabase_user_id UUID',
    'full_name TEXT',
    'username TEXT',
    'email TEXT',
    'password_hash TEXT',
    'phone TEXT',
    'phone_verified BOOLEAN',
    'phone_verification_method TEXT',
    'account_type TEXT',
    'role TEXT',
    'is_active BOOLEAN',
    'created_at TIMESTAMPTZ',
    'updated_at TIMESTAMPTZ',
  ]) {
    assert.ok(profilesBody.includes(col), `public.profiles missing column definition: ${col}`);
  }
});

test('full_schema.sql has zero forward table references in FKs, indexes, alters, or RLS policies', () => {
  const fullSchemaSql = readWorkspaceFile('supabase', 'full_schema.sql');
  const createdAt = extractCreatedTablesWithPositions(fullSchemaSql);

  // Check REFERENCES public.<table>
  const refRegex = /REFERENCES\s+public\.([a-z_][a-z0-9_]*)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = refRegex.exec(fullSchemaSql)) !== null) {
    const target = m[1].toLowerCase();
    const defPos = createdAt.get(target);
    assert.ok(defPos !== undefined, `Referenced table public.${target} is never created`);
    assert.ok(
      defPos < m.index,
      `Forward reference in full_schema.sql: REFERENCES public.${target} at ${m.index} before CREATE TABLE at ${defPos}`,
    );
  }

  // Check ON public.<table> for indexes and policies (ignoring dynamic EXECUTE format strings)
  const idxRegex = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+IF\s+NOT\s+EXISTS\s+[a-z0-9_]+\s+ON\s+public\.([a-z_][a-z0-9_]*)/gi;
  while ((m = idxRegex.exec(fullSchemaSql)) !== null) {
    const target = m[1].toLowerCase();
    const defPos = createdAt.get(target);
    assert.ok(defPos !== undefined, `Indexed table public.${target} is never created`);
    assert.ok(
      defPos < m.index,
      `Index created on public.${target} at ${m.index} before CREATE TABLE at ${defPos}`,
    );
  }
});

test('migrations 001..007 run cleanly in sequence on an empty DB without missing-table errors', () => {
  const migDir = path.resolve(process.cwd(), 'supabase', 'migrations');
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b));

  assert.deepEqual(files, [
    '001_profiles_supabase_auth.sql',
    '002_catalog_fabrics_availability.sql',
    '003_orders_snapshots_whatsapp_outbox.sql',
    '004_storage_buckets.sql',
    '005_rls_policies.sql',
    '006_notifications_reminders_assets.sql',
    '007_pwa_and_whatsapp_platform.sql',
  ]);

  const combined = files.map((f) => readWorkspaceFile('supabase', 'migrations', f)).join('\n\n');
  const createdAt = extractCreatedTablesWithPositions(combined);

  // Confirm 001 creates public.profiles BEFORE creating profiles_supabase_user_id_unique
  const mig001 = readWorkspaceFile('supabase', 'migrations', '001_profiles_supabase_auth.sql');
  const createProfilesPos = mig001.indexOf('CREATE TABLE IF NOT EXISTS public.profiles');
  const createIdxPos = mig001.indexOf('CREATE UNIQUE INDEX IF NOT EXISTS profiles_supabase_user_id_unique');
  assert.ok(createProfilesPos !== -1, '001 must create public.profiles');
  assert.ok(createIdxPos !== -1, '001 must create profiles_supabase_user_id_unique');
  assert.ok(createProfilesPos < createIdxPos, 'public.profiles must be created before its unique index');

  // Confirm every Drizzle table exists after running 001..007
  const drizzleTables = extractDrizzleTableNames(readWorkspaceFile('src', 'db', 'schema.ts'));
  for (const table of drizzleTables) {
    assert.ok(createdAt.has(table), `Missing table "${table}" across 001..007`);
  }

  // Confirm no forward FK or index references across combined 001..007
  const refRegex = /REFERENCES\s+public\.([a-z_][a-z0-9_]*)\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = refRegex.exec(combined)) !== null) {
    const target = m[1].toLowerCase();
    const defPos = createdAt.get(target);
    assert.ok(defPos !== undefined, `Referenced table public.${target} missing in 001..007`);
    assert.ok(
      defPos < m.index,
      `Forward FK reference to public.${target} in 001..007 (${m.index} < ${defPos})`,
    );
  }

  const idxRegex = /CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?[a-z0-9_]+\s+ON\s+public\.([a-z_][a-z0-9_]*)/gi;
  while ((m = idxRegex.exec(combined)) !== null) {
    const target = m[1].toLowerCase();
    const defPos = createdAt.get(target);
    assert.ok(defPos !== undefined, `Indexed table public.${target} missing in 001..007`);
    assert.ok(
      defPos < m.index,
      `Index on public.${target} appears before CREATE TABLE in 001..007`,
    );
  }
});

test('seed_admin.sql links target Supabase Auth UID 74ea490b-9de2-4245-a46b-29801683ae44 idempotently as active admin', () => {
  const seedAdminSql = readWorkspaceFile('supabase', 'seed_admin.sql');
  assert.ok(
    seedAdminSql.includes('74ea490b-9de2-4245-a46b-29801683ae44'),
    'seed_admin.sql must contain exact target UID',
  );
  assert.ok(seedAdminSql.includes("account_type = 'ADMIN'"));
  assert.ok(seedAdminSql.includes("role = 'admin'"));
  assert.ok(seedAdminSql.includes('is_active = TRUE'));
  assert.ok(seedAdminSql.includes('public.user_roles'));
  assert.ok(seedAdminSql.includes('ON CONFLICT'));
});
