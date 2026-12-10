import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  appSettings,
  customerNotifications,
  customers,
  profiles,
  pwaSettings,
  visitorConsents,
} from '../../../src/db/schema.ts';
import { requireAuth, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import {
  DEFAULT_PWA_CONFIG,
  DEFAULT_SITE_CONFIG,
  hasPermission,
  type PwaConfig,
  type SiteConfig,
} from '../../../src/utils/domainRules.ts';
import { sendWhatsAppMessage } from '../whatsapp/whatsapp.service.ts';

export const settingsAdminRouter = Router();

const SITE_MEDIA_DIR = path.resolve(process.cwd(), 'private_uploads', 'site_media');
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

settingsAdminRouter.use(requireAuth);

settingsAdminRouter.get('/site', async (_req: AuthRequest, res) => {
  const [row] = await db.select().from(appSettings).where(eq(appSettings.key, 'site_config'));
  const config: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    ...((row?.value as Partial<SiteConfig> | undefined) ?? {}),
  };
  return res.json({ siteConfig: config });
});

const updateSiteSchema = z.object({
  brandNameAr: z.string().trim().min(2).max(100),
  brandNameEn: z.string().trim().min(2).max(100),
  techPartner: z.string().trim().min(2).max(80),
  websiteUrl: z.string().trim().url().max(180),
  supportPhone: z.string().trim().min(6).max(30),
  supportEmail: z.string().trim().email().max(140),
  addressAr: z.string().trim().min(3).max(200),
  addressEn: z.string().trim().min(3).max(200),
  hoursAr: z.string().trim().min(3).max(160),
  hoursEn: z.string().trim().min(3).max(160),
  descriptionAr: z.string().trim().min(5).max(500),
  descriptionEn: z.string().trim().min(5).max(500),
  logoUrl: z.string().max(300).optional(),
});

settingsAdminRouter.put('/site', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!hasPermission(actor.roles, 'services.write') && !actor.roles.includes('ADMIN')) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل إعدادات الموقع والهوية' });
  }

  const parsed = updateSiteSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'يرجى التحقق من صحة الحقول المدخلة' });
  }

  const [existing] = await db.select().from(appSettings).where(eq(appSettings.key, 'site_config'));
  const prev = (existing?.value as Partial<SiteConfig> | undefined) ?? {};
  const nextConfig: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    ...prev,
    ...parsed.data,
    logoUrl: parsed.data.logoUrl !== undefined ? parsed.data.logoUrl : prev.logoUrl || '',
  };

  await db
    .insert(appSettings)
    .values({
      key: 'site_config',
      value: nextConfig,
      updatedByProfileId: actor.profileId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: nextConfig,
        updatedByProfileId: actor.profileId,
        updatedAt: new Date(),
      },
    });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPDATE_SITE_SETTINGS',
    targetTable: 'app_settings',
    targetId: 'site_config',
    metadata: nextConfig as unknown as Record<string, unknown>,
    ipAddress: req.ip,
  });

  return res.json({ siteConfig: nextConfig });
});

const uploadLogoSchema = z.object({
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Data: z.string().min(20).max(5_000_000),
});

settingsAdminRouter.post('/logo', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!hasPermission(actor.roles, 'services.write') && !actor.roles.includes('ADMIN')) {
    return res.status(403).json({ error: 'غير مصرح بتغيير شعار الموقع' });
  }

  const parsed = uploadLogoSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'صيغة الشعار غير صالحة (JPG / PNG / WEBP)' });
  }

  const cleanBase64 = parsed.data.base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 3_500_000) {
    return res.status(400).json({ error: 'حجم ملف الشعار يتجاوز الحد المسموح (3.5 ميجابايت)' });
  }

  fs.mkdirSync(SITE_MEDIA_DIR, { recursive: true });
  const ext = ALLOWED_MIME_EXT[parsed.data.mimeType];
  const filename = `logo_${crypto.randomUUID()}.${ext}`;
  const targetFile = path.resolve(SITE_MEDIA_DIR, filename);
  if (!targetFile.startsWith(SITE_MEDIA_DIR + path.sep)) {
    return res.status(400).json({ error: 'مسار غير آمن' });
  }
  fs.writeFileSync(targetFile, buffer);

  const logoUrl = `/api/public/site-media/${filename}`;
  const [existing] = await db.select().from(appSettings).where(eq(appSettings.key, 'site_config'));
  const nextConfig: SiteConfig = {
    ...DEFAULT_SITE_CONFIG,
    ...((existing?.value as Partial<SiteConfig> | undefined) ?? {}),
    logoUrl,
  };

  await db
    .insert(appSettings)
    .values({
      key: 'site_config',
      value: nextConfig,
      updatedByProfileId: actor.profileId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: appSettings.key,
      set: {
        value: nextConfig,
        updatedByProfileId: actor.profileId,
        updatedAt: new Date(),
      },
    });

  return res.json({ logoUrl, siteConfig: nextConfig });
});

