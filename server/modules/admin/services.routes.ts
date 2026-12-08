import { Router } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { asc, count, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import { orderItems, pricingRules, serviceItems, services } from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';

export const servicesAdminRouter = Router();

const SERVICE_MEDIA_DIR = path.resolve(process.cwd(), 'private_uploads', 'services_media');
const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function saveServiceMediaImage(mimeType: string, base64Data: string): string {
  const ext = ALLOWED_IMAGE_MIMES[mimeType];
  if (!ext) {
    throw new Error('INVALID_IMAGE_MIME');
  }
  const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
    throw new Error('INVALID_IMAGE_SIZE');
  }
  fs.mkdirSync(SERVICE_MEDIA_DIR, { recursive: true });
  const filename = `${crypto.randomUUID()}.${ext}`;
  const targetPath = path.resolve(SERVICE_MEDIA_DIR, filename);
  if (!targetPath.startsWith(SERVICE_MEDIA_DIR + path.sep)) {
    throw new Error('UNSAFE_MEDIA_PATH');
  }
  fs.writeFileSync(targetPath, buffer);
  return `/api/public/services/media/${filename}`;
}

servicesAdminRouter.use(requireAuth);

servicesAdminRouter.get('/', requirePermission('services.read'), async (_req, res) => {
  const allServices = await db
    .select()
    .from(services)
    .orderBy(asc(services.sortOrder), asc(services.id));
  const allItems = await db
    .select()
    .from(serviceItems)
    .orderBy(asc(serviceItems.sortOrder), asc(serviceItems.id));
  const allRules = await db.select().from(pricingRules).orderBy(asc(pricingRules.id));
  res.json({ services: allServices, items: allItems, pricingRules: allRules });
});

const createServiceSchema = z.object({
  code: z.string().trim().min(2).max(40),
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  descriptionAr: z.string().trim().min(2).max(500),
  descriptionEn: z.string().trim().min(2).max(500),
  pricingMethod: z.enum(['per_piece', 'per_kg', 'per_sqm', 'flat']).default('per_piece'),
  basePriceIqd: z.number().int().min(0),
  estimatedHours: z.number().int().min(1).max(720),
  sortOrder: z.number().int().min(0).max(999).default(10),
  termsAr: z.string().max(400).optional().nullable(),
  isActive: z.boolean().default(true),
  imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
  imageBase64: z.string().min(20).max(6_500_000).optional(),
});

servicesAdminRouter.post('/', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const parsed = createServiceSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الخدمة غير صالحة', details: parsed.error.flatten() });
  }

  try {
    let imageUrl: string | null = null;
    if (parsed.data.imageMimeType && parsed.data.imageBase64) {
      imageUrl = saveServiceMediaImage(parsed.data.imageMimeType, parsed.data.imageBase64);
    }

    const { imageMimeType: _m, imageBase64: _b, ...rest } = parsed.data;

    const [created] = await db
      .insert(services)
      .values({
        ...rest,
        termsAr: rest.termsAr?.trim() || null,
        imageUrl,
        code: rest.code.toUpperCase(),
      })
      .returning();

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'CREATE_SERVICE',
      targetTable: 'services',
      targetId: String(created.id),
      metadata: { ...rest, hasImage: Boolean(imageUrl) },
      ipAddress: req.ip,
    });

    return res.status(201).json({ service: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_IMAGE_SIZE') {
      return res.status(400).json({ error: 'حجم صورة الخدمة يجب ألا يتجاوز 4.5 ميجابايت' });
    }
    return res.status(400).json({ error: 'رمز الخدمة مستخدم مسبقاً أو البيانات غير صالحة' });
  }
});

