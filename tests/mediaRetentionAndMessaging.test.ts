import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  buildReadyWhatsAppText,
  canAccessOrder,
  computeMediaDeleteScheduledAt,
  DEFAULT_MEDIA_RETENTION_HOURS,
  hasPermission,
  isMediaDueForDeletion,
  mapOrderStatusToTrackingStage,
  maskPhoneNumber,
  matchesOrderPhoneVerification,
  shouldTriggerMediaDeletionOnTransition,
} from '../src/utils/domainRules.ts';
import {
  cancelOrderMediaDeletion,
  processDueMediaDeletions,
  scheduleOrderMediaDeletion,
  type MediaRetentionRepository,
  type RetentionJobRecord,
  type RetentionOrderRecord,
  type RetentionPhotoRecord,
} from '../server/modules/media/mediaRetention.service.ts';
import type { MediaStorageAdapter } from '../server/utils/objectStorage.ts';
import { verifyMetaWebhookSignature } from '../server/utils/webhookSignature.ts';
import { getWhatsAppConfig } from '../server/modules/whatsapp/whatsapp.config.ts';
import {
  extractIdempotentStatementsFromSql,
  toIdempotentPgDdl,
} from '../src/db/ensureSchema.ts';

function createInMemoryRetentionHarness() {
  const orders = new Map<string, RetentionOrderRecord & { mediaDeleteScheduledAt: Date | null; mediaDeletedAt: Date | null }>();
  const photos = new Map<string, RetentionPhotoRecord & { deletedAt: Date | null; deletionError: string | null }>();
  const jobs = new Map<string, RetentionJobRecord>();
  const logs: Array<{
    orderId?: string | null;
    orderPhotoId?: string | null;
    objectKey: string;
    status: string;
    errorMessage?: string | null;
  }> = [];
  const s3Objects = new Map<string, Buffer>();
  let failNextDeleteForKey: string | null = null;
  let retentionHours = DEFAULT_MEDIA_RETENTION_HOURS;
  let autoDeleteMediaEnabled = true;

  const repo: MediaRetentionRepository = {
    async getRetentionConfig() {
      return { retentionHours, autoDeleteMediaEnabled };
    },
    async getOrderById(orderId) {
      return orders.get(orderId) ?? null;
    },
    async markOrderDeliveredRetention({ orderId, scheduledFor }) {
      const ord = orders.get(orderId);
      if (ord) {
        ord.status = 'Delivered';
        ord.mediaDeleteScheduledAt = scheduledFor;
        ord.mediaDeletionStatus = 'scheduled';
      }
    },
    async markOrderRetentionCancelled(orderId) {
      const ord = orders.get(orderId);
      if (ord) {
        ord.mediaDeleteScheduledAt = null;
        ord.mediaDeletionStatus = 'cancelled';
      }
    },
    async upsertPendingDeletionJob({ orderId, scheduledFor }) {
      const existing = Array.from(jobs.values()).find((j) => j.orderId === orderId);
      const id = existing?.id ?? `job-${orderId}`;
      jobs.set(id, {
        id,
        orderId,
        scheduledFor,
        status: 'pending',
        attempts: 0,
        maxAttempts: 5,
        lastError: null,
      });
      return id;
    },
    async cancelDeletionJobByOrderId(orderId) {
      for (const j of jobs.values()) {
        if (j.orderId === orderId && j.status !== 'completed') {
          j.status = 'cancelled';
        }
      }
    },
    async scheduleOrderPhotosForDeletion(orderId, scheduledFor) {
      for (const p of photos.values()) {
        if (p.orderId === orderId && p.deletionStatus !== 'deleted') {
          p.deletionStatus = 'scheduled';
          p.deleteScheduledAt = scheduledFor;
          p.deletionError = null;
        }
      }
    },
    async restoreOrderPhotosActive(orderId) {
      for (const p of photos.values()) {
        if (p.orderId === orderId && p.deletionStatus !== 'deleted') {
          p.deletionStatus = 'active';
          p.deleteScheduledAt = null;
          p.deletionError = null;
        }
      }
    },
    async claimDueJobs(now) {
      const claimed: RetentionJobRecord[] = [];
      for (const j of jobs.values()) {
        if (j.status === 'pending' && j.scheduledFor.getTime() <= now.getTime()) {
          j.status = 'processing';
          claimed.push({ ...j });
        }
      }
      return claimed;
    },
    async getOrderPhotosForDeletion(orderId) {
      return Array.from(photos.values()).filter(
        (p) => p.orderId === orderId && p.deletionStatus !== 'deleted',
      );
    },
    async countActiveReferencesToObjectKey(objectKey, excludePhotoId) {
      return Array.from(photos.values()).filter(
        (p) =>
          p.id !== excludePhotoId &&
          (p.objectKey || p.storagePath) === objectKey &&
          p.deletionStatus !== 'deleted',
      ).length;
    },
    async markPhotoDeleted(photoId, deletedAt) {
      const p = photos.get(photoId);
      if (p) {
        p.deletionStatus = 'deleted';
        p.deletedAt = deletedAt;
        p.deletionError = null;
      }
    },
    async markPhotoFailed(photoId, errorMessage) {
      const p = photos.get(photoId);
      if (p) {
        p.deletionStatus = 'failed';
        p.deletionError = errorMessage;
      }
    },
    async completeOrderMediaDeletion(orderId, deletedAt) {
      const ord = orders.get(orderId);
      if (ord) {
        ord.mediaDeletionStatus = 'deleted';
        ord.mediaDeletedAt = deletedAt;
      }
    },
    async markOrderMediaFailed(orderId) {
      const ord = orders.get(orderId);
      if (ord) {
        ord.mediaDeletionStatus = 'failed';
      }
    },
    async markJobCompleted(jobId) {
      const j = jobs.get(jobId);
      if (j) {
        j.status = 'completed';
        j.lastError = null;
      }
    },
    async markJobFailedAttempt({ jobId, attempts, maxAttempts, errorMessage, nextScheduledFor }) {
      const j = jobs.get(jobId);
      if (j) {
        j.attempts = attempts;
        j.lastError = errorMessage;
        j.status = attempts >= maxAttempts ? 'failed' : 'pending';
        if (attempts < maxAttempts) j.scheduledFor = nextScheduledFor;
      }
    },
    async writeDeletionLog(entry) {
      logs.push({
        orderId: entry.orderId,
        orderPhotoId: entry.orderPhotoId,
        objectKey: entry.objectKey,
        status: entry.status,
        errorMessage: entry.errorMessage,
      });
    },
  };

  const storage: MediaStorageAdapter = {
    isStorageConfigured: () => true,
    getBucketName: (kind = 'order') => (kind === 'catalog' ? 'catalog-media' : 'order-media'),
    async putObject({ objectKey, buffer, bucketKind = 'order' }) {
      s3Objects.set(objectKey, buffer);
      return {
        provider: 'supabase',
        bucketName: bucketKind === 'catalog' ? 'catalog-media' : 'order-media',
        objectKey,
        sha256Hash: crypto.createHash('sha256').update(buffer).digest('hex'),
      };
    },
    async getObjectBuffer({ objectKey }) {
      const buf = s3Objects.get(objectKey);
      return buf ? { buffer: buf, mimeType: 'image/jpeg' } : null;
    },
    async createSignedUrl({ objectKey }) {
      return `https://signed.example.local/${objectKey}?token=demo`;
    },
    async deleteObject({ objectKey }) {
      if (failNextDeleteForKey === objectKey) {
        failNextDeleteForKey = null;
        throw new Error('SIMULATED_SUPABASE_STORAGE_OUTAGE');
      }
      s3Objects.delete(objectKey);
    },
  };

  return {
    orders,
    photos,
    jobs,
    logs,
    s3Objects,
    repo,
    storage,
    setFailNextDelete(key: string | null) {
      failNextDeleteForKey = key;
    },
    setRetentionHours(hours: number) {
      retentionHours = hours;
    },
    setAutoDelete(enabled: boolean) {
      autoDeleteMediaEnabled = enabled;
    },
  };
}