settingsAdminRouter.get('/consents', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (
    !hasPermission(actor.roles, 'customers.read') &&
    !hasPermission(actor.roles, 'whatsapp.read')
  ) {
    return res.status(403).json({ error: 'غير مصرح بعرض موافقات الزوار والعملاء' });
  }

  const rows = await db
    .select({
      consent: visitorConsents,
      customerName: customers.fullName,
      customerPhone: customers.primaryPhone,
      customerEmail: customers.email,
      profileName: profiles.fullName,
      profileEmail: profiles.email,
      profilePhone: profiles.phone,
    })
    .from(visitorConsents)
    .leftJoin(customers, eq(visitorConsents.customerId, customers.id))
    .leftJoin(profiles, eq(visitorConsents.profileId, profiles.id))
    .orderBy(desc(visitorConsents.updatedAt));

  return res.json({
    consents: rows.map((r) => ({
      ...r.consent,
      displayName: r.customerName || r.profileName || 'زائر موقع',
      phone: r.customerPhone || r.profilePhone || null,
      email: r.customerEmail || r.profileEmail || null,
    })),
  });
});

const dispatchNotificationSchema = z.object({
  customerId: z.string().uuid().optional().nullable(),
  profileId: z.string().uuid().optional().nullable(),
  visitorKey: z.string().max(120).optional().nullable(),
  orderId: z.string().uuid().optional().nullable(),
  titleAr: z.string().trim().min(2).max(120),
  bodyAr: z.string().trim().min(2).max(500),
  sendViaWhatsapp: z.boolean().default(false),
  phoneNumber: z.string().max(30).optional().nullable(),
});

settingsAdminRouter.post('/notify', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (
    !hasPermission(actor.roles, 'whatsapp.send') &&
    !hasPermission(actor.roles, 'customers.write')
  ) {
    return res.status(403).json({ error: 'غير مصرح بإرسال الإشعارات للعملاء' });
  }

  const parsed = dispatchNotificationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'يرجى إدخال عنوان ومحتوى الإشعار' });
  }

  const input = parsed.data;
  const [notif] = await db
    .insert(customerNotifications)
    .values({
      customerId: input.customerId ?? null,
      profileId: input.profileId ?? null,
      visitorKey: input.visitorKey ?? null,
      orderId: input.orderId ?? null,
      titleAr: input.titleAr,
      titleEn: input.titleAr,
      bodyAr: input.bodyAr,
      bodyEn: input.bodyAr,
      channel: input.sendViaWhatsapp ? 'whatsapp' : 'in_app',
      createdByProfileId: actor.profileId,
    })
    .returning();

  let waStatus = null;
  if (input.sendViaWhatsapp && input.phoneNumber) {
    const waRes = await sendWhatsAppMessage({
      customerId: input.customerId ?? undefined,
      orderId: input.orderId ?? undefined,
      phoneNumber: input.phoneNumber,
      messageType: 'text',
      customText: `${input.titleAr}\n${input.bodyAr}\n\nغيمة`,
      createdByProfileId: actor.profileId,
    });
    waStatus = waRes.status;
  }

  return res.status(201).json({ notification: notif, whatsappStatus: waStatus });
});

settingsAdminRouter.get('/pwa', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (
    !hasPermission(actor.roles, 'pwa.manage') &&
    !hasPermission(actor.roles, 'services.write') &&
    !actor.roles.includes('ADMIN')
  ) {
    return res.status(403).json({ error: 'غير مصرح بعرض إعدادات التطبيق PWA' });
  }

  const [row] = await db
    .select()
    .from(pwaSettings)
    .where(eq(pwaSettings.settingKey, 'default'))
    .limit(1);

  const pwaConfig: PwaConfig = row
    ? {
        appName: row.appName,
        shortName: row.shortName,
        descriptionAr: row.descriptionAr,
        descriptionEn: row.descriptionEn,
        iconUrl: row.iconUrl,
        splashImageUrl: row.splashImageUrl,
        splashBgColor: row.splashBgColor,
        themeColor: row.themeColor,
        backgroundColor: row.backgroundColor,
        installBannerTextAr: row.installBannerTextAr,
        installBannerTextEn: row.installBannerTextEn,
        showInstallButton: row.showInstallButton,
        iosInstructionsAr: row.iosInstructionsAr,
        iosInstructionsEn: row.iosInstructionsEn,
        enableOfflinePage: row.enableOfflinePage,
        enablePushNotifications: row.enablePushNotifications,
      }
    : DEFAULT_PWA_CONFIG;

  return res.json({ pwaConfig, updatedAt: row?.updatedAt ?? null });
});