servicesAdminRouter.patch('/:serviceId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const serviceId = Number(req.params.serviceId);
  if (!Number.isInteger(serviceId)) {
    return res.status(400).json({ error: 'معرف الخدمة غير صالح' });
  }

  const schema = z.object({
    code: z.string().trim().min(2).max(40).optional(),
    basePriceIqd: z.number().int().min(0).optional(),
    estimatedHours: z.number().int().min(1).max(720).optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
    pricingMethod: z.enum(['per_piece', 'per_kg', 'per_sqm', 'flat']).optional(),
    isActive: z.boolean().optional(),
    nameAr: z.string().trim().min(2).max(120).optional(),
    nameEn: z.string().trim().min(2).max(120).optional(),
    descriptionAr: z.string().trim().min(2).max(500).optional(),
    descriptionEn: z.string().trim().min(2).max(500).optional(),
    termsAr: z.string().max(400).optional().nullable(),
    imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
    imageBase64: z.string().min(20).max(6_500_000).optional(),
    clearImage: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التعديل غير صالحة', details: parsed.error.flatten() });
  }

  try {
    const { imageMimeType, imageBase64, clearImage, code, termsAr, ...fields } = parsed.data;
    const updatePayload: Record<string, unknown> = {
      ...fields,
      updatedAt: new Date(),
    };

    if (code !== undefined) {
      updatePayload.code = code.toUpperCase();
    }
    if (termsAr !== undefined) {
      updatePayload.termsAr = termsAr?.trim() ? termsAr.trim() : null;
    }

    if (clearImage) {
      updatePayload.imageUrl = null;
    } else if (imageMimeType && imageBase64) {
      updatePayload.imageUrl = saveServiceMediaImage(imageMimeType, imageBase64);
    }

    const [updated] = await db
      .update(services)
      .set(updatePayload)
      .where(eq(services.id, serviceId))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'الخدمة غير موجودة' });
    }

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'UPDATE_SERVICE',
      targetTable: 'services',
      targetId: String(serviceId),
      metadata: { ...fields, code, imageUpdated: Boolean(imageBase64 || clearImage) },
      ipAddress: req.ip,
    });

    return res.json({ service: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_IMAGE_SIZE') {
      return res.status(400).json({ error: 'حجم صورة الخدمة يجب ألا يتجاوز 4.5 ميجابايت' });
    }
    return res.status(400).json({ error: 'تعذر تحديث الخدمة أو رمز الخدمة مستخدم مسبقاً' });
  }
});

servicesAdminRouter.delete('/:serviceId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const serviceId = Number(req.params.serviceId);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({ error: 'معرف الخدمة غير صالح' });
  }

  const childItems = await db
    .select({ id: serviceItems.id })
    .from(serviceItems)
    .where(eq(serviceItems.serviceId, serviceId));

  if (childItems.length > 0) {
    const childIds = childItems.map((i) => i.id);
    const [{ value: refCount }] = await db
      .select({ value: count() })
      .from(orderItems)
      .where(inArray(orderItems.serviceItemId, childIds));
    if (Number(refCount) > 0) {
      return res.status(409).json({
        error: 'لا يمكن حذف هذه الخدمة لارتباط عناصرها بطلبات مسجلة؛ يمكنك إيقاف تفعيلها بدلاً من ذلك.',
      });
    }
  }

  const [deleted] = await db.delete(services).where(eq(services.id, serviceId)).returning();
  if (!deleted) {
    return res.status(404).json({ error: 'الخدمة غير موجودة' });
  }

  await writeAuditLog({
    actorProfileId: req.actor!.profileId,
    actorEmail: req.actor!.email,
    actorRole: req.actor!.roles.join(','),
    action: 'DELETE_SERVICE',
    targetTable: 'services',
    targetId: String(serviceId),
    metadata: { code: deleted.code, nameAr: deleted.nameAr },
    ipAddress: req.ip,
  });

  return res.json({ ok: true, deletedId: serviceId });
});

const createItemSchema = z.object({
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  descriptionAr: z.string().trim().max(500).optional().nullable(),
  descriptionEn: z.string().trim().max(500).optional().nullable(),
  unitLabelAr: z.string().trim().min(1).max(30).default('قطعة'),
  priceIqd: z.number().int().min(0),
  costIqd: z.number().int().min(0).default(0),
  sortOrder: z.number().int().min(0).max(999).default(0),
  isActive: z.boolean().default(true),
  imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
  imageBase64: z.string().min(20).max(6_500_000).optional(),
});

servicesAdminRouter.post('/:serviceId/items', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const serviceId = Number(req.params.serviceId);
  if (!Number.isInteger(serviceId) || serviceId <= 0) {
    return res.status(400).json({ error: 'معرف الخدمة غير صالح' });
  }

  const parsed = createItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات المنتوج غير صالحة' });
  }

  try {
    let imageUrl: string | null = null;
    if (parsed.data.imageMimeType && parsed.data.imageBase64) {
      imageUrl = saveServiceMediaImage(parsed.data.imageMimeType, parsed.data.imageBase64);
    }

    const { imageMimeType: _m, imageBase64: _b, descriptionAr, descriptionEn, ...rest } = parsed.data;
    const [created] = await db
      .insert(serviceItems)
      .values({
        serviceId,
        ...rest,
        descriptionAr: descriptionAr?.trim() || null,
        descriptionEn: descriptionEn?.trim() || null,
        imageUrl,
      })
      .returning();

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'CREATE_SERVICE_ITEM',
      targetTable: 'service_items',
      targetId: String(created.id),
      metadata: { serviceId, ...rest, hasImage: Boolean(imageUrl) },
      ipAddress: req.ip,
    });

    return res.status(201).json({ item: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_IMAGE_SIZE') {
      return res.status(400).json({ error: 'حجم الصورة يجب ألا يتجاوز 4.5 ميجابايت' });
    }
    return res.status(500).json({ error: 'تعذر إضافة المنتوج' });
  }
});

