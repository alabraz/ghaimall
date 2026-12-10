import { eq } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  customerNotifications,
  customers,
  notificationPreferences,
} from '../../../src/db/schema.ts';
import {
  buildReadyWhatsAppText,
  formatBaghdadDateTime,
  shouldTriggerMediaDeletionOnTransition,
} from '../../../src/utils/domainRules.ts';
import {
  cancelOrderMediaDeletion,
  scheduleOrderMediaDeletion,
} from '../media/mediaRetention.service.ts';
import { getOrCreateWhatsAppSettings, sendWhatsAppMessage } from '../whatsapp/whatsapp.service.ts';
import { dispatchWebPushForTarget } from '../notifications/notifications.service.ts';
import { cancelOrderReminders } from '../reminders/reminders.service.ts';

export interface OrderLifecycleOrderSnapshot {
  id: string;
  orderNumber: string;
  customerId: string;
  qrToken: string;
  expectedReadyAt: Date | null;
}

export async function handleOrderStatusTransitionSideEffects(params: {
  order: OrderLifecycleOrderSnapshot;
  previousStatus: string | null | undefined;
  nextStatus: string;
  actorProfileId?: string | null;
  actorName?: string | null;
  appUrl?: string;
}) {
  const { order, previousStatus, nextStatus, actorProfileId, actorName } = params;

  // 1. Media Retention Lifecycle: ONLY Delivered triggers 48h countdown; Ready never deletes!
  const mediaAction = shouldTriggerMediaDeletionOnTransition(previousStatus, nextStatus);
  let mediaRetentionResult: unknown = null;
  if (mediaAction === 'schedule') {
    mediaRetentionResult = await scheduleOrderMediaDeletion({
      orderId: order.id,
      deliveredByProfileId: actorProfileId ?? null,
      deliveredByName: actorName ?? null,
    });
  } else if (mediaAction === 'cancel') {
    await cancelOrderMediaDeletion({
      orderId: order.id,
      reason: `تم إلغاء جدولة الحذف التلقائي للوسائط بعد تغيير حالة الطلب من Delivered إلى ${nextStatus}`,
      executedBy: actorName || 'system_lifecycle',
    });
    mediaRetentionResult = { cancelled: true };
  }

  let cancelledRemindersCount = 0;
  if (nextStatus === 'Cancelled' || nextStatus === 'Returned') {
    cancelledRemindersCount = await cancelOrderReminders(
      order.id,
      `تم إلغاء التذكير تلقائياً بعد تحول حالة الطلب إلى ${nextStatus}`,
    );
  }

  // 2. Auto Ready Completion Notifications (In-App always + WhatsApp Cloud API if enabled)
  let readyNotificationResult: {
    inAppCreated: boolean;
    whatsappStatus?: string;
    whatsappDeduplicated?: boolean;
  } | null = null;

  if (nextStatus === 'Ready' && previousStatus !== 'Ready') {
    const [cust] = await db.select().from(customers).where(eq(customers.id, order.customerId));
    const [prefs] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.customerId, order.customerId))
      .limit(1);

    const readyAtLabel = order.expectedReadyAt
      ? formatBaghdadDateTime(order.expectedReadyAt, 'ar')
      : 'جاهز للاستلام الآن';
    const baseAppUrl = (params.appUrl || process.env.APP_URL || 'https://ghaymalaundary.store').replace(/\/+$/, '');
    const trackUrl = `${baseAppUrl}/track-order/${encodeURIComponent(order.orderNumber)}?token=${encodeURIComponent(order.qrToken)}`;
    const eventKey = `order_ready:${order.id}`;

    let inAppCreated = false;
    if (prefs?.inAppEnabled !== false) {
      const titleAr = `طلبك جاهز للتسليم (${order.orderNumber})`;
      const bodyAr = `مرحباً ${cust?.fullName || 'عميلنا العزيز'}، اكتمل تجهيز طلبكم رقم ${order.orderNumber} في غيمة لوندري وهو جاهز للتسليم الآن.`;
      const actionUrl = `/track-order/${order.orderNumber}?token=${order.qrToken}`;
      const inserted = await db
        .insert(customerNotifications)
        .values({
          customerId: order.customerId,
          profileId: cust?.profileId ?? null,
          orderId: order.id,
          eventKey,
          notificationType: 'ORDER_READY',
          priority: 'high',
          status: 'UNREAD',
          titleAr,
          titleEn: `Your Order is Ready (${order.orderNumber})`,
          bodyAr,
          bodyEn: `Order ${order.orderNumber} is now ready for delivery or pickup.`,
          channel: 'in_app',
          deliveryStatus: 'sent',
          dispatchedAt: new Date(),
          attempts: 1,
          actionUrl,
          createdByProfileId: actorProfileId ?? null,
        })
        .onConflictDoNothing({ target: customerNotifications.eventKey })
        .returning({ id: customerNotifications.id });
      inAppCreated = inserted.length > 0;

      if (inAppCreated && prefs?.webPushEnabled !== false) {
        await dispatchWebPushForTarget({
          customerId: order.customerId,
          profileId: cust?.profileId ?? null,
          title: titleAr,
          body: bodyAr,
          actionUrl,
          tag: `ready-${order.id}`,
        }).catch(() => {});
      }
    }

    const waSettings = await getOrCreateWhatsAppSettings();
    const readyAutoEnabled =
      Boolean(waSettings?.autoSendOnReady) &&
      (waSettings?.autoSendEvents?.order_ready ?? true) &&
      (prefs?.whatsappOptIn ?? true);

    if (readyAutoEnabled && cust?.primaryPhone) {
      const customText = buildReadyWhatsAppText({
        customerName: cust.fullName,
        orderNumber: order.orderNumber,
        readyAtLabel,
        trackUrl,
        customTemplateAr: waSettings.customReadyMessageAr,
      });

      try {
        const waRes = await sendWhatsAppMessage({
          customerId: order.customerId,
          orderId: order.id,
          phoneNumber: cust.primaryPhone,
          messageType: 'template',
          templateKey: 'order_ready',
          eventType: 'order_ready',
          idempotencyKey: `whatsapp_ready:${order.id}`,
          variables: {
            customerName: cust.fullName,
            orderNumber: order.orderNumber,
            deliveryDate: readyAtLabel,
          },
          customText,
          createdByProfileId: actorProfileId ?? undefined,
        });

        readyNotificationResult = {
          inAppCreated,
          whatsappStatus: waRes.status,
          whatsappDeduplicated: Boolean((waRes as { deduplicated?: boolean }).deduplicated),
        };
      } catch (waErr) {
        console.error('Ready WhatsApp dispatch safely caught (order transition preserved):', waErr);
        readyNotificationResult = { inAppCreated, whatsappStatus: 'RETRY_PENDING' };
      }
    } else {
      readyNotificationResult = { inAppCreated };
    }
  }

  return { mediaRetentionResult, readyNotificationResult, cancelledRemindersCount };
}
