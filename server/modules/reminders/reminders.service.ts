import crypto from 'node:crypto';
import { and, asc, desc, eq, inArray, lte } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  customerNotifications,
  customerReminders,
  customers,
  notificationPreferences,
  orders,
  reminderDispatchLogs,
} from '../../../src/db/schema.ts';
import {
  computeNextRecurrenceDate,
  evaluateReminderEligibility,
} from '../../../src/utils/domainRules.ts';
import { dispatchWebPushForTarget, getPushRuntimeStatus } from '../notifications/notifications.service.ts';
import { getWhatsAppConfig } from '../whatsapp/whatsapp.config.ts';
import { sendWhatsAppMessage } from '../whatsapp/whatsapp.service.ts';

export interface EmailRuntimeStatus {
  isConfigured: boolean;
  host: string | null;
}

export function getEmailRuntimeStatus(): EmailRuntimeStatus {
  const host = (process.env.SMTP_HOST || '').trim();
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || '').trim();
  return {
    isConfigured: Boolean(host && user && pass),
    host: host || null,
  };
}

export async function cancelOrderReminders(orderId: string, reason: string) {
  const now = new Date();
  const cancelled = await db
    .update(customerReminders)
    .set({
      status: 'cancelled',
      skipReason: reason,
      cancelledAt: now,
      updatedAt: now,
    })
    .where(
      and(
        eq(customerReminders.orderId, orderId),
        inArray(customerReminders.status, ['scheduled', 'paused']),
      ),
    )
    .returning({ id: customerReminders.id });
  return cancelled.length;
}

export async function skipPaidOrderFinancialReminders(orderId: string) {
  const now = new Date();
  const skipped = await db
    .update(customerReminders)
    .set({
      status: 'skipped',
      skipReason: 'تم سداد مبلغ الطلب بالكامل؛ تم إيقاف تذكير الدفعة المتبقية تلقائياً.',
      updatedAt: now,
    })
    .where(
      and(
        eq(customerReminders.orderId, orderId),
        inArray(customerReminders.status, ['scheduled', 'paused']),
        inArray(customerReminders.reminderType, ['balance_due', 'unpaid_invoice']),
      ),
    )
    .returning({ id: customerReminders.id });
  return skipped.length;
}

