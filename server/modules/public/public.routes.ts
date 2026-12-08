import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, desc, eq, inArray, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  appSettings,
  buildingCategories,
  buildingFloors,
  buildings,
  customerAddresses,
  customerNotifications,
  customers,
  deliveryTasks,
  employees,
  invoices,
  orderItems,
  orderPhotos,
  orderStatusHistory,
  orders,
  pricingRules,
  profiles,
  residentialComplexes,
  serviceItems,
  services,
  visitorConsents,
} from '../../../src/db/schema.ts';
import { optionalAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  calculateLoyaltyPointsEarned,
  canAccessOrder,
  computeOrderTotals,
  computeTurnaroundSchedule,
  DEFAULT_SITE_CONFIG,
  formatIqd,
  hasPermission,
  mapOrderStatusToTrackingStage,
  matchesOrderPhoneVerification,
  type SiteConfig,
} from '../../../src/utils/domainRules.ts';
import { sendWhatsAppMessage } from '../whatsapp/whatsapp.service.ts';
import { postDoubleEntryJournal } from '../../utils/accounting.ts';
import { defaultMediaStorageAdapter } from '../../utils/objectStorage.ts';

export const publicRouter = Router();

const SERVICE_MEDIA_DIR = path.resolve(process.cwd(), 'private_uploads', 'services_media');
const SITE_MEDIA_DIR = path.resolve(process.cwd(), 'private_uploads', 'site_media');
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

publicRouter.get('/site-settings', async (_req, res) => {
  try {
    const [row] = await db.select().from(appSettings).where(eq(appSettings.key, 'site_config'));
    const siteConfig: SiteConfig = {
      ...DEFAULT_SITE_CONFIG,
      ...((row?.value as Partial<SiteConfig> | undefined) ?? {}),
    };
    return res.json({ siteConfig });
  } catch (err) {
    console.error('Load site settings failed:', err);
    return res.json({ siteConfig: DEFAULT_SITE_CONFIG });
  }
});

publicRouter.get('/site-media/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    return res.status(400).json({ error: 'اسم الملف غير صالح' });
  }
  const resolved = path.resolve(SITE_MEDIA_DIR, filename);
  if (!resolved.startsWith(SITE_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'الشعار غير موجود' });
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolved);
});

const consentSchema = z.object({
  visitorKey: z.string().trim().min(6).max(120),
  cookiesAccepted: z.boolean().default(false),
  notificationsEnabled: z.boolean().default(false),
  locationEnabled: z.boolean().default(false),
  latitude: z.string().max(40).optional().nullable(),
  longitude: z.string().max(40).optional().nullable(),
  accuracyMeters: z.number().int().min(0).max(100000).optional().nullable(),
  lastPath: z.string().max(200).optional().nullable(),
});

publicRouter.post('/consent', optionalAuth, async (req: AuthRequest, res) => {
  const parsed = consentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الموافقة غير صالحة' });
  }
  const d = parsed.data;
  try {
    const [saved] = await db
      .insert(visitorConsents)
      .values({
        visitorKey: d.visitorKey,
        profileId: req.actor?.profileId ?? null,
        customerId: req.actor?.customerId ?? null,
        cookiesAccepted: d.cookiesAccepted,
        notificationsEnabled: d.notificationsEnabled,
        locationEnabled: d.locationEnabled,
        latitude: d.latitude ?? null,
        longitude: d.longitude ?? null,
        accuracyMeters: d.accuracyMeters ?? null,
        lastPath: d.lastPath ?? null,
      })
      .onConflictDoUpdate({
        target: visitorConsents.visitorKey,
        set: {
          profileId: req.actor?.profileId ?? undefined,
          customerId: req.actor?.customerId ?? undefined,
          cookiesAccepted: d.cookiesAccepted,
          notificationsEnabled: d.notificationsEnabled,
          locationEnabled: d.locationEnabled,
          latitude: d.latitude ?? undefined,
          longitude: d.longitude ?? undefined,
          accuracyMeters: d.accuracyMeters ?? undefined,
          lastPath: d.lastPath ?? undefined,
          updatedAt: new Date(),
        },
      })
      .returning();

    return res.json({ consent: saved });
  } catch (err) {
    console.error('Save consent failed:', err);
    return res.status(500).json({ error: 'تعذر حفظ تفضيلات الزائر' });
  }
});