test('Media retention never deletes on Ready and enforces strict 48h post-Delivered window', async () => {
  assert.equal(shouldTriggerMediaDeletionOnTransition('In Progress', 'Ready'), 'noop');
  assert.equal(shouldTriggerMediaDeletionOnTransition('Quality Inspection', 'Ready'), 'noop');
  assert.equal(shouldTriggerMediaDeletionOnTransition('Ready', 'Delivered'), 'schedule');
  assert.equal(shouldTriggerMediaDeletionOnTransition('Delivered', 'Reprocessing'), 'cancel');

  const h = createInMemoryRetentionHarness();
  const t0 = new Date('2026-06-01T10:00:00Z');
  const key = 'orders/ord-1/photo-1.jpg';
  h.s3Objects.set(key, Buffer.from('fake-image-bytes'));
  h.orders.set('ord-1', {
    id: 'ord-1',
    orderNumber: 'GHM-260001',
    status: 'Ready',
    mediaDeletionStatus: 'none',
    mediaDeleteScheduledAt: null,
    mediaDeletedAt: null,
  });
  h.photos.set('ph-1', {
    id: 'ph-1',
    orderId: 'ord-1',
    storageProvider: 'supabase',
    storagePath: 'ord-1/photo-1.jpg',
    objectKey: key,
    sizeBytes: 16,
    deletionStatus: 'active',
    deleteScheduledAt: null,
    deletedAt: null,
    deletionError: null,
  });

  // Transition to Delivered at T0
  await scheduleOrderMediaDeletion({ orderId: 'ord-1', now: t0 }, h.repo);
  const ord = h.orders.get('ord-1')!;
  assert.equal(ord.mediaDeletionStatus, 'scheduled');
  assert.equal(ord.mediaDeleteScheduledAt?.toISOString(), '2026-06-03T10:00:00.000Z');

  // At T0 + 47h59m: nothing should be deleted
  const before48h = new Date('2026-06-03T09:59:00Z');
  const earlyRun = await processDueMediaDeletions({ now: before48h, repo: h.repo, storage: h.storage });
  assert.equal(earlyRun.deletedFiles, 0);
  assert.equal(h.s3Objects.has(key), true);

  // At T0 + 48h01m: photo deleted, S3 object removed, log written, order row retained
  const after48h = new Date('2026-06-03T10:01:00Z');
  const dueRun = await processDueMediaDeletions({ now: after48h, repo: h.repo, storage: h.storage });
  assert.equal(dueRun.deletedFiles, 1);
  assert.equal(h.s3Objects.has(key), false);
  assert.equal(h.photos.get('ph-1')?.deletionStatus, 'deleted');
  assert.equal(h.orders.get('ord-1')?.mediaDeletionStatus, 'deleted');
  assert.ok(h.logs.some((l) => l.status === 'deleted' && l.objectKey === key));
});

