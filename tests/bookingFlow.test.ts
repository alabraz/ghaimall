import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBookingCartSummary,
  findCartAvailabilityIssues,
  findDefaultPickupSlot,
  generateBaghdadPickupSchedule,
  getBaghdadWallClock,
  getItemProgressiveFields,
  isPickupSlotAvailable,
  parseSafeBookingDraft,
  removeCartItem,
  serializeSafeBookingDraft,
  setCartItemQuantity,
  type BookingAvailabilityRow,
  type BookingFabricRow,
  type BookingItemFabricLink,
  type BookingServiceItemRow,
  type BookingServiceRow,
} from '../src/utils/bookingFlow.ts';

const MOCK_SERVICES: BookingServiceRow[] = [
  {
    id: 1,
    code: 'WASH_FOLD',
    nameAr: 'الغسل والكوي',
    nameEn: 'Wash & Iron',
    imageUrl: '/assets/images/svc_wash_iron_1796867916410.jpg',
    pricingMethod: 'per_piece',
    basePriceIqd: 2500,
    estimatedHours: 48,
  },
  {
    id: 5,
    code: 'SHOES_UV_SANITIZE',
    nameAr: 'تنظيف وغسل الأحذية والتعقيم بالأشعة',
    nameEn: 'Shoe Care & UV Sanitize',
    imageUrl: '/assets/images/svc_shoes_uv_1796867917059.jpg',
    pricingMethod: 'per_pair',
    basePriceIqd: 6000,
    estimatedHours: 48,
  },
  {
    id: 6,
    code: 'BEDDING_CARE',
    nameAr: 'غسل المفروشات والستائر',
    nameEn: 'Bedding & Curtains',
    imageUrl: '/assets/images/svc_bedding_care_1796867918153.jpg',
    pricingMethod: 'per_piece',
    basePriceIqd: 8000,
    estimatedHours: 48,
  },
];

const MOCK_ITEMS: BookingServiceItemRow[] = [
  {
    id: 101,
    serviceId: 1,
    nameAr: 'قميص رجالي',
    nameEn: 'Men Shirt',
    unitLabelAr: 'قطعة',
    pricingMethod: 'per_piece',
    requiresFabric: true,
    imageUrl: '/img/shirt-default.jpg',
    priceIqd: 2500,
  },
  {
    id: 102,
    serviceId: 6,
    nameAr: 'ستائر / بردات',
    nameEn: 'Curtains',
    unitLabelAr: 'م²',
    pricingMethod: 'per_sqm',
    requiresDimensions: true,
    requiresFabric: false,
    imageUrl: '/img/curtains.jpg',
    priceIqd: 4000,
  },
  {
    id: 103,
    serviceId: 5,
    nameAr: 'حذاء رياضي',
    nameEn: 'Sneakers',
    unitLabelAr: 'زوج',
    pricingMethod: 'per_pair',
    requiresFabric: true,
    imageUrl: '/img/shoes.jpg',
    priceIqd: 6000,
  },
  {
    id: 104,
    serviceId: 6,
    nameAr: 'ستارة فاخرة خاصة',
    nameEn: 'Designer Curtain',
    unitLabelAr: 'قطعة',
    pricingMethod: 'inspection',
    imageUrl: null,
    priceIqd: 0,
  },
];

const MOCK_FABRICS: BookingFabricRow[] = [
  { id: 10, code: 'COTTON', nameAr: 'قطن', nameEn: 'Cotton', category: 'garment' },
  { id: 11, code: 'SILK', nameAr: 'حرير', nameEn: 'Silk', category: 'garment' },
  { id: 12, code: 'SUEDE', nameAr: 'شامواه', nameEn: 'Suede', category: 'shoes' },
];

const MOCK_ITEM_FABRICS: BookingItemFabricLink[] = [
  { serviceItemId: 101, fabricId: 10, isRequired: true, priceDeltaIqd: 0, isActive: true },
  { serviceItemId: 101, fabricId: 11, isRequired: true, priceDeltaIqd: 1000, isActive: true },
  { serviceItemId: 103, fabricId: 12, isRequired: false, priceDeltaIqd: 1500, isActive: true },
];

