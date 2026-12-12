import {
  calculateLoyaltyPointsEarned,
  evaluateBookability,
  EXPRESS_24H_SURCHARGE_IQD,
  resolveCatalogItemVisual,
  type AvailabilitySnapshot,
  type CatalogMediaAssetLite,
} from './domainRules.ts';

export type BookingStepNumber = 1 | 2 | 3 | 4;

export interface BookingServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string;
  descriptionEn?: string;
  imageUrl: string | null;
  pricingMethod: string;
  basePriceIqd: number;
  estimatedHours: number;
  termsAr?: string | null;
}

export interface BookingServiceItemRow {
  id: number;
  serviceId: number;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  unitLabelAr: string;
  pricingMethod?: string | null;
  requiresFabric?: boolean;
  requiresDimensions?: boolean;
  requiresWeight?: boolean;
  imageUrl: string | null;
  priceIqd: number;
}

export interface BookingFabricRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  category: string;
  careNotesAr?: string | null;
}

export interface BookingItemFabricLink {
  serviceItemId: number;
  fabricId: number;
  isRequired: boolean;
  priceDeltaIqd: number;
  isActive?: boolean;
}

export interface BookingAvailabilityRow extends AvailabilitySnapshot {
  entityType: 'service' | 'item';
  entityId: number;
}

export interface ItemSelectionConfig {
  fabricId?: number;
  weightKg?: number;
  lengthM?: number;
  widthM?: number;
  areaSqm?: number;
  notes?: string;
}

export interface ItemProgressiveFieldSpec {
  pricingMethod: string;
  isInspection: boolean;
  needsFabric: boolean;
  hasRequiredFabric: boolean;
  needsWeight: boolean;
  needsDimensions: boolean;
  needsWidth: boolean;
  categoryHint: 'curtains' | 'bedding' | 'shoes' | 'garment';
}

export function getItemProgressiveFields(params: {
  item: BookingServiceItemRow;
  parentService?: BookingServiceRow | null;
  linkedFabrics?: BookingItemFabricLink[];
}): ItemProgressiveFieldSpec {
  const { item, parentService, linkedFabrics = [] } = params;
  const activeLinks = linkedFabrics.filter((l) => l.serviceItemId === item.id && l.isActive !== false);
  const pricingMethod = item.pricingMethod || parentService?.pricingMethod || 'per_piece';
  const isInspection = pricingMethod === 'inspection';
  const hasRequiredFabric = Boolean(item.requiresFabric) && activeLinks.some((l) => l.isRequired);
  const needsFabric = Boolean(item.requiresFabric || activeLinks.length > 0);
  const needsWeight = pricingMethod === 'per_kg' || Boolean(item.requiresWeight);
  const needsDimensions =
    pricingMethod === 'per_sqm' ||
    pricingMethod === 'per_linear_m' ||
    Boolean(item.requiresDimensions);
  const needsWidth = needsDimensions && pricingMethod !== 'per_linear_m';

  const text = `${item.nameAr} ${item.nameEn} ${parentService?.code ?? ''}`.toLowerCase();
  let categoryHint: ItemProgressiveFieldSpec['categoryHint'] = 'garment';
  if (text.includes('ستار') || text.includes('برد') || text.includes('curtain')) {
    categoryHint = 'curtains';
  } else if (
    parentService?.code === 'SHOES_UV_SANITIZE' ||
    text.includes('حذاء') ||
    text.includes('أحذي') ||
    text.includes('shoe')
  ) {
    categoryHint = 'shoes';
  } else if (
    parentService?.code === 'BEDDING_CARE' ||
    text.includes('لحاف') ||
    text.includes('بطاني') ||
    text.includes('شرشف') ||
    text.includes('مفروش') ||
    text.includes('duvet')
  ) {
    categoryHint = 'bedding';
  }

  return {
    pricingMethod,
    isInspection,
    needsFabric,
    hasRequiredFabric,
    needsWeight,
    needsDimensions,
    needsWidth,
    categoryHint,
  };
}

export interface ComputedCartLine {
  serviceId: number;
  serviceNameAr: string;
  serviceNameEn: string;
  serviceItemId: number;
  name: string;
  nameAr: string;
  nameEn: string;
  unitLabelAr: string;
  quantity: number;
  pricingMethod: string;
  isInspection: boolean;
  fabricId?: number;
  fabricName: string | null;
  fabricNameAr: string | null;
  fabricNameEn: string | null;
  hasRequiredFabric: boolean;
  visualUrl: string | null;
  hasDistinctFabricMatch: boolean;
  dimensions?: {
    weightKg?: number;
    lengthM?: number;
    widthM?: number;
    areaSqm?: number;
  };
  notes?: string;
  unitPriceIqd: number;
  lineTotalIqd: number;
}