publicRouter.get('/notifications', optionalAuth, async (req: AuthRequest, res) => {
  const visitorKey = typeof req.query.visitorKey === 'string' ? req.query.visitorKey.trim() : '';
  const conditions = [];
  if (req.actor?.customerId) conditions.push(eq(customerNotifications.customerId, req.actor.customerId));
  if (req.actor?.profileId) conditions.push(eq(customerNotifications.profileId, req.actor.profileId));
  if (visitorKey) conditions.push(eq(customerNotifications.visitorKey, visitorKey));

  if (conditions.length === 0) {
    return res.json({ notifications: [], unreadCount: 0 });
  }

  try {
    const rows = await db
      .select()
      .from(customerNotifications)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(customerNotifications.createdAt))
      .limit(25);
    const unreadCount = rows.filter((r) => !r.isRead).length;
    return res.json({ notifications: rows, unreadCount });
  } catch (err) {
    console.error('Fetch notifications failed:', err);
    return res.json({ notifications: [], unreadCount: 0 });
  }
});

publicRouter.post('/notifications/read-all', optionalAuth, async (req: AuthRequest, res) => {
  const visitorKey = typeof req.body?.visitorKey === 'string' ? req.body.visitorKey.trim() : '';
  const conditions = [];
  if (req.actor?.customerId) conditions.push(eq(customerNotifications.customerId, req.actor.customerId));
  if (req.actor?.profileId) conditions.push(eq(customerNotifications.profileId, req.actor.profileId));
  if (visitorKey) conditions.push(eq(customerNotifications.visitorKey, visitorKey));
  if (conditions.length === 0) return res.json({ updated: 0 });

  await db
    .update(customerNotifications)
    .set({ isRead: true, readAt: new Date() })
    .where(conditions.length === 1 ? conditions[0] : or(...conditions));
  return res.json({ ok: true });
});

publicRouter.post('/notifications/:notificationId/read', optionalAuth, async (req: AuthRequest, res) => {
  const visitorKey = typeof req.body?.visitorKey === 'string' ? req.body.visitorKey.trim() : '';
  const conditions = [];
  if (req.actor?.customerId) conditions.push(eq(customerNotifications.customerId, req.actor.customerId));
  if (req.actor?.profileId) conditions.push(eq(customerNotifications.profileId, req.actor.profileId));
  if (visitorKey) conditions.push(eq(customerNotifications.visitorKey, visitorKey));
  if (conditions.length === 0) return res.status(401).json({ error: 'غير مصرح' });

  const ownerScope = conditions.length === 1 ? conditions[0] : or(...conditions);
  const [updated] = await db
    .update(customerNotifications)
    .set({ isRead: true, readAt: new Date() })
    .where(and(eq(customerNotifications.id, req.params.notificationId), ownerScope))
    .returning();

  if (!updated) return res.status(404).json({ error: 'الإشعار غير موجود' });
  return res.json({ ok: true, notification: updated });
});

publicRouter.get('/services/media/:filename', (req, res) => {
  const filename = req.params.filename;
  if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
    return res.status(400).json({ error: 'اسم الملف غير صالح' });
  }
  const resolved = path.resolve(SERVICE_MEDIA_DIR, filename);
  if (!resolved.startsWith(SERVICE_MEDIA_DIR + path.sep) || !fs.existsSync(resolved)) {
    return res.status(404).json({ error: 'الصورة غير موجودة' });
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.sendFile(resolved);
});

publicRouter.get('/services', async (_req, res) => {
  try {
    const activeServices = await db
      .select()
      .from(services)
      .where(eq(services.isActive, true))
      .orderBy(asc(services.sortOrder), asc(services.id));

    const activeServiceIds = activeServices.map((s) => s.id);
    const activeItems =
      activeServiceIds.length > 0
        ? await db
            .select()
            .from(serviceItems)
            .where(and(eq(serviceItems.isActive, true), inArray(serviceItems.serviceId, activeServiceIds)))
            .orderBy(asc(serviceItems.sortOrder), asc(serviceItems.id))
        : [];

    const rules = await db
      .select()
      .from(pricingRules)
      .where(eq(pricingRules.isActive, true));

    res.json({ services: activeServices, items: activeItems, pricingRules: rules });
  } catch (err) {
    console.error('Error loading public services:', err);
    res.status(500).json({ error: 'تعذر تحميل قائمة الخدمات حالياً' });
  }
});