test('Reopening a Delivered order cancels scheduled deletion and re-delivery starts a fresh 48h countdown', async () => {
  const h = createInMemoryRetentionHarness();
  const t0 = new Date('2026-06-01T10:00:00Z');
  const key = 'orders/ord-2/photo-2.jpg';
  h.s3Objects.set(key, Buffer.from('photo-2'));
  h.orders.set('ord-2', {
    id: 'ord-2',
    orderNumber: 'GHM-260002',
    status: 'Delivered',
    mediaDeletionStatus: 'none',
    mediaDeleteScheduledAt: null,
    mediaDeletedAt: null,
  });
  h.photos.set('ph-2', {
    id: 'ph-2',
    orderId: 'ord-2',
    storageProvider: 'supabase',
    storagePath: 'ord-2/photo-2.jpg',
    objectKey: key,
    sizeBytes: 120,
    deletionStatus: 'active',
    deleteScheduledAt: null,
    deletedAt: null,
    deletionError: null,
  });

  await scheduleOrderMediaDeletion({ orderId: 'ord-2', now: t0 }, h.repo);

  // Order reopened -> cancel deletion
  h.orders.get('ord-2')!.status = 'Reprocessing';
  await cancelOrderMediaDeletion({ orderId: 'ord-2' }, h.repo);
  assert.equal(h.orders.get('ord-2')?.mediaDeletionStatus, 'cancelled');
  assert.equal(h.photos.get('ph-2')?.deletionStatus, 'active');

  // Even after original T0 + 50h, photo MUST NOT be deleted
  const tOldPlus50h = new Date('2026-06-03T12:00:00Z');
  const runWhileReopened = await processDueMediaDeletions({ now: tOldPlus50h, repo: h.repo, storage: h.storage });
  assert.equal(runWhileReopened.deletedFiles, 0);
  assert.equal(h.s3Objects.has(key), true);

  // Re-delivered at T1 -> starts fresh 48h countdown from T1
  const t1 = new Date('2026-06-04T08:00:00Z');
  await scheduleOrderMediaDeletion({ orderId: 'ord-2', now: t1 }, h.repo);
  assert.equal(
    h.orders.get('ord-2')?.mediaDeleteScheduledAt?.toISOString(),
    computeMediaDeleteScheduledAt(t1, 48).toISOString(),
  );

  const beforeT1Plus48 = new Date('2026-06-06T07:55:00Z');
  const earlyT1 = await processDueMediaDeletions({ now: beforeT1Plus48, repo: h.repo, storage: h.storage });
  assert.equal(earlyT1.deletedFiles, 0);
  assert.equal(h.s3Objects.has(key), true);

  const afterT1Plus48 = new Date('2026-06-06T08:05:00Z');
  const finalRun = await processDueMediaDeletions({ now: afterT1Plus48, repo: h.repo, storage: h.storage });
  assert.equal(finalRun.deletedFiles, 1);
  assert.equal(h.s3Objects.has(key), false);
});

