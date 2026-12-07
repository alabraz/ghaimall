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

  const allPermCodes = new Set<string>();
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
  const initialServices = [
    {
      code: 'WASH_FOLD',
      nameAr: 'الغسيل والعناية اليومية',
      nameEn: 'Wash & Fold Care',
      descriptionAr: 'غسيل مخصص حسب نوع القماش ودرجة اللون بمنظفات لطيفة وتعطير متوازن مع طي احترافي.',
      descriptionEn: 'Fabric-sorted wash using gentle detergents, balanced fragrance, and crisp folding.',
      imageUrl: '/src/assets/images/hero_ghayma_atelier_1796617071610.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 2500,
      estimatedHours: 24,
      termsAr: 'يتم فحص الجيوب والأزرار وتوثيق حالة القطع بالصور قبل البدء.',
      sortOrder: 1,
    },
    {
      code: 'STEAM_PRESS',
      nameAr: 'الكوي بالبخار الاحترافي',
      nameEn: 'Steam Pressing',
      descriptionAr: 'كوي بالبخار الموزون يحافظ على ألياف الملابس الرسمية والقمصان والعباءات دون لمعان.',
      descriptionEn: 'Precision steam finishing tailored for shirts, abayas, and formal wear.',
      imageUrl: '/src/assets/images/service_dry_cleaning_1796617071468.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 1500,
      estimatedHours: 12,
      termsAr: 'تسلم القطع معلقة أو مطوية حسب رغبة العميل.',
      sortOrder: 2,
    },
    {
      code: 'DRY_CLEAN',
      nameAr: 'التنظيف الجاف (Dry Clean)',
      nameEn: 'Luxury Dry Cleaning',
      descriptionAr: 'تنظيف جاف آمن للبدلات الرسمية والفساتين والحرير والصوف مع إزالة البقع المستعصية.',
      descriptionEn: 'Solvent-safe dry cleaning for wool suits, silk dresses, and structured garments.',
      imageUrl: '/src/assets/images/service_dry_cleaning_1796617071468.jpg',
      pricingMethod: 'per_piece',
      basePriceIqd: 8000,
      estimatedHours: 36,
      termsAr: 'تخضع القطع الحساسة لتوثيق فحص الجودة قبل التسليم.',
      sortOrder: 3,
    },
    {
      code: 'CARPET_CARE',
      nameAr: 'تنظيف السجاد والمفروشات',
      nameEn: 'Carpet & Rug Restoration',
      descriptionAr: 'تنظيف عميق وتعقيم للسجاد والبطانيات والستائر مع تجفيف محكم خالٍ من الروائح.',
      descriptionEn: 'Deep extraction wash and sanitization for woven rugs, blankets, and curtains.',
      imageUrl: '/src/assets/images/service_carpet_care_1796617071935.jpg',
      pricingMethod: 'per_sqm',
      basePriceIqd: 4500,
      estimatedHours: 72,
      termsAr: 'التسعير بالمتر المربع للسجاد وبالقطعة للبطانيات واللحف.',
      sortOrder: 4,
    },
    {
      code: 'EXPRESS_PICKUP',
      nameAr: 'الاستلام والتوصيل داخل دار السلام',
      nameEn: 'Complex Doorstep Pickup & Delivery',
      descriptionAr: 'خدمة استلام وتسليم مباشرة من باب شقتك في جميع أبنية مجمع دار السلام الـ36.',
      descriptionEn: 'Door-to-door pickup and delivery across all 36 buildings in Dar Al-Salam Complex.',
      imageUrl: '/src/assets/images/dar_alsalam_complex_1796617072687.jpg',
      pricingMethod: 'flat',
      basePriceIqd: 2000,
      estimatedHours: 24,
      termsAr: 'مجاني للطلبات التي تتجاوز 25,000 د.ع داخل المجمع.',
      sortOrder: 5,
    },
  ];

  for (const svc of initialServices) {
    await db
      .insert(services)
      .values(svc)
      .onConflictDoNothing({ target: services.code });
  }

  const [{ value: itemCount }] = await db.select({ value: count() }).from(serviceItems);
  if (Number(itemCount) === 0) {
    const dbServices = await db.select().from(services);
    const svcIdByCode = new Map(dbServices.map((s) => [s.code, s.id]));

    await db.insert(serviceItems).values([
      { serviceId: svcIdByCode.get('WASH_FOLD')!, nameAr: 'قميص / بلوزة', nameEn: 'Shirt / Blouse', unitLabelAr: 'قطعة', priceIqd: 2500, costIqd: 700 },
      { serviceId: svcIdByCode.get('WASH_FOLD')!, nameAr: 'بنطال / جينز', nameEn: 'Trousers / Jeans', unitLabelAr: 'قطعة', priceIqd: 3000, costIqd: 900 },
      { serviceId: svcIdByCode.get('WASH_FOLD')!, nameAr: 'غسيل عائلي بالكيلو', nameEn: 'Family Laundry (kg)', unitLabelAr: 'كغم', priceIqd: 4000, costIqd: 1200 },
      { serviceId: svcIdByCode.get('STEAM_PRESS')!, nameAr: 'كوي قميص / بنطال', nameEn: 'Steam Press Shirt/Trouser', unitLabelAr: 'قطعة', priceIqd: 1500, costIqd: 400 },
      { serviceId: svcIdByCode.get('STEAM_PRESS')!, nameAr: 'كوي دشداشة / عباءة', nameEn: 'Steam Press Thobe/Abaya', unitLabelAr: 'قطعة', priceIqd: 2500, costIqd: 600 },
      { serviceId: svcIdByCode.get('DRY_CLEAN')!, nameAr: 'بدلة رجالية كاملة', nameEn: 'Two-Piece Suit', unitLabelAr: 'طقم', priceIqd: 12000, costIqd: 3500 },
      { serviceId: svcIdByCode.get('DRY_CLEAN')!, nameAr: 'فستان سهرة / حرير', nameEn: 'Silk / Evening Dress', unitLabelAr: 'قطعة', priceIqd: 15000, costIqd: 4500 },
      { serviceId: svcIdByCode.get('DRY_CLEAN')!, nameAr: 'معطف شتوي', nameEn: 'Winter Coat', unitLabelAr: 'قطعة', priceIqd: 10000, costIqd: 3000 },
      { serviceId: svcIdByCode.get('CARPET_CARE')!, nameAr: 'تنظيف سجاد فاخر (م²)', nameEn: 'Woven Rug (sqm)', unitLabelAr: 'م²', priceIqd: 4500, costIqd: 1500 },
      { serviceId: svcIdByCode.get('CARPET_CARE')!, nameAr: 'بطانية / لحاف مزدوج', nameEn: 'Double Blanket / Duvet', unitLabelAr: 'قطعة', priceIqd: 9000, costIqd: 2800 },
    ]);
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
}

export async function runFullSeed() {
  await seedRolesAndPermissions();
  const complexStats = await seedDarAlSalamComplex();
  await seedCatalogAndFinance();
  return complexStats;
}