export interface ComputedBookingSummary {
  lines: ComputedCartLine[];
  itemCount: number;
  totalPieces: number;
  selectedServiceIds: number[];
  selectedServiceNamesAr: string[];
  selectedServiceNamesEn: string[];
  hasInspectionItems: boolean;
  isPriceFinal: boolean;
  subtotalIqd: number;
  deliveryFeeIqd: number;
  urgencyFeeIqd: number;
  discountIqd: number;
  totalIqd: number;
  freeDeliveryThresholdIqd: number;
  freeDeliveryRemainingIqd: number;
  estimatedLoyaltyPoints: number;
}

export const FREE_DELIVERY_THRESHOLD_IQD = 25000;
export const STANDARD_DELIVERY_FEE_IQD = 2000;

export function computeBookingCartSummary(params: {
  services: BookingServiceRow[];
  items: BookingServiceItemRow[];
  fabrics: BookingFabricRow[];
  itemFabrics: BookingItemFabricLink[];
  mediaAssets: CatalogMediaAssetLite[];
  quantities: Record<number, number>;
  itemConfigs: Record<number, ItemSelectionConfig>;
  serviceMode: 'pickup_delivery' | 'direct_dropoff';
  isUrgent: boolean;
  locale: 'ar' | 'en';
}): ComputedBookingSummary {
  const serviceById = new Map(params.services.map((s) => [s.id, s]));
  const fabricById = new Map(params.fabrics.map((f) => [f.id, f]));

  const lines: ComputedCartLine[] = [];

  for (const item of params.items) {
    const qty = params.quantities[item.id] ?? 0;
    if (qty <= 0) continue;

    const parentSvc = serviceById.get(item.serviceId);
    const cfg = params.itemConfigs[item.id] ?? {};
    const linked = params.itemFabrics.filter(
      (l) => l.serviceItemId === item.id && l.isActive !== false,
    );
    const specs = getItemProgressiveFields({
      item,
      parentService: parentSvc,
      linkedFabrics: linked,
    });

    const fabricLink = cfg.fabricId ? linked.find((l) => l.fabricId === cfg.fabricId) : undefined;
    const fabricDelta = fabricLink?.priceDeltaIqd ?? 0;
    const chosenFabric = cfg.fabricId ? fabricById.get(cfg.fabricId) : undefined;

    const visual = resolveCatalogItemVisual({
      serviceId: item.serviceId,
      serviceItemId: item.id,
      fabricId: cfg.fabricId ?? null,
      assets: params.mediaAssets,
      itemImageUrl: item.imageUrl,
      serviceImageUrl: parentSvc?.imageUrl,
    });

    let measureMultiplier = 1;
    if (specs.pricingMethod === 'per_kg' && cfg.weightKg) {
      measureMultiplier = cfg.weightKg;
    } else if (specs.pricingMethod === 'per_sqm' && cfg.areaSqm) {
      measureMultiplier = cfg.areaSqm;
    } else if (specs.pricingMethod === 'per_sqm' && cfg.lengthM && cfg.widthM) {
      measureMultiplier = cfg.lengthM * cfg.widthM;
    } else if (specs.pricingMethod === 'per_linear_m' && cfg.lengthM) {
      measureMultiplier = cfg.lengthM;
    }

    const rawUnit = specs.isInspection ? 0 : Math.max(0, item.priceIqd + fabricDelta);
    const effectiveUnit = specs.isInspection ? 0 : Math.round(rawUnit * measureMultiplier);
    const lineTotalIqd = specs.isInspection
      ? 0
      : Math.round(qty * measureMultiplier * rawUnit);

    const dimensions =
      cfg.weightKg || cfg.lengthM || cfg.widthM || cfg.areaSqm
        ? {
            weightKg: cfg.weightKg,
            lengthM: cfg.lengthM,
            widthM: cfg.widthM,
            areaSqm: cfg.areaSqm,
          }
        : undefined;

    lines.push({
      serviceId: item.serviceId,
      serviceNameAr: parentSvc?.nameAr ?? '',
      serviceNameEn: parentSvc?.nameEn ?? '',
      serviceItemId: item.id,
      name: params.locale === 'ar' ? item.nameAr : item.nameEn,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      unitLabelAr: item.unitLabelAr,
      quantity: qty,
      pricingMethod: specs.pricingMethod,
      isInspection: specs.isInspection,
      fabricId: cfg.fabricId,
      fabricName: chosenFabric
        ? params.locale === 'ar'
          ? chosenFabric.nameAr
          : chosenFabric.nameEn
        : null,
      fabricNameAr: chosenFabric?.nameAr ?? null,
      fabricNameEn: chosenFabric?.nameEn ?? null,
      hasRequiredFabric: specs.hasRequiredFabric,
      visualUrl: visual.imageUrl,
      hasDistinctFabricMatch: visual.hasDistinctFabricMatch,
      dimensions,
      notes: cfg.notes,
      unitPriceIqd: effectiveUnit,
      lineTotalIqd,
    });
  }

  const subtotalIqd = lines.reduce((sum, l) => sum + l.lineTotalIqd, 0);
  const totalPieces = lines.reduce((sum, l) => sum + l.quantity, 0);
  const selectedServiceIds = Array.from(new Set(lines.map((l) => l.serviceId)));
  const selectedServiceNamesAr = Array.from(
    new Set(lines.map((l) => l.serviceNameAr).filter(Boolean)),
  );
  const selectedServiceNamesEn = Array.from(
    new Set(lines.map((l) => l.serviceNameEn).filter(Boolean)),
  );
  const hasInspectionItems = lines.some((l) => l.isInspection);
  const isPriceFinal = !hasInspectionItems;

  // Must match server/modules/public/public.routes.ts exact delivery threshold rule
  const deliveryFeeIqd =
    lines.length > 0 &&
    params.serviceMode === 'pickup_delivery' &&
    subtotalIqd < FREE_DELIVERY_THRESHOLD_IQD
      ? STANDARD_DELIVERY_FEE_IQD
      : 0;

  const urgencyFeeIqd =
    lines.length > 0 && params.isUrgent ? EXPRESS_24H_SURCHARGE_IQD : 0;

  const totalIqd = subtotalIqd + deliveryFeeIqd + urgencyFeeIqd;
  const freeDeliveryRemainingIqd =
    params.serviceMode === 'pickup_delivery' && subtotalIqd < FREE_DELIVERY_THRESHOLD_IQD
      ? Math.max(0, FREE_DELIVERY_THRESHOLD_IQD - subtotalIqd)
      : 0;

  return {
    lines,
    itemCount: lines.length,
    totalPieces,
    selectedServiceIds,
    selectedServiceNamesAr,
    selectedServiceNamesEn,
    hasInspectionItems,
    isPriceFinal,
    subtotalIqd,
    deliveryFeeIqd,
    urgencyFeeIqd,
    discountIqd: 0,
    totalIqd,
    freeDeliveryThresholdIqd: FREE_DELIVERY_THRESHOLD_IQD,
    freeDeliveryRemainingIqd,
    estimatedLoyaltyPoints: calculateLoyaltyPointsEarned(totalIqd),
  };
}

