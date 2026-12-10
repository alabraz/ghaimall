import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  customerNotifications,
  customers,
  mediaDeletionJobs,
  mediaDeletionLogs,
  orderPhotos,
  orders,
  whatsappMessages,
  whatsappSettings,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { getSupabaseStorageStatus } from '../../utils/objectStorage.ts';
import {
  DEFAULT_MEDIA_RETENTION_HOURS,
  hasPermission,
  maskPhoneNumber,
} from '../../../src/utils/domainRules.ts';
import {
  cancelOrderMediaDeletion,
  processDueMediaDeletions,
} from '../media/mediaRetention.service.ts';
import { getWhatsAppConfig } from '../whatsapp/whatsapp.config.ts';
import { getOrCreateWhatsAppSettings } from '../whatsapp/whatsapp.service.ts';
import { WHATSAPP_TEMPLATES } from '../whatsapp/whatsapp.templates.ts';

export const communicationMediaRouter = Router();

communicationMediaRouter.use(requireAuth);

communicationMediaRouter.get('/overview', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canReadMedia = hasPermission(actor.roles, 'media.read');
  const canReadWa = hasPermission(actor.roles, 'whatsapp.read');
  const canReadNotifs = hasPermission(actor.roles, 'notifications.read');

  if (!canReadMedia && !canReadWa && !canReadNotifs) {
    return res.status(403).json({ error: 'صلاحيات غير كافية لعرض مركز التواصل والوسائط' });
  }

  try {
    const storageCfg = getSupabaseStorageStatus();
    const waCfg = getWhatsAppConfig();
    const settings = await getOrCreateWhatsAppSettings();
    const isSuperAdmin = actor.roles.includes('SUPER_ADMIN');
    const canRevealPhone =
      isSuperAdmin ||
      hasPermission(actor.roles, 'whatsapp.manage') ||
      hasPermission(actor.roles, 'customers.read');

    const allPhotos = canReadMedia
      ? await db.select().from(orderPhotos).orderBy(desc(orderPhotos.createdAt))
      : [];

    const jobs = canReadMedia
      ? await db
          .select({
            job: mediaDeletionJobs,
            orderNumber: orders.orderNumber,
            orderStatus: orders.status,
            deliveredAt: orders.deliveredAt,
          })
          .from(mediaDeletionJobs)
          .innerJoin(orders, eq(mediaDeletionJobs.orderId, orders.id))
          .orderBy(desc(mediaDeletionJobs.scheduledFor))
          .limit(60)
      : [];

    const deletionLogs = canReadMedia
      ? await db
          .select({
            log: mediaDeletionLogs,
            orderNumber: orders.orderNumber,
          })
          .from(mediaDeletionLogs)
          .leftJoin(orders, eq(mediaDeletionLogs.orderId, orders.id))
          .orderBy(desc(mediaDeletionLogs.createdAt))
          .limit(80)
      : [];

    const rawMessages = canReadWa
      ? await db
          .select({
            msg: whatsappMessages,
            orderNumber: orders.orderNumber,
            customerName: customers.fullName,
          })
          .from(whatsappMessages)
          .leftJoin(orders, eq(whatsappMessages.orderId, orders.id))
          .leftJoin(customers, eq(whatsappMessages.customerId, customers.id))
          .orderBy(desc(whatsappMessages.createdAt))
          .limit(100)
      : [];

    const recentNotifs =
      canReadNotifs || canReadWa
        ? await db
            .select({
              notif: customerNotifications,
              orderNumber: orders.orderNumber,
              customerName: customers.fullName,
            })
            .from(customerNotifications)
            .leftJoin(orders, eq(customerNotifications.orderId, orders.id))
            .leftJoin(customers, eq(customerNotifications.customerId, customers.id))
            .orderBy(desc(customerNotifications.createdAt))
            .limit(80)
        : [];

    const activePhotos = allPhotos.filter((p) => p.deletionStatus === 'active');
    const scheduledPhotos = allPhotos.filter((p) => p.deletionStatus === 'scheduled');
    const deletedPhotos = allPhotos.filter((p) => p.deletionStatus === 'deleted');
    const failedPhotos = allPhotos.filter((p) => p.deletionStatus === 'failed');

    const totalStorageBytesActive = allPhotos
      .filter((p) => p.deletionStatus !== 'deleted')
      .reduce((sum, p) => sum + p.sizeBytes, 0);
    const freedStorageBytes = deletionLogs
      .filter((l) => l.log.status === 'deleted')
      .reduce((sum, l) => sum + l.log.freedBytes, 0);

    return res.json({
      permissions: {
        isSuperAdmin,
        canManageMedia: hasPermission(actor.roles, 'media.manage'),
        canEditRetentionHours: isSuperAdmin,
        canManageWhatsapp: hasPermission(actor.roles, 'whatsapp.manage'),
        canRevealPhone,
      },
      storageStatus: {
        s3Configured: storageCfg.isConfigured,
        supabaseConfigured: storageCfg.isConfigured,
        bucketName: storageCfg.isConfigured ? storageCfg.orderBucket : null,
        modeLabel: storageCfg.isConfigured ? 'Supabase Storage (order-media)' : 'Local Private Fallback',
      },
      mediaStats: {
        totalCount: allPhotos.length,
        activeCount: activePhotos.length,
        scheduledCount: scheduledPhotos.length,
        deletedCount: deletedPhotos.length,
        failedCount: failedPhotos.length,
        totalStorageBytesActive,
        freedStorageBytes,
      },
      mediaJobs: jobs.map((j) => ({
        ...j.job,
        orderNumber: j.orderNumber,
        orderStatus: j.orderStatus,
        deliveredAt: j.deliveredAt,
        photoCount: allPhotos.filter((p) => p.orderId === j.job.orderId).length,
      })),
      deletionLogs: deletionLogs.map((l) => ({
        ...l.log,
        orderNumber: l.orderNumber,
      })),
      whatsappStatus: {
        isConfigured: waCfg.isConfigured,
        statusLabel: waCfg.isConfigured ? 'Configured' : 'WhatsApp API: Not Configured',
        missingFields: waCfg.missingFields,
        graphApiVersion: waCfg.graphApiVersion,
        templates: WHATSAPP_TEMPLATES,
      },
      settings,
      notifications: recentNotifs.map((r) => ({
        ...r.notif,
        orderNumber: r.orderNumber,
        customerName: r.customerName,
      })),
      messageLogs: rawMessages.map((r) => ({
        ...r.msg,
        phoneNumberMasked: maskPhoneNumber(r.msg.phoneNumber),
        // Never leak unmasked raw phone numbers unless explicitly requested & audited via reveal endpoint
        phoneNumber: undefined,
        orderNumber: r.orderNumber,
        customerName: r.customerName,
      })),
    });
  } catch (err) {
    console.error('Communication & Media overview failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل بيانات مركز التواصل والوسائط' });
  }
});