export async function dispatchSingleReminder(
  reminderId: string,
  now: Date = new Date(),
): Promise<{ status: string; skippedReason?: string | null; error?: string | null }> {
  const [rem] = await db
    .select()
    .from(customerReminders)
    .where(eq(customerReminders.id, reminderId))
    .limit(1);
  if (!rem) return { status: 'not_found' };

  const [cust] = rem.customerId
    ? await db.select().from(customers).where(eq(customers.id, rem.customerId)).limit(1)
    : [undefined];
  const [pref] = rem.customerId
    ? await db
        .select()
        .from(notificationPreferences)
        .where(eq(notificationPreferences.customerId, rem.customerId))
        .limit(1)
    : [undefined];
  const [ord] = rem.orderId
    ? await db.select().from(orders).where(eq(orders.id, rem.orderId)).limit(1)
    : [undefined];

  const eligibility = evaluateReminderEligibility({
    reminderType: rem.reminderType,
    orderStatus: ord?.status ?? null,
    orderPaymentStatus: ord?.paymentStatus ?? null,
    orderRemainingIqd: ord?.remainingIqd ?? null,
    marketingOptIn: pref?.marketingOptIn ?? true,
  });

  if (!eligibility.eligible) {
    await db
      .update(customerReminders)
      .set({
        status: ord?.status === 'Cancelled' ? 'cancelled' : 'skipped',
        skipReason: eligibility.skipReason,
        cancelledAt: ord?.status === 'Cancelled' ? now : rem.cancelledAt,
        updatedAt: now,
      })
      .where(eq(customerReminders.id, rem.id));

    await db.insert(reminderDispatchLogs).values({
      reminderId: rem.id,
      channel: 'in_site',
      status: 'skipped',
      errorMessage: eligibility.skipReason,
    });

    return { status: 'skipped', skippedReason: eligibility.skipReason };
  }

  const channels = Array.isArray(rem.channelsJson) && rem.channelsJson.length > 0 ? rem.channelsJson : ['in_site'];
  let successCount = 0;
  let failureCount = 0;
  let lastError: string | null = null;
  const actionUrl = ord ? `/track-order/${ord.orderNumber}?token=${ord.qrToken}` : '/portal';

  for (const ch of channels) {
    if (ch === 'in_site') {
      try {
        await db
          .insert(customerNotifications)
          .values({
            customerId: rem.customerId ?? null,
            profileId: rem.profileId ?? cust?.profileId ?? null,
            orderId: rem.orderId ?? null,
            eventKey: `rem:${rem.id}:${rem.attempts + 1}`,
            notificationType: 'REMINDER',
            priority: 'high',
            status: 'UNREAD',
            titleAr: rem.titleAr,
            titleEn: rem.titleEn,
            bodyAr: rem.bodyAr,
            bodyEn: rem.bodyEn,
            channel: 'in_app',
            deliveryStatus: 'sent',
            dispatchedAt: now,
            attempts: 1,
            actionUrl,
          })
          .onConflictDoNothing({ target: customerNotifications.eventKey });

        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'in_site',
          status: 'sent',
          providerRef: `in_site:${rem.id}`,
        });
        successCount += 1;
      } catch (err: unknown) {
        failureCount += 1;
        lastError = err instanceof Error ? err.message : 'In-site notification error';
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'in_site',
          status: 'failed',
          errorMessage: lastError,
        });
      }
    } else if (ch === 'web_push') {
      const pushRes = await dispatchWebPushForTarget({
        customerId: rem.customerId,
        profileId: rem.profileId ?? cust?.profileId ?? null,
        title: rem.titleAr,
        body: rem.bodyAr,
        actionUrl,
        tag: `reminder-${rem.id}`,
      });
      if (pushRes.notConfigured) {
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'web_push',
          status: 'not_configured',
          errorMessage: pushRes.lastError,
        });
      } else if (pushRes.sent > 0) {
        successCount += 1;
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'web_push',
          status: 'sent',
          providerRef: `sent:${pushRes.sent}`,
        });
      } else {
        failureCount += 1;
        lastError = pushRes.lastError || 'لا يوجد اشتراك Web Push نشط';
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'web_push',
          status: pushRes.attempted === 0 ? 'skipped' : 'failed',
          errorMessage: lastError,
        });
      }
    } else if (ch === 'whatsapp') {
      const targetPhone = rem.phoneNumber || cust?.primaryPhone || '';
      const waConfig = getWhatsAppConfig();
      if (!waConfig.isConfigured) {
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'whatsapp',
          status: 'not_configured',
          errorMessage: 'Meta WhatsApp Cloud API غير مربوط حالياً على الخادم.',
        });
      } else if (pref?.whatsappOptIn === false) {
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'whatsapp',
          status: 'skipped',
          errorMessage: 'العميل أوقف إشعارات واتساب الاختيارية.',
        });
      } else if (!targetPhone) {
        failureCount += 1;
        lastError = 'رقم هاتف العميل غير متوفر';
        await db.insert(reminderDispatchLogs).values({
          reminderId: rem.id,
          channel: 'whatsapp',
          status: 'failed',
          errorMessage: lastError,
        });
      } else {
        const waRes = await sendWhatsAppMessage({
          customerId: rem.customerId ?? undefined,
          orderId: rem.orderId ?? undefined,
          phoneNumber: targetPhone,
          messageType: 'text',
          eventType: `reminder:${rem.reminderType}`,
          idempotencyKey: `rem_wa:${rem.id}:${rem.attempts + 1}`,
          customText: `${rem.titleAr}\n${rem.bodyAr}`,
        });
        if (waRes.status === 'sent' || waRes.status === 'delivered') {
          successCount += 1;
          await db.insert(reminderDispatchLogs).values({
            reminderId: rem.id,
            channel: 'whatsapp',
            status: 'sent',
            providerRef: (waRes as { providerMessageId?: string }).providerMessageId || 'meta_cloud',
          });
        } else {
          failureCount += 1;
          lastError = (waRes as { error?: string }).error || `WhatsApp status: ${waRes.status}`;
          await db.insert(reminderDispatchLogs).values({
            reminderId: rem.id,
            channel: 'whatsapp',
            status: waRes.status === 'not_configured' ? 'not_configured' : 'failed',
            errorMessage: lastError,
          });
        }
      }
    } else if (ch === 'email') {
      const emailStatus = getEmailRuntimeStatus();
      await db.insert(reminderDispatchLogs).values({
        reminderId: rem.id,
        channel: 'email',
        status: emailStatus.isConfigured ? 'skipped' : 'not_configured',
        errorMessage: emailStatus.isConfigured
          ? 'قالب البريد يحتاج ربط مزود SMTP للإرسال الخارجي.'
          : 'خادم البريد الإلكتروني (SMTP_HOST / SMTP_USER / SMTP_PASS) غير مضبوط بعد.',
      });
    }
  }

  let nextStatus = 'sent';
  if (successCount > 0 && failureCount > 0) nextStatus = 'partial';
  else if (successCount === 0 && failureCount > 0) nextStatus = 'failed';

  const nextRecurrence =
    nextStatus !== 'failed'
      ? computeNextRecurrenceDate(rem.scheduledFor, rem.recurrenceRule, rem.recurrenceUntil)
      : null;

  await db
    .update(customerReminders)
    .set({
      status: nextStatus,
      attempts: rem.attempts + 1,
      lastError,
      lastDispatchedAt: now,
      nextRunAt: nextRecurrence,
      updatedAt: now,
    })
    .where(eq(customerReminders.id, rem.id));

  // Spawn next recurring scheduled reminder cleanly so dispatch audit logs stay immutable
  if (nextRecurrence) {
    await db
      .insert(customerReminders)
      .values({
        customerId: rem.customerId,
        profileId: rem.profileId,
        orderId: rem.orderId,
        phoneNumber: rem.phoneNumber,
        email: rem.email,
        reminderType: rem.reminderType,
        titleAr: rem.titleAr,
        titleEn: rem.titleEn,
        bodyAr: rem.bodyAr,
        bodyEn: rem.bodyEn,
        channelsJson: rem.channelsJson,
        scheduledFor: nextRecurrence,
        recurrenceRule: rem.recurrenceRule,
        recurrenceUntil: rem.recurrenceUntil,
        status: 'scheduled',
        idempotencyKey: `rec_${rem.id}_${nextRecurrence.toISOString()}_${crypto.randomUUID().slice(0, 6)}`,
        createdByProfileId: rem.createdByProfileId,
      })
      .onConflictDoNothing({ target: customerReminders.idempotencyKey });
  }

  return { status: nextStatus, error: lastError };
}