export function setCartItemQuantity(
  currentQuantities: Record<number, number>,
  itemId: number,
  nextQuantity: number,
): Record<number, number> {
  const safeQty = Math.max(0, Math.min(200, Math.floor(nextQuantity)));
  if (safeQty === 0) {
    const next = { ...currentQuantities };
    delete next[itemId];
    return next;
  }
  return { ...currentQuantities, [itemId]: safeQty };
}

export function removeCartItem(
  currentQuantities: Record<number, number>,
  itemId: number,
): Record<number, number> {
  return setCartItemQuantity(currentQuantities, itemId, 0);
}

// ============================================================================
// ASIA/BAGHDAD (UTC+3) PICKUP CALENDAR & TIME SLOT PICKER
// ============================================================================

export interface PickupTimeWindow {
  id: string;
  startHour: number;
  endHour: number;
  labelAr: string;
  labelEn: string;
  periodAr: string;
  periodEn: string;
  isoString: string;
  disabled: boolean;
  disabledReasonAr?: string;
  disabledReasonEn?: string;
}

export interface PickupDayOption {
  dateKey: string;
  titleAr: string;
  titleEn: string;
  subLabelAr: string;
  subLabelEn: string;
  isToday: boolean;
  isTomorrow: boolean;
  hasAvailableSlots: boolean;
  slots: PickupTimeWindow[];
}

