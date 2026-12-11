import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accounts,
  apartments,
  appSettings,
  buildingCategories,
  buildingFloors,
  buildings,
  catalogMediaAssets,
  fabrics,
  itemFabrics,
  pricingRules,
  residentialComplexes,
  rolePermissions,
  roles,
  permissions,
  pwaSettings,
  serviceAvailability,
  serviceItems,
  services,
  whatsappConnections,
  whatsappMessageTemplates,
  whatsappSettings,
} from './schema.ts';
import {
  DAR_AL_SALAM_BUILDINGS,
  DAR_AL_SALAM_CATEGORIES,
  generateApartmentsForBuilding,
} from '../utils/darAlSalamSpec.ts';
import {
  DEFAULT_PWA_CONFIG,
  DEFAULT_SITE_CONFIG,
  ROLE_PERMISSION_DEFAULTS,
  type RoleCode,
} from '../utils/domainRules.ts';
import { WHATSAPP_TEMPLATES } from '../../server/modules/whatsapp/whatsapp.templates.ts';

const ROLE_META: Record<RoleCode, { nameAr: string; nameEn: string; description: string }> = {
  SUPER_ADMIN: {
    nameAr: 'المدير العام للنظام',
    nameEn: 'Super Admin',
    description: 'تحكم كامل بالنظام والحسابات والإعدادات وسجلات التدقيق',
  },
  ADMIN: {
    nameAr: 'مدير النظام',
    nameEn: 'Admin',
    description: 'إدارة الوحدات التشغيلية والموظفين والعملاء ضمن الصلاحيات الممنوحة',
  },
  MANAGER: {
    nameAr: 'مدير العمليات',
    nameEn: 'Operations Manager',
    description: 'متابعة التشغيل والموظفين والطلبات والتقارير',
  },
  RECEPTION: {
    nameAr: 'موظف استقبال',
    nameEn: 'Reception',
    description: 'الاستقبال المباشر وإنشاء الطلبات وتوثيق الصور وتحصيل الصندوق',
  },
  SALES: {
    nameAr: 'مبيعات وخدمة عملاء',
    nameEn: 'Sales & CRM',
    description: 'إدارة العملاء والحجوزات وعروض الأسعار ومتابعة CRM',
  },
  LAUNDRY_OPS: {
    nameAr: 'مشغل مغسلة وجودة',
    nameEn: 'Laundry Operations',
    description: 'مراحل الفرز والغسيل والكوي وفحص الجودة والتصوير المرحلي',
  },
  DELIVERY: {
    nameAr: 'مندوب توصيل',
    nameEn: 'Courier',
    description: 'مهام الاستلام والتسليم المسندة إليه فقط وتصوير ما قبل الاستلام والتسليم',
  },
  ACCOUNTANT: {
    nameAr: 'محاسب',
    nameEn: 'Accountant',
    description: 'الفواتير والإيصالات والمصروفات والمشتريات والتقارير المالية',
  },
  CUSTOMER: {
    nameAr: 'عميل',
    nameEn: 'Customer',
    description: 'حساب عميل في مجمع دار السلام لمتابعة الطلبات والفواتير والولاء',
  },
};

export async function seedRolesAndPermissions() {
  for (const [code, meta] of Object.entries(ROLE_META)) {
    await db
      .insert(roles)
      .values({
        code,
        nameAr: meta.nameAr,
        nameEn: meta.nameEn,
        description: meta.description,
        isSystem: true,
      })
      .onConflictDoNothing({ target: roles.code });
  }

  const allPermCodes = new Set<string>(['media.retention_config']);
  for (const list of Object.values(ROLE_PERMISSION_DEFAULTS)) {
    for (const p of list) allPermCodes.add(p);
  }

  for (const permCode of allPermCodes) {
    const moduleName = permCode === '*' ? 'system' : permCode.split('.')[0];
    await db
      .insert(permissions)
      .values({
        code: permCode,
        module: moduleName,
        descriptionAr: `صلاحية ${permCode}`,
      })
      .onConflictDoNothing({ target: permissions.code });
  }

  const dbRoles = await db.select().from(roles);
  const dbPerms = await db.select().from(permissions);
  const permByCode = new Map(dbPerms.map((p) => [p.code, p.id]));

  const rolePermRows: Array<{ roleId: number; permissionId: number }> = [];
  for (const r of dbRoles) {
    const roleCode = r.code as RoleCode;
    const assigned = ROLE_PERMISSION_DEFAULTS[roleCode] ?? [];
    for (const code of assigned) {
      const permId = permByCode.get(code);
      if (!permId) continue;
      rolePermRows.push({ roleId: r.id, permissionId: permId });
    }
  }
  if (rolePermRows.length > 0) {
    await db.insert(rolePermissions).values(rolePermRows).onConflictDoNothing();
  }
}

export async function seedDarAlSalamComplex() {
  const existingComplex = await db
    .select()
    .from(residentialComplexes)
    .where(eq(residentialComplexes.code, 'DAR_AL_SALAM'));

  let complexId = existingComplex[0]?.id;
  if (!complexId) {
    const inserted = await db
      .insert(residentialComplexes)
      .values({
        code: 'DAR_AL_SALAM',
        nameAr: 'مجمع دار السلام السكني',
        nameEn: 'Dar Al-Salam Residential Complex',
        location: 'بغداد - العراق',
      })
      .onConflictDoNothing({ target: residentialComplexes.code })
      .returning();
    complexId = inserted[0]?.id;
    if (!complexId) {
      const retry = await db
        .select()
        .from(residentialComplexes)
        .where(eq(residentialComplexes.code, 'DAR_AL_SALAM'));
      complexId = retry[0].id;
    }
  }

  const categoryIdMap = new Map<string, number>();
  for (const cat of DAR_AL_SALAM_CATEGORIES) {
    await db
      .insert(buildingCategories)
      .values({
        complexId,
        categoryCode: cat.categoryCode,
        nameAr: cat.nameAr,
        apartmentsPerFloor: cat.apartmentsPerFloor,
        expectedBuildingsCount: cat.expectedBuildingsCount,
        expectedApartmentsCount: cat.expectedApartmentsCount,
      })
      .onConflictDoNothing({ target: buildingCategories.categoryCode });

    const [row] = await db
      .select()
      .from(buildingCategories)
      .where(eq(buildingCategories.categoryCode, cat.categoryCode));
    categoryIdMap.set(cat.categoryCode, row.id);
  }

  // Fast idempotency check: if all 3,224 apartments already exist, skip bulk loops
  const [{ value: currentAptCount }] = await db.select({ value: count() }).from(apartments);
  if (Number(currentAptCount) >= 3224) {
    return {
      complexId,
      categories: DAR_AL_SALAM_CATEGORIES.length,
      buildings: 36,
      apartments: Number(currentAptCount),
      skipped: true,
    };
  }

  for (const spec of DAR_AL_SALAM_BUILDINGS) {
    const categoryId = categoryIdMap.get(spec.categoryCode)!;
    await db
      .insert(buildings)
      .values({
        complexId,
        categoryId,
        buildingCode: spec.buildingCode,
        totalFloors: spec.totalFloors,
        apartmentsPerFloor: spec.apartmentsPerFloor,
        totalApartments: spec.totalApartments,
        isActive: true,
      })
      .onConflictDoNothing();

    const [buildingRow] = await db
      .select()
      .from(buildings)
      .where(eq(buildings.buildingCode, spec.buildingCode));

    const floorRowsToInsert = Array.from({ length: spec.totalFloors }, (_, i) => ({
      buildingId: buildingRow.id,
      floorNumber: i + 1,
    }));

    await db.insert(buildingFloors).values(floorRowsToInsert).onConflictDoNothing();

    const dbFloors = await db
      .select()
      .from(buildingFloors)
      .where(eq(buildingFloors.buildingId, buildingRow.id));
    const floorMap = new Map(dbFloors.map((f) => [f.floorNumber, f.id]));

    const generatedApts = generateApartmentsForBuilding(spec).map((apt) => ({
      buildingId: buildingRow.id,
      floorId: floorMap.get(apt.floorNumber)!,
      floorNumber: apt.floorNumber,
      unitSequence: apt.unitSequence,
      apartmentNumber: apt.apartmentNumber,
      occupancyStatus: 'unregistered',
    }));

    // Insert in batches of 200 to stay clean and fast
    for (let i = 0; i < generatedApts.length; i += 200) {
      await db
        .insert(apartments)
        .values(generatedApts.slice(i, i + 200))
        .onConflictDoNothing();
    }
  }

  const [{ value: finalAptCount }] = await db.select({ value: count() }).from(apartments);
  const [{ value: finalBuildingCount }] = await db.select({ value: count() }).from(buildings);

  return {
    complexId,
    categories: DAR_AL_SALAM_CATEGORIES.length,
    buildings: Number(finalBuildingCount),
    apartments: Number(finalAptCount),
    skipped: false,
  };
}

