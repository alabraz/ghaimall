import { Router } from 'express';
import crypto from 'node:crypto';
import { and, asc, count, eq, inArray } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  fabrics,
  itemFabrics,
  orderItems,
  pricingRules,
  serviceAvailability,
  serviceItems,
  serviceOptions,
  services,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { ALLOWED_MEDIA_MIME_EXT, defaultMediaStorageAdapter } from '../../utils/objectStorage.ts';

export const servicesAdminRouter = Router();

const PRICING_METHODS = [
  'per_piece',
  'per_pair',
  'per_kg',
  'per_sqm',
  'per_linear_m',
  'flat',
  'inspection',
] as const;

async function saveCatalogMediaImage(
  folder: 'services' | 'items',
  mimeType: string,
  base64Data: string,
): Promise<string> {
  const ext = ALLOWED_MEDIA_MIME_EXT[mimeType];
  if (!ext) {
    throw new Error('INVALID_IMAGE_MIME');
  }
  const cleanBase64 = base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
    throw new Error('INVALID_IMAGE_SIZE');
  }
  const filename = `${crypto.randomUUID()}.${ext}`;
  const stored = await defaultMediaStorageAdapter.putObject({
    objectKey: `catalog/${folder}/${filename}`,
    buffer,
    mimeType,
    bucketKind: 'catalog',
  });
  return stored.publicUrl || `/uploads/catalog/${folder}/${filename}`;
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
  const allFabrics = await db.select().from(fabrics).orderBy(asc(fabrics.sortOrder), asc(fabrics.id));
  const allItemFabrics = await db.select().from(itemFabrics).orderBy(asc(itemFabrics.id));
  const allOptions = await db.select().from(serviceOptions).orderBy(asc(serviceOptions.id));
  const allAvailability = await db.select().from(serviceAvailability);

  res.json({
    services: allServices,
    items: allItems,
    pricingRules: allRules,
    fabrics: allFabrics,
    itemFabrics: allItemFabrics,
    serviceOptions: allOptions,
    availability: allAvailability,
  });
});

const createServiceSchema = z.object({
  code: z.string().trim().min(2).max(40),
  nameAr: z.string().trim().min(2).max(120),
  nameEn: z.string().trim().min(2).max(120),
  descriptionAr: z.string().trim().min(2).max(500),
  descriptionEn: z.string().trim().min(2).max(500),
  pricingMethod: z.enum(PRICING_METHODS).default('per_piece'),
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
      imageUrl = await saveCatalogMediaImage('services', parsed.data.imageMimeType, parsed.data.imageBase64);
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

    await db
      .insert(serviceAvailability)
      .values({
        entityType: 'service',
        entityId: created.id,
        status: created.isActive ? 'available' : 'unavailable',
        acceptOrders: created.isActive,
        isVisible: true,
        updatedByProfileId: req.actor!.profileId,
      })
      .onConflictDoNothing();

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
    pricingMethod: z.enum(PRICING_METHODS).optional(),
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
      updatePayload.imageUrl = await saveCatalogMediaImage('services', imageMimeType, imageBase64);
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

  await db
    .delete(serviceAvailability)
    .where(and(eq(serviceAvailability.entityType, 'service'), eq(serviceAvailability.entityId, serviceId)));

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
  pricingMethod: z.enum(PRICING_METHODS).default('per_piece'),
  requiresFabric: z.boolean().default(false),
  requiresDimensions: z.boolean().default(false),
  requiresWeight: z.boolean().default(false),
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
      imageUrl = await saveCatalogMediaImage('items', parsed.data.imageMimeType, parsed.data.imageBase64);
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

    await db
      .insert(serviceAvailability)
      .values({
        entityType: 'item',
        entityId: created.id,
        status: created.isActive ? 'available' : 'unavailable',
        acceptOrders: created.isActive,
        isVisible: true,
        updatedByProfileId: req.actor!.profileId,
      })
      .onConflictDoNothing();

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
    pricingMethod: z.enum(PRICING_METHODS).optional(),
    requiresFabric: z.boolean().optional(),
    requiresDimensions: z.boolean().optional(),
    requiresWeight: z.boolean().optional(),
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
      updatePayload.imageUrl = await saveCatalogMediaImage('items', imageMimeType, imageBase64);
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

  await db
    .delete(serviceAvailability)
    .where(and(eq(serviceAvailability.entityType, 'item'), eq(serviceAvailability.entityId, itemId)));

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

// ============================================================================
// CENTRAL FABRICS CRUD + PER-ITEM LINKING
// ============================================================================

const fabricSchema = z.object({
  code: z.string().trim().min(2).max(50),
  nameAr: z.string().trim().min(2).max(100),
  nameEn: z.string().trim().min(2).max(100),
  category: z.enum(['natural', 'synthetic', 'blended_special']).default('natural'),
  careNotesAr: z.string().max(400).optional().nullable(),
  careNotesEn: z.string().max(400).optional().nullable(),
  isActive: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(999).default(100),
});

servicesAdminRouter.post('/fabrics', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const parsed = fabricSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات القماش غير صالحة', details: parsed.error.flatten() });
  }

  try {
    const [created] = await db
      .insert(fabrics)
      .values({
        ...parsed.data,
        code: parsed.data.code.toUpperCase(),
        careNotesAr: parsed.data.careNotesAr?.trim() || null,
        careNotesEn: parsed.data.careNotesEn?.trim() || null,
      })
      .returning();

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'CREATE_FABRIC',
      targetTable: 'fabrics',
      targetId: String(created.id),
      metadata: parsed.data,
      ipAddress: req.ip,
    });

    return res.status(201).json({ fabric: created });
  } catch {
    return res.status(400).json({ error: 'رمز القماش مستخدم مسبقاً أو البيانات غير صالحة' });
  }
});

