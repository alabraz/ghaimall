import { Router } from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  buildingCategories,
  buildings,
  customerAddresses,
  customerNotifications,
  customers,
  employees,
  invoices,
  loyaltyTransactions,
  notificationPreferences,
  orderItems,
  orderPhotos,
  orderStatusHistory,
  orders,
  payments,
  profiles,
  receipts,
} from '../../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { getLoyaltyTierInfo } from '../../../src/utils/domainRules.ts';

export const portalRouter = Router();

portalRouter.get('/me', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  try {
    let customerData = null;
    let addresses: Array<Record<string, unknown>> = [];
    let customerOrders: Array<typeof orders.$inferSelect & { items?: Array<typeof orderItems.$inferSelect> }> = [];
    let customerPayments: Array<typeof payments.$inferSelect> = [];
    let customerInvoices: Array<typeof invoices.$inferSelect> = [];
    let customerReceipts: Array<typeof receipts.$inferSelect> = [];
    let loyaltyLogs: Array<typeof loyaltyTransactions.$inferSelect> = [];
    let visiblePhotos: Array<typeof orderPhotos.$inferSelect> = [];

    if (actor.customerId) {
      const [cust] = await db
        .select()
        .from(customers)
        .where(eq(customers.id, actor.customerId));
      customerData = cust ?? null;

      addresses = await db
        .select({
          id: customerAddresses.id,
          residencyType: customerAddresses.residencyType,
          isPrimary: customerAddresses.isPrimary,
          apartmentId: apartments.id,
          apartmentNumber: apartments.apartmentNumber,
          floorNumber: apartments.floorNumber,
          buildingId: buildings.id,
          buildingCode: buildings.buildingCode,
          categoryId: buildings.categoryId,
          categoryCode: buildingCategories.categoryCode,
        })
        .from(customerAddresses)
        .innerJoin(apartments, eq(customerAddresses.apartmentId, apartments.id))
        .innerJoin(buildings, eq(apartments.buildingId, buildings.id))
        .innerJoin(buildingCategories, eq(buildings.categoryId, buildingCategories.id))
        .where(eq(customerAddresses.customerId, actor.customerId));

      const rawOrders = await db
        .select()
        .from(orders)
        .where(eq(orders.customerId, actor.customerId))
        .orderBy(desc(orders.createdAt));

      customerPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.customerId, actor.customerId))
        .orderBy(desc(payments.createdAt));

      customerInvoices = await db
        .select()
        .from(invoices)
        .where(eq(invoices.customerId, actor.customerId))
        .orderBy(desc(invoices.issuedAt));

      customerReceipts = await db
        .select()
        .from(receipts)
        .where(eq(receipts.customerId, actor.customerId))
        .orderBy(desc(receipts.issuedAt));

      loyaltyLogs = await db
        .select()
        .from(loyaltyTransactions)
        .where(eq(loyaltyTransactions.customerId, actor.customerId))
        .orderBy(desc(loyaltyTransactions.createdAt));

      if (rawOrders.length > 0) {
        const orderIds = rawOrders.map((o) => o.id);
        const photos = await db
          .select()
          .from(orderPhotos)
          .where(inArray(orderPhotos.orderId, orderIds));
        visiblePhotos = photos.filter((p) => p.isCustomerVisible);

        const allItems = await db
          .select()
          .from(orderItems)
          .where(inArray(orderItems.orderId, orderIds));

        const courierIds = Array.from(
          new Set(rawOrders.map((o) => o.assignedCourierId).filter(Boolean) as string[]),
        );
        const courierNameByEmpId = new Map<string, string>();
        if (courierIds.length > 0) {
          const courierRows = await db
            .select({ id: employees.id, fullName: profiles.fullName })
            .from(employees)
            .innerJoin(profiles, eq(employees.profileId, profiles.id))
            .where(inArray(employees.id, courierIds));
          for (const cr of courierRows) courierNameByEmpId.set(cr.id, cr.fullName);
        }

        customerOrders = rawOrders.map((ord) => ({
          ...ord,
          assignedCourierName: ord.assignedCourierId
            ? courierNameByEmpId.get(ord.assignedCourierId) ?? null
            : null,
          items: allItems.filter((it) => it.orderId === ord.id),
        }));
      }
    }

    const notifications = actor.customerId
      ? await db
          .select()
          .from(customerNotifications)
          .where(eq(customerNotifications.customerId, actor.customerId))
          .orderBy(desc(customerNotifications.createdAt))
          .limit(30)
      : [];

    const earnedTotal = loyaltyLogs
      .filter((l) => l.pointsDelta > 0)
      .reduce((s, l) => s + l.pointsDelta, 0);
    const redeemedTotal = loyaltyLogs
      .filter((l) => l.pointsDelta < 0)
      .reduce((s, l) => s + Math.abs(l.pointsDelta), 0);
    const loyaltySummary = customerData
      ? {
          balance: customerData.loyaltyPoints,
          earnedTotal,
          redeemedTotal,
          tier: getLoyaltyTierInfo(customerData.loyaltyPoints),
        }
      : null;

    return res.json({
      actor,
      customer: customerData,
      addresses,
      orders: customerOrders,
      payments: customerPayments,
      invoices: customerInvoices,
      receipts: customerReceipts,
      loyaltyLogs,
      loyaltySummary,
      photos: visiblePhotos,
      notifications,
    });
  } catch (err) {
    console.error('Portal /me failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل بيانات الحساب' });
  }
});