publicRouter.get('/complex', async (_req, res) => {
  try {
    const [complex] = await db.select().from(residentialComplexes).limit(1);
    const categories = await db
      .select()
      .from(buildingCategories)
      .orderBy(asc(buildingCategories.categoryCode));
    const allBuildings = await db
      .select()
      .from(buildings)
      .where(eq(buildings.isActive, true))
      .orderBy(asc(buildings.id));

    res.json({ complex, categories, buildings: allBuildings });
  } catch (err) {
    console.error('Error loading complex data:', err);
    res.status(500).json({ error: 'تعذر تحميل بيانات مجمع دار السلام' });
  }
});

publicRouter.get('/complex/buildings/:buildingId/apartments', async (req, res) => {
  const buildingId = Number(req.params.buildingId);
  if (!Number.isInteger(buildingId) || buildingId <= 0) {
    return res.status(400).json({ error: 'معرف البناية غير صالح' });
  }

  try {
    const [building] = await db.select().from(buildings).where(eq(buildings.id, buildingId));
    if (!building) {
      return res.status(404).json({ error: 'البناية غير موجودة' });
    }

    const floors = await db
      .select()
      .from(buildingFloors)
      .where(eq(buildingFloors.buildingId, buildingId))
      .orderBy(desc(buildingFloors.floorNumber));

    const apts = await db
      .select()
      .from(apartments)
      .where(eq(apartments.buildingId, buildingId))
      .orderBy(desc(apartments.floorNumber), asc(apartments.unitSequence));

    return res.json({ building, floors, apartments: apts });
  } catch (err) {
    console.error('Error loading building apartments:', err);
    return res.status(500).json({ error: 'تعذر تحميل الشقق لهذه البناية' });
  }
});

const bookingPhotoSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Data: z.string().min(20).max(6_500_000),
  damageNotes: z.string().max(300).optional(),
});

const bookingSchema = z.object({
  fullName: z.string().trim().min(2, 'الاسم مطلوب').max(120),
  phone: z.string().trim().min(8, 'رقم الهاتف غير صالح').max(20),
  apartmentId: z.number().int().positive('يجب اختيار الشقة من مجمع دار السلام'),
  residencyType: z.enum(['owner', 'tenant']).default('tenant'),
  serviceMode: z.enum(['pickup_delivery', 'direct_dropoff']).default('pickup_delivery'),
  paymentMethod: z.enum(['cash_on_delivery', 'cash_at_store', 'superqi', 'zaincash']),
  isUrgent: z.boolean().default(false),
  customerLat: z.string().max(40).optional().nullable(),
  customerLng: z.string().max(40).optional().nullable(),
  locationAccuracyM: z.number().int().min(0).max(50000).optional().nullable(),
  pickupScheduledAt: z.string().optional(),
  notes: z.string().max(600).optional(),
  items: z
    .array(
      z.object({
        serviceId: z.number().int().positive(),
        serviceItemId: z.number().int().positive().optional(),
        quantity: z.number().int().min(1).max(200),
      }),
    )
    .min(1, 'اختر قطعة أو خدمة واحدة على الأقل'),
  photos: z.array(bookingPhotoSchema).max(6).optional(),
});