const updatePwaSchema = z.object({
  appName: z.string().trim().min(2).max(80),
  shortName: z.string().trim().min(2).max(12),
  descriptionAr: z.string().trim().min(4).max(300),
  descriptionEn: z.string().trim().min(4).max(300),
  iconUrl: z.string().trim().min(1).max(300),
  splashImageUrl: z.string().trim().min(1).max(300),
  splashBgColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  themeColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  backgroundColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
  installBannerTextAr: z.string().trim().min(4).max(240),
  installBannerTextEn: z.string().trim().min(4).max(240),
  showInstallButton: z.boolean(),
  iosInstructionsAr: z.string().trim().min(4).max(300),
  iosInstructionsEn: z.string().trim().min(4).max(300),
  enableOfflinePage: z.boolean(),
  enablePushNotifications: z.boolean(),
});

settingsAdminRouter.put('/pwa', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (
    !hasPermission(actor.roles, 'pwa.manage') &&
    !hasPermission(actor.roles, 'services.write') &&
    !actor.roles.includes('ADMIN')
  ) {
    return res.status(403).json({ error: 'لا تملك صلاحية تعديل إعدادات التطبيق PWA' });
  }

  const parsed = updatePwaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'يرجى التأكد من صحة البيانات المدخلة (الاسم المختصر ≤ 12 حرفاً وصيغ الألوان HEX)',
      details: parsed.error.flatten(),
    });
  }

  const d = parsed.data;
  const [saved] = await db
    .insert(pwaSettings)
    .values({
      settingKey: 'default',
      ...d,
      updatedByProfileId: actor.profileId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: pwaSettings.settingKey,
      set: {
        ...d,
        updatedByProfileId: actor.profileId,
        updatedAt: new Date(),
      },
    })
    .returning();

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPDATE_PWA_SETTINGS',
    targetTable: 'pwa_settings',
    targetId: saved.id,
    metadata: d as unknown as Record<string, unknown>,
    ipAddress: req.ip,
  });

  return res.json({ pwaConfig: d, updatedAt: saved.updatedAt });
});

const uploadPwaAssetSchema = z.object({
  target: z.enum(['icon', 'splash']).default('icon'),
  mimeType: z.enum(['image/png', 'image/webp', 'image/jpeg']),
  base64Data: z.string().min(20).max(5_000_000),
});

settingsAdminRouter.post('/pwa-icon', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (
    !hasPermission(actor.roles, 'pwa.manage') &&
    !hasPermission(actor.roles, 'services.write') &&
    !actor.roles.includes('ADMIN')
  ) {
    return res.status(403).json({ error: 'غير مصرح بتغيير أيقونة أو شاشة تشغيل التطبيق' });
  }

  const parsed = uploadPwaAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'صيغة الصورة غير صالحة (PNG / WEBP / JPG)' });
  }

  const cleanBase64 = parsed.data.base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 3_500_000) {
    return res.status(400).json({ error: 'حجم الملف يتجاوز 3.5 ميجابايت' });
  }

  fs.mkdirSync(SITE_MEDIA_DIR, { recursive: true });
  const ext = ALLOWED_MIME_EXT[parsed.data.mimeType];
  const filename = `pwa_${parsed.data.target}_${crypto.randomUUID()}.${ext}`;
  const targetFile = path.resolve(SITE_MEDIA_DIR, filename);
  if (!targetFile.startsWith(SITE_MEDIA_DIR + path.sep)) {
    return res.status(400).json({ error: 'مسار غير آمن' });
  }
  fs.writeFileSync(targetFile, buffer);

  const publicUrl = `/api/public/site-media/${filename}`;
  const patch =
    parsed.data.target === 'splash' ? { splashImageUrl: publicUrl } : { iconUrl: publicUrl };

  await db
    .insert(pwaSettings)
    .values({
      settingKey: 'default',
      ...DEFAULT_PWA_CONFIG,
      ...patch,
      updatedByProfileId: actor.profileId,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: pwaSettings.settingKey,
      set: {
        ...patch,
        updatedByProfileId: actor.profileId,
        updatedAt: new Date(),
      },
    });

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'UPLOAD_PWA_ASSET',
    targetTable: 'pwa_settings',
    targetId: parsed.data.target,
    metadata: { publicUrl },
    ipAddress: req.ip,
  });

  return res.json({ url: publicUrl, target: parsed.data.target });
});