const BAGHDAD_OFFSET_MS = 3 * 3600 * 1000;

const DAILY_PICKUP_WINDOWS = [
  {
    code: 'morning',
    startHour: 9,
    endHour: 12,
    scheduleHour: 9,
    scheduleMinute: 30,
    labelAr: '09:00 – 12:00',
    labelEn: '09:00 AM – 12:00 PM',
    periodAr: 'الفترة الصباحية',
    periodEn: 'Morning',
  },
  {
    code: 'midday',
    startHour: 12,
    endHour: 15,
    scheduleHour: 12,
    scheduleMinute: 30,
    labelAr: '12:00 – 15:00',
    labelEn: '12:00 PM – 03:00 PM',
    periodAr: 'فترة الظهر',
    periodEn: 'Midday',
  },
  {
    code: 'afternoon',
    startHour: 15,
    endHour: 18,
    scheduleHour: 15,
    scheduleMinute: 30,
    labelAr: '15:00 – 18:00',
    labelEn: '03:00 PM – 06:00 PM',
    periodAr: 'فترة العصر',
    periodEn: 'Afternoon',
  },
  {
    code: 'evening',
    startHour: 18,
    endHour: 21,
    scheduleHour: 18,
    scheduleMinute: 30,
    labelAr: '18:00 – 21:00',
    labelEn: '06:00 PM – 09:00 PM',
    periodAr: 'الفترة المسائية',
    periodEn: 'Evening',
  },
] as const;

export function getBaghdadWallClock(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  dateKey: string;
} {
  const shifted = new Date(date.getTime() + BAGHDAD_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  const hour = shifted.getUTCHours();
  const minute = shifted.getUTCMinutes();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return { year, month, day, hour, minute, dateKey };
}

export function buildBaghdadSlotIso(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): string {
  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const hh = String(hour).padStart(2, '0');
  const min = String(minute).padStart(2, '0');
  return `${year}-${mm}-${dd}T${hh}:${min}:00+03:00`;
}

export function generateBaghdadPickupSchedule(
  nowInput: Date = new Date(),
  daysCount = 6,
): PickupDayOption[] {
  const nowClock = getBaghdadWallClock(nowInput);
  const nowBaghdadMinutes = nowClock.hour * 60 + nowClock.minute;
  const baseMidnightUtcMs = Date.UTC(nowClock.year, nowClock.month - 1, nowClock.day, 0, 0, 0);

  const days: PickupDayOption[] = [];

  for (let offset = 0; offset < daysCount; offset += 1) {
    const dayDate = new Date(baseMidnightUtcMs + offset * 86_400_000);
    const year = dayDate.getUTCFullYear();
    const month = dayDate.getUTCMonth() + 1;
    const day = dayDate.getUTCDate();
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    const isToday = offset === 0;
    const isTomorrow = offset === 1;

    // Represent noon Baghdad (09:00 UTC) for clean localized weekday & month formatting
    const formatAnchor = new Date(Date.UTC(year, month - 1, day, 9, 0, 0));
    const arWeekday = new Intl.DateTimeFormat('ar-IQ', {
      timeZone: 'Asia/Baghdad',
      weekday: 'long',
    }).format(formatAnchor);
    const arDate = new Intl.DateTimeFormat('ar-IQ', {
      timeZone: 'Asia/Baghdad',
      day: 'numeric',
      month: 'short',
    }).format(formatAnchor);

    const enWeekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Baghdad',
      weekday: 'short',
    }).format(formatAnchor);
    const enDate = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Baghdad',
      day: 'numeric',
      month: 'short',
    }).format(formatAnchor);

    const titleAr = isToday ? 'اليوم' : isTomorrow ? 'غداً' : arWeekday;
    const titleEn = isToday ? 'Today' : isTomorrow ? 'Tomorrow' : enWeekday;

    const slots: PickupTimeWindow[] = DAILY_PICKUP_WINDOWS.map((win) => {
      const isoString = buildBaghdadSlotIso(
        year,
        month,
        day,
        win.scheduleHour,
        win.scheduleMinute,
      );
      // Cutoff 30 minutes into the window start so last-minute impossible slots are cleanly blocked
      const cutoffMinutes = win.startHour * 60 + 30;
      const isPast = isToday && nowBaghdadMinutes >= cutoffMinutes;
      return {
        id: `${dateKey}:${win.code}`,
        startHour: win.startHour,
        endHour: win.endHour,
        labelAr: win.labelAr,
        labelEn: win.labelEn,
        periodAr: win.periodAr,
        periodEn: win.periodEn,
        isoString,
        disabled: isPast,
        disabledReasonAr: isPast ? 'انتهى الوقت' : undefined,
        disabledReasonEn: isPast ? 'Passed' : undefined,
      };
    });

    days.push({
      dateKey,
      titleAr,
      titleEn,
      subLabelAr: isToday || isTomorrow ? `${arWeekday} · ${arDate}` : arDate,
      subLabelEn: isToday || isTomorrow ? `${enWeekday}, ${enDate}` : enDate,
      isToday,
      isTomorrow,
      hasAvailableSlots: slots.some((s) => !s.disabled),
      slots,
    });
  }

  return days;
}

