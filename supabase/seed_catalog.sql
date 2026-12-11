-- ============================================================================
-- GHAIMA LAUNDRY — Idempotent Services, Items, Fabrics & Pricing Catalog Seed
-- Safe to run once or repeatedly in Supabase SQL Editor AFTER full_schema.sql
-- ============================================================================

-- 1. Core 6 Services (No Carpet Washing)
INSERT INTO public.services (
  code, name_ar, name_en, description_ar, description_en,
  image_url, pricing_method, base_price_iqd, estimated_hours,
  terms_ar, sort_order, is_active
) VALUES
  (
    'WASH_FOLD',
    'الغسل والكوي',
    'Wash & Iron',
    'غسيل مخصص حسب نوع القماش ودرجة اللون بمنظفات لطيفة مع كوي بالبخار وطي احترافي.',
    'Fabric-sorted wash using gentle detergents, steam ironing, and crisp folding.',
    '/assets/images/svc_wash_iron_1796867916410.jpg',
    'per_piece', 2500, 24,
    'يتم فحص الجيوب والأزرار وتوثيق حالة القطع بالصور قبل البدء.',
    1, TRUE
  ),
  (
    'STEAM_PRESS',
    'الكوي فقط',
    'Ironing Only',
    'كوي بالبخار الموزون يحافظ على ألياف الملابس الرسمية والقمصان والعباءات دون لمعان.',
    'Precision steam ironing tailored for shirts, abayas, and formal wear.',
    '/assets/images/svc_steam_press_1796867916444.jpg',
    'per_piece', 1500, 12,
    'تسلم القطع معلقة أو مطوية حسب رغبة العميل.',
    2, TRUE
  ),
  (
    'DRY_CLEAN',
    'التنظيف الجاف',
    'Dry Cleaning',
    'تنظيف جاف آمن للبدلات الرسمية والفساتين والحرير والصوف مع إزالة البقع المستعصية.',
    'Solvent-safe dry cleaning for wool suits, silk dresses, and structured garments.',
    '/assets/images/svc_dry_clean_1796867916268.jpg',
    'per_piece', 8000, 36,
    'تخضع القطع الحساسة لتوثيق فحص الجودة قبل التسليم.',
    3, TRUE
  ),
  (
    'UNDERWEAR_CARE',
    'غسل الملابس الداخلية',
    'Underwear & Delicates Wash',
    'غسيل منفصل ومعقم للملابس الداخلية والقطع الحساسة بدرجات حرارة مناسبة ومنظفات طبية لطيفة.',
    'Dedicated hygienic separate wash for underwear and delicates with skin-safe detergents.',
    '/assets/images/svc_underwear_care_1796867916582.jpg',
    'per_piece', 2000, 24,
    'تُغسل وتُعقم في دورات مستقلة تماماً لضمان أعلى معايير النظافة والخصوصية.',
    4, TRUE
  ),
  (
    'SHOES_UV_SANITIZE',
    'تنظيف وغسل الأحذية والتعقيم بالأشعة',
    'Shoe Cleaning & UV Sanitization',
    'تنظيف وغسل احترافي للأحذية الرياضية والجلدية والقماشية مع تجفيف متوازن وتعقيم بالأشعة فوق البنفسجية.',
    'Deep cleaning for sneakers, leather, and fabric shoes with balanced drying and UV sanitization.',
    '/assets/images/svc_shoes_uv_1796867917059.jpg',
    'per_pair', 7000, 48,
    'يشمل إزالة الروائح والتعقيم بالأشعة فوق البنفسجية للحفاظ على خامة الحذاء.',
    5, TRUE
  ),
  (
    'BEDDING_CARE',
    'غسل المفروشات',
    'Bedding & Linens Wash',
    'غسيل وتعقيم البطانيات واللحف والشراشف والستائر المنزلية بأحواض مخصصة (لا يوجد غسل للسجاد).',
    'Deep wash and sanitization for blankets, duvets, sheets, and curtains (no carpet washing).',
    '/assets/images/svc_bedding_care_1796867918153.jpg',
    'per_piece', 6000, 48,
    'لا يوجد غسل للسجاد؛ الخدمة مخصصة للمفروشات والبطانيات واللحف والستائر فقط.',
    6, TRUE
  )
