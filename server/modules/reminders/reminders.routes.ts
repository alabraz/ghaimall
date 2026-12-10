import { Router } from 'express';
import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  customerReminders,
  customers,
  orders,
  reminderDispatchLogs,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { RECURRENCE_RULES, REMINDER_TYPES } from '../../../src/utils/domainRules.ts';
import {
  dispatchSingleReminder,
  getAllReminderChannelCapabilities,
  processDueCustomerReminders,
} from './reminders.service.ts';

export const remindersAdminRouter = Router();

remindersAdminRouter.use(requireAuth);

remindersAdminRouter.get('/', requirePermission('notifications.read'), async (_req, res) => {
  try {
    const rows = await db
      .select({
        reminder: customerReminders,
        customerName: customers.fullName,
        customerPhone: customers.primaryPhone,
        orderNumber: orders.orderNumber,
        orderStatus: orders.status,
        orderPaymentStatus: orders.paymentStatus,
      })
      .from(customerReminders)
      .leftJoin(customers, eq(customerReminders.customerId, customers.id))
      .leftJoin(orders, eq(customerReminders.orderId, orders.id))
      .orderBy(desc(customerReminders.createdAt))
      .limit(150);

    const logs = await db
      .select()
      .from(reminderDispatchLogs)
      .orderBy(desc(reminderDispatchLogs.createdAt))
      .limit(200);

    const customerList = await db
      .select({
        id: customers.id,
        fullName: customers.fullName,
        primaryPhone: customers.primaryPhone,
        email: customers.email,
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
        paymentStatus: orders.paymentStatus,
        remainingIqd: orders.remainingIqd,
      })
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(120);

    return res.json({
      reminders: rows.map((r) => ({
        ...r.reminder,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        orderNumber: r.orderNumber,
        orderStatus: r.orderStatus,
        orderPaymentStatus: r.orderPaymentStatus,
        logs: logs.filter((l) => l.reminderId === r.reminder.id),
      })),
      customers: customerList,
      orders: recentOrders,
      channelCapabilities: getAllReminderChannelCapabilities(),
    });
  } catch (err) {
    console.error('Load reminders failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل التذكيرات المجدولة' });
  }
});

const reminderSchema = z.object({
  customerId: z.string().uuid(),
  orderId: z.string().uuid().optional().nullable(),
  phoneNumber: z.string().trim().max(30).optional().nullable(),
  email: z.string().trim().max(120).optional().nullable(),
  reminderType: z.enum(REMINDER_TYPES),
  titleAr: z.string().trim().min(2).max(160),
  titleEn: z.string().trim().max(160).optional(),
  bodyAr: z.string().trim().min(2).max(800),
  bodyEn: z.string().trim().max(800).optional(),
  channels: z.array(z.enum(['in_site', 'web_push', 'whatsapp', 'email'])).min(1),
  scheduledFor: z.string().min(6),
  recurrenceRule: z.enum(RECURRENCE_RULES).default('none'),
  recurrenceUntil: z.string().optional().nullable(),
  idempotencyKey: z.string().trim().max(120).optional(),
});

remindersAdminRouter.post('/', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = reminderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التذكير غير مكتملة أو غير صالحة' });
  }

  const d = parsed.data;
  const scheduledDate = new Date(d.scheduledFor);
  if (Number.isNaN(scheduledDate.getTime())) {
    return res.status(400).json({ error: 'وقت الجدولة غير صالح' });
  }

  const [cust] = await db.select().from(customers).where(eq(customers.id, d.customerId)).limit(1);
  if (!cust) {
    return res.status(404).json({ error: 'العميل غير موجود' });
  }

  const idempotencyKey =
    d.idempotencyKey?.trim() || `rem_${d.customerId}_${scheduledDate.getTime()}_${crypto.randomUUID().slice(0, 8)}`;

  try {
    const [created] = await db
      .insert(customerReminders)
      .values({
        customerId: cust.id,
        profileId: cust.profileId ?? null,
        orderId: d.orderId ?? null,
        phoneNumber: d.phoneNumber?.trim() || cust.primaryPhone,
        email: d.email?.trim() || cust.email || null,
        reminderType: d.reminderType,
        titleAr: d.titleAr,
        titleEn: d.titleEn?.trim() || d.titleAr,
        bodyAr: d.bodyAr,
        bodyEn: d.bodyEn?.trim() || d.bodyAr,
        channelsJson: d.channels,
        scheduledFor: scheduledDate,
        recurrenceRule: d.recurrenceRule,
        recurrenceUntil: d.recurrenceUntil ? new Date(d.recurrenceUntil) : null,
        status: 'scheduled',
        idempotencyKey,
        createdByProfileId: actor.profileId,
      })
      .onConflictDoNothing({ target: customerReminders.idempotencyKey })
      .returning();

    if (!created) {
      return res.status(409).json({ error: 'تم تسجيل هذا التذكير مسبقاً (حماية من التكرار)' });
    }

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'REMINDER_CREATE',
      targetTable: 'customer_reminders',
      targetId: created.id,
      metadata: {
        reminderType: d.reminderType,
        channels: d.channels,
        scheduledFor: scheduledDate.toISOString(),
        recurrenceRule: d.recurrenceRule,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json({ reminder: created });
  } catch (err) {
    console.error('Create reminder failed:', err);
    return res.status(500).json({ error: 'تعذر حفظ التذكير المجدول' });
  }
});