test('Storage failure logs error, avoids marking deleted, and succeeds on retry', async () => {
  const h = createInMemoryRetentionHarness();
  const t0 = new Date('2026-06-01T00:00:00Z');
  const key = 'orders/ord-3/photo-3.jpg';
  h.s3Objects.set(key, Buffer.from('retry-bytes'));
  h.orders.set('ord-3', {
    id: 'ord-3',
    orderNumber: 'GHM-260003',
    status: 'Delivered',
    mediaDeletionStatus: 'none',
    mediaDeleteScheduledAt: null,
    mediaDeletedAt: null,
  });
  h.photos.set('ph-3', {
    id: 'ph-3',
    orderId: 'ord-3',
    storageProvider: 'supabase',
    storagePath: 'ord-3/photo-3.jpg',
    objectKey: key,
    sizeBytes: 256,
    deletionStatus: 'active',
    deleteScheduledAt: null,
    deletedAt: null,
    deletionError: null,
  });

  await scheduleOrderMediaDeletion({ orderId: 'ord-3', now: t0 }, h.repo);
  h.setFailNextDelete(key);

  const firstAttemptAt = new Date('2026-06-03T01:00:00Z');
  const failRun = await processDueMediaDeletions({ now: firstAttemptAt, repo: h.repo, storage: h.storage });
  assert.equal(failRun.failedFiles, 1);
  assert.equal(failRun.deletedFiles, 0);
  assert.equal(h.photos.get('ph-3')?.deletionStatus, 'failed');
  assert.equal(h.orders.get('ord-3')?.mediaDeletionStatus, 'failed');
  assert.equal(h.s3Objects.has(key), true);
  assert.ok(h.logs.some((l) => l.status === 'failed' && l.errorMessage?.includes('SIMULATED_SUPABASE_STORAGE_OUTAGE')));

  // Retry after 20 minutes backoff succeeds
  const retryAt = new Date('2026-06-03T01:20:00Z');
  const retryRun = await processDueMediaDeletions({ now: retryAt, repo: h.repo, storage: h.storage });
  assert.equal(retryRun.failedFiles, 0);
  assert.equal(retryRun.deletedFiles, 1);
  assert.equal(h.photos.get('ph-3')?.deletionStatus, 'deleted');
  assert.equal(h.s3Objects.has(key), false);
});