portalRouter.post('/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) return res.json({ ok: true });
  await db
    .update(customerNotifications)
    .set({ isRead: true, readAt: new Date() })
    .where(eq(customerNotifications.customerId, actor.customerId));
  return res.json({ ok: true });
});

portalRouter.post('/notifications/:notificationId/read', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) {
    return res.status(403).json({ error: 'لا يوجد ملف عميل مرتبط بهذا الحساب' });
  }
  const [updated] = await db
    .update(customerNotifications)
    .set({ isRead: true, readAt: new Date() })
    .where(
      and(
        eq(customerNotifications.id, req.params.notificationId),
        eq(customerNotifications.customerId, actor.customerId),
      ),
    )
    .returning();

  if (!updated) {
    return res.status(404).json({ error: 'الإشعار غير موجود أو غير مصرح بالوصول إليه' });
  }
  return res.json({ ok: true, notification: updated });
});

portalRouter.get('/notification-preferences', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) {
    return res.json({ preferences: { inAppEnabled: true, whatsappOptIn: true, webPushEnabled: false } });
  }
  const [prefs] = await db
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.customerId, actor.customerId))
    .limit(1);
  return res.json({
    preferences: prefs ?? {
      inAppEnabled: true,
      whatsappOptIn: true,
      webPushEnabled: false,
    },
  });
});

portalRouter.put('/notification-preferences', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) {
    return res.status(403).json({ error: 'لا يوجد ملف عميل مرتبط بهذا الحساب' });
  }
  const schema = z.object({
    inAppEnabled: z.boolean().optional(),
    whatsappOptIn: z.boolean().optional(),
    webPushEnabled: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التفضيلات غير صالحة' });
  }
  const [saved] = await db
    .insert(notificationPreferences)
    .values({
      customerId: actor.customerId,
      inAppEnabled: parsed.data.inAppEnabled ?? true,
      whatsappOptIn: parsed.data.whatsappOptIn ?? true,
      webPushEnabled: parsed.data.webPushEnabled ?? false,
    })
    .onConflictDoUpdate({
      target: notificationPreferences.customerId,
      set: {
        inAppEnabled: parsed.data.inAppEnabled ?? undefined,
        whatsappOptIn: parsed.data.whatsappOptIn ?? undefined,
        webPushEnabled: parsed.data.webPushEnabled ?? undefined,
        updatedAt: new Date(),
      },
    })
    .returning();
  return res.json({ preferences: saved });
});

portalRouter.get('/orders/:orderId', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) {
    return res.status(403).json({ error: 'لا يوجد ملف عميل مرتبط بهذا الحساب' });
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.id, req.params.orderId));

  // Strict IDOR prevention: Customer A cannot read Customer B's order
  if (!order || order.customerId !== actor.customerId) {
    return res.status(404).json({ error: 'الطلب غير موجود أو غير مصرح بالوصول إليه' });
  }

  const items = await db
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, order.id));

  const history = await db
    .select()
    .from(orderStatusHistory)
    .where(eq(orderStatusHistory.orderId, order.id))
    .orderBy(desc(orderStatusHistory.createdAt));

  const photos = (
    await db.select().from(orderPhotos).where(eq(orderPhotos.orderId, order.id))
  ).filter((p) => p.isCustomerVisible);

  return res.json({ order, items, history, photos });
});

portalRouter.post('/loyalty/redeem', requireAuth, async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.customerId) {
    return res.status(403).json({ error: 'لا يوجد ملف عميل مرتبط بهذا الحساب' });
  }

  const schema = z.object({ points: z.number().int().min(10).max(50000) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'عدد النقاط المطلوب استبداله غير صالح (الحد الأدنى 10 نقاط)' });
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [cust] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, actor.customerId!));
      if (!cust || cust.loyaltyPoints < parsed.data.points) {
        throw new Error('INSUFFICIENT_POINTS');
      }

      const newBalance = cust.loyaltyPoints - parsed.data.points;
      await tx
        .update(customers)
        .set({ loyaltyPoints: newBalance, updatedAt: new Date() })
        .where(eq(customers.id, cust.id));

      const discountIqd = parsed.data.points * 50;
      const [txRow] = await tx
        .insert(loyaltyTransactions)
        .values({
          customerId: cust.id,
          pointsDelta: -parsed.data.points,
          txType: 'redeem',
          note: `استبدال ${parsed.data.points} نقطة بخصم قيمته ${discountIqd} د.ع`,
          createdByProfileId: actor.profileId,
        })
        .returning();

      return { newBalance, discountIqd, transaction: txRow };
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'LOYALTY_REDEEM',
      targetTable: 'loyalty_transactions',
      targetId: result.transaction.id,
      metadata: { points: parsed.data.points, discountIqd: result.discountIqd },
      ipAddress: req.ip,
    });

    return res.json(result);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'INSUFFICIENT_POINTS') {
      return res.status(400).json({ error: 'رصيد النقاط غير كافٍ' });
    }
    return res.status(500).json({ error: 'تعذر استبدال النقاط' });
  }
});
