export interface NanoBananaPromptSpec {
  id: string;
  serviceCode:
    | 'WASH_FOLD'
    | 'STEAM_PRESS'
    | 'DRY_CLEAN'
    | 'UNDERWEAR_CARE'
    | 'SHOES_UV_SANITIZE'
    | 'BEDDING_CARE';
  itemMatchKeywordsAr: string[];
  fabricCode: string | null;
  titleAr: string;
  titleEn: string;
  aspectRatio: '4:3' | '1:1' | '3:4';
  recommendedShowcasePath?: string;
  prompt: string;
}

export const NANO_BANANA_MODEL = 'gemini-3.1-flash-lite-image';

export const NANO_BANANA_PROMPT_LIBRARY: NanoBananaPromptSpec[] = [
  {
    id: 'shirt-egyptian-cotton',
    serviceCode: 'WASH_FOLD',
    itemMatchKeywordsAr: ['قميص', 'بلوزة'],
    fabricCode: 'EGYPTIAN_COTTON',
    titleAr: 'قميص قطن مصري فاخر (مكوي ومطوي)',
    titleEn: 'Egyptian Cotton Dress Shirt',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/cotton_shirt_clean.jpg',
    prompt:
      'Editorial commercial photography of a freshly steam-pressed crisp white Egyptian cotton dress shirt neatly folded on an off-white linen surface in a minimalist luxury laundry atelier, soft natural window lighting, sharp cotton weave detail, clean bright composition, no text or watermarks.',
  },
  {
    id: 'shirt-linen',
    serviceCode: 'WASH_FOLD',
    itemMatchKeywordsAr: ['قميص', 'بلوزة'],
    fabricCode: 'LINEN',
    titleAr: 'قميص كتان طبيعي',
    titleEn: 'Natural Linen Shirt',
    aspectRatio: '4:3',
    prompt:
      'Editorial product photograph of a freshly steamed sand-beige natural linen button-down shirt draped neatly on an oak hanger against warm plaster, visible breathable slub linen texture, soft calm daylight studio look, no text or badges.',
  },
  {
    id: 'trousers-denim-wool',
    serviceCode: 'WASH_FOLD',
    itemMatchKeywordsAr: ['بنطال', 'جينز'],
    fabricCode: 'DENIM',
    titleAr: 'بنطال جينز دنيم وبنطال رسمي',
    titleEn: 'Denim & Brushed Wool Trousers',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/denim_trousers_fold.jpg',
    prompt:
      'Editorial commercial photograph of neatly pressed raw indigo denim jeans stacked cleanly beside charcoal brushed wool tailored trousers on a light travertine pedestal in a calm laundry studio, soft directional light highlighting fabric grain, no text.',
  },
  {
    id: 'family-bag-cotton-mix',
    serviceCode: 'WASH_FOLD',
    itemMatchKeywordsAr: ['عائلي', 'كيلو'],
    fabricCode: 'COTTON',
    titleAr: 'غسيل عائلي بالكيلو مطوي',
    titleEn: 'Folded Family Cotton Laundry',
    aspectRatio: '4:3',
    prompt:
      'Minimalist luxury laundry flat-stack of freshly laundered white, sky-blue, and soft heather cotton T-shirts and everyday garments neatly folded inside a breathable linen hamper on pale stone floor, calm studio sunlight, no text.',
  },
  {
    id: 'press-thobe-abaya',
    serviceCode: 'STEAM_PRESS',
    itemMatchKeywordsAr: ['دشداشة', 'عباءة'],
    fabricCode: 'COTTON',
    titleAr: 'دشداشة رجالية وعباءة مكوية بالبخار',
    titleEn: 'Steam-Pressed Thobe & Abaya',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/traditional_thobe_abaya.jpg',
    prompt:
      'Editorial commercial photograph of an impeccably steam-pressed crisp white cotton dishdasha thobe beside a tailored matte black crepe abaya hanging cleanly on wooden pegs against a warm limestone plaster wall, serene daylight atelier mood, no text.',
  },
  {
    id: 'press-shirt-cotton-poly',
    serviceCode: 'STEAM_PRESS',
    itemMatchKeywordsAr: ['كوي قميص', 'بنطال'],
    fabricCode: 'COTTON_POLY',
    titleAr: 'قميص رسمي مكوي بالبخار',
    titleEn: 'Crisp Steam-Pressed Formal Shirt',
    aspectRatio: '4:3',
    prompt:
      'Editorial photograph of three freshly steamed business shirts (white, pale blue, striped poplin) hanging spaced evenly on matte wood hangers in front of soft off-white plaster, gentle steam atmosphere, calm luxury studio aesthetic, no text.',
  },
  {
    id: 'dryclean-suit-wool',
    serviceCode: 'DRY_CLEAN',
    itemMatchKeywordsAr: ['بدلة'],
    fabricCode: 'WOOL_BLEND',
    titleAr: 'بدلة رسمية صوف (تنظيف جاف)',
    titleEn: 'Formal Wool Two-Piece Suit',
    aspectRatio: '4:3',
    prompt:
      'Editorial menswear care photograph of a tailored navy brushed-wool two-piece suit jacket and pleated trousers hanging symmetrically on a contoured walnut hanger over soft limestone wall, visible structured lapel and crisp fabric grain, no text.',
  },
  {
    id: 'dryclean-dress-silk',
    serviceCode: 'DRY_CLEAN',
    itemMatchKeywordsAr: ['فستان', 'حرير'],
    fabricCode: 'SILK',
    titleAr: 'فستان سهرة حرير طبيعي',
    titleEn: 'Natural Silk Evening Dress',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/silk_evening_dress.jpg',
    prompt:
      'Editorial commercial photography of a flowing pearl-emerald pure silk evening dress hanging neatly on a matte beechwood hanger against warm alabaster plaster in a bright garment care studio, delicate silk sheen and fluid drape, no text.',
  },
  {
    id: 'dryclean-coat-cashmere',
    serviceCode: 'DRY_CLEAN',
    itemMatchKeywordsAr: ['معطف'],
    fabricCode: 'CASHMERE',
    titleAr: 'معطف شتوي صوف / كشمير',
    titleEn: 'Winter Cashmere / Wool Coat',
    aspectRatio: '4:3',
    prompt:
      'Editorial studio photograph of a camel-colored cashmere double-breasted winter coat neatly brushed and hung on a wide cedarwood hanger against warm plaster wall, soft daylight emphasizing plush wool nap, clean minimalist frame, no text.',
  },
  {
    id: 'underwear-organic-cotton',
    serviceCode: 'UNDERWEAR_CARE',
    itemMatchKeywordsAr: ['داخلية', 'طقم'],
    fabricCode: 'ORGANIC_COTTON',
    titleAr: 'طقم ملابس داخلية قطن عضوي معقم',
    titleEn: 'Hygienic Organic Cotton Essentials',
    aspectRatio: '4:3',
    prompt:
      'Calm hygienic editorial photograph of folded ivory and soft-grey organic cotton undershirts and lounge essentials arranged neatly inside an open frosted linen storage box on pure white stone, bright clinical daylight aesthetic, no text.',
  },
  {
    id: 'underwear-bamboo',
    serviceCode: 'UNDERWEAR_CARE',
    itemMatchKeywordsAr: ['قطنية', 'حرارية'],
    fabricCode: 'BAMBOO',
    titleAr: 'ملابس داخلية ألياف بامبو / مودال',
    titleEn: 'Bamboo & Modal Thermal Wear',
    aspectRatio: '4:3',
    prompt:
      'Minimalist clean studio shot of rolled soft bamboo-fiber thermal tops and breathable cotton intimates tied with simple white cotton ribbon on alabaster marble, bright hygienic natural light, no text.',
  },
  {
    id: 'shoes-suede-leather',
    serviceCode: 'SHOES_UV_SANITIZE',
    itemMatchKeywordsAr: ['سنيكرز', 'رياضي', 'جلد'],
    fabricCode: 'SUEDE',
    titleAr: 'أحذية شمواه وجلد طبيعي معقمة بالـ UV',
    titleEn: 'Suede Sneakers & Leather Dress Shoes (UV Sanitized)',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/suede_shoe_uv.jpg',
    prompt:
      'Editorial commercial photography of impeccably cleaned sand suede sneakers beside polished cognac leather dress shoes displayed on a clean frosted acrylic plinth in a bright sterile luxury shoe care workshop, crisp studio lighting, no text.',
  },
  {
    id: 'shoes-canvas-mesh',
    serviceCode: 'SHOES_UV_SANITIZE',
    itemMatchKeywordsAr: ['سنيكرز', 'رياضي'],
    fabricCode: 'CANVAS_MESH',
    titleAr: 'حذاء رياضي كانفاس / شبكي',
    titleEn: 'Clean Knit & Canvas Sneakers',
    aspectRatio: '4:3',
    prompt:
      'Crisp bright studio product photograph of spotless white technical mesh running sneakers resting on a smooth light-grey concrete block beside soft cedar shoe trees, spotless rubber midsoles, soft daylight, no text.',
  },
  {
    id: 'bedding-velvet-duvet',
    serviceCode: 'BEDDING_CARE',
    itemMatchKeywordsAr: ['بطانية', 'لحاف', 'ستائر', 'شراشف'],
    fabricCode: 'VELVET',
    titleAr: 'لحاف جاكار وستائر مخمل معقمة',
    titleEn: 'Jacquard Duvet & Velvet Curtains',
    aspectRatio: '4:3',
    recommendedShowcasePath: '/assets/catalog-photos/velvet_curtains_duvet.jpg',
    prompt:
      'Editorial commercial photography of a freshly laundered cream jacquard hotel duvet set folded cleanly beside a softly draped sage velvet blackout curtain panel in a sun-drenched neutral minimalist studio, tactile textile detail, no text.',
  },
  {
    id: 'bedding-sheets-egyptian',
    serviceCode: 'BEDDING_CARE',
    itemMatchKeywordsAr: ['شراشف', 'مخدات'],
    fabricCode: 'EGYPTIAN_COTTON',
    titleAr: 'طقم شراشف قطن مصري',
    titleEn: 'Egyptian Cotton Hotel Bed Linens',
    aspectRatio: '4:3',
    prompt:
      'Serene luxury linen photography of crisp pressed hotel-grade crisp white Egyptian cotton fitted sheets and flanged pillowcases stacked evenly on a light oak bench in sunlit room, refined hemstitch detail, no text.',
  },
];