publicRouter.post('/bookings', optionalAuth, async (req: AuthRequest, res) => {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الحجز غير مكتملة', details: parsed.error.flatten() });
  }

  const input = parsed.data;
  const latNum = input.customerLat ? Number(input.customerLat) : NaN;
  const lngNum = input.customerLng ? Number(input.customerLng) : NaN;
  const hasValidCoords = Number.isFinite(latNum) && Number.isFinite(lngNum) && Math.abs(latNum) <= 90 && Math.abs(lngNum) <= 180;

  // Electronic payment methods (SuperQi / ZainCash) strictly require activated precise GPS location
  if ((input.paymentMethod === 'superqi' || input.paymentMethod === 'zaincash') && !hasValidCoords) {
    return res.status(400).json({
      error: 'يجب تفعيل وتحديد الموقع الجغرافي بدقة (GPS) لتفعيل الدفع الإلكتروني عبر ZainCash أو SuperQi.',
    });
  }

  const now = new Date();

  try {
    const result = await db.transaction(async (tx) => {
      // Lock identity & Dar Al-Salam apartment for logged-in non-staff customers
      let effectiveFullName = input.fullName;
      let effectivePhone = input.phone;
      let effectiveApartmentId = input.apartmentId;
      let effectiveResidencyType: 'owner' | 'tenant' = input.residencyType;
      let customerId = req.actor?.customerId ?? null;
      const isStaff = req.actor ? hasPermission(req.actor.roles, 'orders.write') : false;

      if (customerId && !isStaff) {
        const [registeredCust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, customerId));
        if (registeredCust) {
          effectiveFullName = registeredCust.fullName;
          effectivePhone = registeredCust.primaryPhone;
        }
        const linkedAddrs = await tx
          .select()
          .from(customerAddresses)
          .where(eq(customerAddresses.customerId, customerId))
          .orderBy(desc(customerAddresses.isPrimary), asc(customerAddresses.createdAt));

        if (linkedAddrs[0]) {
          effectiveApartmentId = linkedAddrs[0].apartmentId;
          effectiveResidencyType =
            linkedAddrs[0].residencyType === 'owner' ? 'owner' : 'tenant';
        }
      }

      const [apt] = await tx
        .select()
        .from(apartments)
        .where(eq(apartments.id, effectiveApartmentId));
      if (!apt) {
        throw new Error('APARTMENT_NOT_FOUND');
      }

      const [bldg] = await tx.select().from(buildings).where(eq(buildings.id, apt.buildingId));

      // Verify pricing strictly on the server from DB catalog
      const dbServices = await tx.select().from(services);
      const dbItems = await tx.select().from(serviceItems);
      const svcMap = new Map(dbServices.map((s) => [s.id, s]));
      const itemMap = new Map(dbItems.map((i) => [i.id, i]));

      const pricedItems = input.items.map((reqItem) => {
        const svc = svcMap.get(reqItem.serviceId);
        if (!svc || !svc.isActive) {
          throw new Error('INVALID_SERVICE');
        }
        const specificItem = reqItem.serviceItemId ? itemMap.get(reqItem.serviceItemId) : undefined;
        const unitPrice = specificItem ? specificItem.priceIqd : svc.basePriceIqd;
        const itemNameAr = specificItem ? `${svc.nameAr} — ${specificItem.nameAr}` : svc.nameAr;
        const itemNameEn = specificItem ? `${svc.nameEn} — ${specificItem.nameEn}` : svc.nameEn;
        return {
          serviceId: svc.id,
          serviceItemId: specificItem?.id ?? null,
          itemNameAr,
          itemNameEn,
          quantity: reqItem.quantity,
          unitPriceIqd: unitPrice,
          lineTotalIqd: reqItem.quantity * unitPrice,
        };
      });

      const provisionalSubtotal = pricedItems.reduce((s, x) => s + x.lineTotalIqd, 0);
      const deliveryFeeIqd =
        input.serviceMode === 'pickup_delivery' && provisionalSubtotal < 25000 ? 2000 : 0;

      // Turnaround SLA: Always 48h standard, or 24h express (+2,000 IQD)
      const schedule = computeTurnaroundSchedule(now, Boolean(input.isUrgent));

      const totals = computeOrderTotals({
        items: pricedItems.map((x) => ({ quantity: x.quantity, unitPriceIqd: x.unitPriceIqd })),
        discountIqd: 0,
        deliveryFeeIqd,
        urgencyFeeIqd: schedule.urgencyFeeIqd,
      });

      if (!customerId) {
        const existingByPhone = await tx
          .select()
          .from(customers)
          .where(eq(customers.primaryPhone, effectivePhone));

        if (existingByPhone[0]) {
          customerId = existingByPhone[0].id;
        } else {
          const code = `GHM-C-${Math.floor(10000 + Math.random() * 89999)}`;
          const [createdCustomer] = await tx
            .insert(customers)
            .values({
              profileId: req.actor?.profileId ?? null,
              customerCode: code,
              fullName: effectiveFullName,
              primaryPhone: effectivePhone,
              email: req.actor?.email ?? null,
            })
            .returning();
          customerId = createdCustomer.id;
        }
      }

      await tx
        .insert(customerAddresses)
        .values({
          customerId,
          apartmentId: apt.id,
          residencyType: effectiveResidencyType,
          isPrimary: true,
        })
        .onConflictDoNothing();

      if (apt.occupancyStatus !== 'occupied') {
        await tx
          .update(apartments)
          .set({ occupancyStatus: 'occupied' })
          .where(eq(apartments.id, apt.id));
      }

      const orderNumber = `GHM-${new Date().getFullYear().toString().slice(-2)}${String(
        Math.floor(100000 + Math.random() * 899999),
      )}`;
      const qrToken = crypto.randomBytes(12).toString('hex');
      const initialStatus = input.serviceMode === 'pickup_delivery' ? 'Pickup Scheduled' : 'New';

      const [createdOrder] = await tx
        .insert(orders)
        .values({
          orderNumber,
          customerId,
          apartmentId: apt.id,
          serviceMode: input.serviceMode,
          urgencyTier: schedule.urgencyTier,
          status: initialStatus,
          paymentStatus: 'Unpaid',
          paymentMethod: input.paymentMethod,
          subtotalIqd: totals.subtotalIqd,
          discountIqd: totals.discountIqd,
          deliveryFeeIqd: totals.deliveryFeeIqd,
          urgencyFeeIqd: totals.urgencyFeeIqd,
          totalIqd: totals.totalIqd,
          paidIqd: 0,
          remainingIqd: totals.totalIqd,
          pickupScheduledAt: input.pickupScheduledAt ? new Date(input.pickupScheduledAt) : null,
          deliveryScheduledAt: schedule.expectedReadyAt,
          expectedReadyAt: schedule.expectedReadyAt,
          customerLat: hasValidCoords ? String(latNum) : null,
          customerLng: hasValidCoords ? String(lngNum) : null,
          locationAccuracyM: input.locationAccuracyM ?? null,
          locationVerified: hasValidCoords,
          pickupCourierStatus:
            input.serviceMode === 'pickup_delivery' ? 'awaiting_dispatch' : 'handed_to_ghayma',
          notes: input.notes ?? null,
          qrToken,
          source: 'web_booking',
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(
          pricedItems.map((pi) => ({
            orderId: createdOrder.id,
            serviceId: pi.serviceId,
            serviceItemId: pi.serviceItemId,
            itemNameAr: pi.itemNameAr,
            quantity: pi.quantity,
            unitPriceIqd: pi.unitPriceIqd,
            lineTotalIqd: pi.lineTotalIqd,
          })),
        )
        .returning();

      await tx.insert(orderStatusHistory).values({
        orderId: createdOrder.id,
        previousStatus: null,
        newStatus: initialStatus,
        changedByProfileId: req.actor?.profileId ?? null,
        changedByName: req.actor?.fullName || effectiveFullName,
        note: input.isUrgent
          ? 'حجز إلكتروني مستعجل (24 ساعة)'
          : 'حجز إلكتروني قياسي (48 ساعة)',
      });

      if (input.serviceMode === 'pickup_delivery') {
        await tx.insert(deliveryTasks).values({
          orderId: createdOrder.id,
          taskType: 'pickup',
          apartmentId: apt.id,
          scheduledAt: input.pickupScheduledAt ? new Date(input.pickupScheduledAt) : null,
          status: 'Pending',
        });
      }

      // Save customer-uploaded garment photos via S3 Object Storage adapter (with local fallback)
      let uploadedPhotosCount = 0;
      if (input.photos && input.photos.length > 0) {
        for (const photoInput of input.photos) {
          const cleanBase64 = photoInput.base64Data.replace(/^data:image\/\w+;base64,/, '');
          const buffer = Buffer.from(cleanBase64, 'base64');
          if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
            throw new Error('INVALID_PHOTO_SIZE');
          }
          const ext = ALLOWED_MIME_EXT[photoInput.mimeType];
          const fileUuid = crypto.randomUUID();
          const objectKey = `orders/${createdOrder.id}/${fileUuid}.${ext}`;
          const stored = await defaultMediaStorageAdapter.putObject({
            objectKey,
            buffer,
            mimeType: photoInput.mimeType,
          });

          await tx.insert(orderPhotos).values({
            orderId: createdOrder.id,
            stage: 'Customer Booking',
            storagePath: `${createdOrder.id}/${fileUuid}.${ext}`,
            storageProvider: stored.provider,
            bucketName: stored.bucketName,
            objectKey: stored.objectKey,
            sha256Hash: stored.sha256Hash,
            mimeType: photoInput.mimeType,
            sizeBytes: buffer.byteLength,
            damageNotes: photoInput.damageNotes?.trim() || 'صورة قطعة مرفقة من العميل عند الحجز',
            isCustomerVisible: true,
            deletionStatus: 'active',
            uploadedByProfileId: req.actor?.profileId ?? null,
            uploadedByName: effectiveFullName,
          });
          uploadedPhotosCount += 1;
        }
      }

      const invoiceNumber = `INV-${orderNumber}`;
      const [createdInvoice] = await tx
        .insert(invoices)
        .values({
          invoiceNumber,
          orderId: createdOrder.id,
          customerId,
          invoiceType: 'order_invoice',
          subtotalIqd: totals.subtotalIqd,
          discountIqd: totals.discountIqd,
          deliveryFeeIqd: totals.deliveryFeeIqd,
          urgencyFeeIqd: totals.urgencyFeeIqd,
          totalIqd: totals.totalIqd,
          status: 'issued',
          issuedByProfileId: req.actor?.profileId ?? null,
        })
        .returning();

      if (totals.totalIqd > 0) {
        await postDoubleEntryJournal(tx, {
          sourceType: 'invoice',
          sourceId: createdInvoice.id,
          description: `إصدار فاتورة مبيعات طلب رقم ${orderNumber}`,
          createdByProfileId: req.actor?.profileId ?? null,
          lines: [
            {
              accountCode: '1100',
              accountNameAr: 'الذمم المدينة (مستحقات العملاء)',
              debitIqd: totals.totalIqd,
              creditIqd: 0,
              memo: `استحقاق طلب ${orderNumber}`,
            },
            {
              accountCode: '4000',
              accountNameAr: 'إيرادات خدمات الغسيل',
              debitIqd: 0,
              creditIqd: totals.totalIqd,
              memo: `إيراد طلب ${orderNumber}`,
            },
          ],
        });
      }

      if (input.serviceMode === 'pickup_delivery') {
        await tx.insert(customerNotifications).values({
          customerId,
          profileId: req.actor?.profileId ?? null,
          orderId: createdOrder.id,
          titleAr: `تم تأكيد حجز الطلب ${orderNumber}`,
          titleEn: `Booking confirmed (${orderNumber})`,
          bodyAr: 'لم يُستلم من المندوب بعد — جاري إرسال مندوب إلى شقتكم، يرجى تواجد أحد في الشقة، سيصل إليكم قريباً.',
          bodyEn: 'Your order is scheduled. A courier is being dispatched to your apartment shortly.',
          channel: 'in_app',
          actionUrl: `/track-order/${orderNumber}?token=${qrToken}`,
        });
      }

      return {
        order: createdOrder,
        buildingCode: bldg.buildingCode,
        floorNumber: apt.floorNumber,
        apartmentNumber: apt.apartmentNumber,
        customerId,
        customerName: effectiveFullName,
        customerPhone: effectivePhone,
        invoiceNumber,
        items: insertedItems.map((it, idx) => ({
          ...it,
          itemNameEn: pricedItems[idx]?.itemNameEn ?? it.itemNameAr,
        })),
        turnaroundHours: schedule.turnaroundHours,
        uploadedPhotosCount,
      };
    });

    const waResult = await sendWhatsAppMessage({
      customerId: result.customerId,
      orderId: result.order.id,
      phoneNumber: result.customerPhone,
      messageType: 'template',
      templateKey: 'order_created',
      variables: {
        customerName: result.customerName,
        orderNumber: result.order.orderNumber,
        buildingCode: result.buildingCode,
        apartmentNumber: result.apartmentNumber,
        amountIqd: formatIqd(result.order.totalIqd, 'ar'),
      },
    });

    return res.status(201).json({
      orderId: result.order.id,
      orderNumber: result.order.orderNumber,
      qrToken: result.order.qrToken,
      status: result.order.status,
      paymentStatus: result.order.paymentStatus,
      serviceMode: result.order.serviceMode,
      paymentMethod: result.order.paymentMethod,
      urgencyTier: result.order.urgencyTier,
      urgencyFeeIqd: result.order.urgencyFeeIqd,
      turnaroundHours: result.turnaroundHours,
      expectedReadyAt: result.order.expectedReadyAt,
      subtotalIqd: result.order.subtotalIqd,
      discountIqd: result.order.discountIqd,
      deliveryFeeIqd: result.order.deliveryFeeIqd,
      totalIqd: result.order.totalIqd,
      paidIqd: result.order.paidIqd,
      remainingIqd: result.order.remainingIqd,
      estimatedLoyaltyPoints: calculateLoyaltyPointsEarned(result.order.totalIqd),
      invoiceNumber: result.invoiceNumber,
      customerName: result.customerName,
      customerPhone: result.customerPhone,
      buildingCode: result.buildingCode,
      floorNumber: result.floorNumber,
      apartmentNumber: result.apartmentNumber,
      pickupCourierStatus: result.order.pickupCourierStatus,
      pickupConfirmedByName: result.order.pickupConfirmedByName,
      locationVerified: result.order.locationVerified,
      items: result.items,
      uploadedPhotosCount: result.uploadedPhotosCount,
      createdAt: result.order.createdAt,
      whatsappStatus: waResult.status,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'APARTMENT_NOT_FOUND') {
      return res.status(400).json({ error: 'الشقة المحددة غير موجودة في مجمع دار السلام' });
    }
    if (err instanceof Error && err.message === 'INVALID_SERVICE') {
      return res.status(400).json({ error: 'إحدى الخدمات المختارة غير متاحة حالياً' });
    }
    if (err instanceof Error && err.message === 'INVALID_PHOTO_SIZE') {
      return res.status(400).json({ error: 'حجم إحدى الصور يتجاوز الحد المسموح (4.5 ميجابايت)' });
    }
    console.error('Booking failed:', err);
    return res.status(500).json({ error: 'تعذر إتمام الحجز حالياً' });
  }
});

