export interface PgPoolResolvedConfig {
  connectionString?: string;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  ssl?: false | { rejectUnauthorized: boolean };
  max: number;
  idleTimeoutMillis: number;
  connectionTimeoutMillis: number;
  keepAlive: boolean;
  keepAliveInitialDelayMillis: number;
}

export function buildPgPoolConfig(
  env: Record<string, string | undefined>,
  options?: { preferAdminCredentials?: boolean; preferDirectUrl?: boolean },
): PgPoolResolvedConfig {
  const rawUrl = options?.preferDirectUrl
    ? env.SUPABASE_DIRECT_DATABASE_URL?.trim() ||
      env.DIRECT_DATABASE_URL?.trim() ||
      env.SUPABASE_DATABASE_URL?.trim() ||
      env.DATABASE_URL?.trim()
    : env.SUPABASE_DATABASE_URL?.trim() || env.DATABASE_URL?.trim();

  const explicitlyDisabledSsl = Boolean(rawUrl && /[?&]sslmode=disable/i.test(rawUrl));
  const looksLikeSupabase = Boolean(rawUrl && /supabase\.(co|com)/i.test(rawUrl));
  const sslEnabled =
    !explicitlyDisabledSsl &&
    (env.SQL_SSL === 'true' ||
      looksLikeSupabase ||
      Boolean(rawUrl && /[?&]sslmode=(require|verify-full|verify-ca)/i.test(rawUrl)));

  const ssl = sslEnabled
    ? { rejectUnauthorized: env.SQL_SSL_REJECT_UNAUTHORIZED === 'true' }
    : undefined;

  const baseTuning = {
    max: 10,
    idleTimeoutMillis: 20000,
    connectionTimeoutMillis: 15000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  };

  if (rawUrl) {
    return {
      connectionString: rawUrl,
      ...(ssl ? { ssl } : {}),
      ...baseTuning,
    };
  }

  const parsedPort = env.SQL_PORT ? Number(env.SQL_PORT) : 5432;
  const user = options?.preferAdminCredentials
    ? env.SQL_ADMIN_USER || env.SQL_USER
    : env.SQL_USER || env.SQL_ADMIN_USER;
  const password = options?.preferAdminCredentials
    ? env.SQL_ADMIN_PASSWORD || env.SQL_PASSWORD
    : env.SQL_PASSWORD || env.SQL_ADMIN_PASSWORD;

  return {
    host: env.SQL_HOST,
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 5432,
    user,
    password,
    database: env.SQL_DB_NAME,
    ...(ssl ? { ssl } : {}),
    ...baseTuning,
  };
}
