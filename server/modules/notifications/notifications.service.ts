import crypto from 'node:crypto';
import * as webpush from 'web-push';
import { and, asc, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { db } from '../../../src/db/index.ts';
import {
  customerNotifications,
  customers,
  notificationPreferences,
  pushSubscriptions,
} from '../../../src/db/schema.ts';

export interface PushRuntimeStatus {
  webPushConfigured: boolean;
  vapidPublicKey: string | null;
  subject: string;
}

let vapidInitializedForKey: string | null = null;

export function getPushRuntimeStatus(): PushRuntimeStatus {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:care@ghaymalaundary.store').trim();
  const configured = Boolean(publicKey && privateKey);

  if (configured && vapidInitializedForKey !== `${publicKey}:${privateKey}`) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidInitializedForKey = `${publicKey}:${privateKey}`;
    } catch (err) {
      console.warn('VAPID initialization failed:', err instanceof Error ? err.message : err);
      return { webPushConfigured: false, vapidPublicKey: null, subject };
    }
  }

  return {
    webPushConfigured: configured,
    vapidPublicKey: configured ? publicKey : null,
    subject,
  };
}

export async function dispatchWebPushForTarget(params: {
  customerId?: string | null;
  profileId?: string | null;
  visitorKey?: string | null;
  title: string;
  body: string;
  actionUrl?: string | null;
  tag?: string;
}): Promise<{
  attempted: number;
  sent: number;
  failed: number;
  notConfigured: boolean;
  lastError: string | null;
}> {
  const pushStatus = getPushRuntimeStatus();
  if (!pushStatus.webPushConfigured) {
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      notConfigured: true,
      lastError: 'مفاتيح Web Push (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY) غير مضبوطة على الخادم.',
    };
  }

  const targetFilters = [];
  if (params.customerId) targetFilters.push(eq(pushSubscriptions.customerId, params.customerId));
  if (params.profileId) targetFilters.push(eq(pushSubscriptions.profileId, params.profileId));
  if (params.visitorKey) targetFilters.push(eq(pushSubscriptions.visitorKey, params.visitorKey));
  if (targetFilters.length === 0) {
    return { attempted: 0, sent: 0, failed: 0, notConfigured: false, lastError: null };
  }

  const subs = await db
    .select()
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.isActive, true), or(...targetFilters)));

  if (subs.length === 0) {
    return {
      attempted: 0,
      sent: 0,
      failed: 0,
      notConfigured: false,
      lastError: 'لا يوجد اشتراك إشعارات متصفح نشط لهذا العميل.',
    };
  }

  let sent = 0;
  let failed = 0;
  let lastError: string | null = null;
  const payload = JSON.stringify({
    title: params.title,
    body: params.body,
    url: params.actionUrl || '/portal',
    tag: params.tag || 'ghayma-alert',
  });

  for (const sub of subs) {
    try {
      await webpush.sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        payload,
      );
      sent += 1;
    } catch (err: unknown) {
      failed += 1;
      const statusCode = (err as { statusCode?: number })?.statusCode;
      const msg = err instanceof Error ? err.message : 'Web Push dispatch error';
      lastError = msg;
      if (statusCode === 404 || statusCode === 410) {
        await db
          .update(pushSubscriptions)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(pushSubscriptions.id, sub.id));
      }
    }
  }

  return {
    attempted: subs.length,
    sent,
    failed,
    notConfigured: false,
    lastError,
  };
}

