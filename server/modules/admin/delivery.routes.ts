import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  buildings,
  customerNotifications,
  customers,
  deliveryTasks,
  employees,
  orderStatusHistory,
  orders,
  profiles,
} from '../../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { canAccessDeliveryTask, hasPermission } from '../../../src/utils/domainRules.ts';
import { handleOrderStatusTransitionSideEffects } from '../orders/orderLifecycle.service.ts';

export const deliveryAdminRouter = Router();

deliveryAdminRouter.use(requireAuth);

deliveryAdminRouter.get('/', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canReadAll = hasPermission(actor.roles, 'delivery.read');
  const isDelivery = actor.roles.includes('DELIVERY');

  if (!canReadAll && !isDelivery) {
    return res.status(403).json({ error: 'غير مصرح بعرض مهام التوصيل' });
  }

  const tasks = await db
    .select({
      task: deliveryTasks,
      orderNumber: orders.orderNumber,
      orderStatus: orders.status,
      pickupCourierStatus: orders.pickupCourierStatus,
      pickupConfirmedByName: orders.pickupConfirmedByName,
      serviceMode: orders.serviceMode,
      urgencyTier: orders.urgencyTier,
      totalIqd: orders.totalIqd,
      remainingIqd: orders.remainingIqd,
      customerLat: orders.customerLat,
      customerLng: orders.customerLng,
      locationVerified: orders.locationVerified,
      customerName: customers.fullName,
      customerPhone: customers.primaryPhone,
      buildingCode: buildings.buildingCode,
      floorNumber: apartments.floorNumber,
      apartmentNumber: apartments.apartmentNumber,
    })
    .from(deliveryTasks)
    .innerJoin(orders, eq(deliveryTasks.orderId, orders.id))
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .leftJoin(apartments, eq(deliveryTasks.apartmentId, apartments.id))
    .leftJoin(buildings, eq(apartments.buildingId, buildings.id))
    .orderBy(desc(deliveryTasks.createdAt));

  // Strict courier scoping: Delivery sees ONLY tasks assigned to them
  const visible = tasks.filter((t) => canAccessDeliveryTask(actor, t.task));

  const couriers = canReadAll
    ? await db
        .select({
          employeeId: employees.id,
          fullName: profiles.fullName,
          phone: profiles.phone,
          jobTitle: employees.jobTitle,
        })
        .from(employees)
        .innerJoin(profiles, eq(employees.profileId, profiles.id))
    : [];

  return res.json({ tasks: visible, couriers });
});

const assignSchema = z.object({
  courierEmployeeId: z.string().uuid(),
  scheduledAt: z.string().optional(),
});

deliveryAdminRouter.post('/:taskId/assign', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!hasPermission(actor.roles, 'delivery.assign')) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعيين المندوبين' });
  }

  const parsed = assignSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'معرف المندوب غير صالح' });
  }

  const [updated] = await db.transaction(async (tx) => {
    const [task] = await tx
      .update(deliveryTasks)
      .set({
        courierEmployeeId: parsed.data.courierEmployeeId,
        scheduledAt: parsed.data.scheduledAt ? new Date(parsed.data.scheduledAt) : undefined,
        status: 'Assigned',
        updatedAt: new Date(),
      })
      .where(eq(deliveryTasks.id, req.params.taskId))
      .returning();

    if (task) {
      await tx
        .update(orders)
        .set({ assignedCourierId: parsed.data.courierEmployeeId, updatedAt: new Date() })
        .where(eq(orders.id, task.orderId));
    }
    return [task];
  });

  if (!updated) return res.status(404).json({ error: 'المهمة غير موجودة' });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'ASSIGN_COURIER',
    targetTable: 'delivery_tasks',
    targetId: updated.id,
    metadata: parsed.data,
    ipAddress: req.ip,
  });

  return res.json({ task: updated });
});

const updateTaskSchema = z.object({
  status: z.enum(['Pending', 'Assigned', 'En Route', 'Completed', 'Failed']),
  courierNotes: z.string().max(400).optional(),
});

