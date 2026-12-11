import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, count, desc, eq, inArray, isNull, lte, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import { ensureCatalogSeeded } from '../../../src/db/seed.ts';
import {
  apartments,
  appSettings,
  buildingCategories,
  buildingFloors,
  buildings,
  catalogMediaAssets,
  customerAddresses,
  customerNotifications,
  customers,
  deliveryTasks,
  employees,
  fabrics,
  invoices,
  itemFabrics,
  orderItems,
  orderPhotos,
  orderStatusHistory,
  orders,
  pricingRules,
  profiles,
  pwaSettings,
  residentialComplexes,
  serviceAvailability,
  serviceItems,
  serviceOptions,
  services,
  visitorConsents,
} from '../../../src/db/schema.ts';
import { optionalAuth, type AuthRequest } from '../../middleware/auth.ts';
import {
  calculateLoyaltyPointsEarned,
  canAccessOrder,
  computeOrderTotals,
  computeTurnaroundSchedule,
  DEFAULT_PWA_CONFIG,
  DEFAULT_SITE_CONFIG,
  evaluateBookability,
  formatIqd,
  hasPermission,
  mapOrderStatusToTrackingStage,
  matchesOrderPhoneVerification,
  validateDarAlSalamHierarchy,
  type PwaConfig,
  type SiteConfig,
} from '../../../src/utils/domainRules.ts';
import {
  sendBusinessBookingWhatsAppNotification,
  sendWhatsAppMessage,
} from '../whatsapp/whatsapp.service.ts';
import { getPushRuntimeStatus } from '../notifications/notifications.service.ts';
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
    const raw = (row?.value as Partial<SiteConfig> | undefined) ?? {};
    const cleanTechPartner =
      raw.techPartner && !raw.techPartner.includes('ABRAZ')
        ? raw.techPartner
        : DEFAULT_SITE_CONFIG.techPartner;
    const cleanDescAr =
      raw.descriptionAr && !raw.descriptionAr.includes('ABRAZ')
        ? raw.descriptionAr
        : DEFAULT_SITE_CONFIG.descriptionAr;
    const cleanDescEn =
      raw.descriptionEn && !raw.descriptionEn.includes('ABRAZ')
        ? raw.descriptionEn
        : DEFAULT_SITE_CONFIG.descriptionEn;
    const cleanPhone =
      raw.supportPhone && !raw.supportPhone.includes('770 000 0000')
        ? raw.supportPhone
        : DEFAULT_SITE_CONFIG.supportPhone;

    const siteConfig: SiteConfig = {
      ...DEFAULT_SITE_CONFIG,
      ...raw,
      techPartner: cleanTechPartner,
      descriptionAr: cleanDescAr,
      descriptionEn: cleanDescEn,
      supportPhone: cleanPhone,
    };
    return res.json({ siteConfig });
  } catch (err) {
    console.error('Load site settings failed:', err);
    return res.json({ siteConfig: DEFAULT_SITE_CONFIG });
  }
});

async function loadEffectivePwaConfig(): Promise<PwaConfig> {
  try {
    const [row] = await db
      .select()
      .from(pwaSettings)
      .where(eq(pwaSettings.settingKey, 'default'))
      .limit(1);
    if (!row) return DEFAULT_PWA_CONFIG;
    return {
      appName: row.appName || DEFAULT_PWA_CONFIG.appName,
      shortName: row.shortName || DEFAULT_PWA_CONFIG.shortName,
      descriptionAr: row.descriptionAr || DEFAULT_PWA_CONFIG.descriptionAr,
      descriptionEn: row.descriptionEn || DEFAULT_PWA_CONFIG.descriptionEn,
      iconUrl: row.iconUrl || DEFAULT_PWA_CONFIG.iconUrl,
      splashImageUrl: row.splashImageUrl || DEFAULT_PWA_CONFIG.splashImageUrl,
      splashBgColor: row.splashBgColor || DEFAULT_PWA_CONFIG.splashBgColor,
      themeColor: row.themeColor || DEFAULT_PWA_CONFIG.themeColor,
      backgroundColor: row.backgroundColor || DEFAULT_PWA_CONFIG.backgroundColor,
      installBannerTextAr: row.installBannerTextAr || DEFAULT_PWA_CONFIG.installBannerTextAr,
      installBannerTextEn: row.installBannerTextEn || DEFAULT_PWA_CONFIG.installBannerTextEn,
      showInstallButton: row.showInstallButton ?? DEFAULT_PWA_CONFIG.showInstallButton,
      iosInstructionsAr: row.iosInstructionsAr || DEFAULT_PWA_CONFIG.iosInstructionsAr,
      iosInstructionsEn: row.iosInstructionsEn || DEFAULT_PWA_CONFIG.iosInstructionsEn,
      enableOfflinePage: row.enableOfflinePage ?? DEFAULT_PWA_CONFIG.enableOfflinePage,
      enablePushNotifications:
        row.enablePushNotifications ?? DEFAULT_PWA_CONFIG.enablePushNotifications,
    };
  } catch {
    return DEFAULT_PWA_CONFIG;
  }
}