ON CONFLICT (code) DO NOTHING;

-- 2. Service Items (15 items across the 6 services, idempotent)
INSERT INTO public.service_items (
  service_id, name_ar, name_en, description_ar, description_en,
  unit_label_ar, image_url, pricing_method, requires_fabric,
  requires_dimensions, requires_weight, price_iqd, cost_iqd, sort_order, is_active
)
SELECT
  s.id, v.name_ar, v.name_en, v.description_ar, v.description_en,
  v.unit_label_ar, v.image_url, v.pricing_method, v.requires_fabric,
  v.requires_dimensions, v.requires_weight, v.price_iqd, v.cost_iqd, v.sort_order, TRUE
FROM (
  VALUES
    ('WASH_FOLD', 'قميص / بلوزة', 'Shirt / Blouse', 'غسيل وكوي بالبخار مع فحص الياقة والأزرار.', 'Washed, steam-pressed, and checked.', 'قطعة', '/assets/catalog/shirt.svg', 'per_piece', TRUE, FALSE, FALSE, 2500, 700, 1),
    ('WASH_FOLD', 'بنطال / جينز', 'Trousers / Jeans', 'غسيل محافظ على اللون مع كوي مرتب.', 'Color-safe wash and crisp press.', 'قطعة', '/assets/catalog/trousers.svg', 'per_piece', TRUE, FALSE, FALSE, 3000, 900, 2),
    ('WASH_FOLD', 'غسيل عائلي بالكيلو', 'Family Laundry (kg)', 'غسيل وكوي/طي للملابس اليومية بالكيلو.', 'Everyday laundry sorted and weighed per kg.', 'كغم', '/assets/catalog/laundry-bag.svg', 'per_kg', FALSE, FALSE, TRUE, 4000, 1200, 3),
    ('STEAM_PRESS', 'كوي قميص / بنطال', 'Steam Press Shirt/Trouser', 'كوي بالبخار فقط دون غسيل لإزالة التجاعيد.', 'Steam-only crease removal.', 'قطعة', '/assets/catalog/press-shirt.svg', 'per_piece', TRUE, FALSE, FALSE, 1500, 400, 1),
    ('STEAM_PRESS', 'كوي دشداشة / عباءة', 'Steam Press Thobe/Abaya', 'كوي بالبخار الدقيق يحافظ على نعومة النسيج.', 'Delicate steam finish for thobes & abayas.', 'قطعة', '/assets/catalog/thobe.svg', 'per_piece', TRUE, FALSE, FALSE, 2500, 600, 2),
    ('DRY_CLEAN', 'بدلة رجالية كاملة', 'Two-Piece Suit', 'تنظيف جاف يحفظ قوام السترة والبنطال.', 'Solvent dry cleaning preserving suit structure.', 'طقم', '/assets/catalog/suit.svg', 'per_piece', TRUE, FALSE, FALSE, 12000, 3500, 1),
    ('DRY_CLEAN', 'فستان سهرة / حرير', 'Silk / Evening Dress', 'عناية فائقة بالتطريز والأقمشة الحريرية.', 'Special delicate solvent care.', 'قطعة', '/assets/catalog/dress.svg', 'per_piece', TRUE, FALSE, FALSE, 15000, 4500, 2),
    ('DRY_CLEAN', 'معطف شتوي', 'Winter Coat', 'تنظيف جاف للصوف والمعاطف الثقيلة.', 'Dry clean for winter coats and wool.', 'قطعة', '/assets/catalog/coat.svg', 'per_piece', TRUE, FALSE, FALSE, 10000, 3000, 3),
    ('UNDERWEAR_CARE', 'طقم ملابس داخلية (3 قطع)', 'Underwear Pack (3 pcs)', 'غسل وتعقيم منفصل بدرجة حرارة آمنة ومنظفات لطيفة للبشرة.', 'Hygienic separate wash with skin-safe gentle detergent.', 'طقم', '/assets/catalog/underwear-pack.svg', 'per_piece', TRUE, FALSE, FALSE, 2500, 700, 1),
    ('UNDERWEAR_CARE', 'ملابس داخلية قطنية / حرارية', 'Cotton / Thermal Underwear', 'تنظيف لطيف مع تجفيف صحي يحافظ على نعومة القطن.', 'Gentle wash and hygienic drying to preserve cotton softness.', 'قطعة', '/assets/catalog/cotton-underwear.svg', 'per_piece', TRUE, FALSE, FALSE, 1500, 450, 2),
    ('SHOES_UV_SANITIZE', 'حذاء رياضي (سنيكرز) + تعقيم UV', 'Sneakers Wash & UV Sanitization', 'تنظيف النعل والجزء العلوي بالفرشاة الناعمة مع تجفيف وتعقيم بالأشعة فوق البنفسجية.', 'Deep upper & sole cleaning plus UV-C odor & bacteria sanitization.', 'زوج', '/assets/catalog/sneakers-uv.svg', 'per_pair', TRUE, FALSE, FALSE, 7000, 2000, 1),
    ('SHOES_UV_SANITIZE', 'حذاء جلد رسمي / كاجوال + تعقيم UV', 'Leather / Dress Shoes & UV Sanitization', 'تنظيف مخصص للجلد وترطيب خارجي مع تعقيم داخلي بالأشعة فوق البنفسجية.', 'Leather conditioning clean with interior UV sanitization.', 'زوج', '/assets/catalog/leather-shoes-uv.svg', 'per_pair', TRUE, FALSE, FALSE, 9000, 2600, 2),
    ('BEDDING_CARE', 'بطانية / لحاف مزدوج', 'Double Blanket / Duvet', 'غسيل عميق وتجفيف محكم وتعطير.', 'Deep wash and fresh-scent tumble dry.', 'قطعة', '/assets/catalog/blanket.svg', 'per_piece', TRUE, FALSE, FALSE, 9000, 2800, 1),
    ('BEDDING_CARE', 'طقم شراشف ووجوه مخدات', 'Bed Sheets & Pillowcases Set', 'غسيل وتعقيم وكوي بالبخار للشراشف ووجوه المخدات (لا يشمل السجاد).', 'Wash, sanitize, and steam finish for bed linens (no carpets).', 'طقم', '/assets/catalog/sheets.svg', 'per_piece', TRUE, FALSE, FALSE, 6000, 1800, 2),
    ('BEDDING_CARE', 'ستائر منزلية (بالقطعة)', 'Home Curtains (per panel)', 'تنظيف لطيف يحافظ على انسيابية القماش ولون الستائر.', 'Gentle extraction cleaning preserving curtain fabric drape and color.', 'قطعة', '/assets/catalog/curtains.svg', 'per_piece', TRUE, TRUE, FALSE, 7500, 2200, 3)
) AS v(
  service_code, name_ar, name_en, description_ar, description_en,
  unit_label_ar, image_url, pricing_method, requires_fabric,
  requires_dimensions, requires_weight, price_iqd, cost_iqd, sort_order
)
JOIN public.services s ON s.code = v.service_code
WHERE NOT EXISTS (
  SELECT 1 FROM public.service_items si
  WHERE si.service_id = s.id AND si.name_ar = v.name_ar
);

