import { and, asc, eq, isNull, lte, ne, or } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  mediaDeletionJobs,
  mediaDeletionLogs,
  orderPhotos,
  orders,
  whatsappSettings,
} from '../../../src/db/schema.ts';
import {
  computeMediaDeleteScheduledAt,
  DEFAULT_MEDIA_RETENTION_HOURS,
} from '../../../src/utils/domainRules.ts';
import { defaultMediaStorageAdapter, type MediaStorageAdapter } from '../../utils/objectStorage.ts';

export interface RetentionOrderRecord {
  id: string;
  orderNumber: string;
  status: string;
  mediaDeletionStatus: string;
}

export interface RetentionPhotoRecord {
  id: string;
  orderId: string;
  storageProvider: string;
  bucketName?: string | null;
  storagePath: string;
  objectKey: string | null;
  sizeBytes: number;
  deletionStatus: string;
  deleteScheduledAt: Date | null;
}

export interface RetentionJobRecord {
  id: string;
  orderId: string;
  scheduledFor: Date;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
}

export interface MediaRetentionRepository {
  getRetentionConfig(): Promise<{ retentionHours: number; autoDeleteMediaEnabled: boolean }>;
  getOrderById(orderId: string): Promise<RetentionOrderRecord | null>;
  markOrderDeliveredRetention(params: {
    orderId: string;
    deliveredAt: Date;
    deliveredByProfileId?: string | null;
    deliveredByName?: string | null;
    scheduledFor: Date;
  }): Promise<void>;
  markOrderRetentionCancelled(orderId: string): Promise<void>;
  upsertPendingDeletionJob(params: { orderId: string; scheduledFor: Date }): Promise<string>;
  cancelDeletionJobByOrderId(orderId: string): Promise<void>;
  scheduleOrderPhotosForDeletion(orderId: string, scheduledFor: Date): Promise<void>;
  restoreOrderPhotosActive(orderId: string): Promise<void>;
  claimDueJobs(now: Date): Promise<RetentionJobRecord[]>;
  getOrderPhotosForDeletion(orderId: string): Promise<RetentionPhotoRecord[]>;
  countActiveReferencesToObjectKey(objectKey: string, excludePhotoId: string): Promise<number>;
  markPhotoDeleted(photoId: string, deletedAt: Date): Promise<void>;
  markPhotoFailed(photoId: string, errorMessage: string): Promise<void>;
  completeOrderMediaDeletion(orderId: string, deletedAt: Date): Promise<void>;
  markOrderMediaFailed(orderId: string): Promise<void>;
  markJobCompleted(jobId: string, completedAt: Date): Promise<void>;
  markJobFailedAttempt(params: {
    jobId: string;
    attempts: number;
    maxAttempts: number;
    errorMessage: string;
    nextScheduledFor: Date;
  }): Promise<void>;
  writeDeletionLog(entry: {
    jobId?: string | null;
    orderId?: string | null;
    orderPhotoId?: string | null;
    objectKey: string;
    storageProvider: string;
    freedBytes: number;
    status: 'deleted' | 'skipped' | 'failed' | 'cancelled';
    errorMessage?: string | null;
    executedBy: string;
  }): Promise<void>;
}