test('getItemProgressiveFields exposes only relevant controls per item type', () => {
  const shirt = getItemProgressiveFields({
    item: MOCK_ITEMS[0],
    parentService: MOCK_SERVICES[0],
    linkedFabrics: MOCK_ITEM_FABRICS,
  });
  assert.equal(shirt.needsFabric, true);
  assert.equal(shirt.hasRequiredFabric, true);
  assert.equal(shirt.needsDimensions, false);
  assert.equal(shirt.needsWeight, false);
  assert.equal(shirt.categoryHint, 'garment');

  const curtain = getItemProgressiveFields({
    item: MOCK_ITEMS[1],
    parentService: MOCK_SERVICES[2],
    linkedFabrics: MOCK_ITEM_FABRICS,
  });
  assert.equal(curtain.needsDimensions, true);
  assert.equal(curtain.needsWidth, true);
  assert.equal(curtain.needsFabric, false);
  assert.equal(curtain.categoryHint, 'curtains');

  const shoe = getItemProgressiveFields({
    item: MOCK_ITEMS[2],
    parentService: MOCK_SERVICES[1],
    linkedFabrics: MOCK_ITEM_FABRICS,
  });
  assert.equal(shoe.needsFabric, true);
  assert.equal(shoe.categoryHint, 'shoes');

  const inspection = getItemProgressiveFields({
    item: MOCK_ITEMS[3],
    parentService: MOCK_SERVICES[2],
    linkedFabrics: MOCK_ITEM_FABRICS,
  });
  assert.equal(inspection.isInspection, true);
});

test('computeBookingCartSummary calculates prices, fabric swap, dimensions, delivery threshold, and inspection notice', () => {
  const summary = computeBookingCartSummary({
    services: MOCK_SERVICES,
    items: MOCK_ITEMS,
    fabrics: MOCK_FABRICS,
    itemFabrics: MOCK_ITEM_FABRICS,
    mediaAssets: [
      {
        id: 'a1',
        serviceId: 1,
        serviceItemId: 101,
        fabricId: 11,
        publicUrl: '/img/shirt-silk.jpg',
        titleAr: 'قميص حرير',
        titleEn: 'Silk Shirt',
        isDefault: true,
        isActive: true,
      },
    ],
    quantities: { 101: 2, 102: 1 },
    itemConfigs: {
      101: { fabricId: 11 }, // 2500 + 1000 = 3500 × 2 = 7000
      102: { lengthM: 2, widthM: 1.5 }, // 3 sqm × 4000 = 12000
    },
    serviceMode: 'pickup_delivery',
    isUrgent: true,
    locale: 'ar',
  });

  assert.equal(summary.itemCount, 2);
  assert.equal(summary.totalPieces, 3);
  assert.deepEqual(summary.selectedServiceIds, [1, 6]);
  assert.equal(summary.lines[0].visualUrl, '/img/shirt-silk.jpg');
  assert.equal(summary.lines[0].hasDistinctFabricMatch, true);
  assert.equal(summary.subtotalIqd, 19000);
  assert.equal(summary.deliveryFeeIqd, 2000);
  assert.equal(summary.freeDeliveryRemainingIqd, 6000);
  assert.equal(summary.urgencyFeeIqd, 2000);
  assert.equal(summary.totalIqd, 23000);
  assert.equal(summary.isPriceFinal, true);

  // Adding inspection item marks price as non-final
  const withInspection = computeBookingCartSummary({
    services: MOCK_SERVICES,
    items: MOCK_ITEMS,
    fabrics: MOCK_FABRICS,
    itemFabrics: MOCK_ITEM_FABRICS,
    mediaAssets: [],
    quantities: { 104: 1 },
    itemConfigs: {},
    serviceMode: 'pickup_delivery',
    isUrgent: false,
    locale: 'ar',
  });
  assert.equal(withInspection.hasInspectionItems, true);
  assert.equal(withInspection.isPriceFinal, false);
  assert.equal(withInspection.deliveryFeeIqd, 2000);
});

