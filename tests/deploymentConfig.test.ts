import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPgPoolConfig } from '../src/db/poolConfig.ts';
import { getSupabaseServerConfig } from '../server/utils/supabaseAdmin.ts';

test('buildPgPoolConfig supports SUPABASE_DATABASE_URL, SUPABASE_DIRECT_DATABASE_URL, and SSL detection', () => {
  const supabasePooler = buildPgPoolConfig({
    SUPABASE_DATABASE_URL:
      'postgresql://postgres.proj:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
    SUPABASE_DIRECT_DATABASE_URL:
      'postgresql://postgres:secret@db.proj.supabase.co:5432/postgres',
  });
  assert.equal(
    supabasePooler.connectionString,
    'postgresql://postgres.proj:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
  );
  assert.deepEqual(supabasePooler.ssl, { rejectUnauthorized: false });

  const supabaseDirect = buildPgPoolConfig(
    {
      SUPABASE_DATABASE_URL:
        'postgresql://postgres.proj:secret@aws-0-eu-central-1.pooler.supabase.com:6543/postgres',
      SUPABASE_DIRECT_DATABASE_URL:
        'postgresql://postgres:secret@db.proj.supabase.co:5432/postgres',
    },
    { preferDirectUrl: true },
  );
  assert.equal(
    supabaseDirect.connectionString,
    'postgresql://postgres:secret@db.proj.supabase.co:5432/postgres',
  );
  assert.deepEqual(supabaseDirect.ssl, { rejectUnauthorized: false });
});

test('buildPgPoolConfig supports generic DATABASE_URL and discrete SQL_* env vars', () => {
  const fromUrl = buildPgPoolConfig({
    DATABASE_URL: 'postgresql://ghaima:secret@db.hostinger.com:5432/ghaima_db?sslmode=require',
  });
  assert.equal(
    fromUrl.connectionString,
    'postgresql://ghaima:secret@db.hostinger.com:5432/ghaima_db?sslmode=require',
  );
  assert.deepEqual(fromUrl.ssl, { rejectUnauthorized: false });

  const fromDiscrete = buildPgPoolConfig({
    SQL_HOST: '127.0.0.1',
    SQL_PORT: '5433',
    SQL_USER: 'app_user',
    SQL_PASSWORD: 'pw',
    SQL_DB_NAME: 'ghaima',
    SQL_SSL: 'false',
  });
  assert.equal(fromDiscrete.host, '127.0.0.1');
  assert.equal(fromDiscrete.port, 5433);
  assert.equal(fromDiscrete.user, 'app_user');
  assert.equal(fromDiscrete.ssl, undefined);
  assert.equal(fromDiscrete.idleTimeoutMillis, 20000);
  assert.equal(fromDiscrete.keepAlive, true);
});

test('getSupabaseServerConfig separates public and admin configuration safely', () => {
  const prevUrl = process.env.SUPABASE_URL;
  const prevPub = process.env.SUPABASE_PUBLISHABLE_KEY;
  const prevSec = process.env.SUPABASE_SECRET_KEY;

  process.env.SUPABASE_URL = 'https://demo.supabase.co/';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_demo';
  delete process.env.SUPABASE_SECRET_KEY;

  const publicOnly = getSupabaseServerConfig();
  assert.equal(publicOnly.url, 'https://demo.supabase.co');
  assert.equal(publicOnly.isPublicConfigured, true);
  assert.equal(publicOnly.isAdminConfigured, false);

  process.env.SUPABASE_SECRET_KEY = 'sb_secret_demo';
  const fullCfg = getSupabaseServerConfig();
  assert.equal(fullCfg.isPublicConfigured, true);
  assert.equal(fullCfg.isAdminConfigured, true);

  if (prevUrl !== undefined) process.env.SUPABASE_URL = prevUrl;
  else delete process.env.SUPABASE_URL;
  if (prevPub !== undefined) process.env.SUPABASE_PUBLISHABLE_KEY = prevPub;
  else delete process.env.SUPABASE_PUBLISHABLE_KEY;
  if (prevSec !== undefined) process.env.SUPABASE_SECRET_KEY = prevSec;
  else delete process.env.SUPABASE_SECRET_KEY;
});