export const drizzleMediaRetentionRepo: MediaRetentionRepository = {
  async getRetentionConfig() {
    const [row] = await db
      .select()
      .from(whatsappSettings)
      .where(eq(whatsappSettings.settingKey, 'default'))
      .limit(1);
    return {
      retentionHours: row?.mediaRetentionHours ?? DEFAULT_MEDIA_RETENTION_HOURS,
      autoDeleteMediaEnabled: row?.autoDeleteMediaEnabled ?? true,
    };
  },

  async getOrderById(orderId) {
    const [row] = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        status: orders.status,
        mediaDeletionStatus: orders.mediaDeletionStatus,
      })
      .from(orders)
      .where(eq(orders.id, orderId));
    return row ?? null;
  },

  async markOrderDeliveredRetention({
    orderId,
    deliveredAt,
    deliveredByProfileId,
    deliveredByName,
    scheduledFor,
  }) {
    await db
      .update(orders)
      .set({
        deliveredAt,
        deliveredByProfileId: deliveredByProfileId ?? null,
        deliveredByName: deliveredByName ?? null,
        mediaDeleteScheduledAt: scheduledFor,
        mediaDeletionStatus: 'scheduled',
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));
  },

  async markOrderRetentionCancelled(orderId) {
    await db
      .update(orders)
      .set({
        mediaDeleteScheduledAt: null,
        mediaDeletionStatus: 'cancelled',
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));
  },

  async upsertPendingDeletionJob({ orderId, scheduledFor }) {
    const [row] = await db
      .insert(mediaDeletionJobs)
      .values({
        orderId,
        scheduledFor,
        status: 'pending',
        attempts: 0,
        lastError: null,
        lockedAt: null,
        completedAt: null,
      })
      .onConflictDoUpdate({
        target: mediaDeletionJobs.orderId,
        set: {
          scheduledFor,
          status: 'pending',
          attempts: 0,
          lastError: null,
          lockedAt: null,
          completedAt: null,
          updatedAt: new Date(),
        },
      })
      .returning({ id: mediaDeletionJobs.id });
    return row.id;
  },

  async cancelDeletionJobByOrderId(orderId) {
    await db
      .update(mediaDeletionJobs)
      .set({
        status: 'cancelled',
        lockedAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(mediaDeletionJobs.orderId, orderId),
          ne(mediaDeletionJobs.status, 'completed'),
        ),
      );
  },

  async scheduleOrderPhotosForDeletion(orderId, scheduledFor) {
    await db
      .update(orderPhotos)
      .set({
        deleteScheduledAt: scheduledFor,
        deletionStatus: 'scheduled',
        deletionError: null,
      })
      .where(
        and(
          eq(orderPhotos.orderId, orderId),
          ne(orderPhotos.deletionStatus, 'deleted'),
        ),
      );
  },

  async restoreOrderPhotosActive(orderId) {
    await db
      .update(orderPhotos)
      .set({
        deleteScheduledAt: null,
        deletionStatus: 'active',
        deletionError: null,
      })
      .where(
        and(
          eq(orderPhotos.orderId, orderId),
          ne(orderPhotos.deletionStatus, 'deleted'),
        ),
      );
  },

  async claimDueJobs(now) {
    // Also recover stale locks older than 30 minutes
    const staleLockBefore = new Date(now.getTime() - 30 * 60 * 1000);
    const candidates = await db
      .select()
      .from(mediaDeletionJobs)
      .where(
        and(
          eq(mediaDeletionJobs.status, 'pending'),
          lte(mediaDeletionJobs.scheduledFor, now),
          or(isNull(mediaDeletionJobs.lockedAt), lte(mediaDeletionJobs.lockedAt, staleLockBefore)),
        ),
      )
      .orderBy(asc(mediaDeletionJobs.scheduledFor))
      .limit(50);

    const claimed: RetentionJobRecord[] = [];
    for (const job of candidates) {
      const [locked] = await db
        .update(mediaDeletionJobs)
        .set({
          status: 'processing',
          lockedAt: now,
          updatedAt: now,
        })
        .where(
          and(
            eq(mediaDeletionJobs.id, job.id),
            eq(mediaDeletionJobs.status, 'pending'),
          ),
        )
        .returning();
      if (locked) {
        claimed.push(locked);
      }
    }
    return claimed;
  },

  async getOrderPhotosForDeletion(orderId) {
    return db
      .select({
        id: orderPhotos.id,
        orderId: orderPhotos.orderId,
        storageProvider: orderPhotos.storageProvider,
        bucketName: orderPhotos.bucketName,
        storagePath: orderPhotos.storagePath,
        objectKey: orderPhotos.objectKey,
        sizeBytes: orderPhotos.sizeBytes,
        deletionStatus: orderPhotos.deletionStatus,
        deleteScheduledAt: orderPhotos.deleteScheduledAt,
      })
      .from(orderPhotos)
      .where(
        and(
          eq(orderPhotos.orderId, orderId),
          ne(orderPhotos.deletionStatus, 'deleted'),
        ),
      );
  },

  async countActiveReferencesToObjectKey(objectKey, excludePhotoId) {
    const rows = await db
      .select({ id: orderPhotos.id })
      .from(orderPhotos)
      .where(
        and(
          eq(orderPhotos.objectKey, objectKey),
          ne(orderPhotos.id, excludePhotoId),
          ne(orderPhotos.deletionStatus, 'deleted'),
        ),
      );
    return rows.length;
  },

  async markPhotoDeleted(photoId, deletedAt) {
    await db
      .update(orderPhotos)
      .set({
        deletionStatus: 'deleted',
        deletedAt,
        deletionError: null,
      })
      .where(eq(orderPhotos.id, photoId));
  },

  async markPhotoFailed(photoId, errorMessage) {
    await db
      .update(orderPhotos)
      .set({
        deletionStatus: 'failed',
        deletionError: errorMessage,
      })
      .where(eq(orderPhotos.id, photoId));
  },

  async completeOrderMediaDeletion(orderId, deletedAt) {
    await db
      .update(orders)
      .set({
        mediaDeletionStatus: 'deleted',
        mediaDeletedAt: deletedAt,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));
  },

  async markOrderMediaFailed(orderId) {
    await db
      .update(orders)
      .set({
        mediaDeletionStatus: 'failed',
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId));
  },

  async markJobCompleted(jobId, completedAt) {
    await db
      .update(mediaDeletionJobs)
      .set({
        status: 'completed',
        completedAt,
        lockedAt: null,
        lastError: null,
        updatedAt: completedAt,
      })
      .where(eq(mediaDeletionJobs.id, jobId));
  },

  async markJobFailedAttempt({ jobId, attempts, maxAttempts, errorMessage, nextScheduledFor }) {
    const exhausted = attempts >= maxAttempts;
    await db
      .update(mediaDeletionJobs)
      .set({
        status: exhausted ? 'failed' : 'pending',
        attempts,
        lastError: errorMessage,
        scheduledFor: exhausted ? undefined : nextScheduledFor,
        lockedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(mediaDeletionJobs.id, jobId));
  },

  async writeDeletionLog(entry) {
    await db.insert(mediaDeletionLogs).values({
      jobId: entry.jobId ?? null,
      orderId: entry.orderId ?? null,
      orderPhotoId: entry.orderPhotoId ?? null,
      objectKey: entry.objectKey,
      storageProvider: entry.storageProvider,
      freedBytes: entry.freedBytes,
      status: entry.status,
      errorMessage: entry.errorMessage ?? null,
      executedBy: entry.executedBy,
    });
  },
};