export async function seedCatalogAndFinance() {
  const catalogServices = [
    {
      code: 'WASH_FOLD',
      nameAr: 'الغسل والكوي',
      nameEn: 'Wash & Iron',
      descriptionAr: 'غسيل مخصص حسب نوع القماش ودرجة اللون بمنظفات لطيفة مع كوي بالبخار وطي احترافي.',
      descriptionEn: 'Fabric-sorted wash using gentle detergents, steam ironing, and crisp folding.',
      imageUrl: '/assets/images/svc_wash_iron_1796867916410.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 2500,
      estimatedHours: 24,
      termsAr: 'يتم فحص الجيوب والأزرار وتوثيق حالة القطع بالصور قبل البدء.',
      sortOrder: 1,
      isActive: true,
    },
    {
      code: 'STEAM_PRESS',
      nameAr: 'الكوي فقط',
      nameEn: 'Ironing Only',
      descriptionAr: 'كوي بالبخار الموزون يحافظ على ألياف الملابس الرسمية والقمصان والعباءات دون لمعان.',
      descriptionEn: 'Precision steam ironing tailored for shirts, abayas, and formal wear.',
      imageUrl: '/assets/images/svc_steam_press_1796867916444.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 1500,
      estimatedHours: 12,
      termsAr: 'تسلم القطع معلقة أو مطوية حسب رغبة العميل.',
      sortOrder: 2,
      isActive: true,
    },
    {
      code: 'DRY_CLEAN',
      nameAr: 'التنظيف الجاف',
      nameEn: 'Dry Cleaning',
      descriptionAr: 'تنظيف جاف آمن للبدلات الرسمية والفساتين والحرير والصوف مع إزالة البقع المستعصية.',
      descriptionEn: 'Solvent-safe dry cleaning for wool suits, silk dresses, and structured garments.',
      imageUrl: '/assets/images/svc_dry_clean_1796867916268.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 8000,
      estimatedHours: 36,
      termsAr: 'تخضع القطع الحساسة لتوثيق فحص الجودة قبل التسليم.',
      sortOrder: 3,
      isActive: true,
    },
    {
      code: 'UNDERWEAR_CARE',
      nameAr: 'غسل الملابس الداخلية',
      nameEn: 'Underwear & Delicates Wash',
      descriptionAr: 'غسيل منفصل ومعقم للملابس الداخلية والقطع الحساسة بدرجات حرارة مناسبة ومنظفات طبية لطيفة.',
      descriptionEn: 'Dedicated hygienic separate wash for underwear and delicates with skin-safe detergents.',
      imageUrl: '/assets/images/svc_underwear_care_1796867916582.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 2000,
      estimatedHours: 24,
      termsAr: 'تُغسل وتُعقم في دورات مستقلة تماماً لضمان أعلى معايير النظافة والخصوصية.',
      sortOrder: 4,
      isActive: true,
    },
    {
      code: 'SHOES_UV_SANITIZE',
      nameAr: 'تنظيف وغسل الأحذية والتعقيم بالأشعة',
      nameEn: 'Shoe Cleaning & UV Sanitization',
      descriptionAr: 'تنظيف وغسل احترافي للأحذية الرياضية والجلدية والقماشية مع تجفيف متوازن وتعقيم بالأشعة فوق البنفسجية.',
      descriptionEn: 'Deep cleaning for sneakers, leather, and fabric shoes with balanced drying and UV sanitization.',
      imageUrl: '/assets/images/svc_shoes_uv_1796867917059.jpg',
      pricingMethod: 'per_pair',
      basePriceIqd: 7000,
      estimatedHours: 48,
      termsAr: 'يشمل إزالة الروائح والتعقيم بالأشعة فوق البنفسجية للحفاظ على خامة الحذاء.',
      sortOrder: 5,
      isActive: true,
    },
    {
      code: 'BEDDING_CARE',
      nameAr: 'غسل المفروشات',
      nameEn: 'Bedding & Linens Wash',
      descriptionAr: 'غسيل وتعقيم البطانيات واللحف والشراشف والستائر المنزلية بأحواض مخصصة (لا يوجد غسل للسجاد).',
      descriptionEn: 'Deep wash and sanitization for blankets, duvets, sheets, and curtains (no carpet washing).',
      imageUrl: '/assets/images/svc_bedding_care_1796867918153.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 6000,
      estimatedHours: 48,
      termsAr: 'لا يوجد غسل للسجاد؛ الخدمة مخصصة للمفروشات والبطانيات واللحف والستائر فقط.',
      sortOrder: 6,
      isActive: true,
    },
  ];

  // One-time non-destructive migration for pre-existing deployments so the 6-service structure
  // (and removal of carpets) applies cleanly once without overwriting future Admin edits.
  const [migratedFlag] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'catalog_v2_no_carpets_migrated'))
    .limit(1);

  if (!migratedFlag) {
    const existingServices = await db.select().from(services);
    const byCode = new Map(existingServices.map((s) => [s.code, s]));

    // Rename legacy CARPET_CARE -> BEDDING_CARE BEFORE inserting new services, preserving FK ID cleanly
    const legacyCarpet = byCode.get('CARPET_CARE');
    const existingBedding = byCode.get('BEDDING_CARE');
    if (legacyCarpet && !existingBedding) {
      const targetBedding = catalogServices.find((s) => s.code === 'BEDDING_CARE')!;
      await db
        .update(services)
        .set({
          code: 'BEDDING_CARE',
          nameAr: targetBedding.nameAr,
          nameEn: targetBedding.nameEn,
          descriptionAr: targetBedding.descriptionAr,
          descriptionEn: targetBedding.descriptionEn,
          pricingMethod: 'per_piece',
          basePriceIqd: targetBedding.basePriceIqd,
          estimatedHours: targetBedding.estimatedHours,
          termsAr: targetBedding.termsAr,
          sortOrder: targetBedding.sortOrder,
          isActive: true,
          updatedAt: new Date(),
        })
        .where(eq(services.id, legacyCarpet.id));
    }
  }

  for (const svc of catalogServices) {
    await db
      .insert(services)
      .values(svc)
      .onConflictDoNothing({ target: services.code });
  }

  if (!migratedFlag) {
    const existingServices = await db.select().from(services);
    const byCode = new Map(existingServices.map((s) => [s.code, s]));
    const legacyCarpet = byCode.get('CARPET_CARE');
    const currentBedding = byCode.get('BEDDING_CARE');

    if (legacyCarpet && currentBedding) {
      await db
        .update(serviceItems)
        .set({ serviceId: currentBedding.id })
        .where(eq(serviceItems.serviceId, legacyCarpet.id));
      await db
        .update(services)
        .set({ isActive: false, sortOrder: 98, updatedAt: new Date() })
        .where(eq(services.id, legacyCarpet.id));
    }

    // Deactivate legacy EXPRESS_PICKUP category (delivery is handled at booking level)
    if (byCode.has('EXPRESS_PICKUP')) {
      await db
        .update(services)
        .set({ isActive: false, sortOrder: 99, updatedAt: new Date() })
        .where(eq(services.code, 'EXPRESS_PICKUP'));
    }

    // Update the first 3 core services to match the exact Arabic/English service names
    for (const code of ['WASH_FOLD', 'STEAM_PRESS', 'DRY_CLEAN'] as const) {
      const target = catalogServices.find((s) => s.code === code)!;
      await db
        .update(services)
        .set({
          nameAr: target.nameAr,
          nameEn: target.nameEn,
          descriptionAr: target.descriptionAr,
          descriptionEn: target.descriptionEn,
          sortOrder: target.sortOrder,
          isActive: true,
          updatedAt: new Date(),
        })
        .where(eq(services.code, code));
    }

    // Remove or deactivate carpet product item safely
    const { orderItems } = await import('./schema.ts');
    const allItems = await db.select().from(serviceItems);
    for (const it of allItems) {
      if (it.nameAr.includes('سجاد') || it.nameEn.toLowerCase().includes('rug') || it.nameEn.toLowerCase().includes('carpet')) {
        const [{ value: refCount }] = await db
          .select({ value: count() })
          .from(orderItems)
          .where(eq(orderItems.serviceItemId, it.id));
        if (Number(refCount) === 0) {
          await db.delete(serviceItems).where(eq(serviceItems.id, it.id));
        } else {
          await db.update(serviceItems).set({ isActive: false }).where(eq(serviceItems.id, it.id));
        }
      }
    }

    // Ensure every one of the 6 active services has rich starter items
    const refreshedServices = await db.select().from(services);
    const svcIdByCode = new Map(refreshedServices.map((s) => [s.code, s.id]));
    const refreshedItems = await db.select().from(serviceItems);

    const extraStarterItems: Array<{
      code: string;
      nameAr: string;
      nameEn: string;
      descriptionAr: string;
      descriptionEn: string;
      unitLabelAr: string;
      imageUrl: string;
      pricingMethod: string;
      requiresFabric: boolean;
      requiresWeight?: boolean;
      requiresDimensions?: boolean;
      priceIqd: number;
      costIqd: number;
      sortOrder: number;
    }> = [
      {
        code: 'UNDERWEAR_CARE',
        nameAr: 'طقم ملابس داخلية (3 قطع)',
        nameEn: 'Underwear Pack (3 pcs)',
        descriptionAr: 'غسل وتعقيم منفصل بدرجة حرارة آمنة ومنظفات لطيفة للبشرة.',
        descriptionEn: 'Hygienic separate wash with skin-safe gentle detergent.',
        unitLabelAr: 'طقم',
        imageUrl: '/assets/catalog/underwear-pack.svg',
        pricingMethod: 'per_piece',
        requiresFabric: true,
        priceIqd: 2500,
        costIqd: 700,
        sortOrder: 1,
      },
      {
        code: 'UNDERWEAR_CARE',
        nameAr: 'ملابس داخلية قطنية / حرارية',
        nameEn: 'Cotton / Thermal Underwear',
        descriptionAr: 'تنظيف لطيف مع تجفيف صحي يحافظ على نعومة القطن.',
        descriptionEn: 'Gentle wash and hygienic drying to preserve cotton softness.',
        unitLabelAr: 'قطعة',
        imageUrl: '/assets/catalog/cotton-underwear.svg',
        pricingMethod: 'per_piece',
        requiresFabric: true,
        priceIqd: 1500,
        costIqd: 450,
        sortOrder: 2,
      },
      {
        code: 'SHOES_UV_SANITIZE',
        nameAr: 'حذاء رياضي (سنيكرز) + تعقيم UV',
        nameEn: 'Sneakers Wash & UV Sanitization',
        descriptionAr: 'تنظيف النعل والجزء العلوي بالفرشاة الناعمة مع تجفيف وتعقيم بالأشعة فوق البنفسجية.',
        descriptionEn: 'Deep upper & sole cleaning plus UV-C odor & bacteria sanitization.',
        unitLabelAr: 'زوج',
        imageUrl: '/assets/catalog/sneakers-uv.svg',
        pricingMethod: 'per_pair',
        requiresFabric: true,
        priceIqd: 7000,
        costIqd: 2000,
        sortOrder: 1,
      },
      {
        code: 'SHOES_UV_SANITIZE',
        nameAr: 'حذاء جلد رسمي / كاجوال + تعقيم UV',
        nameEn: 'Leather / Dress Shoes & UV Sanitization',
        descriptionAr: 'تنظيف مخصص للجلد وترطيب خارجي مع تعقيم داخلي بالأشعة فوق البنفسجية.',
        descriptionEn: 'Leather conditioning clean with interior UV sanitization.',
        unitLabelAr: 'زوج',
        imageUrl: '/assets/catalog/leather-shoes-uv.svg',
        pricingMethod: 'per_pair',
        requiresFabric: true,
        priceIqd: 9000,
        costIqd: 2600,
        sortOrder: 2,
      },
      {
        code: 'BEDDING_CARE',
        nameAr: 'طقم شراشف ووجوه مخدات',
        nameEn: 'Bed Sheets & Pillowcases Set',
        descriptionAr: 'غسيل وتعقيم وكوي بالبخار للشراشف ووجوه المخدات (لا يشمل السجاد).',
        descriptionEn: 'Wash, sanitize, and steam finish for bed linens (no carpets).',
        unitLabelAr: 'طقم',
        imageUrl: '/assets/catalog/sheets.svg',
        pricingMethod: 'per_piece',
        requiresFabric: true,
        priceIqd: 6000,
        costIqd: 1800,
        sortOrder: 2,
      },
      {
        code: 'BEDDING_CARE',
        nameAr: 'ستائر منزلية (بالقطعة)',
        nameEn: 'Home Curtains (per panel)',
        descriptionAr: 'تنظيف لطيف يحافظ على انسيابية القماش ولون الستائر.',
        descriptionEn: 'Gentle extraction cleaning preserving curtain fabric drape and color.',
        unitLabelAr: 'قطعة',
        imageUrl: '/assets/catalog/curtains.svg',
        pricingMethod: 'per_piece',
        requiresFabric: true,
        requiresDimensions: true,
        priceIqd: 7500,
        costIqd: 2200,
        sortOrder: 3,
      },
    ];

    const toInsert = extraStarterItems
      .filter((item) => {
        const sid = svcIdByCode.get(item.code);
        if (!sid) return false;
        const alreadyExists = refreshedItems.some(
          (existing) => existing.serviceId === sid && existing.nameAr === item.nameAr,
        );
        return !alreadyExists;
      })
      .map((item) => ({
        serviceId: svcIdByCode.get(item.code)!,
        nameAr: item.nameAr,
        nameEn: item.nameEn,
        descriptionAr: item.descriptionAr,
        descriptionEn: item.descriptionEn,
        unitLabelAr: item.unitLabelAr,
        imageUrl: item.imageUrl,
        pricingMethod: item.pricingMethod,
        requiresFabric: item.requiresFabric,
        requiresDimensions: Boolean(item.requiresDimensions),
        requiresWeight: Boolean(item.requiresWeight),
        priceIqd: item.priceIqd,
        costIqd: item.costIqd,
        sortOrder: item.sortOrder,
      }));

    if (toInsert.length > 0) {
      await db.insert(serviceItems).values(toInsert);
    }

    // Backfill starter items if DB was totally empty
    const [{ value: totalItemCount }] = await db.select({ value: count() }).from(serviceItems);
    if (Number(totalItemCount) <= toInsert.length) {
      const coreDefaults = [
        { code: 'WASH_FOLD', nameAr: 'قميص / بلوزة', nameEn: 'Shirt / Blouse', descriptionAr: 'غسيل وكوي بالبخار مع فحص الياقة والأزرار.', descriptionEn: 'Washed, steam-pressed, and checked.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/shirt.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 2500, costIqd: 700, sortOrder: 1 },
        { code: 'WASH_FOLD', nameAr: 'بنطال / جينز', nameEn: 'Trousers / Jeans', descriptionAr: 'غسيل محافظ على اللون مع كوي مرتب.', descriptionEn: 'Color-safe wash and crisp press.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/trousers.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 3000, costIqd: 900, sortOrder: 2 },
        { code: 'WASH_FOLD', nameAr: 'غسيل عائلي بالكيلو', nameEn: 'Family Laundry (kg)', descriptionAr: 'غسيل وكوي/طي للملابس اليومية بالكيلو.', descriptionEn: 'Everyday laundry sorted and weighed per kg.', unitLabelAr: 'كغم', imageUrl: '/assets/catalog/laundry-bag.svg', pricingMethod: 'per_kg', requiresFabric: false, requiresWeight: true, priceIqd: 4000, costIqd: 1200, sortOrder: 3 },
        { code: 'STEAM_PRESS', nameAr: 'كوي قميص / بنطال', nameEn: 'Steam Press Shirt/Trouser', descriptionAr: 'كوي بالبخار فقط دون غسيل لإزالة التجاعيد.', descriptionEn: 'Steam-only crease removal.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/press-shirt.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 1500, costIqd: 400, sortOrder: 1 },
        { code: 'STEAM_PRESS', nameAr: 'كوي دشداشة / عباءة', nameEn: 'Steam Press Thobe/Abaya', descriptionAr: 'كوي بالبخار الدقيق يحافظ على نعومة النسيج.', descriptionEn: 'Delicate steam finish for thobes & abayas.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/thobe.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 2500, costIqd: 600, sortOrder: 2 },
        { code: 'DRY_CLEAN', nameAr: 'بدلة رجالية كاملة', nameEn: 'Two-Piece Suit', descriptionAr: 'تنظيف جاف يحفظ قوام السترة والبنطال.', descriptionEn: 'Solvent dry cleaning preserving suit structure.', unitLabelAr: 'طقم', imageUrl: '/assets/catalog/suit.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 12000, costIqd: 3500, sortOrder: 1 },
        { code: 'DRY_CLEAN', nameAr: 'فستان سهرة / حرير', nameEn: 'Silk / Evening Dress', descriptionAr: 'عناية فائقة بالتطريز والأقمشة الحريرية.', descriptionEn: 'Special delicate solvent care.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/dress.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 15000, costIqd: 4500, sortOrder: 2 },
        { code: 'DRY_CLEAN', nameAr: 'معطف شتوي', nameEn: 'Winter Coat', descriptionAr: 'تنظيف جاف للصوف والمعاطف الثقيلة.', descriptionEn: 'Dry clean for winter coats and wool.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/coat.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 10000, costIqd: 3000, sortOrder: 3 },
        { code: 'BEDDING_CARE', nameAr: 'بطانية / لحاف مزدوج', nameEn: 'Double Blanket / Duvet', descriptionAr: 'غسيل عميق وتجفيف محكم وتعطير.', descriptionEn: 'Deep wash and fresh-scent tumble dry.', unitLabelAr: 'قطعة', imageUrl: '/assets/catalog/blanket.svg', pricingMethod: 'per_piece', requiresFabric: true, requiresWeight: false, priceIqd: 9000, costIqd: 2800, sortOrder: 1 },
      ];
      const existingNow = await db.select().from(serviceItems);
      const coreToInsert = coreDefaults
        .filter((d) => {
          const sid = svcIdByCode.get(d.code);
          return sid && !existingNow.some((e) => e.serviceId === sid && e.nameAr === d.nameAr);
        })
        .map((d) => ({
          serviceId: svcIdByCode.get(d.code)!,
          nameAr: d.nameAr,
          nameEn: d.nameEn,
          descriptionAr: d.descriptionAr,
          descriptionEn: d.descriptionEn,
          unitLabelAr: d.unitLabelAr,
          imageUrl: d.imageUrl,
          pricingMethod: d.pricingMethod,
          requiresFabric: d.requiresFabric,
          requiresWeight: d.requiresWeight,
          priceIqd: d.priceIqd,
          costIqd: d.costIqd,
          sortOrder: d.sortOrder,
        }));
      if (coreToInsert.length > 0) {
        await db.insert(serviceItems).values(coreToInsert);
      }
    }

    await db
      .insert(appSettings)
      .values({
        key: 'catalog_v2_no_carpets_migrated',
        value: { migratedAt: new Date().toISOString(), servicesCount: 6 },
      })
      .onConflictDoNothing({ target: appSettings.key });
  }

  // Ensure every core service & starter item has its distinct clean visual if legacy /src/assets/ or null path exists
  const serviceImageByCode: Record<string, string> = {
    WASH_FOLD: '/assets/images/svc_wash_iron_1796867916410.jpg',
    STEAM_PRESS: '/assets/images/svc_steam_press_1796867916444.jpg',
    DRY_CLEAN: '/assets/images/svc_dry_clean_1796867916268.jpg',
    UNDERWEAR_CARE: '/assets/images/svc_underwear_care_1796867916582.jpg',
    SHOES_UV_SANITIZE: '/assets/images/svc_shoes_uv_1796867917059.jpg',
    BEDDING_CARE: '/assets/images/svc_bedding_care_1796867918153.jpg',
  };
  const allSvcsNow = await db.select().from(services);
  for (const svc of allSvcsNow) {
    const defaultImg = serviceImageByCode[svc.code];
    if (defaultImg && (!svc.imageUrl || svc.imageUrl.startsWith('/src/assets/'))) {
      await db.update(services).set({ imageUrl: defaultImg }).where(eq(services.id, svc.id));
    }
    await db
      .insert(serviceAvailability)
      .values({
        entityType: 'service',
        entityId: svc.id,
        status: svc.isActive ? 'available' : 'unavailable',
        acceptOrders: svc.isActive,
        isVisible: svc.isActive,
      })
      .onConflictDoNothing();
  }

  const itemVisualByNameAr: Record<string, { img: string; method: string; reqFabric: boolean; reqWeight?: boolean; reqDim?: boolean }> = {
    'قميص / بلوزة': { img: '/assets/catalog/shirt.svg', method: 'per_piece', reqFabric: true },
    'بنطال / جينز': { img: '/assets/catalog/trousers.svg', method: 'per_piece', reqFabric: true },
    'غسيل عائلي بالكيلو': { img: '/assets/catalog/laundry-bag.svg', method: 'per_kg', reqFabric: false, reqWeight: true },
    'كوي قميص / بنطال': { img: '/assets/catalog/press-shirt.svg', method: 'per_piece', reqFabric: true },
    'كوي دشداشة / عباءة': { img: '/assets/catalog/thobe.svg', method: 'per_piece', reqFabric: true },
    'بدلة رجالية كاملة': { img: '/assets/catalog/suit.svg', method: 'per_piece', reqFabric: true },
    'فستان سهرة / حرير': { img: '/assets/catalog/dress.svg', method: 'per_piece', reqFabric: true },
    'معطف شتوي': { img: '/assets/catalog/coat.svg', method: 'per_piece', reqFabric: true },
    'طقم ملابس داخلية (3 قطع)': { img: '/assets/catalog/underwear-pack.svg', method: 'per_piece', reqFabric: true },
    'ملابس داخلية قطنية / حرارية': { img: '/assets/catalog/cotton-underwear.svg', method: 'per_piece', reqFabric: true },
    'حذاء رياضي (سنيكرز) + تعقيم UV': { img: '/assets/catalog/sneakers-uv.svg', method: 'per_pair', reqFabric: true },
    'حذاء جلد رسمي / كاجوال + تعقيم UV': { img: '/assets/catalog/leather-shoes-uv.svg', method: 'per_pair', reqFabric: true },
    'بطانية / لحاف مزدوج': { img: '/assets/catalog/blanket.svg', method: 'per_piece', reqFabric: true },
    'طقم شراشف ووجوه مخدات': { img: '/assets/catalog/sheets.svg', method: 'per_piece', reqFabric: true },
    'ستائر منزلية (بالقطعة)': { img: '/assets/catalog/curtains.svg', method: 'per_piece', reqFabric: true, reqDim: true },
  };
  const allItemsNow = await db.select().from(serviceItems);
  for (const item of allItemsNow) {
    const spec = itemVisualByNameAr[item.nameAr];
    if (spec && !item.imageUrl) {
      await db
        .update(serviceItems)
        .set({
          imageUrl: spec.img,
          pricingMethod: spec.method,
          requiresFabric: spec.reqFabric,
          requiresWeight: Boolean(spec.reqWeight),
          requiresDimensions: Boolean(spec.reqDim),
        })
        .where(eq(serviceItems.id, item.id));
    }
    await db
      .insert(serviceAvailability)
      .values({
        entityType: 'item',
        entityId: item.id,
        status: item.isActive ? 'available' : 'unavailable',
        acceptOrders: item.isActive,
        isVisible: item.isActive,
      })
      .onConflictDoNothing();
  }

  // Seed Central Fabrics System (Natural, Synthetic, Blended & Shoe Materials)
  const centralFabrics: Array<{
    code: string;
    nameAr: string;
    nameEn: string;
    category: 'natural' | 'synthetic' | 'blended_special';
    careNotesAr: string;
    careNotesEn: string;
    sortOrder: number;
  }> = [
    { code: 'COTTON', nameAr: 'قطن طبيعي', nameEn: 'Natural Cotton', category: 'natural', careNotesAr: 'غسيل متوازن وحرارة كوي متوسطة', careNotesEn: 'Balanced wash & medium steam', sortOrder: 1 },
    { code: 'EGYPTIAN_COTTON', nameAr: 'قطن مصري فاخر', nameEn: 'Egyptian Cotton', category: 'natural', careNotesAr: 'منظف لطيف وتجفيف منخفض الحرارة', careNotesEn: 'Gentle detergent & low heat', sortOrder: 2 },
    { code: 'ORGANIC_COTTON', nameAr: 'قطن عضوي', nameEn: 'Organic Cotton', category: 'natural', careNotesAr: 'مناسب للملابس الحساسة والأطفال', careNotesEn: 'Skin-safe hypoallergenic cycle', sortOrder: 3 },
    { code: 'LINEN', nameAr: 'كتان', nameEn: 'Linen', category: 'natural', careNotesAr: 'كوي بالبخار الرطب لمنع التجاعيد', careNotesEn: 'Damp steam finish', sortOrder: 4 },
    { code: 'WOOL', nameAr: 'صوف', nameEn: 'Wool', category: 'natural', careNotesAr: 'تنظيف جاف أو برنامج صوف بارد', careNotesEn: 'Dry clean or cold wool care', sortOrder: 5 },
    { code: 'CASHMERE', nameAr: 'كشمير', nameEn: 'Cashmere', category: 'natural', careNotesAr: 'عناية خاصة باردة ومسطحة بدون عصر', careNotesEn: 'Delicate cold flat-dry treatment', sortOrder: 6 },
    { code: 'SILK', nameAr: 'حرير طبيعي', nameEn: 'Natural Silk', category: 'natural', careNotesAr: 'تنظيف جاف حساس وكي خفيف غير مباشر', careNotesEn: 'Delicate solvent & low indirect steam', sortOrder: 7 },
    { code: 'DENIM', nameAr: 'دنيم / جينز', nameEn: 'Denim', category: 'natural', careNotesAr: 'غسيل مقلوب لحفظ ثبات اللون', careNotesEn: 'Inside-out color-lock wash', sortOrder: 8 },
    { code: 'FLANNEL', nameAr: 'فلانيل', nameEn: 'Flannel', category: 'natural', careNotesAr: 'غسيل لطيف يمنع التوبر', careNotesEn: 'Low-agitation anti-pilling wash', sortOrder: 9 },
    { code: 'CORDUROY', nameAr: 'كوردروي (مضلع)', nameEn: 'Corduroy', category: 'natural', careNotesAr: 'كي بالبخار دون ضغط على التضليع', careNotesEn: 'Steam without flattening ribs', sortOrder: 10 },
    { code: 'BAMBOO', nameAr: 'ألياف الخيزران (بامبو)', nameEn: 'Bamboo Fiber', category: 'natural', careNotesAr: 'مناسب للملابس الداخلية والشراشف الحساسة', careNotesEn: 'Soft breathable delicate care', sortOrder: 11 },
    { code: 'MODAL', nameAr: 'مودال طبيعي', nameEn: 'Modal', category: 'natural', careNotesAr: 'ماء بارد وتجفيف لطيف', careNotesEn: 'Cool wash & gentle dry', sortOrder: 12 },
    { code: 'POLYESTER', nameAr: 'بوليستر', nameEn: 'Polyester', category: 'synthetic', careNotesAr: 'حرارة متوسطة وتجفيف سريع', careNotesEn: 'Warm wash & quick tumble dry', sortOrder: 13 },
    { code: 'NYLON', nameAr: 'نايلون', nameEn: 'Nylon', category: 'synthetic', careNotesAr: 'غسيل بارد بدون مبيضات', careNotesEn: 'Cold wash, bleach-free', sortOrder: 14 },
    { code: 'ACRYLIC', nameAr: 'أكريليك', nameEn: 'Acrylic', category: 'synthetic', careNotesAr: 'برنامج لطيف لحفظ نعومة النسيج', careNotesEn: 'Delicate cycle to avoid stretching', sortOrder: 15 },
    { code: 'SPANDEX', nameAr: 'ليكرا / سبانديكس', nameEn: 'Lycra / Spandex', category: 'synthetic', careNotesAr: 'بدون حرارة عالية للحفاظ على المرونة', careNotesEn: 'No high heat to keep elasticity', sortOrder: 16 },
    { code: 'MICROFIBER', nameAr: 'مايكروفايبر', nameEn: 'Microfiber', category: 'synthetic', careNotesAr: 'بدون منعم أقمشة ثقيل للحفاظ على الامتصاص', careNotesEn: 'Gentle clean without heavy softeners', sortOrder: 17 },
    { code: 'VISCOSE', nameAr: 'فسكوز / رايون', nameEn: 'Viscose / Rayon', category: 'synthetic', careNotesAr: 'تنظيف جاف أو غسيل بارد لتجنب الانكماش', careNotesEn: 'Dry clean recommended to prevent shrink', sortOrder: 18 },
    { code: 'SATIN', nameAr: 'ساتان', nameEn: 'Satin', category: 'blended_special', careNotesAr: 'حماية اللمعة والبخار الخفيف', careNotesEn: 'Low-heat steam sheen protection', sortOrder: 19 },
    { code: 'CHIFFON', nameAr: 'شيفون', nameEn: 'Chiffon', category: 'blended_special', careNotesAr: 'كيس حماية وتنظيف جاف للفساتين', careNotesEn: 'Delicate mesh & solvent finish', sortOrder: 20 },
    { code: 'VELVET', nameAr: 'مخمل (قطيفة)', nameEn: 'Velvet', category: 'blended_special', careNotesAr: 'تبخير عمودي فقط دون ضغط المكواة', careNotesEn: 'Vertical steam only, no press marks', sortOrder: 21 },
    { code: 'LACE', nameAr: 'دانتيل وتطريز', nameEn: 'Lace & Embroidery', category: 'blended_special', careNotesAr: 'تنظيف يدوي/جاف مع حماية الخيوط', careNotesEn: 'Protective fine embroidery cleaning', sortOrder: 22 },
    { code: 'COTTON_POLY', nameAr: 'مزيج قطن + بوليستر', nameEn: 'Cotton-Poly Blend', category: 'blended_special', careNotesAr: 'ثبات عالي وألوان متوازنة', careNotesEn: 'Balanced wash & crisp press', sortOrder: 23 },
    { code: 'WOOL_BLEND', nameAr: 'مزيج صوف رسمي', nameEn: 'Formal Wool Blend', category: 'blended_special', careNotesAr: 'مخصص للبدلات والمعاطف', careNotesEn: 'Suits & structured coats solvent care', sortOrder: 24 },
    { code: 'QUILTED_POLY', nameAr: 'مفروشات قطنية مبطنة', nameEn: 'Quilted Bedding Fill', category: 'blended_special', careNotesAr: 'غسيل بأحواض كبيرة وتجفيف متوازن', careNotesEn: 'High-capacity drum & balanced dry', sortOrder: 25 },
    { code: 'GENUINE_LEATHER', nameAr: 'جلد طبيعي / أحذية جلدية', nameEn: 'Genuine Leather', category: 'blended_special', careNotesAr: 'تنظيف وترطيب الجلد بدون غمر مائي', careNotesEn: 'Conditioning clean + UV sanitize', sortOrder: 26 },
    { code: 'SUEDE', nameAr: 'جلد مقلوب (شمواه)', nameEn: 'Suede / Nubuck', category: 'blended_special', careNotesAr: 'تنظيف جاف بفرشاة الشمواه + تعقيم UV', careNotesEn: 'Dry suede brush clean + UV sanitize', sortOrder: 27 },
    { code: 'CANVAS_MESH', nameAr: 'قماش كانفاس / شبكي للأحذية', nameEn: 'Canvas / Knit Mesh', category: 'blended_special', careNotesAr: 'تنظيف رغوي عميق للنعل والقماش + UV', careNotesEn: 'Deep foam clean + UV sanitization', sortOrder: 28 },
    { code: 'PATENT_LEATHER', nameAr: 'جلد لامع', nameEn: 'Patent Leather', category: 'blended_special', careNotesAr: 'تلميع لطيف وحماية من الخدوش + UV', careNotesEn: 'Scratch-safe polish + UV sanitize', sortOrder: 29 },
    { code: 'SYNTHETIC_BLEND', nameAr: 'ألياف مختلطة عامة', nameEn: 'General Mixed Fabric', category: 'blended_special', careNotesAr: 'فحص ملصق العناية عند الاستلام', careNotesEn: 'Care-label checked upon intake', sortOrder: 30 },
  ];

  for (const fab of centralFabrics) {
    await db.insert(fabrics).values(fab).onConflictDoNothing({ target: fabrics.code });
  }

  // Link sensible fabrics to catalog items if item_fabrics is empty
  const [{ value: itemFabricCount }] = await db.select({ value: count() }).from(itemFabrics);
  if (Number(itemFabricCount) === 0) {
    const dbFabrics = await db.select().from(fabrics);
    const fabByCode = new Map(dbFabrics.map((f) => [f.code, f]));
    const svcById = new Map((await db.select().from(services)).map((s) => [s.id, s]));
    const priceDeltas: Record<string, number> = {
      SILK: 2000,
      CASHMERE: 2500,
      WOOL: 1000,
      VELVET: 1500,
      SUEDE: 1500,
      GENUINE_LEATHER: 1500,
    };

    const linksToInsert: Array<{
      serviceItemId: number;
      fabricId: number;
      isRequired: boolean;
      priceDeltaIqd: number;
    }> = [];

    for (const item of allItemsNow) {
      const svc = svcById.get(item.serviceId);
      if (!svc) continue;
      let codes: string[] = [];
      let required = false;
      if (svc.code === 'SHOES_UV_SANITIZE') {
        codes = ['CANVAS_MESH', 'GENUINE_LEATHER', 'SUEDE', 'PATENT_LEATHER', 'NYLON'];
        required = true;
      } else if (svc.code === 'DRY_CLEAN') {
        codes = ['WOOL', 'WOOL_BLEND', 'SILK', 'CASHMERE', 'SATIN', 'CHIFFON', 'VELVET', 'LACE', 'LINEN', 'POLYESTER'];
        required = true;
      } else if (svc.code === 'UNDERWEAR_CARE') {
        codes = ['COTTON', 'ORGANIC_COTTON', 'BAMBOO', 'MODAL', 'SPANDEX', 'SYNTHETIC_BLEND'];
      } else if (svc.code === 'BEDDING_CARE') {
        codes = ['COTTON', 'EGYPTIAN_COTTON', 'MICROFIBER', 'QUILTED_POLY', 'VELVET', 'LINEN', 'POLYESTER'];
      } else {
        codes = ['COTTON', 'EGYPTIAN_COTTON', 'LINEN', 'DENIM', 'POLYESTER', 'COTTON_POLY', 'VISCOSE', 'SYNTHETIC_BLEND'];
      }

      for (const c of codes) {
        const fab = fabByCode.get(c);
        if (!fab) continue;
        linksToInsert.push({
          serviceItemId: item.id,
          fabricId: fab.id,
          isRequired: required,
          priceDeltaIqd: priceDeltas[c] ?? 0,
        });
      }
    }

    if (linksToInsert.length > 0) {
      await db.insert(itemFabrics).values(linksToInsert).onConflictDoNothing();
    }
  }

  const [{ value: ruleCount }] = await db.select({ value: count() }).from(pricingRules);
  if (Number(ruleCount) === 0) {
    await db.insert(pricingRules).values([
      {
        titleAr: 'أجور التوصيل القياسية داخل مجمع دار السلام',
        ruleType: 'delivery_fee',
        value: 2000,
        minOrderIqd: 0,
        isActive: true,
      },
      {
        titleAr: 'توصيل مجاني للطلبات فوق 25,000 د.ع',
        ruleType: 'discount_fixed',
        value: 2000,
        minOrderIqd: 25000,
        isActive: true,
      },
    ]);
  }

  const initialAccounts = [
    { code: '1010', nameAr: 'الصندوق النقدي الرئيسي', accountType: 'cash_register', balanceIqd: 0 },
    { code: '1020', nameAr: 'الحساب البنكي للمغسلة', accountType: 'bank', balanceIqd: 0 },
    { code: '1100', nameAr: 'الذمم المدينة (مستحقات العملاء)', accountType: 'receivable', balanceIqd: 0 },
    { code: '1300', nameAr: 'مخزون المنظفات ومواد التشغيل', accountType: 'asset', balanceIqd: 0 },
    { code: '2100', nameAr: 'الذمم الدائنة (الموردون)', accountType: 'payable', balanceIqd: 0 },
    { code: '4000', nameAr: 'إيرادات خدمات الغسيل', accountType: 'revenue', balanceIqd: 0 },
    { code: '5000', nameAr: 'المصروفات التشغيلية', accountType: 'expense', balanceIqd: 0 },
    { code: '3200', nameAr: 'المسحوبات الشخصية (لا تُحسب كمصروف)', accountType: 'equity_withdrawal', balanceIqd: 0 },
    { code: '1500', nameAr: 'الأصول والمعدات', accountType: 'asset', balanceIqd: 0 },
  ];

  for (const acc of initialAccounts) {
    await db.insert(accounts).values(acc).onConflictDoNothing({ target: accounts.code });
  }

  await db
    .insert(appSettings)
    .values({
      key: 'laundry_profile',
      value: {
        brandNameAr: 'غيمة لوندري',
        brandNameEn: 'Ghayma Laundry',
        techPartner: 'غيمة لوندري — الإدارة التقنية',
        currency: 'IQD',
        timezone: 'Asia/Baghdad',
        complexName: 'مجمع دار السلام السكني - بغداد',
        supportPhone: '+964 788 777 1110',
        loyaltyIqdPerPoint: 1000,
        loyaltyPointRedeemIqd: 50,
      },
    })
    .onConflictDoNothing({ target: appSettings.key });

  const [existingProfileRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'laundry_profile'));
  if (existingProfileRow?.value && typeof existingProfileRow.value === 'object') {
    const val = existingProfileRow.value as Record<string, unknown>;
    const needsUpgrade =
      String(val.techPartner || '').includes('ABRAZ') ||
      String(val.supportPhone || '').includes('770 000 0000');
    if (needsUpgrade) {
      await db
        .update(appSettings)
        .set({
          value: {
            ...val,
            techPartner: 'غيمة لوندري — الإدارة التقنية',
            supportPhone: '+964 788 777 1110',
          },
          updatedAt: new Date(),
        })
        .where(eq(appSettings.key, 'laundry_profile'));
    }
  }

  await db
    .insert(appSettings)
    .values({
      key: 'site_config',
      value: DEFAULT_SITE_CONFIG,
    })
    .onConflictDoNothing({ target: appSettings.key });

  const [existingSiteRow] = await db
    .select()
    .from(appSettings)
    .where(eq(appSettings.key, 'site_config'));
  if (existingSiteRow?.value && typeof existingSiteRow.value === 'object') {
    const val = existingSiteRow.value as Record<string, unknown>;
    const hasLegacy =
      String(val.techPartner || '').includes('ABRAZ') ||
      String(val.descriptionAr || '').includes('ABRAZ') ||
      String(val.descriptionEn || '').includes('ABRAZ') ||
      String(val.supportPhone || '').includes('770 000 0000');
    if (hasLegacy) {
      await db
        .update(appSettings)
        .set({
          value: {
            ...val,
            techPartner: DEFAULT_SITE_CONFIG.techPartner,
            descriptionAr: DEFAULT_SITE_CONFIG.descriptionAr,
            descriptionEn: DEFAULT_SITE_CONFIG.descriptionEn,
            supportPhone: DEFAULT_SITE_CONFIG.supportPhone,
          },
          updatedAt: new Date(),
        })
        .where(eq(appSettings.key, 'site_config'));
    }
  }

  await db
    .insert(whatsappSettings)
    .values({
      settingKey: 'default',
      autoSendOnReady: true,
      autoSendEvents: {
        order_ready: true,
        order_created: false,
        clothes_received: false,
        order_delivered: false,
      },
      selectedTemplateKey: 'order_ready',
      mediaRetentionHours: 48,
      autoDeleteMediaEnabled: true,
    })
    .onConflictDoNothing({ target: whatsappSettings.settingKey });

  await db
    .insert(pwaSettings)
    .values({
      settingKey: 'default',
      ...DEFAULT_PWA_CONFIG,
    })
    .onConflictDoNothing({ target: pwaSettings.settingKey });

  await db
    .insert(whatsappConnections)
    .values({
      connectionKey: 'default',
      status: 'disconnected',
      businessPhoneLocal: '07887771110',
      businessPhoneIntl: '9647887771110',
      businessAccountName: 'غيمة لوندري — Ghayma Laundry',
      coexistenceEligible: false,
      coexistenceMode: 'not_checked',
      tokenStatus: 'missing',
    })
    .onConflictDoNothing({ target: whatsappConnections.connectionKey });

  for (const tpl of WHATSAPP_TEMPLATES) {
    await db
      .insert(whatsappMessageTemplates)
      .values({
        key: tpl.key,
        metaTemplateName: tpl.metaTemplateName,
        category: tpl.key === 'service_rating' ? 'MARKETING' : 'UTILITY',
        language: 'ar',
        titleAr: tpl.titleAr,
        bodyAr: tpl.bodyPreviewAr,
        variablesJson: tpl.variables,
        metaStatus: 'LOCAL_DRAFT',
        isDefault: true,
        isActive: true,
      })
      .onConflictDoNothing({ target: whatsappMessageTemplates.key });
  }

  // Seed starter studio photo assets for Item + Fabric combinations (idempotent)
  const [{ value: mediaAssetCount }] = await db.select({ value: count() }).from(catalogMediaAssets);
  if (Number(mediaAssetCount) === 0) {
    const seededItems = await db.select().from(serviceItems);
    const seededFabrics = await db.select().from(fabrics);
    const fabByCode = new Map(seededFabrics.map((f) => [f.code, f]));

    const findItem = (keyword: string) =>
      seededItems.find((it) => it.nameAr.includes(keyword) || it.nameEn.toLowerCase().includes(keyword));

    const showcaseSeeds: Array<{
      itemKeyword: string;
      fabricCode: string | null;
      titleAr: string;
      titleEn: string;
      publicUrl: string;
      promptUsed: string;
      isDefault: boolean;
    }> = [
      {
        itemKeyword: 'قميص',
        fabricCode: 'EGYPTIAN_COTTON',
        titleAr: 'قميص قطن مصري فاخر (مغسول ومكوي)',
        titleEn: 'Egyptian Cotton Dress Shirt',
        publicUrl: '/assets/catalog-photos/cotton_shirt_clean.jpg',
        promptUsed: 'Freshly steam-pressed white Egyptian cotton dress shirt on off-white linen surface',
        isDefault: true,
      },
      {
        itemKeyword: 'بنطال',
        fabricCode: 'DENIM',
        titleAr: 'بنطال جينز دنيم وبنطال رسمي',
        titleEn: 'Indigo Denim & Wool Trousers',
        publicUrl: '/assets/catalog-photos/denim_trousers_fold.jpg',
        promptUsed: 'Pressed indigo raw denim jeans stacked beside charcoal wool trousers',
        isDefault: true,
      },
      {
        itemKeyword: 'دشداشة',
        fabricCode: 'COTTON',
        titleAr: 'دشداشة رجالية وعباءة مكوية بالبخار',
        titleEn: 'Steam-Pressed Thobe & Abaya',
        publicUrl: '/assets/catalog-photos/traditional_thobe_abaya.jpg',
        promptUsed: 'Steam-pressed crisp white dishdasha thobe beside black crepe abaya',
        isDefault: true,
      },
      {
        itemKeyword: 'فستان',
        fabricCode: 'SILK',
        titleAr: 'فستان سهرة حرير طبيعي',
        titleEn: 'Pure Silk Evening Dress',
        publicUrl: '/assets/catalog-photos/silk_evening_dress.jpg',
        promptUsed: 'Pearl-emerald silk evening dress on beechwood hanger against alabaster wall',
        isDefault: true,
      },
      {
        itemKeyword: 'سنيكرز',
        fabricCode: 'SUEDE',
        titleAr: 'أحذية شمواه وجلد طبيعي معقمة بالـ UV',
        titleEn: 'Suede Sneakers & Leather Shoes UV Care',
        publicUrl: '/assets/catalog-photos/suede_shoe_uv.jpg',
        promptUsed: 'Sand suede sneakers beside cognac leather dress shoes on acrylic plinth',
        isDefault: true,
      },
      {
        itemKeyword: 'ستائر',
        fabricCode: 'VELVET',
        titleAr: 'ستائر مخمل ولحاف جاكار فندقي',
        titleEn: 'Velvet Curtains & Jacquard Duvet',
        publicUrl: '/assets/catalog-photos/velvet_curtains_duvet.jpg',
        promptUsed: 'Jacquard duvet folded beside sage velvet blackout curtain panel',
        isDefault: true,
      },
    ];

    const assetValues = showcaseSeeds
      .map((s) => {
        const matchedItem = findItem(s.itemKeyword);
        if (!matchedItem) return null;
        const fab = s.fabricCode ? fabByCode.get(s.fabricCode) : null;
        return {
          serviceId: matchedItem.serviceId,
          serviceItemId: matchedItem.id,
          fabricId: fab?.id ?? null,
          titleAr: s.titleAr,
          titleEn: s.titleEn,
          altAr: s.titleAr,
          altEn: s.titleEn,
          promptUsed: s.promptUsed,
          sourceType: 'generated_pack',
          storageProvider: 'public_asset',
          publicUrl: s.publicUrl,
          mimeType: 'image/jpeg',
          isDefault: s.isDefault,
          isActive: true,
        };
      })
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    if (assetValues.length > 0) {
      await db.insert(catalogMediaAssets).values(assetValues);
    }

    // Also attach item-level fallback defaults pointing to same clean studio photos for immediate item previews
    const fallbackItemLinks = [
      { itemKeyword: 'قميص', publicUrl: '/assets/catalog-photos/cotton_shirt_clean.jpg', titleAr: 'صورة قياسية — قميص / بلوزة', titleEn: 'Default Shirt Preview' },
      { itemKeyword: 'بنطال', publicUrl: '/assets/catalog-photos/denim_trousers_fold.jpg', titleAr: 'صورة قياسية — بنطال / جينز', titleEn: 'Default Trousers Preview' },
      { itemKeyword: 'دشداشة', publicUrl: '/assets/catalog-photos/traditional_thobe_abaya.jpg', titleAr: 'صورة قياسية — دشداشة / عباءة', titleEn: 'Default Thobe/Abaya Preview' },
      { itemKeyword: 'فستان', publicUrl: '/assets/catalog-photos/silk_evening_dress.jpg', titleAr: 'صورة قياسية — فستان سهرة', titleEn: 'Default Dress Preview' },
      { itemKeyword: 'سنيكرز', publicUrl: '/assets/catalog-photos/suede_shoe_uv.jpg', titleAr: 'صورة قياسية — أحذية UV', titleEn: 'Default Shoes UV Preview' },
      { itemKeyword: 'ستائر', publicUrl: '/assets/catalog-photos/velvet_curtains_duvet.jpg', titleAr: 'صورة قياسية — مفروشات وستائر', titleEn: 'Default Bedding & Curtains Preview' },
    ];
    const fallbackValues = fallbackItemLinks
      .map((fb) => {
        const matchedItem = findItem(fb.itemKeyword);
        if (!matchedItem) return null;
        return {
          serviceId: matchedItem.serviceId,
          serviceItemId: matchedItem.id,
          fabricId: null,
          titleAr: fb.titleAr,
          titleEn: fb.titleEn,
          altAr: fb.titleAr,
          altEn: fb.titleEn,
          sourceType: 'generated_pack',
          storageProvider: 'public_asset',
          publicUrl: fb.publicUrl,
          mimeType: 'image/jpeg',
          isDefault: true,
          isActive: true,
        };
      })
      .filter((v): v is NonNullable<typeof v> => Boolean(v));

    if (fallbackValues.length > 0) {
      await db.insert(catalogMediaAssets).values(fallbackValues);
    }
  }
}

let activeCatalogSeedPromise: Promise<boolean> | null = null;

/**
 * Ensures catalog services/items/fabrics exist when the services table is completely empty
 * (for example, when full_schema.sql ran in Supabase without running seed_catalog.sql).
 * Uses a single-flight lock so concurrent requests never double-seed.
 */
export async function ensureCatalogSeeded(): Promise<boolean> {
  if (activeCatalogSeedPromise) {
    return activeCatalogSeedPromise;
  }

  activeCatalogSeedPromise = (async () => {
    const [{ value: servicesCount }] = await db.select({ value: count() }).from(services);
    if (Number(servicesCount) > 0) {
      return false;
    }
    await seedCatalogAndFinance();
    return true;
  })().finally(() => {
    activeCatalogSeedPromise = null;
  });

  return activeCatalogSeedPromise;
}

export async function runFullSeed() {
  // Seed catalog & finance FIRST so public services & prices are ready immediately (< 1s)
  await seedCatalogAndFinance();
  await seedRolesAndPermissions();
  const complexStats = await seedDarAlSalamComplex();
  return complexStats;
}
