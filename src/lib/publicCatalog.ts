import { apiRequest } from './apiClient.ts';
import { isSupabaseClientConfigured, supabase } from './supabase.ts';
import type { AvailabilitySnapshot, CatalogMediaAssetLite } from '../utils/domainRules.ts';

export interface PublicCatalogServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  imageUrl: string | null;
  pricingMethod: string;
  basePriceIqd: number;
  estimatedHours: number;
  termsAr: string | null;
  sortOrder?: number;
}

export interface PublicCatalogServiceItemRow {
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
  sortOrder?: number;
}

export interface PublicCatalogFabricRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  category: string;
  careNotesAr?: string | null;
}

export interface PublicCatalogItemFabricRow {
  serviceItemId: number;
  fabricId: number;
  isRequired: boolean;
  priceDeltaIqd: number;
  isActive?: boolean;
}

export interface PublicCatalogServiceOptionRow {
  id: number;
  serviceId: number;
  serviceItemId: number | null;
  code: string;
  nameAr: string;
  nameEn: string;
  optionType: string;
  priceDeltaIqd: number;
}

export interface PublicCatalogAvailabilityRow extends AvailabilitySnapshot {
  entityType: 'service' | 'item';
  entityId: number;
}

export interface PublicCatalogPricingRuleRow {
  id: number;
  titleAr: string;
  ruleType: string;
  value: number;
  minOrderIqd: number;
}

export interface PublicServicesCatalog {
  services: PublicCatalogServiceRow[];
  items: PublicCatalogServiceItemRow[];
  pricingRules?: PublicCatalogPricingRuleRow[];
  fabrics?: PublicCatalogFabricRow[];
  itemFabrics?: PublicCatalogItemFabricRow[];
  serviceOptions?: PublicCatalogServiceOptionRow[];
  availability?: PublicCatalogAvailabilityRow[];
  mediaAssets?: CatalogMediaAssetLite[];
  source?: 'api' | 'supabase_direct';
}

export function isValidPublicCatalogPayload(payload: unknown): payload is PublicServicesCatalog {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return false;
  }
  const obj = payload as Record<string, unknown>;
  return Array.isArray(obj.services) && Array.isArray(obj.items);
}

interface RawSupabaseService {
  id: number;
  code: string;
  name_ar: string;
  name_en: string;
  description_ar: string;
  description_en: string;
  image_url: string | null;
  pricing_method: string;
  base_price_iqd: number;
  estimated_hours: number;
  terms_ar: string | null;
  sort_order: number;
}

interface RawSupabaseServiceItem {
  id: number;
  service_id: number;
  name_ar: string;
  name_en: string;
  description_ar: string | null;
  description_en: string | null;
  unit_label_ar: string;
  pricing_method: string | null;
  requires_fabric: boolean;
  requires_dimensions: boolean;
  requires_weight: boolean;
  image_url: string | null;
  price_iqd: number;
  sort_order: number;
}

interface RawSupabaseFabric {
  id: number;
  code: string;
  name_ar: string;
  name_en: string;
  category: string;
  care_notes_ar: string | null;
}

interface RawSupabaseItemFabric {
  service_item_id: number;
  fabric_id: number;
  is_required: boolean;
  price_delta_iqd: number;
  is_active: boolean;
}

interface RawSupabaseAvailability {
  entity_type: 'service' | 'item';
  entity_id: number;
  status: AvailabilitySnapshot['status'];
  accept_orders: boolean;
  is_visible: boolean;
  pause_reason_ar: string | null;
  customer_message_ar: string | null;
  max_qty_per_order: number | null;
}

interface RawSupabasePricingRule {
  id: number;
  title_ar: string;
  rule_type: string;
  value: number;
  min_order_iqd: number;
}

interface RawSupabaseServiceOption {
  id: number;
  service_id: number;
  service_item_id: number | null;
  code: string;
  name_ar: string;
  name_en: string;
  option_type: string;
  price_delta_iqd: number;
}

interface RawSupabaseMediaAsset {
  id: string;
  service_id: number;
  service_item_id: number | null;
  fabric_id: number | null;
  public_url: string;
  title_ar: string;
  title_en: string;
  alt_ar: string | null;
  alt_en: string | null;
  is_default: boolean;
  is_active: boolean;
}