export async function createAndDispatchNotifications(params: {
  targetMode: 'single' | 'multi' | 'all';
  customerIds?: string[];
  orderId?: string | null;
  notificationType: string;
  priority: 'normal' | 'high' | 'urgent';
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  actionUrl?: string | null;
  scheduledFor?: Date | null;
  sendWebPush?: boolean;
  createdByProfileId?: string | null;
}) {
  const now = new Date();
  const isScheduledFuture =
    Boolean(params.scheduledFor) && (params.scheduledFor as Date).getTime() > now.getTime() + 10_000;

  let targetCustomers: Array<{
    id: string;
    profileId: string | null;
    fullName: string;
    primaryPhone: string;
  }> = [];

  if (params.targetMode === 'all') {
    targetCustomers = await db
      .select({
        id: customers.id,
        profileId: customers.profileId,
        fullName: customers.fullName,
        primaryPhone: customers.primaryPhone,
      })
      .from(customers)
      .orderBy(asc(customers.fullName));
  } else {
    const ids = Array.from(new Set(params.customerIds ?? [])).filter(Boolean);
    if (ids.length === 0) {
      throw new Error('NO_TARGET_CUSTOMERS');
    }
    targetCustomers = await db
      .select({
        id: customers.id,
        profileId: customers.profileId,
        fullName: customers.fullName,
        primaryPhone: customers.primaryPhone,
      })
      .from(customers)
      .where(inArray(customers.id, ids));
  }

  if (targetCustomers.length === 0) {
    throw new Error('NO_TARGET_CUSTOMERS');
  }

  const prefsRows = await db
    .select()
    .from(notificationPreferences)
    .where(inArray(notificationPreferences.customerId, targetCustomers.map((c) => c.id)));
  const prefsMap = new Map(prefsRows.map((p) => [p.customerId, p]));

  const broadcastGroupId = targetCustomers.length > 1 ? `grp_${crypto.randomUUID()}` : null;
  const createdRows = [];
  let pushAttempted = 0;
  let pushSent = 0;

  for (const cust of targetCustomers) {
    const pref = prefsMap.get(cust.id);
    if (params.notificationType === 'PROMO' && pref?.marketingOptIn === false) {
      continue;
    }

    const rowStatus = isScheduledFuture ? 'scheduled' : 'sent';
    const [inserted] = await db
      .insert(customerNotifications)
      .values({
        customerId: cust.id,
        profileId: cust.profileId ?? null,
        orderId: params.orderId ?? null,
        notificationType: params.notificationType,
        priority: params.priority,
        status: 'UNREAD',
        titleAr: params.titleAr,
        titleEn: params.titleEn,
        bodyAr: params.bodyAr,
        bodyEn: params.bodyEn,
        channel: params.sendWebPush ? 'web_push' : 'in_app',
        deliveryStatus: rowStatus,
        scheduledFor: isScheduledFuture ? params.scheduledFor! : null,
        dispatchedAt: isScheduledFuture ? null : now,
        attempts: isScheduledFuture ? 0 : 1,
        broadcastGroupId,
        isRead: false,
        actionUrl: params.actionUrl ?? (params.orderId ? `/portal` : null),
        metadataJson: {
          sendWebPush: Boolean(params.sendWebPush),
          targetMode: params.targetMode,
        },
        createdByProfileId: params.createdByProfileId ?? null,
      })
      .returning();

    createdRows.push(inserted);

    if (!isScheduledFuture && params.sendWebPush && pref?.webPushEnabled !== false) {
      const pushRes = await dispatchWebPushForTarget({
        customerId: cust.id,
        profileId: cust.profileId,
        title: params.titleAr,
        body: params.bodyAr,
        actionUrl: inserted.actionUrl,
        tag: `notif-${inserted.id}`,
      });
      pushAttempted += pushRes.attempted;
      pushSent += pushRes.sent;
      if (pushRes.sent > 0) {
        await db
          .update(customerNotifications)
          .set({ deliveryStatus: 'delivered' })
          .where(eq(customerNotifications.id, inserted.id));
      } else if (pushRes.failed > 0 && pushRes.lastError) {
        await db
          .update(customerNotifications)
          .set({ lastError: pushRes.lastError })
          .where(eq(customerNotifications.id, inserted.id));
      }
    }
  }

  return {
    createdCount: createdRows.length,
    scheduled: isScheduledFuture,
    broadcastGroupId,
    pushAttempted,
    pushSent,
    notifications: createdRows,
  };
}

let scheduledNotifLock = false;

export async function processDueScheduledNotifications(now: Date = new Date()) {
  if (scheduledNotifLock) return { processed: 0, skipped: true };
  scheduledNotifLock = true;
  let processed = 0;

  try {
    const due = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          eq(customerNotifications.deliveryStatus, 'scheduled'),
          isNull(customerNotifications.cancelledAt),
          lte(customerNotifications.scheduledFor, now),
        ),
      )
      .orderBy(asc(customerNotifications.scheduledFor))
      .limit(100);

    for (const row of due) {
      const sendPush = Boolean((row.metadataJson as { sendWebPush?: boolean } | null)?.sendWebPush);
      let nextDeliveryStatus = 'sent';
      let lastError: string | null = null;

      if (sendPush) {
        const pushRes = await dispatchWebPushForTarget({
          customerId: row.customerId,
          profileId: row.profileId,
          visitorKey: row.visitorKey,
          title: row.titleAr,
          body: row.bodyAr,
          actionUrl: row.actionUrl,
          tag: `notif-${row.id}`,
        });
        if (pushRes.sent > 0) nextDeliveryStatus = 'delivered';
        if (pushRes.failed > 0 && pushRes.lastError) lastError = pushRes.lastError;
      }

      await db
        .update(customerNotifications)
        .set({
          deliveryStatus: nextDeliveryStatus,
          dispatchedAt: now,
          attempts: row.attempts + 1,
          lastError,
        })
        .where(
          and(
            eq(customerNotifications.id, row.id),
            eq(customerNotifications.deliveryStatus, 'scheduled'),
          ),
        );
      processed += 1;
    }

    return { processed, skipped: false };
  } finally {
    scheduledNotifLock = false;
  }
}

export async function cancelScheduledNotification(id: string) {
  const [updated] = await db
    .update(customerNotifications)
    .set({
      deliveryStatus: 'cancelled',
      cancelledAt: new Date(),
    })
    .where(
      and(
        eq(customerNotifications.id, id),
        eq(customerNotifications.deliveryStatus, 'scheduled'),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function retryNotificationDispatch(id: string) {
  const [notif] = await db
    .select()
    .from(customerNotifications)
    .where(eq(customerNotifications.id, id))
    .limit(1);
  if (!notif) return null;

  const now = new Date();
  let deliveryStatus = 'sent';
  let lastError: string | null = null;
  if (notif.channel === 'web_push' || (notif.metadataJson as { sendWebPush?: boolean } | null)?.sendWebPush) {
    const pushRes = await dispatchWebPushForTarget({
      customerId: notif.customerId,
      profileId: notif.profileId,
      visitorKey: notif.visitorKey,
      title: notif.titleAr,
      body: notif.bodyAr,
      actionUrl: notif.actionUrl,
      tag: `notif-${notif.id}`,
    });
    if (pushRes.sent > 0) deliveryStatus = 'delivered';
    if (pushRes.failed > 0 && pushRes.lastError) lastError = pushRes.lastError;
  }

  const [updated] = await db
    .update(customerNotifications)
    .set({
      deliveryStatus,
      dispatchedAt: now,
      cancelledAt: null,
      attempts: notif.attempts + 1,
      lastError,
    })
    .where(and(eq(customerNotifications.id, id), ne(customerNotifications.deliveryStatus, 'cancelled')))
    .returning();

  return updated ?? null;
}