const settingsUpdateSchema = z.object({
  autoSendOnReady: z.boolean().optional(),
  autoSendEvents: z.record(z.string(), z.boolean()).optional(),
  selectedTemplateKey: z.string().min(2).max(64).optional(),
  customReadyMessageAr: z.string().max(1500).nullable().optional(),
  autoDeleteMediaEnabled: z.boolean().optional(),
  mediaRetentionHours: z.number().int().min(1).max(720).optional(),
});

communicationMediaRouter.put('/settings', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!hasPermission(actor.roles, 'whatsapp.manage') && !hasPermission(actor.roles, 'media.manage')) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل إعدادات التواصل والوسائط' });
  }

  const parsed = settingsUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الإعدادات غير صالحة', details: parsed.error.flatten() });
  }

  const current = await getOrCreateWhatsAppSettings();
  const data = parsed.data;

  // Strict security rule: ONLY SUPER_ADMIN may change mediaRetentionHours
  if (
    typeof data.mediaRetentionHours === 'number' &&
    data.mediaRetentionHours !== (current?.mediaRetentionHours ?? DEFAULT_MEDIA_RETENTION_HOURS) &&
    !actor.roles.includes('SUPER_ADMIN')
  ) {
    return res.status(403).json({
      error: 'تعديل مدة الاحتفاظ بالصور محصور بصلاحية المدير العام (SUPER_ADMIN) فقط.',
    });
  }

  const [updated] = await db
    .update(whatsappSettings)
    .set({
      autoSendOnReady: data.autoSendOnReady ?? current.autoSendOnReady,
      autoSendEvents: data.autoSendEvents ?? current.autoSendEvents,
      selectedTemplateKey: data.selectedTemplateKey ?? current.selectedTemplateKey,
      customReadyMessageAr:
        data.customReadyMessageAr !== undefined ? data.customReadyMessageAr : current.customReadyMessageAr,
      autoDeleteMediaEnabled: data.autoDeleteMediaEnabled ?? current.autoDeleteMediaEnabled,
      mediaRetentionHours: data.mediaRetentionHours ?? current.mediaRetentionHours,
      updatedByProfileId: actor.profileId,
      updatedAt: new Date(),
    })
    .where(eq(whatsappSettings.settingKey, 'default'))
    .returning();

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPDATE_COMM_MEDIA_SETTINGS',
    targetTable: 'whatsapp_settings',
    targetId: updated.id,
    metadata: {
      autoSendOnReady: updated.autoSendOnReady,
      autoDeleteMediaEnabled: updated.autoDeleteMediaEnabled,
      mediaRetentionHours: updated.mediaRetentionHours,
    },
    ipAddress: req.ip,
  });

  return res.json({ settings: updated });
});

