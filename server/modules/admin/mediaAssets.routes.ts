import { Router } from 'express';
import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  catalogMediaAssets,
  fabrics,
  itemFabrics,
  serviceItems,
  services,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { defaultMediaStorageAdapter } from '../../utils/objectStorage.ts';
import {
  NANO_BANANA_MODEL,
  NANO_BANANA_PROMPT_LIBRARY,
} from '../../../src/utils/nanoBananaPrompts.ts';

export const mediaAssetsAdminRouter = Router();

mediaAssetsAdminRouter.use(requireAuth);

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function hasValidGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.length >= 16);
}

mediaAssetsAdminRouter.get('/', requirePermission('services.read'), async (_req, res) => {
  try {
    const [allAssets, allServices, allItems, allFabrics, allLinks] = await Promise.all([
      db.select().from(catalogMediaAssets).orderBy(desc(catalogMediaAssets.createdAt)),
      db.select().from(services).where(eq(services.isActive, true)).orderBy(asc(services.sortOrder)),
      db.select().from(serviceItems).where(eq(serviceItems.isActive, true)).orderBy(asc(serviceItems.sortOrder)),
      db.select().from(fabrics).where(eq(fabrics.isActive, true)).orderBy(asc(fabrics.sortOrder)),
      db.select().from(itemFabrics).where(eq(itemFabrics.isActive, true)),
    ]);

    const svcMap = new Map(allServices.map((s) => [s.id, s]));
    const itemMap = new Map(allItems.map((i) => [i.id, i]));
    const fabMap = new Map(allFabrics.map((f) => [f.id, f]));

    const missingCombinations: Array<{
      serviceId: number;
      serviceNameAr: string;
      serviceItemId: number;
      itemNameAr: string;
      fabricId: number | null;
      fabricNameAr: string;
    }> = [];

    for (const item of allItems) {
      const svc = svcMap.get(item.serviceId);
      const hasDefaultItemAsset = allAssets.some(
        (a) => a.isActive && a.serviceItemId === item.id && a.fabricId === null,
      );
      if (!hasDefaultItemAsset && !item.imageUrl) {
        missingCombinations.push({
          serviceId: item.serviceId,
          serviceNameAr: svc?.nameAr || '—',
          serviceItemId: item.id,
          itemNameAr: item.nameAr,
          fabricId: null,
          fabricNameAr: 'الصورة العامة الافتراضية',
        });
      }

      const linked = allLinks.filter((l) => l.serviceItemId === item.id);
      for (const lnk of linked.slice(0, 6)) {
        const hasSpecific = allAssets.some(
          (a) => a.isActive && a.serviceItemId === item.id && a.fabricId === lnk.fabricId,
        );
        if (!hasSpecific) {
          const fab = fabMap.get(lnk.fabricId);
          missingCombinations.push({
            serviceId: item.serviceId,
            serviceNameAr: svc?.nameAr || '—',
            serviceItemId: item.id,
            itemNameAr: item.nameAr,
            fabricId: lnk.fabricId,
            fabricNameAr: fab?.nameAr || `#${lnk.fabricId}`,
          });
        }
      }
    }

    return res.json({
      assets: allAssets.map((a) => ({
        ...a,
        serviceNameAr: svcMap.get(a.serviceId)?.nameAr || null,
        itemNameAr: a.serviceItemId ? itemMap.get(a.serviceItemId)?.nameAr || null : null,
        fabricNameAr: a.fabricId ? fabMap.get(a.fabricId)?.nameAr || null : null,
      })),
      services: allServices,
      items: allItems,
      fabrics: allFabrics,
      itemFabrics: allLinks,
      missingCombinations,
      prompts: NANO_BANANA_PROMPT_LIBRARY,
      nanoBananaModel: NANO_BANANA_MODEL,
      geminiConfigured: hasValidGeminiKey(),
    });
  } catch (err) {
    console.error('Load media assets failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل مكتبة الأصول البصرية' });
  }
});