-- 3. Central Fabrics (30 fabric types)
INSERT INTO public.fabrics (code, name_ar, name_en, category, care_notes_ar, care_notes_en, is_active, sort_order) VALUES
  ('COTTON', 'قطن طبيعي', 'Natural Cotton', 'natural', 'غسيل متوازن وحرارة كوي متوسطة', 'Balanced wash & medium steam', TRUE, 1),
  ('EGYPTIAN_COTTON', 'قطن مصري فاخر', 'Egyptian Cotton', 'natural', 'منظف لطيف وتجفيف منخفض الحرارة', 'Gentle detergent & low heat', TRUE, 2),
  ('ORGANIC_COTTON', 'قطن عضوي', 'Organic Cotton', 'natural', 'مناسب للملابس الحساسة والأطفال', 'Skin-safe hypoallergenic cycle', TRUE, 3),
  ('LINEN', 'كتان', 'Linen', 'natural', 'كوي بالبخار الرطب لمنع التجاعيد', 'Damp steam finish', TRUE, 4),
  ('WOOL', 'صوف', 'Wool', 'natural', 'تنظيف جاف أو برنامج صوف بارد', 'Dry clean or cold wool care', TRUE, 5),
  ('CASHMERE', 'كشمير', 'Cashmere', 'natural', 'عناية خاصة باردة ومسطحة بدون عصر', 'Delicate cold flat-dry treatment', TRUE, 6),
  ('SILK', 'حرير طبيعي', 'Natural Silk', 'natural', 'تنظيف جاف حساس وكي خفيف غير مباشر', 'Delicate solvent & low indirect steam', TRUE, 7),
  ('DENIM', 'دنيم / جينز', 'Denim', 'natural', 'غسيل مقلوب لحفظ ثبات اللون', 'Inside-out color-lock wash', TRUE, 8),
  ('FLANNEL', 'فلانيل', 'Flannel', 'natural', 'غسيل لطيف يمنع التوبر', 'Low-agitation anti-pilling wash', TRUE, 9),
  ('CORDUROY', 'كوردروي (مضلع)', 'Corduroy', 'natural', 'كي بالبخار دون ضغط على التضليع', 'Steam without flattening ribs', TRUE, 10),
  ('BAMBOO', 'ألياف الخيزران (بامبو)', 'Bamboo Fiber', 'natural', 'مناسب للملابس الداخلية والشراشف الحساسة', 'Soft breathable delicate care', TRUE, 11),
  ('MODAL', 'مودال طبيعي', 'Modal', 'natural', 'ماء بارد وتجفيف لطيف', 'Cool wash & gentle dry', TRUE, 12),
  ('POLYESTER', 'بوليستر', 'Polyester', 'synthetic', 'حرارة متوسطة وتجفيف سريع', 'Warm wash & quick tumble dry', TRUE, 13),
  ('NYLON', 'نايلون', 'Nylon', 'synthetic', 'غسيل بارد بدون مبيضات', 'Cold wash, bleach-free', TRUE, 14),
  ('ACRYLIC', 'أكريليك', 'Acrylic', 'synthetic', 'برنامج لطيف لحفظ نعومة النسيج', 'Delicate cycle to avoid stretching', TRUE, 15),
  ('SPANDEX', 'ليكرا / سبانديكس', 'Lycra / Spandex', 'synthetic', 'بدون حرارة عالية للحفاظ على المرونة', 'No high heat to keep elasticity', TRUE, 16),
  ('MICROFIBER', 'مايكروفايبر', 'Microfiber', 'synthetic', 'بدون منعم أقمشة ثقيل للحفاظ على الامتصاص', 'Gentle clean without heavy softeners', TRUE, 17),
  ('VISCOSE', 'فسكوز / رايون', 'Viscose / Rayon', 'synthetic', 'تنظيف جاف أو غسيل بارد لتجنب الانكماش', 'Dry clean recommended to prevent shrink', TRUE, 18),
  ('SATIN', 'ساتان', 'Satin', 'blended_special', 'حماية اللمعة والبخار الخفيف', 'Low-heat steam sheen protection', TRUE, 19),
  ('CHIFFON', 'شيفون', 'Chiffon', 'blended_special', 'كيس حماية وتنظيف جاف للفساتين', 'Delicate mesh & solvent finish', TRUE, 20),
  ('VELVET', 'مخمل (قطيفة)', 'Velvet', 'blended_special', 'تبخير عمودي فقط دون ضغط المكواة', 'Vertical steam only, no press marks', TRUE, 21),
  ('LACE', 'دانتيل وتطريز', 'Lace & Embroidery', 'blended_special', 'تنظيف يدوي/جاف مع حماية الخيوط', 'Protective fine embroidery cleaning', TRUE, 22),
  ('COTTON_POLY', 'مزيج قطن + بوليستر', 'Cotton-Poly Blend', 'blended_special', 'ثبات عالي وألوان متوازنة', 'Balanced wash & crisp press', TRUE, 23),
  ('WOOL_BLEND', 'مزيج صوف رسمي', 'Formal Wool Blend', 'blended_special', 'مخصص للبدلات والمعاطف', 'Suits & structured coats solvent care', TRUE, 24),
  ('QUILTED_POLY', 'مفروشات قطنية مبطنة', 'Quilted Bedding Fill', 'blended_special', 'غسيل بأحواض كبيرة وتجفيف متوازن', 'High-capacity drum & balanced dry', TRUE, 25),
  ('GENUINE_LEATHER', 'جلد طبيعي / أحذية جلدية', 'Genuine Leather', 'blended_special', 'تنظيف وترطيب الجلد بدون غمر مائي', 'Conditioning clean + UV sanitize', TRUE, 26),
  ('SUEDE', 'جلد مقلوب (شمواه)', 'Suede / Nubuck', 'blended_special', 'تنظيف جاف بفرشاة الشمواه + تعقيم UV', 'Dry suede brush clean + UV sanitize', TRUE, 27),
  ('CANVAS_MESH', 'قماش كانفاس / شبكي للأحذية', 'Canvas / Knit Mesh', 'blended_special', 'تنظيف رغوي عميق للنعل والقماش + UV', 'Deep foam clean + UV sanitization', TRUE, 28),
  ('PATENT_LEATHER', 'جلد لامع', 'Patent Leather', 'blended_special', 'تلميع لطيف وحماية من الخدوش + UV', 'Scratch-safe polish + UV sanitize', TRUE, 29),
  ('SYNTHETIC_BLEND', 'ألياف مختلطة عامة', 'General Mixed Fabric', 'blended_special', 'فحص ملصق العناية عند الاستلام', 'Care-label checked upon intake', TRUE, 30)