export async function scheduleOrderMediaDeletion(
  params: {
    orderId: string;
    deliveredByProfileId?: string | null;
    deliveredByName?: string | null;
    now?: Date;
  },
  repo: MediaRetentionRepository = drizzleMediaRetentionRepo,
) {
  const config = await repo.getRetentionConfig();
  const deliveredAt = params.now ?? new Date();
  const scheduledFor = computeMediaDeleteScheduledAt(deliveredAt, config.retentionHours);

  await repo.markOrderDeliveredRetention({
    orderId: params.orderId,
    deliveredAt,
    deliveredByProfileId: params.deliveredByProfileId,
    deliveredByName: params.deliveredByName,
    scheduledFor,
  });

  if (config.autoDeleteMediaEnabled) {
    await repo.upsertPendingDeletionJob({ orderId: params.orderId, scheduledFor });
    await repo.scheduleOrderPhotosForDeletion(params.orderId, scheduledFor);
  }

  return {
    orderId: params.orderId,
    deliveredAt,
    scheduledFor,
    retentionHours: config.retentionHours,
    autoDeleteMediaEnabled: config.autoDeleteMediaEnabled,
  };
}

export async function cancelOrderMediaDeletion(
  params: {
    orderId: string;
    reason?: string;
    executedBy?: string;
  },
  repo: MediaRetentionRepository = drizzleMediaRetentionRepo,
) {
  await repo.cancelDeletionJobByOrderId(params.orderId);
  await repo.markOrderRetentionCancelled(params.orderId);
  await repo.restoreOrderPhotosActive(params.orderId);
  await repo.writeDeletionLog({
    orderId: params.orderId,
    objectKey: `order:${params.orderId}`,
    storageProvider: 'system',
    freedBytes: 0,
    status: 'cancelled',
    errorMessage: params.reason ?? 'تم إلغاء الحذف المجدول بسبب إعادة فتح الطلب أو تغيير حالته عن تم التسليم',
    executedBy: params.executedBy ?? 'system_lifecycle',
  });
}

let inMemoryJobRunLock = false;