const uploadAssetSchema = z.object({
  serviceId: z.number().int().positive(),
  serviceItemId: z.number().int().positive().optional().nullable(),
  fabricId: z.number().int().positive().optional().nullable(),
  titleAr: z.string().trim().min(2).max(160),
  titleEn: z.string().trim().max(160).optional(),
  altAr: z.string().trim().max(220).optional().nullable(),
  altEn: z.string().trim().max(220).optional().nullable(),
  promptUsed: z.string().trim().max(1000).optional().nullable(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  base64Data: z.string().min(30).max(6_500_000),
  isDefault: z.boolean().default(true),
});

async function clearDefaultFlagForSlot(params: {
  serviceId: number;
  serviceItemId: number | null;
  fabricId: number | null;
}) {
  const conds = [eq(catalogMediaAssets.serviceId, params.serviceId)];
  if (params.serviceItemId) {
    conds.push(eq(catalogMediaAssets.serviceItemId, params.serviceItemId));
  } else {
    conds.push(isNull(catalogMediaAssets.serviceItemId));
  }
  if (params.fabricId) {
    conds.push(eq(catalogMediaAssets.fabricId, params.fabricId));
  } else {
    conds.push(isNull(catalogMediaAssets.fabricId));
  }
  await db
    .update(catalogMediaAssets)
    .set({ isDefault: false, updatedAt: new Date() })
    .where(and(...conds));
}

mediaAssetsAdminRouter.post('/upload', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = uploadAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الصورة أو الربط غير صالحة' });
  }
  const d = parsed.data;
  const cleanBase64 = d.base64Data.replace(/^data:image\/\w+;base64,/, '');
  const buffer = Buffer.from(cleanBase64, 'base64');
  if (buffer.byteLength === 0 || buffer.byteLength > 4_500_000) {
    return res.status(400).json({ error: 'حجم الصورة يجب أن لا يتجاوز 4.5 ميجابايت' });
  }

  const ext = ALLOWED_MIME_EXT[d.mimeType];
  const fileId = crypto.randomUUID();
  const objectKey = `catalog/assets/${fileId}.${ext}`;

  try {
    const stored = await defaultMediaStorageAdapter.putObject({
      objectKey,
      buffer,
      mimeType: d.mimeType,
      bucketKind: 'catalog',
    });

    if (d.isDefault) {
      await clearDefaultFlagForSlot({
        serviceId: d.serviceId,
        serviceItemId: d.serviceItemId ?? null,
        fabricId: d.fabricId ?? null,
      });
    }

    const publicUrl = stored.publicUrl || `/uploads/catalog/assets/${fileId}.${ext}`;
    const [asset] = await db
      .insert(catalogMediaAssets)
      .values({
        serviceId: d.serviceId,
        serviceItemId: d.serviceItemId ?? null,
        fabricId: d.fabricId ?? null,
        titleAr: d.titleAr,
        titleEn: d.titleEn?.trim() || d.titleAr,
        altAr: d.altAr ?? d.titleAr,
        altEn: d.altEn ?? d.titleEn ?? d.titleAr,
        promptUsed: d.promptUsed ?? null,
        sourceType: 'upload',
        storageProvider: stored.provider,
        bucketName: stored.bucketName,
        objectKey: stored.objectKey,
        publicUrl,
        mimeType: d.mimeType,
        sizeBytes: buffer.byteLength,
        isDefault: d.isDefault,
        isActive: true,
        createdByProfileId: actor.profileId,
      })
      .returning();

    // Sync item.imageUrl if this is the item-level default (fabricId is null)
    if (d.isDefault && d.serviceItemId && !d.fabricId) {
      await db
        .update(serviceItems)
        .set({ imageUrl: publicUrl })
        .where(eq(serviceItems.id, d.serviceItemId));
    }

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'CATALOG_ASSET_UPLOAD',
      targetTable: 'catalog_media_assets',
      targetId: asset.id,
      metadata: {
        serviceId: d.serviceId,
        serviceItemId: d.serviceItemId,
        fabricId: d.fabricId,
        publicUrl,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json({ asset });
  } catch (err) {
    console.error('Upload catalog media asset failed:', err);
    return res.status(500).json({ error: 'تعذر رفع الصورة وتخزينها في مكتبة الأصول' });
  }
});

