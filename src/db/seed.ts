import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  accounts,
  apartments,
  appSettings,
  buildingCategories,
  buildingFloors,
  buildings,
  pricingRules,
  residentialComplexes,
  rolePermissions,
  roles,
  permissions,
  serviceItems,
  services,
  whatsappSettings,
} from './schema.ts';
import {
  DAR_AL_SALAM_BUILDINGS,
  DAR_AL_SALAM_CATEGORIES,
  generateApartmentsForBuilding,
} from '../utils/darAlSalamSpec.ts';
import { DEFAULT_SITE_CONFIG, ROLE_PERMISSION_DEFAULTS, type RoleCode } from '../utils/domainRules.ts';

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

  for (const r of dbRoles) {
    const roleCode = r.code as RoleCode;
    const assigned = ROLE_PERMISSION_DEFAULTS[roleCode] ?? [];
    for (const code of assigned) {
      const permId = permByCode.get(code);
      if (!permId) continue;
      await db
        .insert(rolePermissions)
        .values({ roleId: r.id, permissionId: permId })
        .onConflictDoNothing();
    }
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
      imageUrl: '/src/assets/images/hero_ghayma_atelier_1796617071610.jpg',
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
      imageUrl: '/src/assets/images/service_dry_cleaning_1796617071468.jpg',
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
      imageUrl: '/src/assets/images/service_dry_cleaning_1796617071468.jpg',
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
      imageUrl: '/src/assets/images/hero_ghayma_atelier_1796617071610.jpg',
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
      imageUrl: '/src/assets/images/service_dry_cleaning_1796617071468.jpg',
      pricingMethod: 'per_piece',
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
      imageUrl: '/src/assets/images/service_carpet_care_1796617071935.jpg',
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
        { code: 'WASH_FOLD', nameAr: 'قميص / بلوزة', nameEn: 'Shirt / Blouse', descriptionAr: 'غسيل وكوي بالبخار مع فحص الياقة والأزرار.', descriptionEn: 'Washed, steam-pressed, and checked.', unitLabelAr: 'قطعة', priceIqd: 2500, costIqd: 700, sortOrder: 1 },
        { code: 'WASH_FOLD', nameAr: 'بنطال / جينز', nameEn: 'Trousers / Jeans', descriptionAr: 'غسيل محافظ على اللون مع كوي مرتب.', descriptionEn: 'Color-safe wash and crisp press.', unitLabelAr: 'قطعة', priceIqd: 3000, costIqd: 900, sortOrder: 2 },
        { code: 'WASH_FOLD', nameAr: 'غسيل عائلي بالكيلو', nameEn: 'Family Laundry (kg)', descriptionAr: 'غسيل وكوي/طي للملابس اليومية بالكيلو.', descriptionEn: 'Everyday laundry sorted and weighed per kg.', unitLabelAr: 'كغم', priceIqd: 4000, costIqd: 1200, sortOrder: 3 },
        { code: 'STEAM_PRESS', nameAr: 'كوي قميص / بنطال', nameEn: 'Steam Press Shirt/Trouser', descriptionAr: 'كوي بالبخار فقط دون غسيل لإزالة التجاعيد.', descriptionEn: 'Steam-only crease removal.', unitLabelAr: 'قطعة', priceIqd: 1500, costIqd: 400, sortOrder: 1 },
        { code: 'STEAM_PRESS', nameAr: 'كوي دشداشة / عباءة', nameEn: 'Steam Press Thobe/Abaya', descriptionAr: 'كوي بالبخار الدقيق يحافظ على نعومة النسيج.', descriptionEn: 'Delicate steam finish for thobes & abayas.', unitLabelAr: 'قطعة', priceIqd: 2500, costIqd: 600, sortOrder: 2 },
        { code: 'DRY_CLEAN', nameAr: 'بدلة رجالية كاملة', nameEn: 'Two-Piece Suit', descriptionAr: 'تنظيف جاف يحفظ قوام السترة والبنطال.', descriptionEn: 'Solvent dry cleaning preserving suit structure.', unitLabelAr: 'طقم', priceIqd: 12000, costIqd: 3500, sortOrder: 1 },
        { code: 'DRY_CLEAN', nameAr: 'فستان سهرة / حرير', nameEn: 'Silk / Evening Dress', descriptionAr: 'عناية فائقة بالتطريز والأقمشة الحريرية.', descriptionEn: 'Special delicate solvent care.', unitLabelAr: 'قطعة', priceIqd: 15000, costIqd: 4500, sortOrder: 2 },
        { code: 'DRY_CLEAN', nameAr: 'معطف شتوي', nameEn: 'Winter Coat', descriptionAr: 'تنظيف جاف للصوف والمعاطف الثقيلة.', descriptionEn: 'Dry clean for winter coats and wool.', unitLabelAr: 'قطعة', priceIqd: 10000, costIqd: 3000, sortOrder: 3 },
        { code: 'BEDDING_CARE', nameAr: 'بطانية / لحاف مزدوج', nameEn: 'Double Blanket / Duvet', descriptionAr: 'غسيل عميق وتجفيف محكم وتعطير.', descriptionEn: 'Deep wash and fresh-scent tumble dry.', unitLabelAr: 'قطعة', priceIqd: 9000, costIqd: 2800, sortOrder: 1 },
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
    { code: '1030', nameAr: 'محفظة SuperQi الإلكترونية', accountType: 'electronic_wallet', balanceIqd: 0 },
    { code: '1040', nameAr: 'محفظة ZainCash الإلكترونية', accountType: 'electronic_wallet', balanceIqd: 0 },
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
        techPartner: 'ABRAZ+',
        currency: 'IQD',
        timezone: 'Asia/Baghdad',
        complexName: 'مجمع دار السلام السكني - بغداد',
        supportPhone: '+964 770 000 0000',
        loyaltyIqdPerPoint: 1000,
        loyaltyPointRedeemIqd: 50,
      },
    })
    .onConflictDoNothing({ target: appSettings.key });

  await db
    .insert(appSettings)
    .values({
      key: 'site_config',
      value: DEFAULT_SITE_CONFIG,
    })
    .onConflictDoNothing({ target: appSettings.key });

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
}

export async function runFullSeed() {
  await seedRolesAndPermissions();
  const complexStats = await seedDarAlSalamComplex();
  await seedCatalogAndFinance();
  return complexStats;
}