servicesAdminRouter.patch('/items/:itemId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const itemId = Number(req.params.itemId);
  if (!Number.isInteger(itemId)) {
    return res.status(400).json({ error: 'معرف المنتوج غير صالح' });
  }

  const schema = z.object({
    serviceId: z.number().int().positive().optional(),
    priceIqd: z.number().int().min(0).optional(),
    costIqd: z.number().int().min(0).optional(),
    sortOrder: z.number().int().min(0).max(999).optional(),
    isActive: z.boolean().optional(),
    nameAr: z.string().trim().min(2).max(120).optional(),
    nameEn: z.string().trim().min(2).max(120).optional(),
    descriptionAr: z.string().trim().max(500).optional().nullable(),
    descriptionEn: z.string().trim().max(500).optional().nullable(),
    unitLabelAr: z.string().trim().min(1).max(30).optional(),
    imageMimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional(),
    imageBase64: z.string().min(20).max(6_500_000).optional(),
    clearImage: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات المنتوج غير صالحة' });
  }

  try {
    const { imageMimeType, imageBase64, clearImage, descriptionAr, descriptionEn, serviceId, ...fields } = parsed.data;
    const updatePayload: Record<string, unknown> = { ...fields };

    if (serviceId !== undefined) {
      const [targetSvc] = await db.select({ id: services.id }).from(services).where(eq(services.id, serviceId));
      if (!targetSvc) {
        return res.status(404).json({ error: 'القسم المستهدف غير موجود' });
      }
      updatePayload.serviceId = serviceId;
    }
    if (descriptionAr !== undefined) {
      updatePayload.descriptionAr = descriptionAr?.trim() ? descriptionAr.trim() : null;
    }
    if (descriptionEn !== undefined) {
      updatePayload.descriptionEn = descriptionEn?.trim() ? descriptionEn.trim() : null;
    }

    if (clearImage) {
      updatePayload.imageUrl = null;
    } else if (imageMimeType && imageBase64) {
      updatePayload.imageUrl = saveServiceMediaImage(imageMimeType, imageBase64);
    }

    const [updated] = await db
      .update(serviceItems)
      .set(updatePayload)
      .where(eq(serviceItems.id, itemId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'المنتوج غير موجود' });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'UPDATE_SERVICE_ITEM',
      targetTable: 'service_items',
      targetId: String(itemId),
      metadata: { ...fields, serviceId, imageUpdated: Boolean(imageBase64 || clearImage) },
      ipAddress: req.ip,
    });

    return res.json({ item: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'INVALID_IMAGE_SIZE') {
      return res.status(400).json({ error: 'حجم الصورة يجب ألا يتجاوز 4.5 ميجابايت' });
    }
    return res.status(500).json({ error: 'تعذر تحديث بيانات المنتوج' });
  }
});

servicesAdminRouter.delete('/items/:itemId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const itemId = Number(req.params.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'معرف المنتوج غير صالح' });
  }

  const [{ value: refCount }] = await db
    .select({ value: count() })
    .from(orderItems)
    .where(eq(orderItems.serviceItemId, itemId));

  if (Number(refCount) > 0) {
    return res.status(409).json({
      error: 'لا يمكن حذف هذا المنتوج لارتباطه بطلبات عملاء سابقة؛ يمكنك إيقاف تفعيله بدلاً من الحذف.',
    });
  }

  const [deleted] = await db.delete(serviceItems).where(eq(serviceItems.id, itemId)).returning();
  if (!deleted) {
    return res.status(404).json({ error: 'المنتوج غير موجود' });
  }

  await writeAuditLog({
    actorProfileId: req.actor!.profileId,
    actorEmail: req.actor!.email,
    actorRole: req.actor!.roles.join(','),
    action: 'DELETE_SERVICE_ITEM',
    targetTable: 'service_items',
    targetId: String(itemId),
    metadata: { nameAr: deleted.nameAr, serviceId: deleted.serviceId },
    ipAddress: req.ip,
  });

  return res.json({ ok: true, deletedId: itemId });
});