export function findDefaultPickupSlot(days: PickupDayOption[]): {
  dayKey: string;
  slotIso: string;
} | null {
  for (const day of days) {
    const firstValid = day.slots.find((s) => !s.disabled);
    if (firstValid) {
      return { dayKey: day.dateKey, slotIso: firstValid.isoString };
    }
  }
  return null;
}

export function isPickupSlotAvailable(
  slotIso: string,
  days: PickupDayOption[],
): boolean {
  if (!slotIso) return false;
  return days.some((d) =>
    d.slots.some((s) => !s.disabled && s.isoString === slotIso),
  );
}

// ============================================================================
// SERVICE AVAILABILITY GUARD FOR EXISTING CART / SERVICES
// ============================================================================

export function findCartAvailabilityIssues(params: {
  lines: ComputedCartLine[];
  services: BookingServiceRow[];
  items: BookingServiceItemRow[];
  availability: BookingAvailabilityRow[];
  now?: Date;
}): Array<{ serviceItemId: number; itemNameAr: string; reasonAr: string }> {
  const svcAvailMap = new Map(
    params.availability
      .filter((a) => a.entityType === 'service')
      .map((a) => [a.entityId, a]),
  );
  const itemAvailMap = new Map(
    params.availability
      .filter((a) => a.entityType === 'item')
      .map((a) => [a.entityId, a]),
  );

  const issues: Array<{ serviceItemId: number; itemNameAr: string; reasonAr: string }> = [];
  for (const line of params.lines) {
    const check = evaluateBookability({
      service: svcAvailMap.get(line.serviceId) ?? null,
      item: itemAvailMap.get(line.serviceItemId) ?? null,
      requestedQty: line.quantity,
      now: params.now,
    });
    if (!check.bookable) {
      issues.push({
        serviceItemId: line.serviceItemId,
        itemNameAr: line.nameAr,
        reasonAr: check.reasonAr || 'هذا البند غير متاح للحجز حالياً',
      });
    }
  }
  return issues;
}

// ============================================================================
// SAFE NON-PII BOOKING DRAFT PERSISTENCE (sessionStorage ONLY, zero PII)
// ============================================================================

export const BOOKING_DRAFT_STORAGE_KEY = 'ghaima_booking_draft_v2';

export interface SafeBookingDraft {
  quantities: Record<number, number>;
  itemConfigs: Record<number, ItemSelectionConfig>;
  activeServiceId: number | null;
  serviceMode: 'pickup_delivery' | 'direct_dropoff';
  paymentMethod: 'cash_on_delivery' | 'cash_at_store';
  isUrgent: boolean;
  pickupScheduledAt: string;
}