servicesAdminRouter.patch('/fabrics/:fabricId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const fabricId = Number(req.params.fabricId);
  if (!Number.isInteger(fabricId) || fabricId <= 0) {
    return res.status(400).json({ error: 'معرف القماش غير صالح' });
  }

  const parsed = fabricSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات تحديث القماش غير صالحة' });
  }

  try {
    const payload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.code) payload.code = parsed.data.code.toUpperCase();
    if (parsed.data.careNotesAr !== undefined) {
      payload.careNotesAr = parsed.data.careNotesAr?.trim() || null;
    }
    if (parsed.data.careNotesEn !== undefined) {
      payload.careNotesEn = parsed.data.careNotesEn?.trim() || null;
    }

    const [updated] = await db
      .update(fabrics)
      .set(payload)
      .where(eq(fabrics.id, fabricId))
      .returning();

    if (!updated) return res.status(404).json({ error: 'القماش غير موجود' });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'UPDATE_FABRIC',
      targetTable: 'fabrics',
      targetId: String(fabricId),
      metadata: parsed.data,
      ipAddress: req.ip,
    });

    return res.json({ fabric: updated });
  } catch {
    return res.status(400).json({ error: 'تعذر تحديث بيانات القماش' });
  }
});

servicesAdminRouter.delete('/fabrics/:fabricId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const fabricId = Number(req.params.fabricId);
  if (!Number.isInteger(fabricId) || fabricId <= 0) {
    return res.status(400).json({ error: 'معرف القماش غير صالح' });
  }

  const [{ value: refCount }] = await db
    .select({ value: count() })
    .from(orderItems)
    .where(eq(orderItems.fabricId, fabricId));

  if (Number(refCount) > 0) {
    return res.status(409).json({
      error: 'هذا القماش مرتبط بطلبات عملاء سابقة؛ يمكنك إيقاف تفعيله بدلاً من الحذف.',
    });
  }

  const [deleted] = await db.delete(fabrics).where(eq(fabrics.id, fabricId)).returning();
  if (!deleted) return res.status(404).json({ error: 'القماش غير موجود' });

  return res.json({ ok: true, deletedId: fabricId });
});