export function mapSupabaseCatalogRows(input: {
  services: RawSupabaseService[];
  items: RawSupabaseServiceItem[];
  fabrics?: RawSupabaseFabric[];
  itemFabrics?: RawSupabaseItemFabric[];
  serviceOptions?: RawSupabaseServiceOption[];
  availability?: RawSupabaseAvailability[];
  pricingRules?: RawSupabasePricingRule[];
  mediaAssets?: RawSupabaseMediaAsset[];
}): PublicServicesCatalog {
  const availabilityRows: PublicCatalogAvailabilityRow[] = (input.availability ?? []).map((a) => ({
    entityType: a.entity_type,
    entityId: a.entity_id,
    status: a.status,
    acceptOrders: a.accept_orders,
    isVisible: a.is_visible,
    pauseReasonAr: a.pause_reason_ar,
    customerMessageAr: a.customer_message_ar,
    maxQtyPerOrder: a.max_qty_per_order,
  }));

  const svcAvailMap = new Map(
    availabilityRows.filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
  );
  const itemAvailMap = new Map(
    availabilityRows.filter((a) => a.entityType === 'item').map((a) => [a.entityId, a]),
  );

  const mappedServices: PublicCatalogServiceRow[] = input.services
    .filter((s) => svcAvailMap.get(s.id)?.isVisible !== false)
    .map((s) => ({
      id: s.id,
      code: s.code,
      nameAr: s.name_ar,
      nameEn: s.name_en,
      descriptionAr: s.description_ar,
      descriptionEn: s.description_en,
      imageUrl: s.image_url,
      pricingMethod: s.pricing_method,
      basePriceIqd: s.base_price_iqd,
      estimatedHours: s.estimated_hours,
      termsAr: s.terms_ar,
      sortOrder: s.sort_order,
    }));

  const activeSvcIds = new Set(mappedServices.map((s) => s.id));

  const mappedItems: PublicCatalogServiceItemRow[] = input.items
    .filter((i) => activeSvcIds.has(i.service_id) && itemAvailMap.get(i.id)?.isVisible !== false)
    .map((i) => ({
      id: i.id,
      serviceId: i.service_id,
      nameAr: i.name_ar,
      nameEn: i.name_en,
      descriptionAr: i.description_ar,
      descriptionEn: i.description_en,
      unitLabelAr: i.unit_label_ar,
      pricingMethod: i.pricing_method,
      requiresFabric: i.requires_fabric,
      requiresDimensions: i.requires_dimensions,
      requiresWeight: i.requires_weight,
      imageUrl: i.image_url,
      priceIqd: i.price_iqd,
      sortOrder: i.sort_order,
    }));

  const activeItemIds = new Set(mappedItems.map((i) => i.id));

  return {
    services: mappedServices,
    items: mappedItems,
    fabrics: (input.fabrics ?? []).map((f) => ({
      id: f.id,
      code: f.code,
      nameAr: f.name_ar,
      nameEn: f.name_en,
      category: f.category,
      careNotesAr: f.care_notes_ar,
    })),
    itemFabrics: (input.itemFabrics ?? [])
      .filter((lnk) => activeItemIds.has(lnk.service_item_id))
      .map((lnk) => ({
        serviceItemId: lnk.service_item_id,
        fabricId: lnk.fabric_id,
        isRequired: lnk.is_required,
        priceDeltaIqd: lnk.price_delta_iqd,
        isActive: lnk.is_active,
      })),
    serviceOptions: (input.serviceOptions ?? []).map((opt) => ({
      id: opt.id,
      serviceId: opt.service_id,
      serviceItemId: opt.service_item_id,
      code: opt.code,
      nameAr: opt.name_ar,
      nameEn: opt.name_en,
      optionType: opt.option_type,
      priceDeltaIqd: opt.price_delta_iqd,
    })),
    availability: availabilityRows,
    pricingRules: (input.pricingRules ?? []).map((r) => ({
      id: r.id,
      titleAr: r.title_ar,
      ruleType: r.rule_type,
      value: r.value,
      minOrderIqd: r.min_order_iqd,
    })),
    mediaAssets: (input.mediaAssets ?? []).map((m) => ({
      id: m.id,
      serviceId: m.service_id,
      serviceItemId: m.service_item_id,
      fabricId: m.fabric_id,
      publicUrl: m.public_url,
      titleAr: m.title_ar,
      titleEn: m.title_en,
      altAr: m.alt_ar,
      altEn: m.alt_en,
      isDefault: m.is_default,
      isActive: m.is_active,
    })),
    source: 'supabase_direct',
  };
}

