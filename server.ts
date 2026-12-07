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

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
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
        if (
          origin.includes('localhost') ||
          origin.includes('127.0.0.1') ||
          origin.endsWith('.run.app') ||
          allowedOriginsEnv.includes(origin)
        ) {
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

  // Healthcheck
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ghayma-laundry-api', timezone: 'Asia/Baghdad' });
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

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ghayma Laundry server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