servicesAdminRouter.put('/items/:itemId/fabrics', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const itemId = Number(req.params.itemId);
  if (!Number.isInteger(itemId) || itemId <= 0) {
    return res.status(400).json({ error: 'معرف المنتوج غير صالح' });
  }

  const schema = z.object({
    requiresFabric: z.boolean().optional(),
    links: z.array(
      z.object({
        fabricId: z.number().int().positive(),
        isRequired: z.boolean().default(false),
        priceDeltaIqd: z.number().int().min(-50000).max(500000).default(0),
        isActive: z.boolean().default(true),
      }),
    ),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'قائمة الأقمشة المرتبطة غير صالحة' });
  }

  const [item] = await db.select().from(serviceItems).where(eq(serviceItems.id, itemId));
  if (!item) return res.status(404).json({ error: 'المنتوج غير موجود' });

  const updatedLinks = await db.transaction(async (tx) => {
    await tx.delete(itemFabrics).where(eq(itemFabrics.serviceItemId, itemId));
    if (parsed.data.links.length > 0) {
      await tx.insert(itemFabrics).values(
        parsed.data.links.map((l) => ({
          serviceItemId: itemId,
          fabricId: l.fabricId,
          isRequired: l.isRequired,
          priceDeltaIqd: l.priceDeltaIqd,
          isActive: l.isActive,
        })),
      );
    }
    if (parsed.data.requiresFabric !== undefined) {
      await tx
        .update(serviceItems)
        .set({ requiresFabric: parsed.data.requiresFabric })
        .where(eq(serviceItems.id, itemId));
    }
    return tx.select().from(itemFabrics).where(eq(itemFabrics.serviceItemId, itemId));
  });

  await writeAuditLog({
    actorProfileId: req.actor!.profileId,
    actorEmail: req.actor!.email,
    actorRole: req.actor!.roles.join(','),
    action: 'UPDATE_ITEM_FABRICS',
    targetTable: 'item_fabrics',
    targetId: String(itemId),
    metadata: { count: updatedLinks.length, requiresFabric: parsed.data.requiresFabric },
    ipAddress: req.ip,
  });

  return res.json({ itemFabrics: updatedLinks });
});

// ============================================================================
// AVAILABILITY & TEMPORARY PAUSE CONTROLS
// ============================================================================

servicesAdminRouter.put(
  '/availability/:entityType/:entityId',
  requirePermission('services.write'),
  async (req: AuthRequest, res) => {
    const entityType = req.params.entityType;
    const entityId = Number(req.params.entityId);
    if ((entityType !== 'service' && entityType !== 'item') || !Number.isInteger(entityId) || entityId <= 0) {
      return res.status(400).json({ error: 'معرف الكيان أو نوعه غير صالح' });
    }

    const schema = z.object({
      status: z.enum(['available', 'unavailable', 'paused', 'restricted']),
      acceptOrders: z.boolean(),
      isVisible: z.boolean(),
      pauseReasonAr: z.string().max(400).optional().nullable(),
      customerMessageAr: z.string().max(400).optional().nullable(),
      pausedFrom: z.string().optional().nullable(),
      resumeAt: z.string().optional().nullable(),
      maxQtyPerOrder: z.number().int().min(1).max(1000).optional().nullable(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات حالة التوفر غير صالحة' });
    }

    const d = parsed.data;
    const pausedFromDate = d.pausedFrom ? new Date(d.pausedFrom) : null;
    const resumeAtDate = d.resumeAt ? new Date(d.resumeAt) : null;

    const [saved] = await db
      .insert(serviceAvailability)
      .values({
        entityType,
        entityId,
        status: d.status,
        acceptOrders: d.acceptOrders,
        isVisible: d.isVisible,
        pauseReasonAr: d.pauseReasonAr?.trim() || null,
        customerMessageAr: d.customerMessageAr?.trim() || null,
        pausedFrom: pausedFromDate && !Number.isNaN(pausedFromDate.getTime()) ? pausedFromDate : null,
        resumeAt: resumeAtDate && !Number.isNaN(resumeAtDate.getTime()) ? resumeAtDate : null,
        maxQtyPerOrder: d.maxQtyPerOrder ?? null,
        updatedByProfileId: req.actor!.profileId,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [serviceAvailability.entityType, serviceAvailability.entityId],
        set: {
          status: d.status,
          acceptOrders: d.acceptOrders,
          isVisible: d.isVisible,
          pauseReasonAr: d.pauseReasonAr?.trim() || null,
          customerMessageAr: d.customerMessageAr?.trim() || null,
          pausedFrom: pausedFromDate && !Number.isNaN(pausedFromDate.getTime()) ? pausedFromDate : null,
          resumeAt: resumeAtDate && !Number.isNaN(resumeAtDate.getTime()) ? resumeAtDate : null,
          maxQtyPerOrder: d.maxQtyPerOrder ?? null,
          updatedByProfileId: req.actor!.profileId,
          updatedAt: new Date(),
        },
      })
      .returning();

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'UPDATE_SERVICE_AVAILABILITY',
      targetTable: 'service_availability',
      targetId: `${entityType}:${entityId}`,
      metadata: d,
      ipAddress: req.ip,
    });

    return res.json({ availability: saved });
  },
);