async function fetchCatalogFromSupabaseDirect(): Promise<PublicServicesCatalog | null> {
  if (!isSupabaseClientConfigured || !supabase) return null;

  const [
    svcRes,
    itemRes,
    fabRes,
    itemFabRes,
    optRes,
    availRes,
    ruleRes,
    mediaRes,
  ] = await Promise.all([
    supabase
      .from('services')
      .select('id, code, name_ar, name_en, description_ar, description_en, image_url, pricing_method, base_price_iqd, estimated_hours, terms_ar, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('service_items')
      .select('id, service_id, name_ar, name_en, description_ar, description_en, unit_label_ar, pricing_method, requires_fabric, requires_dimensions, requires_weight, image_url, price_iqd, sort_order')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('fabrics')
      .select('id, code, name_ar, name_en, category, care_notes_ar')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('id', { ascending: true }),
    supabase
      .from('item_fabrics')
      .select('service_item_id, fabric_id, is_required, price_delta_iqd, is_active')
      .eq('is_active', true),
    supabase
      .from('service_options')
      .select('id, service_id, service_item_id, code, name_ar, name_en, option_type, price_delta_iqd')
      .eq('is_active', true)
      .order('id', { ascending: true }),
    supabase
      .from('service_availability')
      .select('entity_type, entity_id, status, accept_orders, is_visible, pause_reason_ar, customer_message_ar, max_qty_per_order'),
    supabase
      .from('pricing_rules')
      .select('id, title_ar, rule_type, value, min_order_iqd')
      .eq('is_active', true),
    supabase
      .from('catalog_media_assets')
      .select('id, service_id, service_item_id, fabric_id, public_url, title_ar, title_en, alt_ar, alt_en, is_default, is_active')
      .eq('is_active', true)
      .order('is_default', { ascending: false })
      .order('id', { ascending: true }),
  ]);

  if (svcRes.error || !svcRes.data) {
    return null;
  }

  return mapSupabaseCatalogRows({
    services: svcRes.data as RawSupabaseService[],
    items: (itemRes.data ?? []) as RawSupabaseServiceItem[],
    fabrics: (fabRes.data ?? []) as RawSupabaseFabric[],
    itemFabrics: (itemFabRes.data ?? []) as RawSupabaseItemFabric[],
    serviceOptions: (optRes.data ?? []) as RawSupabaseServiceOption[],
    availability: (availRes.data ?? []) as RawSupabaseAvailability[],
    pricingRules: (ruleRes.data ?? []) as RawSupabasePricingRule[],
    mediaAssets: (mediaRes.data ?? []) as RawSupabaseMediaAsset[],
  });
}

export async function fetchPublicServicesCatalog(): Promise<PublicServicesCatalog> {
  let apiError: unknown = null;
  let apiPayload: PublicServicesCatalog | null = null;

  try {
    const raw = await apiRequest<unknown>('/api/public/services');
    if (isValidPublicCatalogPayload(raw)) {
      apiPayload = { ...raw, source: 'api' };
      if (apiPayload.services.length > 0) {
        return apiPayload;
      }
    } else {
      apiError = new Error('تعذر قراءة استجابة خادم الخدمات (استجابة غير صالحة)');
    }
  } catch (err) {
    apiError = err;
  }

  // Fallback to direct Supabase REST read if Express API failed, returned HTML, or returned empty catalog
  try {
    const directCatalog = await fetchCatalogFromSupabaseDirect();
    if (directCatalog && directCatalog.services.length > 0) {
      return directCatalog;
    }
  } catch {
    // Fall through cleanly to API result or error
  }

  if (apiPayload) {
    return apiPayload;
  }

  throw apiError instanceof Error ? apiError : new Error('تعذر تحميل قائمة الخدمات والأسعار حالياً');
}