export function serializeSafeBookingDraft(draft: SafeBookingDraft): string {
  // Strictly sanitize only non-PII selections; never store name, phone, photos, notes, or GPS
  const cleanQuantities: Record<number, number> = {};
  for (const [k, v] of Object.entries(draft.quantities)) {
    const id = Number(k);
    const qty = Number(v);
    if (Number.isInteger(id) && id > 0 && Number.isInteger(qty) && qty > 0 && qty <= 200) {
      cleanQuantities[id] = qty;
    }
  }

  const cleanConfigs: Record<number, ItemSelectionConfig> = {};
  for (const [k, cfg] of Object.entries(draft.itemConfigs)) {
    const id = Number(k);
    if (!Number.isInteger(id) || id <= 0 || !cfg || typeof cfg !== 'object') continue;
    cleanConfigs[id] = {
      fabricId: typeof cfg.fabricId === 'number' && cfg.fabricId > 0 ? cfg.fabricId : undefined,
      weightKg: typeof cfg.weightKg === 'number' && cfg.weightKg > 0 ? cfg.weightKg : undefined,
      lengthM: typeof cfg.lengthM === 'number' && cfg.lengthM > 0 ? cfg.lengthM : undefined,
      widthM: typeof cfg.widthM === 'number' && cfg.widthM > 0 ? cfg.widthM : undefined,
      areaSqm: typeof cfg.areaSqm === 'number' && cfg.areaSqm > 0 ? cfg.areaSqm : undefined,
    };
  }

  const payload: SafeBookingDraft = {
    quantities: cleanQuantities,
    itemConfigs: cleanConfigs,
    activeServiceId:
      typeof draft.activeServiceId === 'number' && draft.activeServiceId > 0
        ? draft.activeServiceId
        : null,
    serviceMode:
      draft.serviceMode === 'direct_dropoff' ? 'direct_dropoff' : 'pickup_delivery',
    paymentMethod:
      draft.paymentMethod === 'cash_at_store' ? 'cash_at_store' : 'cash_on_delivery',
    isUrgent: Boolean(draft.isUrgent),
    pickupScheduledAt: typeof draft.pickupScheduledAt === 'string' ? draft.pickupScheduledAt : '',
  };

  return JSON.stringify(payload);
}

export function parseSafeBookingDraft(raw: string | null): SafeBookingDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SafeBookingDraft>;
    if (!parsed || typeof parsed !== 'object') return null;

    const quantities: Record<number, number> = {};
    if (parsed.quantities && typeof parsed.quantities === 'object') {
      for (const [k, v] of Object.entries(parsed.quantities)) {
        const id = Number(k);
        const qty = Number(v);
        if (Number.isInteger(id) && id > 0 && Number.isInteger(qty) && qty > 0 && qty <= 200) {
          quantities[id] = qty;
        }
      }
    }

    const itemConfigs: Record<number, ItemSelectionConfig> = {};
    if (parsed.itemConfigs && typeof parsed.itemConfigs === 'object') {
      for (const [k, cfg] of Object.entries(parsed.itemConfigs)) {
        const id = Number(k);
        if (!Number.isInteger(id) || id <= 0 || !cfg || typeof cfg !== 'object') continue;
        itemConfigs[id] = {
          fabricId: typeof cfg.fabricId === 'number' && cfg.fabricId > 0 ? cfg.fabricId : undefined,
          weightKg: typeof cfg.weightKg === 'number' && cfg.weightKg > 0 ? cfg.weightKg : undefined,
          lengthM: typeof cfg.lengthM === 'number' && cfg.lengthM > 0 ? cfg.lengthM : undefined,
          widthM: typeof cfg.widthM === 'number' && cfg.widthM > 0 ? cfg.widthM : undefined,
          areaSqm: typeof cfg.areaSqm === 'number' && cfg.areaSqm > 0 ? cfg.areaSqm : undefined,
        };
      }
    }

    return {
      quantities,
      itemConfigs,
      activeServiceId:
        typeof parsed.activeServiceId === 'number' && parsed.activeServiceId > 0
          ? parsed.activeServiceId
          : null,
      serviceMode:
        parsed.serviceMode === 'direct_dropoff' ? 'direct_dropoff' : 'pickup_delivery',
      paymentMethod:
        parsed.paymentMethod === 'cash_at_store' ? 'cash_at_store' : 'cash_on_delivery',
      isUrgent: Boolean(parsed.isUrgent),
      pickupScheduledAt:
        typeof parsed.pickupScheduledAt === 'string' ? parsed.pickupScheduledAt : '',
    };
  } catch {
    return null;
  }
}

export function loadSafeDraftFromSession(): SafeBookingDraft | null {
  if (typeof window === 'undefined' || !window.sessionStorage) return null;
  try {
    return parseSafeBookingDraft(window.sessionStorage.getItem(BOOKING_DRAFT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveSafeDraftToSession(draft: SafeBookingDraft): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.setItem(BOOKING_DRAFT_STORAGE_KEY, serializeSafeBookingDraft(draft));
  } catch {
    // Ignore storage quota issues safely
  }
}

export function clearSafeDraftFromSession(): void {
  if (typeof window === 'undefined' || !window.sessionStorage) return;
  try {
    window.sessionStorage.removeItem(BOOKING_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore cleanly
  }
}
