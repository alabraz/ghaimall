import { Router } from 'express';
import { desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  customerNotifications,
  customers,
  orders,
  pushSubscriptions,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { NOTIFICATION_TYPES } from '../../../src/utils/domainRules.ts';
import {
  cancelScheduledNotification,
  createAndDispatchNotifications,
  getPushRuntimeStatus,
  processDueScheduledNotifications,
  retryNotificationDispatch,
} from './notifications.service.ts';
import { getWhatsAppConfig } from '../whatsapp/whatsapp.config.ts';

export const notificationsAdminRouter = Router();

notificationsAdminRouter.use(requireAuth);

notificationsAdminRouter.get('/', requirePermission('notifications.read'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        notification: customerNotifications,
        customerName: customers.fullName,
        customerPhone: customers.primaryPhone,
        orderNumber: orders.orderNumber,
      })
      .from(customerNotifications)
      .leftJoin(customers, eq(customerNotifications.customerId, customers.id))
      .leftJoin(orders, eq(customerNotifications.orderId, orders.id))
      .orderBy(desc(customerNotifications.createdAt))
      .limit(120);

    const customerList = await db
      .select({
        id: customers.id,
        fullName: customers.fullName,
        primaryPhone: customers.primaryPhone,
        customerCode: customers.customerCode,
      })
      .from(customers)
      .orderBy(desc(customers.createdAt))
      .limit(200);

    const recentOrders = await db
      .select({
        id: orders.id,
        orderNumber: orders.orderNumber,
        customerId: orders.customerId,
        status: orders.status,
      })
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(100);

    const [{ count: activePushCount }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.isActive, true));

    const pushStatus = getPushRuntimeStatus();
    const waStatus = getWhatsAppConfig();

    const flattened = rows.map((r) => ({
      ...r.notification,
      customerName: r.customerName,
      customerPhone: r.customerPhone,
      orderNumber: r.orderNumber,
    }));

    return res.json({
      notifications: flattened,
      customers: customerList,
      orders: recentOrders,
      capabilities: {
        inSiteActive: true,
        webPushConfigured: pushStatus.webPushConfigured,
        activePushSubscriptions: Number(activePushCount || 0),
        whatsappConfigured: waStatus.isConfigured,
      },
    });
  } catch (err) {
    console.error('Admin load notifications failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل سجل الإشعارات' });
  }
});

const createNotifSchema = z.object({
  targetMode: z.enum(['single', 'multi', 'all']),
  customerIds: z.array(z.string().uuid()).optional(),
  orderId: z.string().uuid().optional().nullable(),
  notificationType: z.enum(NOTIFICATION_TYPES).default('ADMIN_NOTICE'),
  priority: z.enum(['normal', 'high', 'urgent']).default('normal'),
  titleAr: z.string().trim().min(2).max(160),
  titleEn: z.string().trim().max(160).optional(),
  bodyAr: z.string().trim().min(2).max(800),
  bodyEn: z.string().trim().max(800).optional(),
  actionUrl: z.string().trim().max(260).optional().nullable(),
  scheduledFor: z.string().optional().nullable(),
  sendWebPush: z.boolean().default(false),
});

notificationsAdminRouter.post('/', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = createNotifSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الإشعار غير مكتملة أو غير صالحة' });
  }

  const d = parsed.data;
  const scheduledDate = d.scheduledFor ? new Date(d.scheduledFor) : null;
  if (d.scheduledFor && (!scheduledDate || Number.isNaN(scheduledDate.getTime()))) {
    return res.status(400).json({ error: 'تاريخ/وقت الجدولة غير صالح' });
  }

  try {
    const result = await createAndDispatchNotifications({
      targetMode: d.targetMode,
      customerIds: d.customerIds,
      orderId: d.orderId ?? null,
      notificationType: d.notificationType,
      priority: d.priority,
      titleAr: d.titleAr,
      titleEn: d.titleEn?.trim() || d.titleAr,
      bodyAr: d.bodyAr,
      bodyEn: d.bodyEn?.trim() || d.bodyAr,
      actionUrl: d.actionUrl ?? null,
      scheduledFor: scheduledDate,
      sendWebPush: d.sendWebPush,
      createdByProfileId: actor.profileId,
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: result.scheduled ? 'NOTIFICATION_SCHEDULE' : 'NOTIFICATION_DISPATCH',
      targetTable: 'customer_notifications',
      targetId: result.broadcastGroupId || result.notifications[0]?.id || null,
      metadata: {
        targetMode: d.targetMode,
        createdCount: result.createdCount,
        notificationType: d.notificationType,
        priority: d.priority,
        sendWebPush: d.sendWebPush,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json(result);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'NO_TARGET_CUSTOMERS') {
      return res.status(400).json({ error: 'يرجى تحديد عميل واحد على الأقل للإرسال' });
    }
    console.error('Create notification failed:', err);
    return res.status(500).json({ error: 'تعذر إرسال أو جدولة الإشعار' });
  }
});

notificationsAdminRouter.post('/:id/cancel', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const updated = await cancelScheduledNotification(req.params.id);
  if (!updated) {
    return res.status(404).json({ error: 'الإشعار غير موجود أو تم إرساله مسبقاً' });
  }
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'NOTIFICATION_CANCEL',
    targetTable: 'customer_notifications',
    targetId: updated.id,
    ipAddress: req.ip,
  });
  return res.json({ notification: updated });
});

notificationsAdminRouter.post('/:id/retry', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const updated = await retryNotificationDispatch(req.params.id);
  if (!updated) {
    return res.status(404).json({ error: 'تعذر إعادة إرسال الإشعار' });
  }
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'NOTIFICATION_RETRY',
    targetTable: 'customer_notifications',
    targetId: updated.id,
    ipAddress: req.ip,
  });
  return res.json({ notification: updated });
});

notificationsAdminRouter.post('/process-due', requirePermission('notifications.manage'), async (_req, res) => {
  const result = await processDueScheduledNotifications();
  return res.json(result);
});