const patchAssetSchema = z.object({
  titleAr: z.string().trim().min(2).max(160).optional(),
  titleEn: z.string().trim().max(160).optional(),
  serviceId: z.number().int().positive().optional(),
  serviceItemId: z.number().int().positive().optional().nullable(),
  fabricId: z.number().int().positive().optional().nullable(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
});

mediaAssetsAdminRouter.patch('/:assetId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = patchAssetSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات التعديل غير صالحة' });
  }
  const [existing] = await db
    .select()
    .from(catalogMediaAssets)
    .where(eq(catalogMediaAssets.id, req.params.assetId))
    .limit(1);
  if (!existing) return res.status(404).json({ error: 'الأصل البصري غير موجود' });

  const nextServiceId = parsed.data.serviceId ?? existing.serviceId;
  const nextItemId =
    parsed.data.serviceItemId !== undefined ? parsed.data.serviceItemId : existing.serviceItemId;
  const nextFabricId =
    parsed.data.fabricId !== undefined ? parsed.data.fabricId : existing.fabricId;
  const nextDefault = parsed.data.isDefault ?? existing.isDefault;

  if (nextDefault) {
    await clearDefaultFlagForSlot({
      serviceId: nextServiceId,
      serviceItemId: nextItemId,
      fabricId: nextFabricId,
    });
  }

  const [updated] = await db
    .update(catalogMediaAssets)
    .set({
      titleAr: parsed.data.titleAr ?? existing.titleAr,
      titleEn: parsed.data.titleEn ?? existing.titleEn,
      serviceId: nextServiceId,
      serviceItemId: nextItemId,
      fabricId: nextFabricId,
      isDefault: nextDefault,
      isActive: parsed.data.isActive ?? existing.isActive,
      updatedAt: new Date(),
    })
    .where(eq(catalogMediaAssets.id, existing.id))
    .returning();

  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'CATALOG_ASSET_UPDATE',
    targetTable: 'catalog_media_assets',
    targetId: updated.id,
    ipAddress: req.ip,
  });

  return res.json({ asset: updated });
});

mediaAssetsAdminRouter.delete('/:assetId', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const [existing] = await db
    .select()
    .from(catalogMediaAssets)
    .where(eq(catalogMediaAssets.id, req.params.assetId))
    .limit(1);
  if (!existing) return res.status(404).json({ error: 'الأصل غير موجود' });

  if ((existing.storageProvider === 'supabase' || existing.storageProvider === 'local') && existing.objectKey) {
    await defaultMediaStorageAdapter
      .deleteObject({
        provider: existing.storageProvider,
        objectKey: existing.objectKey,
        bucketName: existing.bucketName,
      })
      .catch(() => {});
  }

  await db.delete(catalogMediaAssets).where(eq(catalogMediaAssets.id, existing.id));
  await writeAuditLog({
    actorProfileId: actor.profileId,
    actorEmail: actor.email,
    actorRole: actor.roles.join(','),
    action: 'CATALOG_ASSET_DELETE',
    targetTable: 'catalog_media_assets',
    targetId: existing.id,
    ipAddress: req.ip,
  });
  return res.json({ deleted: true });
});

