import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { authRouter } from './server/modules/auth/auth.routes.ts';
import { publicRouter } from './server/modules/public/public.routes.ts';
import { portalRouter } from './server/modules/portal/portal.routes.ts';
import { usersAdminRouter } from './server/modules/admin/users.routes.ts';
import { buildingsAdminRouter } from './server/modules/admin/buildings.routes.ts';
import { customersAdminRouter } from './server/modules/admin/customers.routes.ts';
import { servicesAdminRouter } from './server/modules/admin/services.routes.ts';
import { ordersAdminRouter } from './server/modules/admin/orders.routes.ts';
import { deliveryAdminRouter } from './server/modules/admin/delivery.routes.ts';
import { financeAdminRouter } from './server/modules/admin/finance.routes.ts';
import { settingsAdminRouter } from './server/modules/admin/settings.routes.ts';
import { whatsappRouter } from './server/modules/whatsapp/whatsapp.routes.ts';
import { communicationMediaRouter } from './server/modules/admin/communicationMedia.routes.ts';
import { startMediaRetentionScheduler } from './server/modules/media/mediaRetention.service.ts';
import { ensureDatabaseSchema } from './src/db/ensureSchema.ts';
import { runFullSeed } from './src/db/seed.ts';
import { firebaseProjectId, hasExplicitServiceAccount } from './src/lib/firebase-admin.ts';

const PORT = Number(process.env.PORT || 3000);
const distDir = path.resolve(process.cwd(), 'dist');
const distIndexFile = path.resolve(distDir, 'index.html');
const isCompiledEntry = path.basename(process.argv[1] || '').endsWith('.js');
const isProduction =
  process.env.NODE_ENV === 'production' ||
  (isCompiledEntry && fs.existsSync(distIndexFile) && process.env.NODE_ENV !== 'development');

function isAllowedOrigin(origin: string, allowedOriginsEnv: string[]): boolean {
  if (
    origin.includes('localhost') ||
    origin.includes('127.0.0.1') ||
    origin.endsWith('.run.app') ||
    origin.endsWith('.web.app') ||
    origin.endsWith('.firebaseapp.com') ||
    origin.endsWith('.hostingersite.com') ||
    origin.endsWith('.hstgr.io') ||
    allowedOriginsEnv.includes(origin)
  ) {
    return true;
  }

  try {
    const parsed = new URL(origin);
    if (
      parsed.hostname === 'ghaymalaundary.store' ||
      parsed.hostname === 'www.ghaymalaundary.store'
    ) {
      return true;
    }
    if (process.env.APP_URL) {
      const appUrl = new URL(process.env.APP_URL);
      if (parsed.origin === appUrl.origin) return true;
    }
  } catch {
    return false;
  }

  return false;
}

async function ensureDatabaseReady(): Promise<boolean> {
  if (!process.env.DATABASE_URL && !process.env.SQL_HOST) {
    console.warn('Database env vars (DATABASE_URL or SQL_HOST) are not set; skipping auto-seed.');
    return false;
  }
  try {
    const schemaStatus = await ensureDatabaseSchema();
    if (!schemaStatus.alreadyUpToDate && schemaStatus.executedStatements > 0) {
      console.log(
        `Database schema synchronized automatically (${schemaStatus.executedStatements} statements).`,
      );
    }
    await runFullSeed();
    return true;
  } catch (err) {
    console.warn(
      'Database schema/seed initialization skipped or failed:',
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

async function startServer() {
  if (process.argv.includes('--seed-only')) {
    await ensureDatabaseSchema();
    const stats = await runFullSeed();
    console.log('Database seed completed:', stats);
    process.exit(0);
  }

  const app = express();

  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginEmbedderPolicy: false,
    }),
  );

  const allowedOriginsEnv = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);
        if (isAllowedOrigin(origin, allowedOriginsEnv)) {
          return callback(null, true);
        }
        return callback(new Error('Origin not allowed by CORS policy'));
      },
      credentials: true,
    }),
  );

  // WhatsApp webhook needs raw body BEFORE global express.json
  app.use('/api/whatsapp', whatsappRouter);

  app.use(express.json({ limit: '24mb' }));

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 180,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', apiLimiter);

  // Healthcheck (Hostinger Node.js / Cloud Run / Load Balancer)
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ghayma-laundry-api',
      runtime: 'nodejs',
      mode: isProduction ? 'production' : 'development',
      firebaseProjectId,
      firebaseAdminCredentials: hasExplicitServiceAccount ? 'explicit' : 'default',
      databaseConfigured: Boolean(process.env.DATABASE_URL || process.env.SQL_HOST),
      timezone: 'Asia/Baghdad',
    });
  });

  // Domain API Routes
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/portal', portalRouter);
  app.use('/api/admin/users', usersAdminRouter);
  app.use('/api/admin/buildings', buildingsAdminRouter);
  app.use('/api/admin/customers', customersAdminRouter);
  app.use('/api/admin/services', servicesAdminRouter);
  app.use('/api/admin/orders', ordersAdminRouter);
  app.use('/api/admin/delivery', deliveryAdminRouter);
  app.use('/api/admin/finance', financeAdminRouter);
  app.use('/api/admin/settings', settingsAdminRouter);
  app.use('/api/admin/comm-media', communicationMediaRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      if (fs.existsSync(distIndexFile)) {
        res.sendFile(distIndexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const dbReadyPromise = ensureDatabaseReady().then((ready) => {
    if (ready) {
      startMediaRetentionScheduler();
    }
    return ready;
  });

  // Wait up to 4s so normal/fresh DB schema + seed completes before accepting first requests
  await Promise.race([
    dbReadyPromise,
    new Promise<void>((resolve) => setTimeout(resolve, 4000)),
  ]);

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Ghayma Laundry Node.js server (${isProduction ? 'production' : 'development'}) running on http://0.0.0.0:${PORT}`,
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