publicRouter.get('/orders/track/:identifier', optionalAuth, async (req: AuthRequest, res) => {
  const identifier = req.params.identifier.trim();
  if (!identifier || identifier.length > 64) {
    return res.status(400).json({ error: 'رقم الطلب غير صالح' });
  }

  try {
    const byOrderNum = await db
      .select()
      .from(orders)
      .where(eq(orders.orderNumber, identifier.toUpperCase()));

    const byQrToken =
      byOrderNum.length > 0
        ? []
        : await db.select().from(orders).where(eq(orders.qrToken, identifier));

    const found = byOrderNum[0] || byQrToken[0];

    if (!found) {
      return res.status(404).json({ error: 'لم يتم العثور على طلب بهذا الرقم' });
    }

    const queryToken = typeof req.query.token === 'string' ? req.query.token.trim() : '';
    const submittedPhone =
      typeof req.query.phone === 'string'
        ? req.query.phone.trim()
        : typeof req.query.phoneLast4 === 'string'
          ? req.query.phoneLast4.trim()
          : '';

    const isQrMatch = byQrToken.length > 0 || (queryToken.length > 0 && queryToken === found.qrToken);
    const isActorAuthorized = req.actor ? canAccessOrder(req.actor, found) : false;

    const [cust] = await db.select().from(customers).where(eq(customers.id, found.customerId));
    const isPhoneMatch = submittedPhone
      ? matchesOrderPhoneVerification(cust?.primaryPhone, submittedPhone)
      : false;

    if (submittedPhone && !isPhoneMatch && !isQrMatch && !isActorAuthorized) {
      return res.status(403).json({ error: 'رقم الهاتف المدخل لا يطابق رقم العميل المرتبط بهذا الطلب' });
    }

    const trackingStage = mapOrderStatusToTrackingStage(found.status);

    // Security Gate: Never disclose PII or financial details by orderNumber alone without auth, QR token, or verified phone
    if (!isQrMatch && !isActorAuthorized && !isPhoneMatch) {
      return res.json({
        verificationRequired: true,
        orderNumber: found.orderNumber,
        status: found.status,
        trackingStage,
        updatedAt: found.updatedAt,
      });
    }

    const items = await db
      .select({
        itemNameAr: orderItems.itemNameAr,
        quantity: orderItems.quantity,
        lineTotalIqd: orderItems.lineTotalIqd,
      })
      .from(orderItems)
      .where(eq(orderItems.orderId, found.id));

    const history = await db
      .select({
        newStatus: orderStatusHistory.newStatus,
        note: orderStatusHistory.note,
        createdAt: orderStatusHistory.createdAt,
      })
      .from(orderStatusHistory)
      .where(eq(orderStatusHistory.orderId, found.id))
      .orderBy(asc(orderStatusHistory.createdAt));

    let locationLabel = 'مجمع دار السلام';
    if (found.apartmentId) {
      const [apt] = await db.select().from(apartments).where(eq(apartments.id, found.apartmentId));
      if (apt) {
        const [bldg] = await db.select().from(buildings).where(eq(buildings.id, apt.buildingId));
        if (bldg) {
          locationLabel = `بناية ${bldg.buildingCode} — الطابق ${apt.floorNumber} — شقة ${apt.apartmentNumber}`;
        }
      }
    }

    let assignedCourierName: string | null = null;
    if (found.assignedCourierId) {
      const [courierRow] = await db
        .select({ fullName: profiles.fullName })
        .from(employees)
        .innerJoin(profiles, eq(employees.profileId, profiles.id))
        .where(eq(employees.id, found.assignedCourierId));
      assignedCourierName = courierRow?.fullName ?? null;
    }

    return res.json({
      verificationRequired: false,
      orderNumber: found.orderNumber,
      status: found.status,
      trackingStage,
      paymentStatus: found.paymentStatus,
      serviceMode: found.serviceMode,
      urgencyTier: found.urgencyTier,
      urgencyFeeIqd: found.urgencyFeeIqd,
      expectedReadyAt: found.expectedReadyAt,
      pickupScheduledAt: found.pickupScheduledAt,
      pickupCourierStatus: found.pickupCourierStatus,
      pickupConfirmedByName: found.pickupConfirmedByName || assignedCourierName,
      pickupConfirmedAt: found.pickupConfirmedAt,
      totalIqd: found.totalIqd,
      paidIqd: found.paidIqd,
      remainingIqd: found.remainingIqd,
      locationLabel,
      createdAt: found.createdAt,
      updatedAt: found.updatedAt,
      items,
      history,
    });
  } catch (err) {
    console.error('Track order failed:', err);
    return res.status(500).json({ error: 'تعذر جلب حالة الطلب' });
  }
});