ON CONFLICT (code) DO NOTHING;

-- 4. Service & Item Availability Defaults
INSERT INTO public.service_availability (entity_type, entity_id, status, accept_orders, is_visible)
SELECT 'service', s.id, CASE WHEN s.is_active THEN 'available' ELSE 'unavailable' END, s.is_active, s.is_active
FROM public.services s
ON CONFLICT (entity_type, entity_id) DO NOTHING;

INSERT INTO public.service_availability (entity_type, entity_id, status, accept_orders, is_visible)
SELECT 'item', i.id, CASE WHEN i.is_active THEN 'available' ELSE 'unavailable' END, i.is_active, i.is_active
FROM public.service_items i
ON CONFLICT (entity_type, entity_id) DO NOTHING;

-- 5. Item-Fabric Links
INSERT INTO public.item_fabrics (service_item_id, fabric_id, is_required, price_delta_iqd, is_active)
SELECT
  i.id,
  f.id,
  (s.code IN ('SHOES_UV_SANITIZE', 'DRY_CLEAN')),
  CASE f.code
    WHEN 'SILK' THEN 2000
    WHEN 'CASHMERE' THEN 2500
    WHEN 'WOOL' THEN 1000
    WHEN 'VELVET' THEN 1500
    WHEN 'SUEDE' THEN 1500
    WHEN 'GENUINE_LEATHER' THEN 1500
    ELSE 0
  END,
  TRUE