test('Shared objectKey reference guard prevents premature deletion until zero active refs remain', async () => {
  const h = createInMemoryRetentionHarness();
  const sharedKey = 'orders/shared/garment.jpg';
  h.s3Objects.set(sharedKey, Buffer.from('shared-object'));

  h.orders.set('ord-a', {
    id: 'ord-a',
    orderNumber: 'GHM-A',
    status: 'Delivered',
    mediaDeletionStatus: 'none',
    mediaDeleteScheduledAt: null,
    mediaDeletedAt: null,
  });
  h.orders.set('ord-b', {
    id: 'ord-b',
    orderNumber: 'GHM-B',
    status: 'In Progress',
    mediaDeletionStatus: 'none',
    mediaDeleteScheduledAt: null,
    mediaDeletedAt: null,
  });

  h.photos.set('ph-a', {
    id: 'ph-a',
    orderId: 'ord-a',
    storageProvider: 'supabase',
    storagePath: sharedKey,
    objectKey: sharedKey,
    sizeBytes: 500,
    deletionStatus: 'active',
    deleteScheduledAt: null,
    deletedAt: null,
    deletionError: null,
  });
  h.photos.set('ph-b', {
    id: 'ph-b',
    orderId: 'ord-b',
    storageProvider: 'supabase',
    storagePath: sharedKey,
    objectKey: sharedKey,
    sizeBytes: 500,
    deletionStatus: 'active',
    deleteScheduledAt: null,
    deletedAt: null,
    deletionError: null,
  });

  const t0 = new Date('2026-06-01T00:00:00Z');
  await scheduleOrderMediaDeletion({ orderId: 'ord-a', now: t0 }, h.repo);
  const run1 = await processDueMediaDeletions({
    now: new Date('2026-06-03T01:00:00Z'),
    repo: h.repo,
    storage: h.storage,
  });
  assert.equal(run1.deletedFiles, 0);
  // S3 object MUST STILL EXIST because ph-b on active ord-b references it
  assert.equal(h.s3Objects.has(sharedKey), true);
  assert.ok(h.logs.some((l) => l.status === 'skipped' && l.orderId === 'ord-a'));

  // Now deliver ord-b and pass 48h -> last ref gone, underlying object deleted!
  await scheduleOrderMediaDeletion({ orderId: 'ord-b', now: t0 }, h.repo);
  const run2 = await processDueMediaDeletions({
    now: new Date('2026-06-03T02:00:00Z'),
    repo: h.repo,
    storage: h.storage,
  });
  assert.equal(run2.deletedFiles, 1);
  assert.equal(h.s3Objects.has(sharedKey), false);
});

test('RBAC restricts retention-hour configuration exclusively to SUPER_ADMIN', () => {
  assert.equal(hasPermission(['SUPER_ADMIN'], 'media.retention_config'), true);
  assert.equal(hasPermission(['ADMIN'], 'media.retention_config'), false);
  assert.equal(hasPermission(['MANAGER'], 'media.retention_config'), false);
  assert.equal(hasPermission(['RECEPTION'], 'media.retention_config'), false);
  assert.equal(hasPermission(['CUSTOMER'], 'media.retention_config'), false);

  assert.equal(hasPermission(['ADMIN'], 'media.manage'), true);
  assert.equal(hasPermission(['RECEPTION'], 'media.read'), true);
  assert.equal(hasPermission(['RECEPTION'], 'media.manage'), false);
});

test('WhatsApp config detection, HMAC-SHA256 webhook verification, Ready template rendering & phone masking', () => {
  const prevToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const prevPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  delete process.env.WHATSAPP_ACCESS_TOKEN;
  delete process.env.WHATSAPP_PHONE_NUMBER_ID;

  const unconfigured = getWhatsAppConfig();
  assert.equal(unconfigured.isConfigured, false);
  assert.ok(unconfigured.missingFields.includes('WHATSAPP_ACCESS_TOKEN'));

  if (prevToken !== undefined) process.env.WHATSAPP_ACCESS_TOKEN = prevToken;
  if (prevPhoneId !== undefined) process.env.WHATSAPP_PHONE_NUMBER_ID = prevPhoneId;

  const secret = 'test_meta_app_secret_123';
  const rawBody = Buffer.from(JSON.stringify({ entry: [{ id: 'waba_1' }] }), 'utf8');
  const sig = `sha256=${crypto.createHmac('sha256', secret).update(rawBody).digest('hex')}`;
  assert.equal(verifyMetaWebhookSignature(rawBody, sig, secret), true);
  assert.equal(verifyMetaWebhookSignature(rawBody, 'sha256=deadbeef', secret), false);

  const readyText = buildReadyWhatsAppText({
    customerName: 'أحمد حسن',
    orderNumber: 'GHM-261234',
    readyAtLabel: 'اليوم 06:00 مساءً',
    trackUrl: 'https://ghaymalaundary.store/track-order/GHM-261234',
  });
  assert.ok(readyText.includes('GHM-261234'));
  assert.ok(readyText.includes('أحمد حسن'));

  assert.equal(maskPhoneNumber('+9647701234589'), '+964 *** *** 89');
  assert.equal(matchesOrderPhoneVerification('+9647701234589', '07701234589'), true);
  assert.equal(matchesOrderPhoneVerification('+9647701234589', '4589'), true);
  assert.equal(matchesOrderPhoneVerification('+9647701234589', '9999'), false);
});

