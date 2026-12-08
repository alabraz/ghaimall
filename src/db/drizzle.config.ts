import { defineConfig } from 'drizzle-kit';
import * as dotenv from 'dotenv';
import { buildPgPoolConfig } from './poolConfig.ts';

dotenv.config();

const pgConfig = buildPgPoolConfig(process.env, {
  preferAdminCredentials: true,
  preferDirectUrl: true,
});

if (!pgConfig.connectionString) {
  if (!pgConfig.host) {
    throw new Error('DATABASE_URL or SQL_HOST must be set in environment variables.');
  }
  if (!pgConfig.database) {
    throw new Error('SQL_DB_NAME must be set in environment variables.');
  }
  if (!pgConfig.user) {
    throw new Error('SQL_ADMIN_USER or SQL_USER must be set in environment variables.');
  }
  if (!pgConfig.password) {
    throw new Error('SQL_ADMIN_PASSWORD or SQL_PASSWORD must be set in environment variables.');
  }
}

export default defineConfig({
  schema: './src/db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  schemaFilter: ['public'],
  dbCredentials: pgConfig.connectionString
    ? { url: pgConfig.connectionString }
    : {
        host: pgConfig.host!,
        port: pgConfig.port,
        user: pgConfig.user!,
        password: pgConfig.password!,
        database: pgConfig.database!,
        ssl: pgConfig.ssl ?? false,
      },
  verbose: true,
});