publicRouter.get('/pwa-settings', async (_req, res) => {
  const pwaConfig = await loadEffectivePwaConfig();
  return res.json({ pwaConfig });
});

publicRouter.get('/manifest.webmanifest', async (_req, res) => {
  const cfg = await loadEffectivePwaConfig();
  const customIcon =
    cfg.iconUrl && cfg.iconUrl !== '/pwa-512x512.png'
      ? [
          {
            src: cfg.iconUrl,
            sizes: '512x512',
            type: cfg.iconUrl.endsWith('.jpg') ? 'image/jpeg' : 'image/png',
            purpose: 'any',
          },
        ]
      : [];
  const manifest = {
    id: '/',
    name: cfg.appName,
    short_name: cfg.shortName.slice(0, 12),
    description: cfg.descriptionAr || cfg.descriptionEn,
    theme_color: cfg.themeColor,
    background_color: cfg.backgroundColor,
    display: 'standalone',
    start_url: '/',
    scope: '/',
    dir: 'rtl',
    lang: 'ar',
    icons: [
      ...customIcon,
      {
        src: '/pwa-192x192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/pwa-maskable-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  return res.json(manifest);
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

publicRouter.get('/push-config', (_req, res) => {
  return res.json(getPushRuntimeStatus());
});

publicRouter.get('/notifications', optionalAuth, async (req: AuthRequest, res) => {
  const visitorKey = typeof req.query.visitorKey === 'string' ? req.query.visitorKey.trim() : '';
  const statusFilter = typeof req.query.status === 'string' ? req.query.status.toUpperCase() : 'ACTIVE';
  const conditions = [];
  if (req.actor?.customerId) conditions.push(eq(customerNotifications.customerId, req.actor.customerId));
  if (req.actor?.profileId) conditions.push(eq(customerNotifications.profileId, req.actor.profileId));
  if (visitorKey) conditions.push(eq(customerNotifications.visitorKey, visitorKey));

  if (conditions.length === 0) {
    return res.json({ notifications: [], unreadCount: 0 });
  }

  try {
    const now = new Date();
    const ownerScope = conditions.length === 1 ? conditions[0] : or(...conditions);
    const rows = await db
      .select()
      .from(customerNotifications)
      .where(
        and(
          ownerScope,
          ne(customerNotifications.deliveryStatus, 'cancelled'),
          or(isNull(customerNotifications.scheduledFor), lte(customerNotifications.scheduledFor, now)),
        ),
      )
      .orderBy(desc(customerNotifications.createdAt))
      .limit(50);

    const activeRows = rows.filter((r) => {
      const st = (r.status || (r.isRead ? 'READ' : 'UNREAD')).toUpperCase();
      if (statusFilter === 'ARCHIVED') return st === 'ARCHIVED';
      if (statusFilter === 'UNREAD') return !r.isRead && st !== 'ARCHIVED';
      return st !== 'ARCHIVED';
    });

    const unreadCount = rows.filter(
      (r) => !r.isRead && (r.status || 'UNREAD').toUpperCase() !== 'ARCHIVED',
    ).length;
    return res.json({ notifications: activeRows.slice(0, 25), unreadCount });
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

  const ownerScope = conditions.length === 1 ? conditions[0] : or(...conditions);
  await db
    .update(customerNotifications)
    .set({ isRead: true, status: 'READ', readAt: new Date() })
    .where(and(ownerScope, ne(customerNotifications.status, 'ARCHIVED')));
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
    .set({ isRead: true, status: 'READ', readAt: new Date() })
    .where(and(eq(customerNotifications.id, req.params.notificationId), ownerScope))
    .returning();

  if (!updated) return res.status(404).json({ error: 'الإشعار غير موجود' });
  return res.json({ ok: true, notification: updated });
});

publicRouter.post('/notifications/:notificationId/archive', optionalAuth, async (req: AuthRequest, res) => {
  const visitorKey = typeof req.body?.visitorKey === 'string' ? req.body.visitorKey.trim() : '';
  const conditions = [];
  if (req.actor?.customerId) conditions.push(eq(customerNotifications.customerId, req.actor.customerId));
  if (req.actor?.profileId) conditions.push(eq(customerNotifications.profileId, req.actor.profileId));
  if (visitorKey) conditions.push(eq(customerNotifications.visitorKey, visitorKey));
  if (conditions.length === 0) return res.status(401).json({ error: 'غير مصرح' });

  const ownerScope = conditions.length === 1 ? conditions[0] : or(...conditions);
  const now = new Date();
  const [updated] = await db
    .update(customerNotifications)
    .set({ isRead: true, status: 'ARCHIVED', archivedAt: now, readAt: now })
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
    const allAvailability = await db.select().from(serviceAvailability);
    const svcAvailMap = new Map(
      allAvailability.filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
    );
    const itemAvailMap = new Map(
      allAvailability.filter((a) => a.entityType === 'item').map((a) => [a.entityId, a]),
    );

    let activeServices = (
      await db
        .select()
        .from(services)
        .where(eq(services.isActive, true))
        .orderBy(asc(services.sortOrder), asc(services.id))
    ).filter((s) => svcAvailMap.get(s.id)?.isVisible !== false);

    // Self-heal if DB tables were created (e.g., via full_schema.sql) but startup seed hasn't populated services yet
    if (activeServices.length === 0) {
      const [{ value: totalServicesCount }] = await db.select({ value: count() }).from(services);
      if (Number(totalServicesCount) === 0) {
        const seeded = await ensureCatalogSeeded().catch(() => false);
        if (seeded) {
          const refreshedAvailability = await db.select().from(serviceAvailability);
          svcAvailMap.clear();
          itemAvailMap.clear();
          for (const a of refreshedAvailability) {
            if (a.entityType === 'service') svcAvailMap.set(a.entityId, a);
            if (a.entityType === 'item') itemAvailMap.set(a.entityId, a);
          }
          allAvailability.length = 0;
          allAvailability.push(...refreshedAvailability);
          activeServices = (
            await db
              .select()
              .from(services)
              .where(eq(services.isActive, true))
              .orderBy(asc(services.sortOrder), asc(services.id))
          ).filter((s) => svcAvailMap.get(s.id)?.isVisible !== false);
        }
      }
    }

    const activeServiceIds = activeServices.map((s) => s.id);
    const activeItems =
      activeServiceIds.length > 0
        ? (
            await db
              .select()
              .from(serviceItems)
              .where(and(eq(serviceItems.isActive, true), inArray(serviceItems.serviceId, activeServiceIds)))
              .orderBy(asc(serviceItems.sortOrder), asc(serviceItems.id))
          ).filter((i) => itemAvailMap.get(i.id)?.isVisible !== false)
        : [];

    const rules = await db
      .select()
      .from(pricingRules)
      .where(eq(pricingRules.isActive, true));

    const activeFabrics = await db
      .select()
      .from(fabrics)
      .where(eq(fabrics.isActive, true))
      .orderBy(asc(fabrics.sortOrder), asc(fabrics.id));

    const activeItemIds = activeItems.map((i) => i.id);
    const activeItemFabrics =
      activeItemIds.length > 0
        ? await db
            .select()
            .from(itemFabrics)
            .where(and(eq(itemFabrics.isActive, true), inArray(itemFabrics.serviceItemId, activeItemIds)))
        : [];

    const activeOptions = await db
      .select()
      .from(serviceOptions)
      .where(eq(serviceOptions.isActive, true))
      .orderBy(asc(serviceOptions.id));

    const activeMediaAssets = await db
      .select({
        id: catalogMediaAssets.id,
        serviceId: catalogMediaAssets.serviceId,
        serviceItemId: catalogMediaAssets.serviceItemId,
        fabricId: catalogMediaAssets.fabricId,
        publicUrl: catalogMediaAssets.publicUrl,
        titleAr: catalogMediaAssets.titleAr,
        titleEn: catalogMediaAssets.titleEn,
        altAr: catalogMediaAssets.altAr,
        altEn: catalogMediaAssets.altEn,
        isDefault: catalogMediaAssets.isDefault,
        isActive: catalogMediaAssets.isActive,
      })
      .from(catalogMediaAssets)
      .where(eq(catalogMediaAssets.isActive, true))
      .orderBy(desc(catalogMediaAssets.isDefault), asc(catalogMediaAssets.id));

    res.json({
      services: activeServices,
      items: activeItems,
      pricingRules: rules,
      fabrics: activeFabrics,
      itemFabrics: activeItemFabrics,
      serviceOptions: activeOptions,
      availability: allAvailability,
      mediaAssets: activeMediaAssets,
    });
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

    const enrichedCategories = categories.map((cat) => {
      const catBuildings = allBuildings.filter((b) => b.categoryId === cat.id);
      return {
        ...cat,
        actualBuildingsCount: catBuildings.length,
        actualApartmentsCount: catBuildings.reduce((sum, b) => sum + b.totalApartments, 0),
        maxFloors: catBuildings.reduce((mx, b) => Math.max(mx, b.totalFloors), 0),
      };
    });

    const stats = {
      categoriesCount: categories.length,
      buildingsCount: allBuildings.length,
      totalFloorsCount: allBuildings.reduce((s, b) => s + b.totalFloors, 0),
      apartmentsCount: allBuildings.reduce((s, b) => s + b.totalApartments, 0),
    };

    res.json({ complex, categories: enrichedCategories, buildings: allBuildings, stats });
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
      .select({
        id: buildingFloors.id,
        buildingId: buildingFloors.buildingId,
        floorNumber: buildingFloors.floorNumber,
      })
      .from(buildingFloors)
      .where(eq(buildingFloors.buildingId, buildingId))
      .orderBy(desc(buildingFloors.floorNumber));

    // Strictly return only structural / safe non-PII labels (never customer names or phones)
    const rawApts = await db
      .select({
        id: apartments.id,
        buildingId: apartments.buildingId,
        floorId: apartments.floorId,
        floorNumber: apartments.floorNumber,
        unitSequence: apartments.unitSequence,
        apartmentNumber: apartments.apartmentNumber,
        occupancyStatus: apartments.occupancyStatus,
      })
      .from(apartments)
      .where(eq(apartments.buildingId, buildingId))
      .orderBy(desc(apartments.floorNumber), asc(apartments.unitSequence));

    const safeApts = rawApts.map((a) => ({
      id: a.id,
      buildingId: a.buildingId,
      floorId: a.floorId,
      floorNumber: a.floorNumber,
      unitSequence: a.unitSequence,
      apartmentNumber: a.apartmentNumber,
      isOccupied: a.occupancyStatus === 'occupied',
    }));

    return res.json({ building, floors, apartments: safeApts });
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
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
  selectedCategoryId: z.number().int().positive().optional().nullable(),
  selectedBuildingId: z.number().int().positive().optional().nullable(),
  selectedFloorNumber: z.number().int().positive().optional().nullable(),
  fullName: z.string().trim().min(2, 'الاسم مطلوب').max(120),
  phone: z.string().trim().min(8, 'رقم الهاتف غير صالح').max(20),
  apartmentId: z.number().int().positive('يجب اختيار الشقة من مجمع دار السلام'),
  residencyType: z.enum(['owner', 'tenant']).default('tenant'),
  serviceMode: z.enum(['pickup_delivery', 'direct_dropoff']).default('pickup_delivery'),
  paymentMethod: z.enum(['cash_on_delivery', 'cash_at_store']),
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
        fabricId: z.number().int().positive().optional().nullable(),
        attributes: z.record(z.string(), z.unknown()).optional().nullable(),
        dimensions: z
          .object({
            lengthM: z.number().positive().max(100).optional(),
            widthM: z.number().positive().max(100).optional(),
            areaSqm: z.number().positive().max(1000).optional(),
            weightKg: z.number().positive().max(500).optional(),
          })
          .optional()
          .nullable(),
        notes: z.string().max(300).optional().nullable(),
      }),
    )
    .min(1, 'اختر قطعة أو خدمة واحدة على الأقل'),
  photos: z.array(bookingPhotoSchema).max(6).optional(),
});

publicRouter.post('/bookings', optionalAuth, async (req: AuthRequest, res) => {
  const parsed = bookingSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الحجز غير مكتملة أو غير صالحة', details: parsed.error.flatten() });
  }

  const input = parsed.data;
  const latNum = input.customerLat ? Number(input.customerLat) : NaN;
  const lngNum = input.customerLng ? Number(input.customerLng) : NaN;
  const hasValidCoords = Number.isFinite(latNum) && Number.isFinite(lngNum) && Math.abs(latNum) <= 90 && Math.abs(lngNum) <= 180;

  if (input.idempotencyKey) {
    const [existingOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.clientIdempotencyKey, input.idempotencyKey))
      .limit(1);
    if (existingOrder) {
      const [cust] = await db.select().from(customers).where(eq(customers.id, existingOrder.customerId));
      const [apt] = existingOrder.apartmentId
        ? await db.select().from(apartments).where(eq(apartments.id, existingOrder.apartmentId))
        : [undefined];
      const [bldg] = apt
        ? await db.select().from(buildings).where(eq(buildings.id, apt.buildingId))
        : [undefined];
      const existingItems = await db
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, existingOrder.id));
      return res.status(200).json({
        deduplicated: true,
        orderId: existingOrder.id,
        orderNumber: existingOrder.orderNumber,
        qrToken: existingOrder.qrToken,
        status: existingOrder.status,
        paymentStatus: existingOrder.paymentStatus,
        serviceMode: existingOrder.serviceMode,
        paymentMethod: existingOrder.paymentMethod,
        urgencyTier: existingOrder.urgencyTier,
        urgencyFeeIqd: existingOrder.urgencyFeeIqd,
        turnaroundHours: existingOrder.urgencyTier === 'express_24h' ? 24 : 48,
        expectedReadyAt: existingOrder.expectedReadyAt,
        subtotalIqd: existingOrder.subtotalIqd,
        discountIqd: existingOrder.discountIqd,
        deliveryFeeIqd: existingOrder.deliveryFeeIqd,
        totalIqd: existingOrder.totalIqd,
        paidIqd: existingOrder.paidIqd,
        remainingIqd: existingOrder.remainingIqd,
        estimatedLoyaltyPoints: calculateLoyaltyPointsEarned(existingOrder.totalIqd),
        invoiceNumber: `INV-${existingOrder.orderNumber}`,
        customerName: cust?.fullName || input.fullName,
        customerPhone: cust?.primaryPhone || input.phone,
        buildingCode: bldg?.buildingCode || '—',
        floorNumber: apt?.floorNumber || 1,
        apartmentNumber: apt?.apartmentNumber || '—',
        pickupCourierStatus: existingOrder.pickupCourierStatus,
        pickupConfirmedByName: existingOrder.pickupConfirmedByName,
        locationVerified: existingOrder.locationVerified,
        items: existingItems,
        uploadedPhotosCount: 0,
        createdAt: existingOrder.createdAt,
        whatsappStatus: 'deduplicated',
      });
    }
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
      if (!bldg) {
        throw new Error('APARTMENT_NOT_FOUND');
      }

      if (!customerId || isStaff) {
        const hierarchyCheck = validateDarAlSalamHierarchy({
          selectedCategoryId: input.selectedCategoryId ?? null,
          selectedBuildingId: input.selectedBuildingId ?? null,
          selectedFloorNumber: input.selectedFloorNumber ?? null,
          apartment: apt,
          building: bldg,
        });
        if (!hierarchyCheck.valid) {
          throw new Error(`HIERARCHY_MISMATCH:${hierarchyCheck.errorAr}`);
        }
      }

      // Verify pricing & availability strictly on the server from DB catalog
      const dbServices = await tx.select().from(services);
      const dbItems = await tx.select().from(serviceItems);
      const dbAvailability = await tx.select().from(serviceAvailability);
      const dbFabrics = await tx.select().from(fabrics);
      const dbItemFabrics = await tx.select().from(itemFabrics);

      const svcMap = new Map(dbServices.map((s) => [s.id, s]));
      const itemMap = new Map(dbItems.map((i) => [i.id, i]));
      const fabricMap = new Map(dbFabrics.map((f) => [f.id, f]));
      const svcAvailMap = new Map(
        dbAvailability.filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
      );
      const itemAvailMap = new Map(
        dbAvailability.filter((a) => a.entityType === 'item').map((a) => [a.entityId, a]),
      );

      const pricedItems = input.items.map((reqItem) => {
        const svc = svcMap.get(reqItem.serviceId);
        if (!svc || !svc.isActive) {
          throw new Error('INVALID_SERVICE');
        }
        const specificItem = reqItem.serviceItemId ? itemMap.get(reqItem.serviceItemId) : undefined;
        if (reqItem.serviceItemId && (!specificItem || !specificItem.isActive || specificItem.serviceId !== svc.id)) {
          throw new Error('INVALID_SERVICE');
        }

        const availabilityCheck = evaluateBookability({
          service: svcAvailMap.get(svc.id) ?? null,
          item: specificItem ? (itemAvailMap.get(specificItem.id) ?? null) : null,
          requestedQty: reqItem.quantity,
          now,
        });
        if (!availabilityCheck.bookable) {
          throw new Error(`UNAVAILABLE_ITEM:${availabilityCheck.reasonAr || 'الخدمة غير متاحة حالياً'}`);
        }

        const linkedItemFabrics = specificItem
          ? dbItemFabrics.filter((lnk) => lnk.serviceItemId === specificItem.id && lnk.isActive)
          : [];
        const hasRequiredFabric =
          Boolean(specificItem?.requiresFabric) && linkedItemFabrics.some((lnk) => lnk.isRequired);

        let fabricId: number | null = null;
        let fabricNameAr: string | null = null;
        let fabricDeltaIqd = 0;

        if (reqItem.fabricId) {
          const fab = fabricMap.get(reqItem.fabricId);
          if (!fab || !fab.isActive) {
            throw new Error('INVALID_FABRIC');
          }
          fabricId = fab.id;
          fabricNameAr = fab.nameAr;
          const linkMatch = linkedItemFabrics.find((lnk) => lnk.fabricId === fab.id);
          fabricDeltaIqd = linkMatch?.priceDeltaIqd ?? 0;
        } else if (hasRequiredFabric) {
          throw new Error(`FABRIC_REQUIRED:${specificItem?.nameAr || svc.nameAr}`);
        }

        const pricingMethod = specificItem?.pricingMethod || svc.pricingMethod || 'per_piece';
        const isInspection = pricingMethod === 'inspection';

        let measureMultiplier = 1;
        if (reqItem.dimensions) {
          if (pricingMethod === 'per_sqm' && reqItem.dimensions.areaSqm) {
            measureMultiplier = reqItem.dimensions.areaSqm;
          } else if (
            pricingMethod === 'per_sqm' &&
            reqItem.dimensions.lengthM &&
            reqItem.dimensions.widthM
          ) {
            measureMultiplier = reqItem.dimensions.lengthM * reqItem.dimensions.widthM;
          } else if (pricingMethod === 'per_linear_m' && reqItem.dimensions.lengthM) {
            measureMultiplier = reqItem.dimensions.lengthM;
          } else if (pricingMethod === 'per_kg' && reqItem.dimensions.weightKg) {
            measureMultiplier = reqItem.dimensions.weightKg;
          }
        }

        const rawUnitPrice = isInspection
          ? 0
          : Math.max(0, (specificItem ? specificItem.priceIqd : svc.basePriceIqd) + fabricDeltaIqd);
        const lineTotalIqd = isInspection
          ? 0
          : Math.round(reqItem.quantity * measureMultiplier * rawUnitPrice);
        const effectiveUnitPrice = isInspection
          ? 0
          : Math.round(measureMultiplier * rawUnitPrice);

        const itemNameAr = specificItem ? `${svc.nameAr} — ${specificItem.nameAr}` : svc.nameAr;
        const itemNameEn = specificItem ? `${svc.nameEn} — ${specificItem.nameEn}` : svc.nameEn;

        const dimSummaryParts: string[] = [];
        if (reqItem.dimensions?.weightKg) dimSummaryParts.push(`${reqItem.dimensions.weightKg} كغم`);
        if (reqItem.dimensions?.areaSqm) dimSummaryParts.push(`${reqItem.dimensions.areaSqm} م²`);
        if (reqItem.dimensions?.lengthM && reqItem.dimensions?.widthM) {
          dimSummaryParts.push(`${reqItem.dimensions.lengthM}×${reqItem.dimensions.widthM} م`);
        } else if (reqItem.dimensions?.lengthM) {
          dimSummaryParts.push(`طول ${reqItem.dimensions.lengthM} م`);
        }
        const attrSummary = [
          ...dimSummaryParts,
          ...Object.entries(reqItem.attributes ?? {})
            .filter(([, v]) => v !== undefined && v !== null && String(v).trim() !== '')
            .map(([k, v]) => `${k}: ${String(v)}`),
        ].join(' · ');

        return {
          serviceId: svc.id,
          serviceNameAr: svc.nameAr,
          serviceItemId: specificItem?.id ?? null,
          unitLabelAr: specificItem?.unitLabelAr ?? 'قطعة',
          fabricId,
          fabricNameAr,
          pricingMethod,
          attributesJson: reqItem.attributes ?? null,
          dimensionsJson: reqItem.dimensions ?? null,
          attributesSummary: attrSummary || null,
          notes: reqItem.notes?.trim() || null,
          itemNameAr,
          itemNameEn,
          quantity: reqItem.quantity,
          unitPriceIqd: effectiveUnitPrice,
          lineTotalIqd,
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
          clientIdempotencyKey: input.idempotencyKey ?? null,
        })
        .returning();

      const insertedItems = await tx
        .insert(orderItems)
        .values(
          pricedItems.map((pi) => ({
            orderId: createdOrder.id,
            serviceId: pi.serviceId,
            serviceItemId: pi.serviceItemId,
            fabricId: pi.fabricId,
            fabricNameAr: pi.fabricNameAr,
            pricingMethod: pi.pricingMethod,
            attributesJson: pi.attributesJson,
            dimensionsJson: pi.dimensionsJson,
            itemNameAr: pi.itemNameAr,
            quantity: pi.quantity,
            unitPriceIqd: pi.unitPriceIqd,
            lineTotalIqd: pi.lineTotalIqd,
            notes: pi.notes,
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

      // Save customer-uploaded garment photos via Supabase Storage adapter (with local fallback)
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
          serviceNameAr: pricedItems[idx]?.serviceNameAr ?? null,
          unitLabelAr: pricedItems[idx]?.unitLabelAr ?? 'قطعة',
          attributesSummary: pricedItems[idx]?.attributesSummary ?? null,
        })),
        turnaroundHours: schedule.turnaroundHours,
        uploadedPhotosCount,
      };
    });

    // Non-blocking customer confirmation attempt
    let customerWaStatus = 'not_configured';
    try {
      const waResult = await sendWhatsAppMessage({
        customerId: result.customerId,
        orderId: result.order.id,
        phoneNumber: result.customerPhone,
        recipientRole: 'customer',
        messageType: 'template',
        templateKey: 'order_created',
        idempotencyKey: `booking_customer:${result.order.id}`,
        variables: {
          customerName: result.customerName,
          orderNumber: result.order.orderNumber,
          buildingCode: result.buildingCode,
          apartmentNumber: result.apartmentNumber,
          amountIqd: formatIqd(result.order.totalIqd, 'ar'),
        },
      });
      customerWaStatus = waResult.status;
    } catch (waErr) {
      console.warn('Customer WhatsApp booking alert skipped:', waErr);
    }

    // Non-blocking Business WhatsApp Booking Notification -> 07887771110 (+9647887771110)
    let businessWhatsapp: Awaited<ReturnType<typeof sendBusinessBookingWhatsAppNotification>> | null = null;
    try {
      businessWhatsapp = await sendBusinessBookingWhatsAppNotification({
        orderId: result.order.id,
        customerId: result.customerId,
        createdByProfileId: req.actor?.profileId ?? null,
        booking: {
          orderNumber: result.order.orderNumber,
          createdAt: result.order.createdAt,
          status: result.order.status,
          customerName: result.customerName,
          customerPhone: result.customerPhone,
          buildingCode: result.buildingCode,
          floorNumber: result.floorNumber,
          apartmentNumber: result.apartmentNumber,
          serviceMode: result.order.serviceMode,
          urgencyTier: result.order.urgencyTier,
          pickupScheduledAt: result.order.pickupScheduledAt,
          expectedReadyAt: result.order.expectedReadyAt,
          subtotalIqd: result.order.subtotalIqd,
          deliveryFeeIqd: result.order.deliveryFeeIqd,
          urgencyFeeIqd: result.order.urgencyFeeIqd,
          discountIqd: result.order.discountIqd,
          totalIqd: result.order.totalIqd,
          paidIqd: result.order.paidIqd,
          remainingIqd: result.order.remainingIqd,
          paymentMethod: result.order.paymentMethod,
          notes: result.order.notes,
          items: result.items.map((it) => ({
            serviceNameAr: it.serviceNameAr,
            itemNameAr: it.itemNameAr,
            fabricNameAr: it.fabricNameAr,
            quantity: it.quantity,
            unitLabelAr: it.unitLabelAr,
            pricingMethod: it.pricingMethod,
            attributesSummary: it.attributesSummary,
            unitPriceIqd: it.unitPriceIqd,
            lineTotalIqd: it.lineTotalIqd,
            notes: it.notes,
          })),
        },
      });
    } catch (bizWaErr) {
      console.warn('Business WhatsApp 07887771110 alert failed cleanly:', bizWaErr);
    }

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
      whatsappStatus: customerWaStatus,
      businessWhatsapp,
    });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'APARTMENT_NOT_FOUND') {
      return res.status(400).json({ error: 'الشقة المحددة غير موجودة في مجمع دار السلام' });
    }
    if (err instanceof Error && err.message.startsWith('HIERARCHY_MISMATCH:')) {
      return res.status(400).json({ error: err.message.replace('HIERARCHY_MISMATCH:', '') });
    }
    if (err instanceof Error && err.message === 'INVALID_SERVICE') {
      return res.status(400).json({ error: 'إحدى الخدمات المختارة غير متاحة حالياً' });
    }
    if (err instanceof Error && err.message.startsWith('UNAVAILABLE_ITEM:')) {
      return res.status(400).json({ error: err.message.replace('UNAVAILABLE_ITEM:', '') });
    }
    if (err instanceof Error && err.message === 'INVALID_FABRIC') {
      return res.status(400).json({ error: 'القماش المختار غير متاح أو غير صالح' });
    }
    if (err instanceof Error && err.message.startsWith('FABRIC_REQUIRED:')) {
      return res.status(400).json({
        error: `يرجى تحديد نوع القماش/الخامة للبند: ${err.message.replace('FABRIC_REQUIRED:', '')}`,
      });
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