export async function processDueMediaDeletions(
  options: {
    now?: Date;
    executedBy?: string;
    repo?: MediaRetentionRepository;
    storage?: MediaStorageAdapter;
    ignoreConfigToggle?: boolean;
  } = {},
) {
  if (inMemoryJobRunLock) {
    return { skippedDueToLock: true, processedJobs: 0, deletedFiles: 0, failedFiles: 0 };
  }

  inMemoryJobRunLock = true;
  const repo = options.repo ?? drizzleMediaRetentionRepo;
  const storage = options.storage ?? defaultMediaStorageAdapter;
  const now = options.now ?? new Date();
  const executedBy = options.executedBy ?? 'system_scheduler';

  let processedJobs = 0;
  let deletedFiles = 0;
  let failedFiles = 0;
  let skippedJobs = 0;

  try {
    const config = await repo.getRetentionConfig();
    if (!config.autoDeleteMediaEnabled && !options.ignoreConfigToggle) {
      return { skippedDueToLock: false, autoDeleteDisabled: true, processedJobs: 0, deletedFiles: 0, failedFiles: 0 };
    }

    const dueJobs = await repo.claimDueJobs(now);

    for (const job of dueJobs) {
      processedJobs += 1;
      const order = await repo.getOrderById(job.orderId);

      // Guard: ONLY delete when order currently remains Delivered AND scheduled time has passed
      if (!order || order.status !== 'Delivered' || now.getTime() < new Date(job.scheduledFor).getTime()) {
        await repo.cancelDeletionJobByOrderId(job.orderId);
        await repo.restoreOrderPhotosActive(job.orderId);
        await repo.writeDeletionLog({
          jobId: job.id,
          orderId: job.orderId,
          objectKey: `order:${job.orderId}`,
          storageProvider: 'system',
          freedBytes: 0,
          status: 'skipped',
          errorMessage: !order
            ? 'الطلب غير موجود'
            : `تم تخطي الحذف لأن حالة الطلب الحالية (${order.status}) ليست تم التسليم`,
          executedBy,
        });
        skippedJobs += 1;
        continue;
      }

      const photos = await repo.getOrderPhotosForDeletion(order.id);
      let jobFailureCount = 0;
      let lastErrorMessage = '';

      for (const photo of photos) {
        const key = photo.objectKey || photo.storagePath;
        const provider = (photo.storageProvider === 'supabase' ? 'supabase' : 'local') as 'supabase' | 'local';
        try {
          // Reference-count check: never delete an underlying object still used by another active record
          const activeRefs = await repo.countActiveReferencesToObjectKey(key, photo.id);
          if (activeRefs > 0) {
            await repo.markPhotoDeleted(photo.id, now);
            await repo.writeDeletionLog({
              jobId: job.id,
              orderId: order.id,
              orderPhotoId: photo.id,
              objectKey: key,
              storageProvider: provider,
              freedBytes: 0,
              status: 'skipped',
              errorMessage: `تم الاحتفاظ بالملف لأن هناك ${activeRefs} مرجعاً نشطاً آخر يشير إليه`,
              executedBy,
            });
            continue;
          }

          await storage.deleteObject({ provider, objectKey: key, bucketName: photo.bucketName ?? null });
          await repo.markPhotoDeleted(photo.id, now);
          await repo.writeDeletionLog({
            jobId: job.id,
            orderId: order.id,
            orderPhotoId: photo.id,
            objectKey: key,
            storageProvider: provider,
            freedBytes: photo.sizeBytes,
            status: 'deleted',
            executedBy,
          });
          deletedFiles += 1;
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : 'Object deletion error';
          jobFailureCount += 1;
          failedFiles += 1;
          lastErrorMessage = msg;
          await repo.markPhotoFailed(photo.id, msg);
          await repo.writeDeletionLog({
            jobId: job.id,
            orderId: order.id,
            orderPhotoId: photo.id,
            objectKey: key,
            storageProvider: provider,
            freedBytes: 0,
            status: 'failed',
            errorMessage: msg,
            executedBy,
          });
        }
      }

      if (jobFailureCount === 0) {
        await repo.markJobCompleted(job.id, now);
        await repo.completeOrderMediaDeletion(order.id, now);
      } else {
        const nextRetry = new Date(now.getTime() + 15 * 60 * 1000);
        await repo.markOrderMediaFailed(order.id);
        await repo.markJobFailedAttempt({
          jobId: job.id,
          attempts: job.attempts + 1,
          maxAttempts: job.maxAttempts,
          errorMessage: lastErrorMessage,
          nextScheduledFor: nextRetry,
        });
      }
    }

    return {
      skippedDueToLock: false,
      processedJobs,
      skippedJobs,
      deletedFiles,
      failedFiles,
    };
  } finally {
    inMemoryJobRunLock = false;
  }
}

export function startMediaRetentionScheduler(): () => void {
  const initialTimer = setTimeout(() => {
    void processDueMediaDeletions().catch((err) => {
      console.warn('Initial media retention check skipped:', err instanceof Error ? err.message : err);
    });
  }, 15_000);

  const interval = setInterval(() => {
    void processDueMediaDeletions().catch((err) => {
      console.warn('Hourly media retention scheduler error:', err instanceof Error ? err.message : err);
    });
  }, 60 * 60 * 1000);

  if (typeof interval.unref === 'function') interval.unref();
  if (typeof initialTimer.unref === 'function') initialTimer.unref();

  return () => {
    clearTimeout(initialTimer);
    clearInterval(interval);
  };
}