communicationMediaRouter.post('/messages/:messageId/reveal-phone', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canReveal =
    actor.roles.includes('SUPER_ADMIN') ||
    hasPermission(actor.roles, 'whatsapp.manage') ||
    hasPermission(actor.roles, 'customers.read');

  if (!canReveal) {
    return res.status(403).json({ error: 'غير مصرح لك بكشف رقم الهاتف الكامل' });
  }

  const [msg] = await db
    .select()
    .from(whatsappMessages)
    .where(eq(whatsappMessages.id, req.params.messageId));
  if (!msg) return res.status(404).json({ error: 'السجل غير موجود' });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REVEAL_WHATSAPP_PHONE',
    targetTable: 'whatsapp_messages',
    targetId: msg.id,
    metadata: { orderId: msg.orderId },
    ipAddress: req.ip,
  });

  return res.json({ messageId: msg.id, phoneNumber: msg.phoneNumber });
});

communicationMediaRouter.post(
  '/media/run-cleanup',
  requirePermission('media.manage'),
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    const summary = await processDueMediaDeletions({
      executedBy: `manual_admin:${actor.fullName}`,
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RUN_MEDIA_CLEANUP_JOB',
      targetTable: 'media_deletion_jobs',
      metadata: summary,
      ipAddress: req.ip,
    });

    return res.json(summary);
  },
);

communicationMediaRouter.post(
  '/media/jobs/:orderId/retry',
  requirePermission('media.manage'),
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    const [job] = await db
      .select()
      .from(mediaDeletionJobs)
      .where(eq(mediaDeletionJobs.orderId, req.params.orderId));

    if (!job) return res.status(404).json({ error: 'مهمة حذف الوسائط غير موجودة لهذا الطلب' });

    const [order] = await db.select().from(orders).where(eq(orders.id, job.orderId));
    if (!order || order.status !== 'Delivered') {
      return res.status(400).json({
        error: 'لا يمكن إعادة محاولة الحذف لطلب غير مكتمل التسليم (Delivered)',
      });
    }

    await db
      .update(mediaDeletionJobs)
      .set({
        status: 'pending',
        lockedAt: null,
        lastError: null,
        updatedAt: new Date(),
      })
      .where(eq(mediaDeletionJobs.id, job.id));

    const summary = await processDueMediaDeletions({
      executedBy: `retry_admin:${actor.fullName}`,
      ignoreConfigToggle: true,
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RETRY_MEDIA_DELETION_JOB',
      targetTable: 'media_deletion_jobs',
      targetId: job.id,
      metadata: { orderId: job.orderId, summary },
      ipAddress: req.ip,
    });

    return res.json({ retried: true, summary });
  },
);

communicationMediaRouter.post(
  '/media/jobs/:orderId/cancel',
  requirePermission('media.manage'),
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    await cancelOrderMediaDeletion({
      orderId: req.params.orderId,
      reason: `تم إلغاء الحذف يدوياً بواسطة ${actor.fullName}`,
      executedBy: `cancel_admin:${actor.fullName}`,
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'CANCEL_MEDIA_DELETION_JOB',
      targetTable: 'media_deletion_jobs',
      targetId: req.params.orderId,
      ipAddress: req.ip,
    });

    return res.json({ cancelled: true });
  },
);