// Firebase Phone Number Verification (PNV) compatibility & verification check
publicRouter.post('/pnv/verify', async (req, res) => {
  const schema = z.object({
    userConsent: z.boolean(),
    platform: z.enum(['web', 'android', 'ios']),
    carrierToken: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success || !parsed.data.userConsent) {
    return res.status(400).json({
      verified: false,
      fallbackRequired: true,
      method: 'sms_otp',
      reason: 'موافقة المستخدم الصريحة مطلوبة قبل فحص رقم الهاتف.',
    });
  }

  const pnvKey = process.env.PNV_SERVER_KEY?.trim();
  if (parsed.data.platform === 'web' || !pnvKey || !parsed.data.carrierToken) {
    return res.json({
      verified: false,
      pnvSupported: false,
      fallbackRequired: true,
      method: 'firebase_sms_otp',
      message:
        'التحقق المباشر عبر شركة الاتصالات (PNV) غير متاح على المتصفح أو لشركة الاتصالات الحالية؛ يتم استخدام Firebase SMS OTP كبديل موثق.',
    });
  }

  return res.json({
    verified: false,
    pnvSupported: false,
    fallbackRequired: true,
    method: 'firebase_sms_otp',
    message: 'يتطلب التحقق تفعيل تكامل شركة الاتصالات الرسمي على Android مع توقيع الخادم.',
  });
});
