import { Router } from 'express';
import crypto from 'node:crypto';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  buildings,
  customerNotifications,
  customers,
  deliveryTasks,
  employees,
  invoices,
  orderItems,
  orderPhotos,
  orderStatusHistory,
  orders,
  payments,
  profiles,
  services,
} from '../../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { defaultMediaStorageAdapter } from '../../utils/objectStorage.ts';
import { handleOrderStatusTransitionSideEffects } from '../orders/orderLifecycle.service.ts';
import { sendBusinessBookingWhatsAppNotification } from '../whatsapp/whatsapp.service.ts';
import {
  canAccessOrder,
  hasPermission,
  ORDER_STATUSES,
  PHOTO_STAGES,
} from '../../../src/utils/domainRules.ts';

export const ordersAdminRouter = Router();

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

ordersAdminRouter.use(requireAuth);

ordersAdminRouter.get('/', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const buildingFilter = typeof req.query.building === 'string' ? req.query.building.trim().toLowerCase() : '';
  const floorFilter = typeof req.query.floor === 'string' ? req.query.floor.trim() : '';
  const apartmentFilter = typeof req.query.apartment === 'string' ? req.query.apartment.trim().toLowerCase() : '';
  const priceFilterRaw = typeof req.query.price === 'string' ? req.query.price.replace(/[^\d]/g, '') : '';
  const priceFilter = priceFilterRaw ? Number(priceFilterRaw) : null;

  const canReadAll = hasPermission(actor.roles, 'orders.read');
  const isDelivery = actor.roles.includes('DELIVERY');
  const isCustomer = actor.roles.includes('CUSTOMER');

  if (!canReadAll && !isDelivery && !isCustomer) {
    return res.status(403).json({ error: 'صلاحيات غير كافية لعرض الطلبات' });
  }

  try {
    const allOrders = await db
      .select({
        order: orders,
        customerName: customers.fullName,
        customerPhone: customers.primaryPhone,
        apartmentNumber: apartments.apartmentNumber,
        floorNumber: apartments.floorNumber,
        buildingCode: buildings.buildingCode,
      })
      .from(orders)
      .innerJoin(customers, eq(orders.customerId, customers.id))
      .leftJoin(apartments, eq(orders.apartmentId, apartments.id))
      .leftJoin(buildings, eq(apartments.buildingId, buildings.id))
      .orderBy(desc(orders.createdAt));

    const scoped = allOrders.filter((row) => {
      if (!canAccessOrder(actor, row.order)) return false;
      if (statusFilter && row.order.status !== statusFilter) return false;
      if (buildingFilter && (row.buildingCode ?? '').toLowerCase() !== buildingFilter && !(row.buildingCode ?? '').toLowerCase().includes(buildingFilter)) {
        return false;
      }
      if (floorFilter && String(row.floorNumber ?? '') !== floorFilter) {
        return false;
      }
      if (apartmentFilter && (row.apartmentNumber ?? '').toLowerCase() !== apartmentFilter && !(row.apartmentNumber ?? '').toLowerCase().includes(apartmentFilter)) {
        return false;
      }
      if (priceFilter !== null && row.order.totalIqd !== priceFilter) {
        return false;
      }
      if (q) {
        const hay = `${row.order.orderNumber} ${row.order.totalIqd} ${row.customerName} ${row.customerPhone} ${row.buildingCode ?? ''} طابق ${row.floorNumber ?? ''} ${row.apartmentNumber ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const hasSpecificSearch = Boolean(q || buildingFilter || floorFilter || apartmentFilter || priceFilter !== null);
    const residentSummary =
      hasSpecificSearch && scoped.length > 0
        ? {
            ordersCount: scoped.length,
            totalBilledIqd: scoped.reduce((s, r) => s + r.order.totalIqd, 0),
            totalPaidIqd: scoped.reduce((s, r) => s + r.order.paidIqd, 0),
            totalRemainingIqd: scoped.reduce((s, r) => s + r.order.remainingIqd, 0),
            customerNames: Array.from(new Set(scoped.map((r) => r.customerName))),
          }
        : null;

    return res.json({
      orders: scoped.map((r) => ({
        ...r.order,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        buildingCode: r.buildingCode,
        floorNumber: r.floorNumber,
        apartmentNumber: r.apartmentNumber,
      })),
      residentSummary,
    });
  } catch (err) {
    console.error('List orders error:', err);
    return res.status(500).json({ error: 'تعذر تحميل الطلبات' });
  }
});

ordersAdminRouter.get('/:orderId', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  try {
    const [order] = await db.select().from(orders).where(eq(orders.id, req.params.orderId));
    if (!order) return res.status(404).json({ error: 'الطلب غير موجود' });

    if (!canAccessOrder(actor, order)) {
      return res.status(403).json({ error: 'غير مصرح لك بالوصول إلى هذا الطلب' });
    }

    const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId));
    let aptInfo = null;
    if (order.apartmentId) {
      const [apt] = await db.select().from(apartments).where(eq(apartments.id, order.apartmentId));
      if (apt) {
        const [bldg] = await db.select().from(buildings).where(eq(buildings.id, apt.buildingId));
        aptInfo = { ...apt, buildingCode: bldg?.buildingCode };
      }
    }

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    const history = await db
      .select()
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, order.id))
      .orderBy(asc(orderStatusHistory.createdAt));

    const photos = (
      await db
        .select()
        .from(orderPhotos)
        .where(eq(orderPhotos.orderId, order.id))
        .orderBy(desc(orderPhotos.createdAt))
    ).filter((p) => {
      if (hasPermission(actor.roles, 'photos.read')) return true;
      if (actor.roles.includes('DELIVERY') && order.assignedCourierId === actor.employeeId) return true;
      return p.isCustomerVisible;
    });

    const tasks = await db
      .select()
      .from(deliveryTasks)
      .where(eq(deliveryTasks.orderId, order.id));

    const orderPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id))
      .orderBy(desc(payments.createdAt));

    const [inv] = await db.select().from(invoices).where(eq(invoices.orderId, order.id));

    let assignedCourierName: string | null = null;
    if (order.assignedCourierId) {
      const [courierRow] = await db
        .select({ fullName: profiles.fullName })
        .from(employees)
        .innerJoin(profiles, eq(employees.profileId, profiles.id))
        .where(eq(employees.id, order.assignedCourierId));
      assignedCourierName = courierRow?.fullName ?? null;
    }

    return res.json({
      order: {
        ...order,
        assignedCourierName,
        invoiceNumber: inv?.invoiceNumber ?? `INV-${order.orderNumber}`,
      },
      customer,
      apartment: aptInfo,
      items,
      history,
      photos,
      deliveryTasks: tasks,
      payments: orderPayments,
    });
  } catch (err) {
    console.error('Order detail error:', err);
    return res.status(500).json({ error: 'تعذر تحميل تفاصيل الطلب' });
  }
});

const statusTransitionSchema = z.object({
  newStatus: z.enum(ORDER_STATUSES),
  note: z.string().max(400).optional(),
});

ordersAdminRouter.post('/:orderId/status', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canTransition =
    hasPermission(actor.roles, 'orders.transition') ||
    hasPermission(actor.roles, 'orders.transition_ops') ||
    actor.roles.includes('DELIVERY');

  if (!canTransition) {
    return res.status(403).json({ error: 'لا تملك صلاحية تغيير حالة الطلب' });
  }

  const parsed = statusTransitionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'الحالة المطلوبة غير صالحة' });
  }

  const [order] = await db.select().from(orders).where(eq(orders.id, req.params.orderId));
  if (!order) return res.status(404).json({ error: 'الطلب غير موجود' });

  if (actor.roles.includes('DELIVERY') && !hasPermission(actor.roles, 'orders.transition')) {
    if (order.assignedCourierId !== actor.employeeId) {
      return res.status(403).json({ error: 'يمكنك تحديث حالة الطلبات المسندة إليك فقط' });
    }
  }

  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(orders)
      .set({ status: parsed.data.newStatus, updatedAt: new Date() })
      .where(eq(orders.id, order.id))
      .returning();

    await tx.insert(orderStatusHistory).values({
      orderId: order.id,
      previousStatus: order.status,
      newStatus: parsed.data.newStatus,
      changedByProfileId: actor.profileId,
      changedByName: actor.fullName,
      note: parsed.data.note ?? null,
    });

    if (parsed.data.newStatus === 'Out for Delivery') {
      await tx
        .insert(deliveryTasks)
        .values({
          orderId: order.id,
          taskType: 'delivery',
          courierEmployeeId: order.assignedCourierId,
          apartmentId: order.apartmentId,
          status: order.assignedCourierId ? 'Assigned' : 'Pending',
        });
    }

    if (parsed.data.newStatus !== 'Ready') {
      const [cust] = await tx.select().from(customers).where(eq(customers.id, order.customerId));
      await tx.insert(customerNotifications).values({
        customerId: order.customerId,
        profileId: cust?.profileId ?? null,
        orderId: order.id,
        titleAr: `تحديث حالة الطلب ${order.orderNumber}`,
        titleEn: `Order Status Update (${order.orderNumber})`,
        bodyAr: `تم تحديث حالة طلبكم إلى: ${parsed.data.newStatus}${parsed.data.note ? ` — ${parsed.data.note}` : ''}`,
        bodyEn: `Your order status was updated to ${parsed.data.newStatus}`,
        channel: 'in_app',
        actionUrl: `/track-order/${order.orderNumber}`,
        createdByProfileId: actor.profileId,
      });
    }

    return row;
  });

  const lifecycle = await handleOrderStatusTransitionSideEffects({
    order: updated,
    previousStatus: order.status,
    nextStatus: parsed.data.newStatus,
    actorProfileId: actor.profileId,
    actorName: actor.fullName,
  });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'ORDER_STATUS_TRANSITION',
    targetTable: 'orders',
    targetId: order.id,
    metadata: {
      from: order.status,
      to: parsed.data.newStatus,
      note: parsed.data.note,
      lifecycle,
    },
    ipAddress: req.ip,
  });

  return res.json({ order: updated, lifecycle });
});

const uploadPhotoSchema = z.object({
  stage: z.enum(PHOTO_STAGES),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Data: z.string().min(20).max(6_500_000),
  damageNotes: z.string().max(400).optional(),
  isCustomerVisible: z.boolean().default(true),
  orderItemId: z.string().uuid().optional(),
});

ordersAdminRouter.post('/:orderId/photos', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canUpload =
    hasPermission(actor.roles, 'photos.write') ||
    hasPermission(actor.roles, 'photos.write_assigned');

  if (!canUpload) {
    return res.status(403).json({ error: 'لا تملك صلاحية رفع صور الملابس' });
  }

  const [order] = await db.select().from(orders).where(eq(orders.id, req.params.orderId));
  if (!order) return res.status(404).json({ error: 'الطلب غير موجود' });

  if (!hasPermission(actor.roles, 'photos.write') && order.assignedCourierId !== actor.employeeId) {
    return res.status(403).json({ error: 'يمكن للمندوب رفع صور للطلبات المسندة إليه فقط' });
  }

  const parsed = uploadPhotoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الصورة أو صيغتها غير صالحة (المسموح JPG/PNG/WEBP)' });
  }

  const cleanBase64 = parsed.data.base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
    return res.status(400).json({ error: 'حجم الصورة يجب أن لا يتجاوز 4.5 ميجابايت' });
  }

  const ext = ALLOWED_MIME_EXT[parsed.data.mimeType];
  const fileUuid = crypto.randomUUID();
  const objectKey = `orders/${order.id}/${fileUuid}.${ext}`;
  const relativeStoragePath = `${order.id}/${fileUuid}.${ext}`;

  const stored = await defaultMediaStorageAdapter.putObject({
    objectKey,
    buffer,
    mimeType: parsed.data.mimeType,
  });

  const [photoRow] = await db
    .insert(orderPhotos)
    .values({
      orderId: order.id,
      orderItemId: parsed.data.orderItemId ?? null,
      stage: parsed.data.stage,
      storagePath: stored.provider === 'local' ? objectKey : relativeStoragePath,
      storageProvider: stored.provider,
      bucketName: stored.bucketName,
      objectKey: stored.objectKey,
      sha256Hash: stored.sha256Hash,
      mimeType: parsed.data.mimeType,
      sizeBytes: buffer.byteLength,
      damageNotes: parsed.data.damageNotes ?? null,
      isCustomerVisible: parsed.data.isCustomerVisible,
      deletionStatus: order.status === 'Delivered' ? 'scheduled' : 'active',
      deleteScheduledAt: order.status === 'Delivered' ? order.mediaDeleteScheduledAt : null,
      uploadedByProfileId: actor.profileId,
      uploadedByName: actor.fullName,
    })
    .returning();

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPLOAD_ORDER_PHOTO',
    targetTable: 'order_photos',
    targetId: photoRow.id,
    metadata: {
      orderId: order.id,
      stage: parsed.data.stage,
      sizeBytes: buffer.byteLength,
      storageProvider: stored.provider,
      objectKey: stored.objectKey,
    },
    ipAddress: req.ip,
  });

  return res.status(201).json({ photo: photoRow });
});

// Secure Authenticated Private Photo Stream (prevents unauthorized public access to customer photos)
ordersAdminRouter.get('/photos/:photoId/file', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [photo] = await db
    .select()
    .from(orderPhotos)
    .where(eq(orderPhotos.id, req.params.photoId));

  if (!photo) return res.status(404).json({ error: 'الصورة غير موجودة' });

  const [order] = await db.select().from(orders).where(eq(orders.id, photo.orderId));
  if (!order || !canAccessOrder(actor, order)) {
    return res.status(403).json({ error: 'غير مصرح لك بعرض هذه الصورة' });
  }

  if (
    !hasPermission(actor.roles, 'photos.read') &&
    !(actor.roles.includes('DELIVERY') && order.assignedCourierId === actor.employeeId) &&
    !photo.isCustomerVisible
  ) {
    return res.status(403).json({ error: 'هذه الصورة خاصة بالتشغيل الداخلي فقط' });
  }

  if (photo.deletionStatus === 'deleted') {
    return res.status(410).json({
      error: 'تم حذف الصورة تلقائياً وفق سياسة الاحتفاظ بعد التسليم',
      deletionStatus: 'deleted',
      deletedAt: photo.deletedAt,
    });
  }

  const provider = (photo.storageProvider === 'supabase' ? 'supabase' : 'local') as 'supabase' | 'local';
  const key = photo.objectKey || photo.storagePath;
  const fetched = await defaultMediaStorageAdapter.getObjectBuffer({
    provider,
    objectKey: key,
    bucketName: photo.bucketName,
  });

  if (!fetched) {
    return res.status(404).json({ error: 'ملف الصورة غير متوفر' });
  }

  res.setHeader('Content-Type', photo.mimeType);
  res.setHeader('Cache-Control', 'private, no-store');
  return res.send(fetched.buffer);
});

ordersAdminRouter.post('/:orderId/resend-whatsapp', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!hasPermission(actor.roles, 'whatsapp.send') && !hasPermission(actor.roles, 'orders.write')) {
    return res.status(403).json({ error: 'لا تملك صلاحية إعادة إرسال إشعار واتساب' });
  }

  const [order] = await db.select().from(orders).where(eq(orders.id, req.params.orderId));
  if (!order) return res.status(404).json({ error: 'الطلب غير موجود' });

  const [customer] = await db.select().from(customers).where(eq(customers.id, order.customerId));
  let buildingCode: string | null = null;
  let floorNumber: number | null = null;
  let apartmentNumber: string | null = null;

  if (order.apartmentId) {
    const [apt] = await db.select().from(apartments).where(eq(apartments.id, order.apartmentId));
    if (apt) {
      floorNumber = apt.floorNumber;
      apartmentNumber = apt.apartmentNumber;
      const [bldg] = await db.select().from(buildings).where(eq(buildings.id, apt.buildingId));
      buildingCode = bldg?.buildingCode ?? null;
    }
  }

  const items = await db
    .select({
      item: orderItems,
      serviceNameAr: services.nameAr,
    })
    .from(orderItems)
    .leftJoin(services, eq(orderItems.serviceId, services.id))
    .where(eq(orderItems.orderId, order.id));

  const bizWa = await sendBusinessBookingWhatsAppNotification({
    orderId: order.id,
    customerId: order.customerId,
    createdByProfileId: actor.profileId,
    forceResend: true,
    booking: {
      orderNumber: order.orderNumber,
      createdAt: order.createdAt,
      status: order.status,
      customerName: customer?.fullName || 'عميل غيمة',
      customerPhone: customer?.primaryPhone || '—',
      buildingCode,
      floorNumber,
      apartmentNumber,
      serviceMode: order.serviceMode,
      urgencyTier: order.urgencyTier,
      pickupScheduledAt: order.pickupScheduledAt,
      expectedReadyAt: order.expectedReadyAt,
      subtotalIqd: order.subtotalIqd,
      deliveryFeeIqd: order.deliveryFeeIqd,
      urgencyFeeIqd: order.urgencyFeeIqd,
      discountIqd: order.discountIqd,
      totalIqd: order.totalIqd,
      paidIqd: order.paidIqd,
      remainingIqd: order.remainingIqd,
      paymentMethod: order.paymentMethod,
      notes: order.notes,
      items: items.map(({ item, serviceNameAr }) => ({
        serviceNameAr,
        itemNameAr: item.itemNameAr,
        fabricNameAr: item.fabricNameAr,
        quantity: item.quantity,
        pricingMethod: item.pricingMethod,
        unitPriceIqd: item.unitPriceIqd,
        lineTotalIqd: item.lineTotalIqd,
        notes: item.notes,
      })),
    },
  });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'RESEND_BUSINESS_WHATSAPP_ALERT',
    targetTable: 'orders',
    targetId: order.id,
    metadata: {
      orderNumber: order.orderNumber,
      targetNumber: bizWa.targetNumber,
      status: bizWa.status,
      dispatched: bizWa.dispatched,
    },
    ipAddress: req.ip,
  });

  return res.json({ businessWhatsapp: bizWa });
});