const generateNanoBananaSchema = z.object({
  serviceId: z.number().int().positive(),
  serviceItemId: z.number().int().positive().optional().nullable(),
  fabricId: z.number().int().positive().optional().nullable(),
  titleAr: z.string().trim().min(2).max(160),
  titleEn: z.string().trim().max(160).optional(),
  prompt: z.string().trim().min(10).max(1200),
  aspectRatio: z.enum(['4:3', '1:1', '3:4']).default('4:3'),
});

mediaAssetsAdminRouter.post('/generate', requirePermission('services.write'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = generateNanoBananaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'نص الوصف (Prompt) أو بيانات الربط غير مكتملة' });
  }
  const d = parsed.data;

  if (!hasValidGeminiKey()) {
    return res.status(400).json({
      code: 'GEMINI_KEY_MISSING',
      error:
        'مفتاح GEMINI_API_KEY غير مضبوط على الخادم لتوليد الصور مباشرة عبر Nano Banana. يمكنك نسخ البرومبت وتوليد الصورة في Google AI Studio ثم رفعها هنا.',
      prompt: d.prompt,
    });
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const response = await ai.models.generateContent({
      model: NANO_BANANA_MODEL,
      contents: d.prompt,
      config: {
        responseModalities: ['IMAGE'],
      },
    });

    const parts = response.candidates?.[0]?.content?.parts ?? [];
    const imagePart = parts.find((p) => Boolean(p.inlineData?.data));
    if (!imagePart?.inlineData?.data) {
      return res.status(502).json({
        code: 'NO_IMAGE_RETURNED',
        error: 'لم يرجع النموذج صورة صالحة؛ تأكد من تفعيل Paid API Key لخدمة Nano Banana.',
      });
    }

    const mimeType =
      imagePart.inlineData.mimeType && ALLOWED_MIME_EXT[imagePart.inlineData.mimeType]
        ? imagePart.inlineData.mimeType
        : 'image/png';
    const ext = ALLOWED_MIME_EXT[mimeType] || 'png';
    const buffer = Buffer.from(imagePart.inlineData.data, 'base64');
    const fileId = crypto.randomUUID();
    const objectKey = `catalog/assets/${fileId}.${ext}`;

    const stored = await defaultMediaStorageAdapter.putObject({
      objectKey,
      buffer,
      mimeType,
      bucketKind: 'catalog',
    });

    const publicUrl = stored.publicUrl || `/uploads/catalog/assets/${fileId}.${ext}`;
    await clearDefaultFlagForSlot({
      serviceId: d.serviceId,
      serviceItemId: d.serviceItemId ?? null,
      fabricId: d.fabricId ?? null,
    });

    const [asset] = await db
      .insert(catalogMediaAssets)
      .values({
        serviceId: d.serviceId,
        serviceItemId: d.serviceItemId ?? null,
        fabricId: d.fabricId ?? null,
        titleAr: d.titleAr,
        titleEn: d.titleEn?.trim() || d.titleAr,
        altAr: d.titleAr,
        altEn: d.titleEn ?? d.titleAr,
        promptUsed: d.prompt,
        sourceType: 'nano_banana',
        storageProvider: stored.provider,
        bucketName: stored.bucketName,
        objectKey: stored.objectKey,
        publicUrl,
        mimeType,
        sizeBytes: buffer.byteLength,
        isDefault: true,
        isActive: true,
        createdByProfileId: actor.profileId,
      })
      .returning();

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'CATALOG_ASSET_GENERATE_NANO_BANANA',
      targetTable: 'catalog_media_assets',
      targetId: asset.id,
      metadata: { model: NANO_BANANA_MODEL, publicUrl },
      ipAddress: req.ip,
    });

    return res.status(201).json({ asset });
  } catch (err: unknown) {
    console.error('Nano Banana generation error:', err);
    return res.status(502).json({
      code: 'GEMINI_GENERATION_FAILED',
      error:
        err instanceof Error
          ? `تعذر التوليد عبر Nano Banana: ${err.message}`
          : 'تعذر التوليد عبر Nano Banana حالياً',
    });
  }
});