FROM public.service_items i
JOIN public.services s ON s.id = i.service_id
JOIN public.fabrics f ON (
  (s.code = 'SHOES_UV_SANITIZE' AND f.code IN ('CANVAS_MESH', 'GENUINE_LEATHER', 'SUEDE', 'PATENT_LEATHER', 'NYLON'))
  OR (s.code = 'DRY_CLEAN' AND f.code IN ('WOOL', 'WOOL_BLEND', 'SILK', 'CASHMERE', 'SATIN', 'CHIFFON', 'VELVET', 'LACE', 'LINEN', 'POLYESTER'))
  OR (s.code = 'UNDERWEAR_CARE' AND f.code IN ('COTTON', 'ORGANIC_COTTON', 'BAMBOO', 'MODAL', 'SPANDEX', 'SYNTHETIC_BLEND'))
  OR (s.code = 'BEDDING_CARE' AND f.code IN ('COTTON', 'EGYPTIAN_COTTON', 'MICROFIBER', 'QUILTED_POLY', 'VELVET', 'LINEN', 'POLYESTER'))
  OR (s.code IN ('WASH_FOLD', 'STEAM_PRESS') AND f.code IN ('COTTON', 'EGYPTIAN_COTTON', 'LINEN', 'DENIM', 'POLYESTER', 'COTTON_POLY', 'VISCOSE', 'SYNTHETIC_BLEND'))
)
ON CONFLICT (service_item_id, fabric_id) DO NOTHING;