test('Tracking stage normalization and strict cross-customer access isolation', () => {
  assert.equal(mapOrderStatusToTrackingStage('New'), 'RECEIVED');
  assert.equal(mapOrderStatusToTrackingStage('Pickup Scheduled'), 'RECEIVED');
  assert.equal(mapOrderStatusToTrackingStage('In Progress'), 'PROCESSING');
  assert.equal(mapOrderStatusToTrackingStage('Quality Inspection'), 'PROCESSING');
  assert.equal(mapOrderStatusToTrackingStage('Ready'), 'READY');
  assert.equal(mapOrderStatusToTrackingStage('Out for Delivery'), 'READY');
  assert.equal(mapOrderStatusToTrackingStage('Delivered'), 'DELIVERED');
  assert.equal(mapOrderStatusToTrackingStage('Cancelled'), 'CANCELLED');

  const customerA = { profileId: 'p1', customerId: 'cust-A', roles: ['CUSTOMER'] as const };
  const customerB = { profileId: 'p2', customerId: 'cust-B', roles: ['CUSTOMER'] as const };
  const orderA = { customerId: 'cust-A' };

  assert.equal(canAccessOrder({ ...customerA, roles: ['CUSTOMER'] }, orderA), true);
  assert.equal(canAccessOrder({ ...customerB, roles: ['CUSTOMER'] }, orderA), false);

  assert.equal(
    isMediaDueForDeletion({
      orderStatus: 'Ready',
      deleteScheduledAt: new Date('2026-06-01T00:00:00Z'),
      deletionStatus: 'scheduled',
      now: new Date('2026-06-05T00:00:00Z'),
    }),
    false,
  );
  assert.equal(
    isMediaDueForDeletion({
      orderStatus: 'Delivered',
      deleteScheduledAt: new Date('2026-06-03T00:00:00Z'),
      deletionStatus: 'scheduled',
      now: new Date('2026-06-03T00:01:00Z'),
    }),
    true,
  );
});

test('toIdempotentPgDdl converts Drizzle SQL migrations into safe re-runnable DDL statements', () => {
  assert.equal(
    toIdempotentPgDdl('CREATE TABLE "whatsapp_settings" ("id" uuid PRIMARY KEY);'),
    'CREATE TABLE IF NOT EXISTS "whatsapp_settings" ("id" uuid PRIMARY KEY);',
  );
  assert.equal(
    toIdempotentPgDdl('CREATE UNIQUE INDEX "idx_u" ON "t" ("c");'),
    'CREATE UNIQUE INDEX IF NOT EXISTS "idx_u" ON "t" ("c");',
  );
  assert.equal(
    toIdempotentPgDdl('CREATE INDEX "idx_n" ON "t" ("c");'),
    'CREATE INDEX IF NOT EXISTS "idx_n" ON "t" ("c");',
  );
  assert.equal(
    toIdempotentPgDdl('ALTER TABLE "customer_notifications" ADD COLUMN "event_key" text;'),
    'ALTER TABLE "customer_notifications" ADD COLUMN IF NOT EXISTS "event_key" text;',
  );
  const constraintSql = toIdempotentPgDdl(
    'ALTER TABLE "orders" ADD CONSTRAINT "orders_fk" FOREIGN KEY ("x") REFERENCES "y"("id");',
  );
  assert.match(constraintSql, /EXCEPTION\s+WHEN duplicate_object THEN NULL;/);

  const stmts = extractIdempotentStatementsFromSql(
    'CREATE TABLE "a" ("id" int);\n--> statement-breakpoint\nALTER TABLE "a" ADD COLUMN "b" text;',
  );
  assert.equal(stmts.length, 2);
  assert.equal(stmts[0], 'CREATE TABLE IF NOT EXISTS "a" ("id" int);');
  assert.equal(stmts[1], 'ALTER TABLE "a" ADD COLUMN IF NOT EXISTS "b" text;');
});

