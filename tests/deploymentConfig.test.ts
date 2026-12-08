import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFirebaseServiceAccountEnv,
  resolveFirebaseAdminProjectId,
} from '../server/utils/firebaseEnv.ts';
import { buildPgPoolConfig } from '../src/db/poolConfig.ts';

test('parseFirebaseServiceAccountEnv parses raw JSON service account and unescapes private key', () => {
  const result = parseFirebaseServiceAccountEnv({
    FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({
      project_id: 'ghaimalaundary',
      client_email: 'firebase-adminsdk@ghaimalaundary.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nABC\\n-----END PRIVATE KEY-----\\n',
    }),
  });
  assert.ok(result);
  assert.equal(result.projectId, 'ghaimalaundary');
  assert.equal(result.clientEmail, 'firebase-adminsdk@ghaimalaundary.iam.gserviceaccount.com');
  assert.ok(result.privateKey.includes('\nABC\n'));
});

test('parseFirebaseServiceAccountEnv parses base64 JSON and split credentials', () => {
  const payload = Buffer.from(
    JSON.stringify({
      project_id: 'marine-spring-801dl',
      client_email: 'admin@marine-spring-801dl.iam.gserviceaccount.com',
      private_key: '-----BEGIN PRIVATE KEY-----\\nXYZ\\n-----END PRIVATE KEY-----',
    }),
    'utf8',
  ).toString('base64');

  const b64 = parseFirebaseServiceAccountEnv({ FIREBASE_SERVICE_ACCOUNT_JSON: payload });
  assert.ok(b64);
  assert.equal(b64.projectId, 'marine-spring-801dl');

  const split = parseFirebaseServiceAccountEnv({
    FIREBASE_PROJECT_ID: 'ghaimalaundary',
    FIREBASE_CLIENT_EMAIL: 'svc@ghaimalaundary.iam.gserviceaccount.com',
    FIREBASE_PRIVATE_KEY: 'line1\\nline2',
  });
  assert.ok(split);
  assert.equal(split.privateKey, 'line1\nline2');
});

test('buildPgPoolConfig supports DATABASE_URL with sslmode and discrete SQL_* env vars', () => {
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

  const directMigration = buildPgPoolConfig(
    {
      DATABASE_URL: 'postgresql://u:p@ep-cool-pooler.eu-west-2.aws.neon.tech/ghaima_laundry?sslmode=require',
      DIRECT_DATABASE_URL: 'postgresql://u:p@ep-cool.eu-west-2.aws.neon.tech/ghaima_laundry?sslmode=require',
    },
    { preferDirectUrl: true },
  );
  assert.equal(
    directMigration.connectionString,
    'postgresql://u:p@ep-cool.eu-west-2.aws.neon.tech/ghaima_laundry?sslmode=require',
  );
});

test('resolveFirebaseAdminProjectId keeps backend aligned with frontend Firebase Auth config', () => {
  assert.equal(
    resolveFirebaseAdminProjectId(
      { FIREBASE_PROJECT_ID: 'gen-lang-client-0183523580' },
      'marine-spring-801dl',
      undefined,
    ),
    'marine-spring-801dl',
  );
  assert.equal(
    resolveFirebaseAdminProjectId(
      {
        VITE_FIREBASE_PROJECT_ID: 'custom-frontend-proj',
        FIREBASE_PROJECT_ID: 'gen-lang-client-0183523580',
      },
      'marine-spring-801dl',
      'other-proj',
    ),
    'custom-frontend-proj',
  );
});