-- 6. Pricing Rules (Delivery Fee & Free Threshold)
INSERT INTO public.pricing_rules (title_ar, rule_type, value, min_order_iqd, is_active)
SELECT v.title_ar, v.rule_type, v.value, v.min_order_iqd, TRUE
FROM (
  VALUES
    ('أجور التوصيل القياسية داخل مجمع دار السلام', 'delivery_fee', 2000, 0),
    ('توصيل مجاني للطلبات فوق 25,000 د.ع', 'discount_fixed', 2000, 25000)
) AS v(title_ar, rule_type, value, min_order_iqd)
WHERE NOT EXISTS (SELECT 1 FROM public.pricing_rules pr WHERE pr.title_ar = v.title_ar);

-- 7. Catalog Studio Showcase Media Assets
INSERT INTO public.catalog_media_assets (
  service_id, service_item_id, fabric_id, title_ar, title_en, alt_ar, alt_en,
  source_type, storage_provider, public_url, mime_type, is_default, is_active
)
SELECT
  i.service_id,
  i.id,
  NULL,
  m.title_ar,
  m.title_en,
  m.title_ar,
  m.title_en,
  'generated_pack',
  'public_asset',
  m.public_url,
  'image/jpeg',
  TRUE,
  TRUE
FROM (
  VALUES
    ('قميص / بلوزة', 'صورة قياسية — قميص / بلوزة', 'Default Shirt Preview', '/assets/catalog-photos/cotton_shirt_clean.jpg'),
    ('بنطال / جينز', 'صورة قياسية — بنطال / جينز', 'Default Trousers Preview', '/assets/catalog-photos/denim_trousers_fold.jpg'),
    ('كوي دشداشة / عباءة', 'صورة قياسية — دشداشة / عباءة', 'Default Thobe/Abaya Preview', '/assets/catalog-photos/traditional_thobe_abaya.jpg'),
    ('فستان سهرة / حرير', 'صورة قياسية — فستان سهرة', 'Default Dress Preview', '/assets/catalog-photos/silk_evening_dress.jpg'),
    ('حذاء رياضي (سنيكرز) + تعقيم UV', 'صورة قياسية — أحذية UV', 'Default Shoes UV Preview', '/assets/catalog-photos/suede_shoe_uv.jpg'),
    ('ستائر منزلية (بالقطعة)', 'صورة قياسية — مفروشات وستائر', 'Default Bedding & Curtains Preview', '/assets/catalog-photos/velvet_curtains_duvet.jpg')
) AS m(item_name_ar, title_ar, title_en, public_url)
JOIN public.service_items i ON i.name_ar = m.item_name_ar
WHERE NOT EXISTS (
  SELECT 1 FROM public.catalog_media_assets cma
  WHERE cma.service_item_id = i.id AND cma.public_url = m.public_url
);

-- 8. Core Accounting & Site Settings Defaults
INSERT INTO public.accounts (code, name_ar, account_type, balance_iqd) VALUES
  ('1010', 'الصندوق النقدي الرئيسي', 'cash_register', 0),
  ('1020', 'الحساب البنكي للمغسلة', 'bank', 0),
  ('1100', 'الذمم المدينة (مستحقات العملاء)', 'receivable', 0),
  ('1300', 'مخزون المنظفات ومواد التشغيل', 'asset', 0),
  ('2100', 'الذمم الدائنة (الموردون)', 'payable', 0),
  ('4000', 'إيرادات خدمات الغسيل', 'revenue', 0),
  ('5000', 'المصروفات التشغيلية', 'expense', 0),
  ('3200', 'المسحوبات الشخصية (لا تُحسب كمصروف)', 'equity_withdrawal', 0),
  ('1500', 'الأصول والمعدات', 'asset', 0)
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.app_settings (key, value) VALUES
  ('catalog_v2_no_carpets_migrated', jsonb_build_object('migratedAt', NOW()::text, 'servicesCount', 6))
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.whatsapp_connections (
  connection_key, status, business_phone_local, business_phone_intl,
  business_account_name, coexistence_eligible, coexistence_mode, token_status
) VALUES (
  'default', 'disconnected', '07887771110', '9647887771110',
  'غيمة لوندري — Ghayma Laundry', FALSE, 'not_checked', 'missing'
)
ON CONFLICT (connection_key) DO NOTHING;