test('setCartItemQuantity and removeCartItem mutate immutably and auto-update totals', () => {
  let qtyMap = setCartItemQuantity({}, 101, 3);
  assert.equal(qtyMap[101], 3);
  qtyMap = removeCartItem(qtyMap, 101);
  assert.equal(qtyMap[101], undefined);
});

test('Asia/Baghdad calendar blocks past pickup slots accurately and leaves tomorrow open', () => {
  // 2026-12-11T10:45:00Z => 13:45 Baghdad time (UTC+3)
  // Morning (09:00-12:00, cutoff 09:30) and Midday (12:00-15:00, cutoff 12:30) are past;
  // Afternoon (15:00-18:00, cutoff 15:30) & Evening (18:00-21:00, cutoff 18:30) remain open.
  const now = new Date('2026-12-11T10:45:00Z');
  const wall = getBaghdadWallClock(now);
  assert.equal(wall.hour, 13);
  assert.equal(wall.minute, 45);
  assert.equal(wall.dateKey, '2026-12-11');

  const schedule = generateBaghdadPickupSchedule(now, 5);
  assert.equal(schedule.length, 5);
  assert.equal(schedule[0].isToday, true);
  assert.equal(schedule[0].slots[0].disabled, true);
  assert.equal(schedule[0].slots[1].disabled, true);
  assert.equal(schedule[0].slots[2].disabled, false);
  assert.equal(schedule[0].slots[3].disabled, false);

  assert.equal(schedule[1].isTomorrow, true);
  assert.equal(schedule[1].slots.every((s) => !s.disabled), true);

  const firstValid = findDefaultPickupSlot(schedule);
  assert.ok(firstValid);
  assert.equal(firstValid.slotIso, schedule[0].slots[2].isoString);
  assert.equal(isPickupSlotAvailable(firstValid.slotIso, schedule), true);
  assert.equal(isPickupSlotAvailable(schedule[0].slots[0].isoString, schedule), false);
});

test('findCartAvailabilityIssues reports paused or restricted items cleanly', () => {
  const summary = computeBookingCartSummary({
    services: MOCK_SERVICES,
    items: MOCK_ITEMS,
    fabrics: MOCK_FABRICS,
    itemFabrics: MOCK_ITEM_FABRICS,
    mediaAssets: [],
    quantities: { 101: 2 },
    itemConfigs: {},
    serviceMode: 'pickup_delivery',
    isUrgent: false,
    locale: 'ar',
  });

  const availability: BookingAvailabilityRow[] = [
    {
      entityType: 'service',
      entityId: 1,
      status: 'paused',
      acceptOrders: false,
      isVisible: true,
      customerMessageAr: 'الخدمة متوقفة مؤقتاً للصيانة',
    },
  ];

  const issues = findCartAvailabilityIssues({
    lines: summary.lines,
    services: MOCK_SERVICES,
    items: MOCK_ITEMS,
    availability,
  });

  assert.equal(issues.length, 1);
  assert.equal(issues[0].reasonAr, 'الخدمة متوقفة مؤقتاً للصيانة');
});

test('Safe booking draft serializer excludes PII and validates numeric fields', () => {
  const raw = serializeSafeBookingDraft({
    quantities: { 101: 2, [-5]: 3, 102: 0 },
    itemConfigs: { 101: { fabricId: 10, notes: 'should not persist pii/notes' } },
    activeServiceId: 1,
    serviceMode: 'pickup_delivery',
    paymentMethod: 'cash_on_delivery',
    isUrgent: true,
    pickupScheduledAt: '2026-12-12T09:30:00+03:00',
  });

  const parsed = parseSafeBookingDraft(raw);
  assert.ok(parsed);
  assert.deepEqual(parsed.quantities, { 101: 2 });
  assert.equal(parsed.itemConfigs[101]?.fabricId, 10);
  assert.equal(parsed.itemConfigs[101]?.notes, undefined);
  assert.equal(parsed.isUrgent, true);
  assert.equal(parseSafeBookingDraft('{bad json'), null);
});