const patchReminderSchema = z.object({
  titleAr: z.string().trim().min(2).max(160).optional(),
  bodyAr: z.string().trim().min(2).max(800).optional(),
  scheduledFor: z.string().optional(),
  channels: z.array(z.enum(['in_site', 'web_push', 'whatsapp', 'email'])).min(1).optional(),
  recurrenceRule: z.enum(RECURRENCE_RULES).optional(),
});

remindersAdminRouter.patch('/:id', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = patchReminderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التعديل غير صالحة' });
  }
  const [existing] = await db
    .select()
    .from(customerReminders)
    .where(eq(customerReminders.id, req.params.id))
    .limit(1);
  if (!existing) return res.status(404).json({ error: 'التذكير غير موجود' });

  const [updated] = await db
    .update(customerReminders)
    .set({
      titleAr: parsed.data.titleAr ?? existing.titleAr,
      bodyAr: parsed.data.bodyAr ?? existing.bodyAr,
      scheduledFor: parsed.data.scheduledFor ? new Date(parsed.data.scheduledFor) : existing.scheduledFor,
      channelsJson: parsed.data.channels ?? existing.channelsJson,
      recurrenceRule: parsed.data.recurrenceRule ?? existing.recurrenceRule,
      updatedAt: new Date(),
    })
    .where(eq(customerReminders.id, existing.id))
    .returning();

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REMINDER_UPDATE',
    targetTable: 'customer_reminders',
    targetId: updated.id,
    ipAddress: req.ip,
  });

  return res.json({ reminder: updated });
});

remindersAdminRouter.post('/:id/pause', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [updated] = await db
    .update(customerReminders)
    .set({ status: 'paused', updatedAt: new Date() })
    .where(eq(customerReminders.id, req.params.id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'التذكير غير موجود' });
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REMINDER_PAUSE',
    targetTable: 'customer_reminders',
    targetId: updated.id,
    ipAddress: req.ip,
  });
  return res.json({ reminder: updated });
});

remindersAdminRouter.post('/:id/resume', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [updated] = await db
    .update(customerReminders)
    .set({ status: 'scheduled', updatedAt: new Date() })
    .where(eq(customerReminders.id, req.params.id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'التذكير غير موجود' });
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REMINDER_RESUME',
    targetTable: 'customer_reminders',
    targetId: updated.id,
    ipAddress: req.ip,
  });
  return res.json({ reminder: updated });
});

remindersAdminRouter.post('/:id/cancel', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [updated] = await db
    .update(customerReminders)
    .set({
      status: 'cancelled',
      cancelledAt: new Date(),
      skipReason: 'تم الإلغاء يدوياً من لوحة الإدارة',
      updatedAt: new Date(),
    })
    .where(eq(customerReminders.id, req.params.id))
    .returning();
  if (!updated) return res.status(404).json({ error: 'التذكير غير موجود' });
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REMINDER_CANCEL',
    targetTable: 'customer_reminders',
    targetId: updated.id,
    ipAddress: req.ip,
  });
  return res.json({ reminder: updated });
});

remindersAdminRouter.post('/:id/retry', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const result = await dispatchSingleReminder(req.params.id);
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'REMINDER_RETRY',
    targetTable: 'customer_reminders',
    targetId: req.params.id,
    metadata: result,
    ipAddress: req.ip,
  });
  return res.json(result);
});

remindersAdminRouter.post('/run-due', requirePermission('notifications.manage'), async (req: AuthRequest, res) => {
  const result = await processDueCustomerReminders();
  await writeAuditLog({
    actorProfileId: req.actor!.profileId,
    actorEmail: req.actor!.email,
    actorRole: req.actor!.roles.join(','),
    action: 'REMINDER_RUN_DUE',
    targetTable: 'customer_reminders',
    metadata: result,
    ipAddress: req.ip,
  });
  return res.json(result);
});