deliveryAdminRouter.patch('/:taskId', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = updateTaskSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'حالة المهمة غير صالحة' });

  const [task] = await db
    .select()
    .from(deliveryTasks)
    .where(eq(deliveryTasks.id, req.params.taskId));
  if (!task) return res.status(404).json({ error: 'المهمة غير موجودة' });

  if (!canAccessDeliveryTask(actor, task)) {
    return res.status(403).json({ error: 'لا يمكنك تعديل مهمة غير مسندة إليك' });
  }

  const updated = await db.transaction(async (tx) => {
    const [taskRow] = await tx
      .update(deliveryTasks)
      .set({
        status: parsed.data.status,
        courierNotes: parsed.data.courierNotes ?? task.courierNotes,
        confirmedAt: parsed.data.status === 'Completed' ? new Date() : task.confirmedAt,
        updatedAt: new Date(),
      })
      .where(eq(deliveryTasks.id, task.id))
      .returning();

    const [ord] = await tx.select().from(orders).where(eq(orders.id, task.orderId));
    if (ord) {
      const [cust] = await tx.select().from(customers).where(eq(customers.id, ord.customerId));
      if (task.taskType === 'pickup') {
        if (parsed.data.status === 'En Route') {
          await tx
            .update(orders)
            .set({ pickupCourierStatus: 'en_route', updatedAt: new Date() })
            .where(eq(orders.id, ord.id));

          await tx.insert(customerNotifications).values({
            customerId: ord.customerId,
            profileId: cust?.profileId ?? null,
            orderId: ord.id,
            titleAr: `المندوب في طريقه إليكم (${ord.orderNumber})`,
            titleEn: `Courier En Route (${ord.orderNumber})`,
            bodyAr: `المندوب ${actor.fullName} في طريقه إلى شقتكم الآن لاستلام الملابس. يرجى التواجد عند الباب.`,
            bodyEn: `Courier ${actor.fullName} is on the way to pick up your laundry.`,
            channel: 'in_app',
            createdByProfileId: actor.profileId,
          });
        } else if (parsed.data.status === 'Completed') {
          await tx
            .update(orders)
            .set({
              pickupCourierStatus: 'picked_up',
              pickupConfirmedByName: actor.fullName,
              pickupConfirmedAt: new Date(),
              status: ord.status === 'Pickup Scheduled' || ord.status === 'New' ? 'Received' : ord.status,
              updatedAt: new Date(),
            })
            .where(eq(orders.id, ord.id));

          await tx.insert(orderStatusHistory).values({
            orderId: ord.id,
            previousStatus: ord.status,
            newStatus: ord.status === 'Pickup Scheduled' || ord.status === 'New' ? 'Received' : ord.status,
            changedByProfileId: actor.profileId,
            changedByName: actor.fullName,
            note: `تم استلام الملابس من الشقة بواسطة المندوب ${actor.fullName}`,
          });

          await tx.insert(customerNotifications).values({
            customerId: ord.customerId,
            profileId: cust?.profileId ?? null,
            orderId: ord.id,
            titleAr: `تم استلام طلبكم من قبل المندوب (${ord.orderNumber})`,
            titleEn: `Picked up by courier (${ord.orderNumber})`,
            bodyAr: `قام المندوب ${actor.fullName} باستلام طلبكم بنجاح، وتم تحديث الوصل الإلكتروني تلقائياً.`,
            bodyEn: `Courier ${actor.fullName} picked up your order and your digital receipt has been updated.`,
            channel: 'in_app',
            createdByProfileId: actor.profileId,
          });
        }
      } else if (task.taskType === 'delivery' && parsed.data.status === 'Completed') {
        await tx
          .update(orders)
          .set({ status: 'Delivered', updatedAt: new Date() })
          .where(eq(orders.id, ord.id));

        await tx.insert(orderStatusHistory).values({
          orderId: ord.id,
          previousStatus: ord.status,
          newStatus: 'Delivered',
          changedByProfileId: actor.profileId,
          changedByName: actor.fullName,
          note: `تم تسليم الطلب للعميل بواسطة المندوب ${actor.fullName}`,
        });

        await tx.insert(customerNotifications).values({
          customerId: ord.customerId,
          profileId: cust?.profileId ?? null,
          orderId: ord.id,
          titleAr: `تم تسليم طلبكم بنجاح (${ord.orderNumber})`,
          titleEn: `Order Delivered (${ord.orderNumber})`,
          bodyAr: `نشكركم لاختياركم غيمة لوندري. تم تسليم الطلب بنجاح عبر المندوب ${actor.fullName}.`,
          bodyEn: `Your order has been delivered by ${actor.fullName}.`,
          channel: 'in_app',
          createdByProfileId: actor.profileId,
        });
      }
    }

    return { taskRow, deliveredOrderSnapshot: task.taskType === 'delivery' && parsed.data.status === 'Completed' ? ord : null };
  });

  if (updated.deliveredOrderSnapshot) {
    await handleOrderStatusTransitionSideEffects({
      order: updated.deliveredOrderSnapshot,
      previousStatus: updated.deliveredOrderSnapshot.status,
      nextStatus: 'Delivered',
      actorProfileId: actor.profileId,
      actorName: actor.fullName,
    });
  }

  return res.json({ task: updated.taskRow });
});