let dueRemindersLock = false;

export async function processDueCustomerReminders(now: Date = new Date()) {
  if (dueRemindersLock) return { processed: 0, skipped: true };
  dueRemindersLock = true;
  let processed = 0;

  try {
    const due = await db
      .select()
      .from(customerReminders)
      .where(
        and(
          eq(customerReminders.status, 'scheduled'),
          lte(customerReminders.scheduledFor, now),
        ),
      )
      .orderBy(asc(customerReminders.scheduledFor))
      .limit(50);

    for (const rem of due) {
      const [claimed] = await db
        .update(customerReminders)
        .set({ status: 'processing', updatedAt: now })
        .where(and(eq(customerReminders.id, rem.id), eq(customerReminders.status, 'scheduled')))
        .returning({ id: customerReminders.id });
      if (!claimed) continue;

      await dispatchSingleReminder(rem.id, now);
      processed += 1;
    }

    return { processed, skipped: false };
  } finally {
    dueRemindersLock = false;
  }
}

export function getAllReminderChannelCapabilities() {
  const push = getPushRuntimeStatus();
  const wa = getWhatsAppConfig();
  const email = getEmailRuntimeStatus();
  return {
    in_site: { configured: true, labelAr: 'تنبيه داخل الموقع (نشط)', labelEn: 'In-Site Alert (Active)' },
    web_push: {
      configured: push.webPushConfigured,
      labelAr: push.webPushConfigured ? 'إشعار المتصفح Push (مفعل)' : 'إشعار المتصفح Push (يتطلب مفاتيح VAPID)',
      labelEn: push.webPushConfigured ? 'Browser Push (Active)' : 'Browser Push (VAPID keys needed)',
    },
    whatsapp: {
      configured: wa.isConfigured,
      labelAr: wa.isConfigured ? 'واتساب الرسمي (مربوط)' : 'واتساب الرسمي (بانتظار مفاتيح Meta API)',
      labelEn: wa.isConfigured ? 'Official WhatsApp API (Active)' : 'Official WhatsApp API (Pending Keys)',
    },
    email: {
      configured: email.isConfigured,
      labelAr: email.isConfigured ? 'البريد الإلكتروني (مربوط)' : 'البريد الإلكتروني (يتطلب إعداد SMTP)',
      labelEn: email.isConfigured ? 'Email SMTP (Active)' : 'Email (SMTP setup required)',
    },
  };
}