deliveryAdminRouter.post('/:taskId/handover-ghayma', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [task] = await db
    .select()
    .from(deliveryTasks)
    .where(eq(deliveryTasks.id, req.params.taskId));
  if (!task) return res.status(404).json({ error: 'المهمة غير موجودة' });

  if (!canAccessDeliveryTask(actor, task)) {
    return res.status(403).json({ error: 'لا يمكنك تنفيذ هذه العملية لمهمة غير مسندة إليك' });
  }

  const result = await db.transaction(async (tx) => {
    const now = new Date();
    const [taskRow] = await tx
      .update(deliveryTasks)
      .set({
        status: 'Completed',
        confirmedAt: task.confirmedAt ?? now,
        updatedAt: now,
      })
      .where(eq(deliveryTasks.id, task.id))
      .returning();

    const [ord] = await tx.select().from(orders).where(eq(orders.id, task.orderId));
    if (ord) {
      const nextOrderStatus =
        ord.status === 'Pickup Scheduled' || ord.status === 'New' ? 'Received' : ord.status;

      await tx
        .update(orders)
        .set({
          pickupCourierStatus: 'handed_to_ghayma',
          pickupConfirmedByName: ord.pickupConfirmedByName || actor.fullName,
          pickupConfirmedAt: ord.pickupConfirmedAt ?? now,
          status: nextOrderStatus,
          updatedAt: now,
        })
        .where(eq(orders.id, ord.id));

      await tx.insert(orderStatusHistory).values({
        orderId: ord.id,
        previousStatus: ord.status,
        newStatus: nextOrderStatus,
        changedByProfileId: actor.profileId,
        changedByName: actor.fullName,
        note: `قام المندوب ${actor.fullName} بتسليم الطلب إلى مقر مغسلة غيمة لوندري`,
      });

      const [cust] = await tx.select().from(customers).where(eq(customers.id, ord.customerId));
      await tx.insert(customerNotifications).values({
        customerId: ord.customerId,
        profileId: cust?.profileId ?? null,
        orderId: ord.id,
        titleAr: `تم تسليم طلبك إلى مغسلة غيمة (${ord.orderNumber})`,
        titleEn: `Order Handed Over to Ghayma (${ord.orderNumber})`,
        bodyAr: `قام المندوب ${actor.fullName} بتسليم ملابسك إلى مغسلة غيمة لوندري بنجاح لبدء الفرز والعناية.`,
        bodyEn: `Courier ${actor.fullName} handed your garments over to Ghayma Laundry for care.`,
        channel: 'in_app',
        createdByProfileId: actor.profileId,
      });
    }

    return taskRow;
  });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'COURIER_HANDOVER_TO_GHAYMA',
    targetTable: 'delivery_tasks',
    targetId: task.id,
    metadata: { orderId: task.orderId },
    ipAddress: req.ip,
  });

  return res.json({ task: result, handedToGhayma: true });
});
