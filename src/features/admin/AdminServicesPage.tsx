import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ImagePlus,
  Layers,
  PauseCircle,
  Plus,
  Shirt,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatIqd,
  getPricingMethodLabel,
  type AvailabilityStatus,
} from '../../utils/domainRules.ts';

type PricingMethod =
  | 'per_piece'
  | 'per_pair'
  | 'per_kg'
  | 'per_sqm'
  | 'per_linear_m'
  | 'flat'
  | 'inspection';

const PRICING_METHOD_OPTIONS: PricingMethod[] = [
  'per_piece',
  'per_pair',
  'per_kg',
  'per_sqm',
  'per_linear_m',
  'flat',
  'inspection',
];

type FabricCategory = 'natural' | 'synthetic' | 'blended_special';

interface ServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  imageUrl: string | null;
  pricingMethod: PricingMethod;
  basePriceIqd: number;
  estimatedHours: number;
  termsAr: string | null;
  sortOrder: number;
  isActive: boolean;
}

interface ServiceItemRow {
  id: number;
  serviceId: number;
  nameAr: string;
  nameEn: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
  unitLabelAr: string;
  pricingMethod: PricingMethod;
  requiresFabric: boolean;
  requiresDimensions: boolean;
  requiresWeight: boolean;
  imageUrl: string | null;
  priceIqd: number;
  costIqd: number;
  sortOrder: number;
  isActive: boolean;
}

interface FabricRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  category: FabricCategory;
  careNotesAr: string | null;
  careNotesEn: string | null;
  isActive: boolean;
  sortOrder: number;
}

interface ItemFabricRow {
  id: number;
  serviceItemId: number;
  fabricId: number;
  isRequired: boolean;
  priceDeltaIqd: number;
  isActive: boolean;
}

interface AvailabilityRow {
  id: number;
  entityType: 'service' | 'item';
  entityId: number;
  status: AvailabilityStatus;
  acceptOrders: boolean;
  isVisible: boolean;
  pauseReasonAr: string | null;
  customerMessageAr: string | null;
  pausedFrom: string | null;
  resumeAt: string | null;
  maxQtyPerOrder: number | null;
}

interface ServicesPayload {
  services: ServiceRow[];
  items: ServiceItemRow[];
  fabrics: FabricRow[];
  itemFabrics: ItemFabricRow[];
  availability: AvailabilityRow[];
}

interface ServiceEditDraft {
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  termsAr: string;
  pricingMethod: PricingMethod;
  basePriceIqd: number;
  estimatedHours: number;
  sortOrder: number;
  isActive: boolean;
  imageMimeType?: string;
  imageBase64?: string;
  clearImage?: boolean;
}

interface ItemEditDraft {
  serviceId: number;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  unitLabelAr: string;
  pricingMethod: PricingMethod;
  requiresFabric: boolean;
  requiresDimensions: boolean;
  requiresWeight: boolean;
  priceIqd: number;
  costIqd: number;
  sortOrder: number;
  isActive: boolean;
  imageMimeType?: string;
  imageBase64?: string;
  clearImage?: boolean;
}

interface FabricLinkDraft {
  selected: boolean;
  isRequired: boolean;
  priceDeltaIqd: number;
  isActive: boolean;
}

interface AvailabilityDraft {
  status: AvailabilityStatus;
  acceptOrders: boolean;
  isVisible: boolean;
  maxQtyPerOrder: string;
  pauseReasonAr: string;
  customerMessageAr: string;
  resumeAt: string;
}

function readFileAsBase64(file: File): Promise<{ mimeType: string; base64Data: string }> {
  return new Promise((resolve, reject) => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      reject(new Error('الصيغ المسموحة فقط: JPG / PNG / WEBP'));
      return;
    }
    if (file.size > 4_200_000) {
      reject(new Error('الحد الأقصى لحجم الصورة 4 ميجابايت'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve({ mimeType: file.type, base64Data: reader.result });
      } else {
        reject(new Error('تعذر قراءة ملف الصورة'));
      }
    };
    reader.onerror = () => reject(new Error('فشل قراءة الصورة'));
    reader.readAsDataURL(file);
  });
}

function formatAvailabilityBadge(
  avail: AvailabilityRow | undefined,
  t: (ar: string, en: string) => string,
): { label: string; cls: string } {
  const st = avail?.status ?? 'available';
  if (st === 'paused') {
    return { label: t('متوقف مؤقتاً', 'Paused'), cls: 'border-amber-200 bg-amber-50 text-amber-800' };
  }
  if (st === 'unavailable') {
    return { label: t('غير متاح', 'Unavailable'), cls: 'border-rose-200 bg-rose-50 text-rose-800' };
  }
  if (st === 'restricted') {
    return { label: t('مقيّد بكمية', 'Restricted'), cls: 'border-indigo-200 bg-indigo-50 text-indigo-800' };
  }
  return { label: t('متاح للطلب', 'Available'), cls: 'border-emerald-200 bg-emerald-50 text-emerald-800' };
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const AdminServicesPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();

  const [activeTab, setActiveTab] = useState<'catalog' | 'fabrics' | 'availability'>('catalog');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Catalog tab states
  const [showAddService, setShowAddService] = useState(false);
  const [addingItemForServiceId, setAddingItemForServiceId] = useState<number | null>(null);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceDraft, setServiceDraft] = useState<ServiceEditDraft | null>(null);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [itemDraft, setItemDraft] = useState<ItemEditDraft | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<number, boolean>>({});
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<number | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<number | null>(null);

  // Per-item fabric linking panel
  const [linkingFabricsItemId, setLinkingFabricsItemId] = useState<number | null>(null);
  const [fabricLinkRequires, setFabricLinkRequires] = useState(false);
  const [fabricLinksDraft, setFabricLinksDraft] = useState<Record<number, FabricLinkDraft>>({});

  // Fabrics tab states
  const [showAddFabric, setShowAddFabric] = useState(false);
  const [editingFabricId, setEditingFabricId] = useState<number | null>(null);
  const [confirmDeleteFabricId, setConfirmDeleteFabricId] = useState<number | null>(null);
  const [fabricForm, setFabricForm] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    category: 'natural' as FabricCategory,
    careNotesAr: '',
    careNotesEn: '',
    isActive: true,
    sortOrder: 100,
  });

  // Availability draft map keyed by `${entityType}:${entityId}`
  const [availDrafts, setAvailDrafts] = useState<Record<string, AvailabilityDraft>>({});
  const [editingQuickAvailKey, setEditingQuickAvailKey] = useState<string | null>(null);

  const [newSrv, setNewSrv] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    termsAr: '',
    pricingMethod: 'per_piece' as PricingMethod,
    basePriceIqd: 2500,
    estimatedHours: 24,
    sortOrder: 7,
    imageMimeType: undefined as string | undefined,
    imageBase64: undefined as string | undefined,
  });

  const [newItem, setNewItem] = useState({
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    unitLabelAr: 'قطعة',
    pricingMethod: 'per_piece' as PricingMethod,
    requiresFabric: false,
    requiresDimensions: false,
    requiresWeight: false,
    priceIqd: 3000,
    costIqd: 800,
    sortOrder: 0,
    imageMimeType: undefined as string | undefined,
    imageBase64: undefined as string | undefined,
  });

  const { data, isLoading } = useQuery<ServicesPayload>({
    queryKey: ['admin-services'],
    queryFn: () => apiRequest<ServicesPayload>('/api/admin/services', { requireAuthToken: true }),
  });

  const itemsByServiceId = useMemo(() => {
    const map = new Map<number, ServiceItemRow[]>();
    for (const item of data?.items ?? []) {
      const list = map.get(item.serviceId) ?? [];
      list.push(item);
      map.set(item.serviceId, list);
    }
    return map;
  }, [data?.items]);

  const itemFabricsByItemId = useMemo(() => {
    const map = new Map<number, ItemFabricRow[]>();
    for (const link of data?.itemFabrics ?? []) {
      const list = map.get(link.serviceItemId) ?? [];
      list.push(link);
      map.set(link.serviceItemId, list);
    }
    return map;
  }, [data?.itemFabrics]);

  const fabricById = useMemo(() => {
    const map = new Map<number, FabricRow>();
    for (const f of data?.fabrics ?? []) {
      map.set(f.id, f);
    }
    return map;
  }, [data?.fabrics]);

  const availabilityByKey = useMemo(() => {
    const map = new Map<string, AvailabilityRow>();
    for (const row of data?.availability ?? []) {
      map.set(`${row.entityType}:${row.entityId}`, row);
    }
    return map;
  }, [data?.availability]);

  const invalidateCatalog = () => {
    void qc.invalidateQueries({ queryKey: ['admin-services'] });
    void qc.invalidateQueries({ queryKey: ['public-services'] });
  };

  // Service mutations
  const createServiceMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/services', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(newSrv),
      }),
    onSuccess: () => {
      setShowAddService(false);
      setNewSrv({
        code: '',
        nameAr: '',
        nameEn: '',
        descriptionAr: '',
        descriptionEn: '',
        termsAr: '',
        pricingMethod: 'per_piece',
        basePriceIqd: 2500,
        estimatedHours: 24,
        sortOrder: (data?.services.length ?? 6) + 1,
        imageMimeType: undefined,
        imageBase64: undefined,
      });
      setFeedback({ type: 'ok', text: t('تمت إضافة قسم الخدمة بنجاح', 'Service section created') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر إضافة الخدمة', 'Create failed') });
    },
  });

  const updateServiceMutation = useMutation({
    mutationFn: ({ serviceId, payload }: { serviceId: number; payload: Record<string, unknown> }) =>
      apiRequest(`/api/admin/services/${serviceId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setEditingServiceId(null);
      setServiceDraft(null);
      setFeedback({ type: 'ok', text: t('تم تحديث بيانات الخدمة وحفظ التغييرات', 'Service updated') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر تحديث الخدمة', 'Update failed') });
    },
  });

  const deleteServiceMutation = useMutation({
    mutationFn: (serviceId: number) =>
      apiRequest(`/api/admin/services/${serviceId}`, {
        method: 'DELETE',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setConfirmDeleteServiceId(null);
      setFeedback({ type: 'ok', text: t('تم حذف قسم الخدمة', 'Service deleted') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setConfirmDeleteServiceId(null);
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر حذف الخدمة', 'Delete failed') });
    },
  });

  // Item mutations
  const createItemMutation = useMutation({
    mutationFn: (serviceId: number) =>
      apiRequest(`/api/admin/services/${serviceId}/items`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(newItem),
      }),
    onSuccess: () => {
      setAddingItemForServiceId(null);
      setNewItem({
        nameAr: '',
        nameEn: '',
        descriptionAr: '',
        descriptionEn: '',
        unitLabelAr: 'قطعة',
        pricingMethod: 'per_piece',
        requiresFabric: false,
        requiresDimensions: false,
        requiresWeight: false,
        priceIqd: 3000,
        costIqd: 800,
        sortOrder: 0,
        imageMimeType: undefined,
        imageBase64: undefined,
      });
      setFeedback({ type: 'ok', text: t('تمت إضافة المنتوج إلى القسم بنجاح', 'Product added to section') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر إضافة المنتوج', 'Add item failed') });
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: ({ itemId, payload }: { itemId: number; payload: Record<string, unknown> }) =>
      apiRequest(`/api/admin/services/items/${itemId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setEditingItemId(null);
      setItemDraft(null);
      setFeedback({ type: 'ok', text: t('تم تحديث المنتوج وصورته وتفاصيله بنجاح', 'Product updated') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر تحديث المنتوج', 'Item update failed') });
    },
  });

  const deleteItemMutation = useMutation({
    mutationFn: (itemId: number) =>
      apiRequest(`/api/admin/services/items/${itemId}`, {
        method: 'DELETE',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setConfirmDeleteItemId(null);
      setFeedback({ type: 'ok', text: t('تم حذف المنتوج من القسم', 'Product deleted') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setConfirmDeleteItemId(null);
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('تعذر حذف المنتوج', 'Delete failed') });
    },
  });

  // Item-fabric link mutation
  const saveItemFabricsMutation = useMutation({
    mutationFn: (itemId: number) => {
      const links = Object.entries(fabricLinksDraft)
        .filter(([, draft]) => draft.selected)
        .map(([fid, draft]) => ({
          fabricId: Number(fid),
          isRequired: draft.isRequired,
          priceDeltaIqd: Math.round(Number(draft.priceDeltaIqd) || 0),
          isActive: draft.isActive,
        }));
      return apiRequest(`/api/admin/services/items/${itemId}/fabrics`, {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify({ requiresFabric: fabricLinkRequires, links }),
      });
    },
    onSuccess: () => {
      setLinkingFabricsItemId(null);
      setFeedback({ type: 'ok', text: t('تم حفظ ربط الأقمشة بالمنتوج بنجاح', 'Item fabric links updated') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('تعذر حفظ ربط الأقمشة', 'Fabric link update failed'),
      });
    },
  });

  // Central fabrics CRUD mutations
  const saveFabricMutation = useMutation({
    mutationFn: () => {
      if (editingFabricId) {
        return apiRequest(`/api/admin/services/fabrics/${editingFabricId}`, {
          method: 'PATCH',
          requireAuthToken: true,
          body: JSON.stringify(fabricForm),
        });
      }
      return apiRequest('/api/admin/services/fabrics', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(fabricForm),
      });
    },
    onSuccess: () => {
      setShowAddFabric(false);
      setEditingFabricId(null);
      setFabricForm({
        code: '',
        nameAr: '',
        nameEn: '',
        category: 'natural',
        careNotesAr: '',
        careNotesEn: '',
        isActive: true,
        sortOrder: (data?.fabrics.length ?? 0) + 1,
      });
      setFeedback({ type: 'ok', text: t('تم حفظ بيانات القماش بنجاح', 'Fabric saved') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('تعذر حفظ القماش', 'Fabric save failed'),
      });
    },
  });

  const deleteFabricMutation = useMutation({
    mutationFn: (fabricId: number) =>
      apiRequest(`/api/admin/services/fabrics/${fabricId}`, {
        method: 'DELETE',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setConfirmDeleteFabricId(null);
      setFeedback({ type: 'ok', text: t('تم حذف القماش', 'Fabric deleted') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setConfirmDeleteFabricId(null);
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('تعذر حذف القماش', 'Delete failed'),
      });
    },
  });

  // Availability mutation
  const saveAvailabilityMutation = useMutation({
    mutationFn: ({
      entityType,
      entityId,
      draft,
    }: {
      entityType: 'service' | 'item';
      entityId: number;
      draft: AvailabilityDraft;
    }) =>
      apiRequest(`/api/admin/services/availability/${entityType}/${entityId}`, {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify({
          status: draft.status,
          acceptOrders: draft.acceptOrders,
          isVisible: draft.isVisible,
          maxQtyPerOrder: draft.maxQtyPerOrder.trim() ? Number(draft.maxQtyPerOrder) : null,
          pauseReasonAr: draft.pauseReasonAr.trim() || null,
          customerMessageAr: draft.customerMessageAr.trim() || null,
          resumeAt: draft.resumeAt ? new Date(draft.resumeAt).toISOString() : null,
        }),
      }),
    onSuccess: () => {
      setEditingQuickAvailKey(null);
      setFeedback({ type: 'ok', text: t('تم تحديث حالة التوفر والإيقاف المؤقت', 'Availability saved') });
      invalidateCatalog();
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : t('تعذر تحديث حالة التوفر', 'Availability update failed'),
      });
    },
  });

  const openServiceEditor = (srv: ServiceRow) => {
    setEditingServiceId(srv.id);
    setServiceDraft({
      code: srv.code,
      nameAr: srv.nameAr,
      nameEn: srv.nameEn,
      descriptionAr: srv.descriptionAr,
      descriptionEn: srv.descriptionEn,
      termsAr: srv.termsAr ?? '',
      pricingMethod: srv.pricingMethod || 'per_piece',
      basePriceIqd: srv.basePriceIqd,
      estimatedHours: srv.estimatedHours,
      sortOrder: srv.sortOrder ?? 0,
      isActive: srv.isActive,
    });
  };

  const openItemEditor = (item: ServiceItemRow) => {
    setEditingItemId(item.id);
    setItemDraft({
      serviceId: item.serviceId,
      nameAr: item.nameAr,
      nameEn: item.nameEn,
      descriptionAr: item.descriptionAr ?? '',
      descriptionEn: item.descriptionEn ?? '',
      unitLabelAr: item.unitLabelAr,
      pricingMethod: item.pricingMethod || 'per_piece',
      requiresFabric: Boolean(item.requiresFabric),
      requiresDimensions: Boolean(item.requiresDimensions),
      requiresWeight: Boolean(item.requiresWeight),
      priceIqd: item.priceIqd,
      costIqd: item.costIqd,
      sortOrder: item.sortOrder ?? 0,
      isActive: item.isActive,
    });
  };

  const openFabricLinker = (item: ServiceItemRow) => {
    if (linkingFabricsItemId === item.id) {
      setLinkingFabricsItemId(null);
      return;
    }
    const existing = itemFabricsByItemId.get(item.id) ?? [];
    const byFabric = new Map(existing.map((l) => [l.fabricId, l]));
    const nextDraft: Record<number, FabricLinkDraft> = {};
    for (const f of data?.fabrics ?? []) {
      const match = byFabric.get(f.id);
      nextDraft[f.id] = match
        ? {
            selected: true,
            isRequired: match.isRequired,
            priceDeltaIqd: match.priceDeltaIqd,
            isActive: match.isActive,
          }
        : {
            selected: false,
            isRequired: false,
            priceDeltaIqd: 0,
            isActive: true,
          };
    }
    setFabricLinkRequires(Boolean(item.requiresFabric));
    setFabricLinksDraft(nextDraft);
    setLinkingFabricsItemId(item.id);
  };

  const getAvailDraft = (entityType: 'service' | 'item', entityId: number): AvailabilityDraft => {
    const key = `${entityType}:${entityId}`;
    if (availDrafts[key]) return availDrafts[key];
    const row = availabilityByKey.get(key);
    return {
      status: row?.status ?? 'available',
      acceptOrders: row ? row.acceptOrders : true,
      isVisible: row ? row.isVisible : true,
      maxQtyPerOrder: row?.maxQtyPerOrder ? String(row.maxQtyPerOrder) : '',
      pauseReasonAr: row?.pauseReasonAr ?? '',
      customerMessageAr: row?.customerMessageAr ?? '',
      resumeAt: toDatetimeLocalValue(row?.resumeAt),
    };
  };

  const updateAvailDraft = (
    entityType: 'service' | 'item',
    entityId: number,
    patch: Partial<AvailabilityDraft>,
  ) => {
    const key = `${entityType}:${entityId}`;
    const current = getAvailDraft(entityType, entityId);
    setAvailDrafts((prev) => ({
      ...prev,
      [key]: { ...current, ...patch },
    }));
  };

  const handleQuickServicePhoto = async (serviceId: number, file?: File) => {
    if (!file) return;
    try {
      const encoded = await readFileAsBase64(file);
      updateServiceMutation.mutate({
        serviceId,
        payload: { imageMimeType: encoded.mimeType, imageBase64: encoded.base64Data },
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('صورة غير صالحة', 'Invalid image') });
    }
  };

  const handleQuickItemPhoto = async (itemId: number, file?: File) => {
    if (!file) return;
    try {
      const encoded = await readFileAsBase64(file);
      updateItemMutation.mutate({
        itemId,
        payload: { imageMimeType: encoded.mimeType, imageBase64: encoded.base64Data },
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : t('صورة غير صالحة', 'Invalid image') });
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('إدارة الخدمات والمنتجات والأقمشة والتوفر', 'Services, Products, Fabrics & Availability')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'عدّل أقسام الخدمات الست (بدون سجاد)، طرق التسعير، المنتجات، مكتبة الأقمشة وربطها بالقطع، وحالات التوفر والإيقاف المؤقت.',
              'Manage active services (no carpets), pricing methods, products, fabrics library, and live availability/pause schedules.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/admin/media-library"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ImagePlus className="h-4 w-4 text-blue-600" />
            <span>{t('مكتبة الصور وNano Banana', 'Media & Nano Banana')}</span>
          </Link>
          {activeTab === 'catalog' && (
            <button
              type="button"
              onClick={() => setShowAddService((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>{t('إضافة قسم خدمة جديد', 'New Service Section')}</span>
            </button>
          )}
          {activeTab === 'fabrics' && (
            <button
              type="button"
              onClick={() => {
                setEditingFabricId(null);
                setFabricForm({
                  code: '',
                  nameAr: '',
                  nameEn: '',
                  category: 'natural',
                  careNotesAr: '',
                  careNotesEn: '',
                  isActive: true,
                  sortOrder: (data?.fabrics.length ?? 0) + 1,
                });
                setShowAddFabric((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Plus className="h-4 w-4" />
              <span>{t('إضافة قماش جديد', 'Add Fabric')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Top Section Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'catalog'}
          onClick={() => setActiveTab('catalog')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            activeTab === 'catalog'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Layers className="h-3.5 w-3.5" />
          <span>{t('الخدمات والمنتجات', 'Services & Products')}</span>
          <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">
            {data?.services.length ?? 0}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'fabrics'}
          onClick={() => setActiveTab('fabrics')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            activeTab === 'fabrics'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <Shirt className="h-3.5 w-3.5" />
          <span>{t('مكتبة الأقمشة', 'Fabrics Library')}</span>
          <span className="rounded bg-white/20 px-1.5 py-0.5 font-mono text-[10px]">
            {data?.fabrics.length ?? 0}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'availability'}
          onClick={() => setActiveTab('availability')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
            activeTab === 'availability'
              ? 'bg-slate-950 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          <PauseCircle className="h-3.5 w-3.5" />
          <span>{t('التوفر والإيقاف المؤقت', 'Availability & Pauses')}</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} aria-label={t('إغلاق', 'Dismiss')}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {isLoading || !data ? (
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : activeTab === 'catalog' ? (
        <div className="space-y-6">
          {showAddService && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createServiceMutation.mutate();
              }}
              className="rounded-2xl border border-blue-200 bg-white p-6 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-950">
                  {t('إنشاء قسم خدمة جديد', 'Create New Service Section')}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowAddService(false)}
                  aria-label={t('إغلاق نموذج إضافة خدمة', 'Close new service form')}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('رمز القسم (Code)', 'Code')}</label>
                  <input
                    required
                    dir="ltr"
                    placeholder="e.g. CURTAIN_CARE"
                    value={newSrv.code}
                    onChange={(e) => setNewSrv((p) => ({ ...p, code: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('اسم الخدمة (عربي)', 'Service Name (AR)')}</label>
                  <input
                    required
                    value={newSrv.nameAr}
                    onChange={(e) => setNewSrv((p) => ({ ...p, nameAr: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('اسم الخدمة (إنجليزي)', 'Service Name (EN)')}</label>
                  <input
                    required
                    dir="ltr"
                    value={newSrv.nameEn}
                    onChange={(e) => setNewSrv((p) => ({ ...p, nameEn: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-600">{t('الوصف بالعربية', 'Description (AR)')}</label>
                  <input
                    required
                    value={newSrv.descriptionAr}
                    onChange={(e) => setNewSrv((p) => ({ ...p, descriptionAr: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('الوصف بالإنجليزية', 'Description (EN)')}</label>
                  <input
                    required
                    dir="ltr"
                    value={newSrv.descriptionEn}
                    onChange={(e) => setNewSrv((p) => ({ ...p, descriptionEn: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('طريقة التسعير', 'Pricing Method')}</label>
                  <select
                    value={newSrv.pricingMethod}
                    onChange={(e) => setNewSrv((p) => ({ ...p, pricingMethod: e.target.value as PricingMethod }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    {PRICING_METHOD_OPTIONS.map((pm) => (
                      <option key={pm} value={pm}>
                        {getPricingMethodLabel(pm, locale)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('السعر الابتدائي (د.ع)', 'Base Price (IQD)')}</label>
                  <input
                    type="number"
                    min={0}
                    step={250}
                    value={newSrv.basePriceIqd}
                    onChange={(e) => setNewSrv((p) => ({ ...p, basePriceIqd: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('مدة التنفيذ (ساعة)', 'SLA Hours')}</label>
                  <input
                    type="number"
                    min={1}
                    value={newSrv.estimatedHours}
                    onChange={(e) => setNewSrv((p) => ({ ...p, estimatedHours: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-semibold text-slate-600">{t('صورة الخدمة', 'Service Photo')}</label>
                  <label className="mt-1 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
                    <ImagePlus className="h-4 w-4 text-blue-600" />
                    <span>{newSrv.imageBase64 ? t('تم اختيار صورة', 'Image Ready') : t('إرفاق صورة', 'Attach Photo')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const enc = await readFileAsBase64(file);
                          setNewSrv((p) => ({ ...p, imageMimeType: enc.mimeType, imageBase64: enc.base64Data }));
                        } catch (err) {
                          setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid image' });
                        }
                      }}
                    />
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddService(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={createServiceMutation.isPending}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {t('حفظ القسم الجديد', 'Create Service')}
                </button>
              </div>
            </form>
          )}

          {data.services.map((srv) => {
            const sectionItems = itemsByServiceId.get(srv.id) ?? [];
            const isEditingService = editingServiceId === srv.id && serviceDraft !== null;
            const isCollapsed = collapsedSections[srv.id] ?? false;
            const srvAvailKey = `service:${srv.id}`;
            const srvAvailRow = availabilityByKey.get(srvAvailKey);
            const srvAvailBadge = formatAvailabilityBadge(srvAvailRow, t);
            const isEditingSrvAvail = editingQuickAvailKey === srvAvailKey;

            return (
              <section
                key={srv.id}
                className={`overflow-hidden rounded-2xl border bg-white transition-colors ${
                  srv.isActive ? 'border-slate-200' : 'border-slate-200/70 bg-slate-50/70 opacity-85'
                }`}
              >
                {/* Service Section Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 p-5">
                  <div className="flex items-start gap-4">
                    <div className="relative h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
                      {srv.imageUrl ? (
                        <img src={srv.imageUrl} alt={srv.nameAr} className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[11px] text-slate-400">
                          {t('بلا صورة', 'No Photo')}
                        </div>
                      )}
                      <label
                        title={t('تغيير صورة الخدمة', 'Change service photo')}
                        className="absolute bottom-1 end-1 inline-flex cursor-pointer items-center gap-1 rounded-md bg-slate-950/80 px-1.5 py-1 text-[10px] font-semibold text-white hover:bg-blue-700"
                      >
                        <Upload className="h-2.5 w-2.5" />
                        <span>{t('صورة', 'Photo')}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={(e) => void handleQuickServicePhoto(srv.id, e.target.files?.[0])}
                        />
                      </label>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-bold text-slate-700">
                          #{srv.sortOrder} · {srv.code}
                        </span>
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold ${srvAvailBadge.cls}`}
                        >
                          {srvAvailBadge.label}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                          {getPricingMethodLabel(srv.pricingMethod || 'per_piece', locale)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                          <Layers className="h-3 w-3" />
                          <span>
                            {sectionItems.length} {t('منتجات', 'items')}
                          </span>
                        </span>
                      </div>

                      <h2 className="mt-1.5 text-lg font-bold text-slate-950">
                        {locale === 'ar' ? srv.nameAr : srv.nameEn}
                      </h2>
                      <p className="mt-0.5 max-w-2xl text-xs text-slate-600">
                        {locale === 'ar' ? srv.descriptionAr : srv.descriptionEn}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                        <span>
                          {t('السعر الابتدائي:', 'Base Price:')}{' '}
                          <strong className="font-mono text-slate-900">
                            {srv.pricingMethod === 'inspection' || srv.basePriceIqd === 0
                              ? t('يتطلب معاينة', 'Requires Inspection')
                              : formatIqd(srv.basePriceIqd, locale)}
                          </strong>
                        </span>
                        <span>
                          {t('المدة التقديرية:', 'Turnaround:')}{' '}
                          <strong className="font-mono text-slate-900">{srv.estimatedHours}h</strong>
                        </span>
                        {srv.termsAr && <span>· {srv.termsAr}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => (isEditingService ? setEditingServiceId(null) : openServiceEditor(srv))}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors ${
                        isEditingService
                          ? 'border-blue-600 bg-blue-50 text-blue-800'
                          : 'border-slate-200 bg-white text-slate-800 hover:border-blue-600'
                      }`}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      <span>{t('تعديل القسم', 'Edit Service')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setEditingQuickAvailKey(isEditingSrvAvail ? null : srvAvailKey)}
                      className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                    >
                      <PauseCircle className="h-3.5 w-3.5" />
                      <span>{t('حالة التوفر', 'Availability')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setAddingItemForServiceId(addingItemForServiceId === srv.id ? null : srv.id);
                        setCollapsedSections((p) => ({ ...p, [srv.id]: false }));
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>{t('إضافة منتوج للقسم', 'Add Product')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setCollapsedSections((prev) => ({ ...prev, [srv.id]: !prev[srv.id] }))
                      }
                      aria-label={t('إظهار أو إخفاء منتجات القسم', 'Toggle section products')}
                      className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50"
                    >
                      {isCollapsed ? <ChevronDown className="h-4 w-4" /> : <ChevronUp className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {/* Quick Service Availability Drawer */}
                {isEditingSrvAvail && (() => {
                  const draft = getAvailDraft('service', srv.id);
                  return (
                    <div className="border-b border-amber-200 bg-amber-50/50 p-4 space-y-3">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">{t('الحالة', 'Status')}</label>
                          <select
                            value={draft.status}
                            onChange={(e) => {
                              const nextSt = e.target.value as AvailabilityStatus;
                              updateAvailDraft('service', srv.id, {
                                status: nextSt,
                                acceptOrders: nextSt === 'available' || nextSt === 'restricted',
                                isVisible: nextSt !== 'unavailable',
                              });
                            }}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                          >
                            <option value="available">{t('متاح (available)', 'Available')}</option>
                            <option value="paused">{t('متوقف مؤقتاً (paused)', 'Paused')}</option>
                            <option value="restricted">{t('مقيّد بكمية (restricted)', 'Restricted')}</option>
                            <option value="unavailable">{t('غير متاح (unavailable)', 'Unavailable')}</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">{t('الحد الأقصى بالطلب', 'Max Qty')}</label>
                          <input
                            type="number"
                            min={1}
                            value={draft.maxQtyPerOrder}
                            onChange={(e) => updateAvailDraft('service', srv.id, { maxQtyPerOrder: e.target.value })}
                            placeholder="e.g. 5"
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-700">{t('موعد الاستئناف التلقائي', 'Resume At')}</label>
                          <input
                            type="datetime-local"
                            dir="ltr"
                            value={draft.resumeAt}
                            onChange={(e) => updateAvailDraft('service', srv.id, { resumeAt: e.target.value })}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                          />
                        </div>
                        <div className="flex items-end gap-2">
                          <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                            <input
                              type="checkbox"
                              checked={draft.acceptOrders}
                              onChange={(e) => updateAvailDraft('service', srv.id, { acceptOrders: e.target.checked })}
                            />
                            <span>{t('يقبل الحجز', 'Accept Orders')}</span>
                          </label>
                          <label className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs">
                            <input
                              type="checkbox"
                              checked={draft.isVisible}
                              onChange={(e) => updateAvailDraft('service', srv.id, { isVisible: e.target.checked })}
                            />
                            <span>{t('ظاهر', 'Visible')}</span>
                          </label>
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-semibold text-slate-700">{t('رسالة العميل عند التوقف/التقييد', 'Customer Notice')}</label>
                          <input
                            value={draft.customerMessageAr}
                            onChange={(e) => updateAvailDraft('service', srv.id, { customerMessageAr: e.target.value })}
                            placeholder={t('مثلاً: متوقف مؤقتاً للصيانة حتى الغد', 'Customer facing message')}
                            className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                          />
                        </div>
                        <div className="sm:col-span-2 flex items-end justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingQuickAvailKey(null)}
                            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"
                          >
                            {t('إغلاق', 'Close')}
                          </button>
                          <button
                            type="button"
                            disabled={saveAvailabilityMutation.isPending}
                            onClick={() =>
                              saveAvailabilityMutation.mutate({
                                entityType: 'service',
                                entityId: srv.id,
                                draft,
                              })
                            }
                            className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                          >
                            {t('حفظ حالة التوفر', 'Save Availability')}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Inline Service Section Full Editor */}
                {isEditingService && serviceDraft && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      updateServiceMutation.mutate({
                        serviceId: srv.id,
                        payload: {
                          code: serviceDraft.code,
                          nameAr: serviceDraft.nameAr,
                          nameEn: serviceDraft.nameEn,
                          descriptionAr: serviceDraft.descriptionAr,
                          descriptionEn: serviceDraft.descriptionEn,
                          termsAr: serviceDraft.termsAr,
                          pricingMethod: serviceDraft.pricingMethod,
                          basePriceIqd: serviceDraft.basePriceIqd,
                          estimatedHours: serviceDraft.estimatedHours,
                          sortOrder: serviceDraft.sortOrder,
                          isActive: serviceDraft.isActive,
                          ...(serviceDraft.clearImage ? { clearImage: true } : {}),
                          ...(serviceDraft.imageMimeType && serviceDraft.imageBase64
                            ? {
                                imageMimeType: serviceDraft.imageMimeType,
                                imageBase64: serviceDraft.imageBase64,
                              }
                            : {}),
                        },
                      });
                    }}
                    className="border-b border-blue-100 bg-blue-50/40 p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-blue-950">
                        {t('تعديل كامل تفاصيل القسم:', 'Edit Service Section:')} {srv.nameAr}
                      </h3>
                      <div className="flex items-center gap-2">
                        {confirmDeleteServiceId === srv.id ? (
                          <div className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px]">
                            <span className="font-semibold text-red-800">{t('تأكيد الحذف؟', 'Confirm delete?')}</span>
                            <button
                              type="button"
                              onClick={() => deleteServiceMutation.mutate(srv.id)}
                              className="rounded bg-red-600 px-2 py-0.5 font-bold text-white"
                            >
                              {t('نعم', 'Yes')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteServiceId(null)}
                              className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700"
                            >
                              {t('لا', 'No')}
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteServiceId(srv.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                          >
                            <Trash2 className="h-3 w-3" />
                            <span>{t('حذف القسم', 'Delete Service')}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {t('اسم الخدمة (بالعربية)', 'Service Name (AR)')}
                        </label>
                        <input
                          required
                          value={serviceDraft.nameAr}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, nameAr: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">
                          {t('اسم الخدمة (بالإنجليزية)', 'Service Name (EN)')}
                        </label>
                        <input
                          required
                          dir="ltr"
                          value={serviceDraft.nameEn}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, nameEn: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">{t('الرمز', 'Code')}</label>
                        <input
                          required
                          dir="ltr"
                          value={serviceDraft.code}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, code: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">{t('طريقة التسعير', 'Pricing Method')}</label>
                        <select
                          value={serviceDraft.pricingMethod}
                          onChange={(e) =>
                            setServiceDraft((d) => d && { ...d, pricingMethod: e.target.value as PricingMethod })
                          }
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        >
                          {PRICING_METHOD_OPTIONS.map((pm) => (
                            <option key={pm} value={pm}>
                              {getPricingMethodLabel(pm, locale)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">{t('السعر الابتدائي (د.ع)', 'Base IQD')}</label>
                        <input
                          type="number"
                          min={0}
                          step={250}
                          value={serviceDraft.basePriceIqd}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, basePriceIqd: Number(e.target.value) })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">{t('مدة التجهيز (ساعة)', 'SLA Hours')}</label>
                        <input
                          type="number"
                          min={1}
                          value={serviceDraft.estimatedHours}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, estimatedHours: Number(e.target.value) })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">{t('وصف الخدمة (عربي)', 'Description (AR)')}</label>
                        <textarea
                          rows={2}
                          required
                          value={serviceDraft.descriptionAr}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, descriptionAr: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">{t('وصف الخدمة (إنجليزي)', 'Description (EN)')}</label>
                        <textarea
                          rows={2}
                          required
                          dir="ltr"
                          value={serviceDraft.descriptionEn}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, descriptionEn: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-slate-700">{t('الشروط والملاحظات', 'Terms & Notes')}</label>
                        <input
                          value={serviceDraft.termsAr}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, termsAr: e.target.value })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-700">{t('الترتيب', 'Sort Order')}</label>
                        <input
                          type="number"
                          min={0}
                          value={serviceDraft.sortOrder}
                          onChange={(e) => setServiceDraft((d) => d && { ...d, sortOrder: Number(e.target.value) })}
                          className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                        />
                      </div>
                      <div className="flex items-end">
                        <label className="flex w-full items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={serviceDraft.isActive}
                            onChange={(e) => setServiceDraft((d) => d && { ...d, isActive: e.target.checked })}
                          />
                          <span>{t('خدمة مفعّلة', 'Active Service')}</span>
                        </label>
                      </div>

                      <div className="sm:col-span-4 flex flex-wrap items-center gap-2">
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
                          <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
                          <span>
                            {serviceDraft.imageBase64
                              ? t('تم اختيار صورة جديدة', 'New Photo Selected')
                              : t('تغيير صورة الخدمة', 'Change Photo')}
                          </span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            className="hidden"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const enc = await readFileAsBase64(file);
                                setServiceDraft(
                                  (d) =>
                                    d && {
                                      ...d,
                                      imageMimeType: enc.mimeType,
                                      imageBase64: enc.base64Data,
                                      clearImage: false,
                                    },
                                );
                              } catch (err) {
                                setFeedback({
                                  type: 'err',
                                  text: err instanceof Error ? err.message : 'Invalid image',
                                });
                              }
                            }}
                          />
                        </label>
                        {srv.imageUrl && (
                          <button
                            type="button"
                            onClick={() =>
                              setServiceDraft(
                                (d) =>
                                  d && {
                                    ...d,
                                    clearImage: true,
                                    imageMimeType: undefined,
                                    imageBase64: undefined,
                                  },
                              )
                            }
                            className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            {serviceDraft.clearImage ? t('سيتم حذف الصورة', 'Image Will Clear') : t('إزالة الصورة', 'Remove Photo')}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingServiceId(null);
                          setServiceDraft(null);
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700"
                      >
                        {t('إلغاء', 'Cancel')}
                      </button>
                      <button
                        type="submit"
                        disabled={updateServiceMutation.isPending}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{t('حفظ تعديلات الخدمة', 'Save Service')}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Add Product Form inside this Section */}
                {addingItemForServiceId === srv.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      createItemMutation.mutate(srv.id);
                    }}
                    className="border-b border-emerald-100 bg-emerald-50/40 p-5 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-bold text-emerald-950">
                        {t('إضافة منتوج جديد داخل قسم:', 'Add New Product to:')} {srv.nameAr}
                      </h3>
                      <button
                        type="button"
                        onClick={() => setAddingItemForServiceId(null)}
                        aria-label={t('إغلاق نموذج إضافة منتوج', 'Close new product form')}
                        className="text-slate-500 hover:text-slate-800"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                      <input
                        required
                        placeholder={t('اسم المنتوج (عربي)', 'Product Name (AR)')}
                        value={newItem.nameAr}
                        onChange={(e) => setNewItem((p) => ({ ...p, nameAr: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        required
                        dir="ltr"
                        placeholder="Product Name (EN)"
                        value={newItem.nameEn}
                        onChange={(e) => setNewItem((p) => ({ ...p, nameEn: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <select
                        value={newItem.pricingMethod}
                        onChange={(e) => setNewItem((p) => ({ ...p, pricingMethod: e.target.value as PricingMethod }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        {PRICING_METHOD_OPTIONS.map((pm) => (
                          <option key={pm} value={pm}>
                            {getPricingMethodLabel(pm, locale)}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        required
                        min={0}
                        step={250}
                        placeholder={t('السعر د.ع', 'Price IQD')}
                        value={newItem.priceIqd}
                        onChange={(e) => setNewItem((p) => ({ ...p, priceIqd: Number(e.target.value) }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                      />
                      <input
                        required
                        placeholder={t('الوحدة (قطعة / زوج / م²)', 'Unit')}
                        value={newItem.unitLabelAr}
                        onChange={(e) => setNewItem((p) => ({ ...p, unitLabelAr: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
                      <input
                        placeholder={t('تفاصيل / وصف المنتوج (عربي)', 'Details (AR)')}
                        value={newItem.descriptionAr}
                        onChange={(e) => setNewItem((p) => ({ ...p, descriptionAr: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2"
                      />
                      <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
                        <ImagePlus className="h-4 w-4 text-blue-600" />
                        <span>{newItem.imageBase64 ? t('تم اختيار الصورة', 'Photo Ready') : t('صورة المنتوج', 'Attach Photo')}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            try {
                              const enc = await readFileAsBase64(file);
                              setNewItem((p) => ({ ...p, imageMimeType: enc.mimeType, imageBase64: enc.base64Data }));
                            } catch (err) {
                              setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Invalid image' });
                            }
                          }}
                        />
                      </label>
                    </div>
                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={newItem.requiresFabric}
                          onChange={(e) => setNewItem((p) => ({ ...p, requiresFabric: e.target.checked }))}
                        />
                        <span>{t('يتطلب اختيار قماش', 'Requires Fabric')}</span>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={newItem.requiresDimensions}
                          onChange={(e) => setNewItem((p) => ({ ...p, requiresDimensions: e.target.checked }))}
                        />
                        <span>{t('يتطلب أبعاد/مقاس', 'Requires Dimensions')}</span>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={newItem.requiresWeight}
                          onChange={(e) => setNewItem((p) => ({ ...p, requiresWeight: e.target.checked }))}
                        />
                        <span>{t('يتطلب وزن (كغم)', 'Requires Weight')}</span>
                      </label>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="submit"
                        disabled={createItemMutation.isPending}
                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        {t('حفظ المنتوج الجديد', 'Save Product')}
                      </button>
                    </div>
                  </form>
                )}

                {/* Products / Items inside this Service Section */}
                {!isCollapsed && (
                  <div className="p-5">
                    {sectionItems.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center text-xs text-slate-500">
                        {t('لا توجد منتجات مضافة داخل هذا القسم بعد — اضغط "إضافة منتوج للقسم" أعلاه.', 'No products in this section yet.')}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {sectionItems.map((item) => {
                          const isEditingItem = editingItemId === item.id && itemDraft !== null;
                          const isLinkingFabrics = linkingFabricsItemId === item.id;
                          const linkedFabrics = itemFabricsByItemId.get(item.id) ?? [];
                          const itemAvailKey = `item:${item.id}`;
                          const itemAvailBadge = formatAvailabilityBadge(availabilityByKey.get(itemAvailKey), t);
                          const isEditingItemAvail = editingQuickAvailKey === itemAvailKey;

                          return (
                            <div
                              key={item.id}
                              className={`rounded-xl border p-3.5 transition-colors ${
                                item.isActive ? 'border-slate-200 bg-white' : 'border-slate-200/70 bg-slate-50 opacity-75'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-3">
                                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                                    {item.imageUrl ? (
                                      <img
                                        src={item.imageUrl}
                                        alt={item.nameAr}
                                        className="h-full w-full object-cover"
                                      />
                                    ) : (
                                      <div className="flex h-full items-center justify-center text-[10px] text-slate-400">
                                        {t('صورة', 'Img')}
                                      </div>
                                    )}
                                    <label
                                      title={t('تغيير صورة المنتوج', 'Change product image')}
                                      className="absolute inset-0 flex cursor-pointer items-end justify-center bg-slate-950/0 opacity-0 transition-opacity hover:bg-slate-950/45 hover:opacity-100"
                                    >
                                      <span className="mb-1 rounded bg-white/95 px-1.5 py-0.5 text-[9px] font-bold text-slate-900">
                                        {t('تغيير', 'Edit')}
                                      </span>
                                      <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        className="hidden"
                                        onChange={(e) => void handleQuickItemPhoto(item.id, e.target.files?.[0])}
                                      />
                                    </label>
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <p className="text-sm font-bold text-slate-900">
                                        {locale === 'ar' ? item.nameAr : item.nameEn}
                                      </p>
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                                        {item.unitLabelAr} · {getPricingMethodLabel(item.pricingMethod || 'per_piece', locale)}
                                      </span>
                                      <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${itemAvailBadge.cls}`}>
                                        {itemAvailBadge.label}
                                      </span>
                                      {linkedFabrics.length > 0 && (
                                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-800">
                                          {linkedFabrics.length} {t('أقمشة مرتبطة', 'fabrics')}
                                        </span>
                                      )}
                                      {!item.isActive && (
                                        <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                                          {t('متوقف', 'Inactive')}
                                        </span>
                                      )}
                                    </div>
                                    {(locale === 'ar' ? item.descriptionAr : item.descriptionEn) && (
                                      <p className="mt-0.5 text-xs text-slate-500">
                                        {locale === 'ar' ? item.descriptionAr : item.descriptionEn}
                                      </p>
                                    )}
                                    <p className="mt-1 font-mono text-xs font-bold text-blue-700 tabular-nums">
                                      {item.pricingMethod === 'inspection' || item.priceIqd === 0
                                        ? t('يتطلب معاينة', 'Requires Inspection')
                                        : formatIqd(item.priceIqd, locale)}
                                      <span className="ms-2 font-normal text-slate-400">
                                        ({t('التكلفة:', 'Cost:')} {formatIqd(item.costIqd, locale)})
                                      </span>
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openFabricLinker(item)}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                                      isLinkingFabrics
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-800'
                                        : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-600'
                                    }`}
                                  >
                                    <Shirt className="h-3.5 w-3.5" />
                                    <span>{t('ربط الأقمشة', 'Fabrics')}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => setEditingQuickAvailKey(isEditingItemAvail ? null : itemAvailKey)}
                                    className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
                                  >
                                    <PauseCircle className="h-3.5 w-3.5" />
                                    <span>{t('التوفر', 'Status')}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => (isEditingItem ? setEditingItemId(null) : openItemEditor(item))}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                                      isEditingItem
                                        ? 'border-blue-600 bg-blue-50 text-blue-800'
                                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-600'
                                    }`}
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                    <span>{t('تعديل المنتوج', 'Edit Product')}</span>
                                  </button>

                                  {confirmDeleteItemId === item.id ? (
                                    <div className="flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-2.5 py-1 text-[11px]">
                                      <span className="font-semibold text-red-800">{t('حذف؟', 'Delete?')}</span>
                                      <button
                                        type="button"
                                        onClick={() => deleteItemMutation.mutate(item.id)}
                                        className="rounded bg-red-600 px-2 py-0.5 font-bold text-white"
                                      >
                                        {t('نعم', 'Yes')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteItemId(null)}
                                        className="rounded border border-slate-300 bg-white px-2 py-0.5 text-slate-700"
                                      >
                                        {t('لا', 'No')}
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteItemId(item.id)}
                                      aria-label={`حذف ${item.nameAr}`}
                                      className="rounded-xl border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>

                              {/* Quick Item Availability Panel */}
                              {isEditingItemAvail && (() => {
                                const draft = getAvailDraft('item', item.id);
                                return (
                                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 grid grid-cols-1 gap-3 sm:grid-cols-4">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-700">{t('الحالة', 'Status')}</label>
                                      <select
                                        value={draft.status}
                                        onChange={(e) => {
                                          const nextSt = e.target.value as AvailabilityStatus;
                                          updateAvailDraft('item', item.id, {
                                            status: nextSt,
                                            acceptOrders: nextSt === 'available' || nextSt === 'restricted',
                                            isVisible: nextSt !== 'unavailable',
                                          });
                                        }}
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                                      >
                                        <option value="available">{t('متاح', 'Available')}</option>
                                        <option value="paused">{t('متوقف مؤقتاً', 'Paused')}</option>
                                        <option value="restricted">{t('مقيّد بكمية', 'Restricted')}</option>
                                        <option value="unavailable">{t('غير متاح', 'Unavailable')}</option>
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-700">{t('حد أقصى', 'Max Qty')}</label>
                                      <input
                                        type="number"
                                        min={1}
                                        value={draft.maxQtyPerOrder}
                                        onChange={(e) => updateAvailDraft('item', item.id, { maxQtyPerOrder: e.target.value })}
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-700">{t('رسالة للعميل', 'Notice')}</label>
                                      <input
                                        value={draft.customerMessageAr}
                                        onChange={(e) => updateAvailDraft('item', item.id, { customerMessageAr: e.target.value })}
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                                      />
                                    </div>
                                    <div className="flex items-end justify-end gap-2">
                                      <button
                                        type="button"
                                        onClick={() => setEditingQuickAvailKey(null)}
                                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                                      >
                                        {t('إغلاق', 'Close')}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          saveAvailabilityMutation.mutate({
                                            entityType: 'item',
                                            entityId: item.id,
                                            draft,
                                          })
                                        }
                                        className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                                      >
                                        {t('حفظ', 'Save')}
                                      </button>
                                    </div>
                                  </div>
                                );
                              })()}

                              {/* Item-Fabrics Linker Drawer */}
                              {isLinkingFabrics && (
                                <div className="mt-4 rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <h4 className="text-xs font-bold text-indigo-950">
                                        {t('ربط الأقمشة بهذا المنتوج:', 'Link Fabrics to Product:')} {item.nameAr}
                                      </h4>
                                      <p className="text-[11px] text-slate-600">
                                        {t(
                                          'حدّد الأقمشة المتوافقة مع هذا المنتوج وفارق السعر الاختياري لكل قماش.',
                                          'Select supported fabrics and optional IQD price delta.',
                                        )}
                                      </p>
                                    </div>
                                    <label className="flex items-center gap-2 rounded-xl border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-950">
                                      <input
                                        type="checkbox"
                                        checked={fabricLinkRequires}
                                        onChange={(e) => setFabricLinkRequires(e.target.checked)}
                                      />
                                      <span>{t('إلزام العميل باختيار القماش', 'Require Fabric on Booking')}</span>
                                    </label>
                                  </div>

                                  <div className="max-h-64 overflow-y-auto grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                    {data.fabrics.map((f) => {
                                      const entry = fabricLinksDraft[f.id] ?? {
                                        selected: false,
                                        isRequired: false,
                                        priceDeltaIqd: 0,
                                        isActive: true,
                                      };
                                      return (
                                        <div
                                          key={f.id}
                                          className={`rounded-xl border p-2.5 text-xs ${
                                            entry.selected ? 'border-indigo-400 bg-white' : 'border-slate-200 bg-white/70'
                                          }`}
                                        >
                                          <label className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                                            <span className="flex items-center gap-2">
                                              <input
                                                type="checkbox"
                                                checked={entry.selected}
                                                onChange={(e) =>
                                                  setFabricLinksDraft((prev) => ({
                                                    ...prev,
                                                    [f.id]: { ...entry, selected: e.target.checked },
                                                  }))
                                                }
                                              />
                                              <span>{locale === 'ar' ? f.nameAr : f.nameEn}</span>
                                            </span>
                                            <span className="font-mono text-[10px] text-slate-400">{f.code}</span>
                                          </label>
                                          {entry.selected && (
                                            <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-100 pt-2">
                                              <label className="flex items-center gap-1 text-[11px] text-slate-600">
                                                <input
                                                  type="checkbox"
                                                  checked={entry.isRequired}
                                                  onChange={(e) =>
                                                    setFabricLinksDraft((prev) => ({
                                                      ...prev,
                                                      [f.id]: { ...entry, isRequired: e.target.checked },
                                                    }))
                                                  }
                                                />
                                                <span>{t('إلزامي', 'Required')}</span>
                                              </label>
                                              <div className="flex items-center gap-1">
                                                <span className="text-[10px] text-slate-500">{t('+د.ع:', '+IQD:')}</span>
                                                <input
                                                  type="number"
                                                  step={250}
                                                  value={entry.priceDeltaIqd}
                                                  onChange={(e) =>
                                                    setFabricLinksDraft((prev) => ({
                                                      ...prev,
                                                      [f.id]: { ...entry, priceDeltaIqd: Number(e.target.value) },
                                                    }))
                                                  }
                                                  className="w-20 rounded-lg border border-slate-200 px-2 py-1 font-mono text-[11px]"
                                                />
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>

                                  <div className="flex justify-end gap-2">
                                    <button
                                      type="button"
                                      onClick={() => setLinkingFabricsItemId(null)}
                                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                                    >
                                      {t('إلغاء', 'Cancel')}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={saveItemFabricsMutation.isPending}
                                      onClick={() => saveItemFabricsMutation.mutate(item.id)}
                                      className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                                    >
                                      {t('حفظ ربط الأقمشة', 'Save Linked Fabrics')}
                                    </button>
                                  </div>
                                </div>
                              )}

                              {/* Inline Full Product Editor */}
                              {isEditingItem && itemDraft && (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    updateItemMutation.mutate({
                                      itemId: item.id,
                                      payload: {
                                        serviceId: itemDraft.serviceId,
                                        nameAr: itemDraft.nameAr,
                                        nameEn: itemDraft.nameEn,
                                        descriptionAr: itemDraft.descriptionAr,
                                        descriptionEn: itemDraft.descriptionEn,
                                        unitLabelAr: itemDraft.unitLabelAr,
                                        pricingMethod: itemDraft.pricingMethod,
                                        requiresFabric: itemDraft.requiresFabric,
                                        requiresDimensions: itemDraft.requiresDimensions,
                                        requiresWeight: itemDraft.requiresWeight,
                                        priceIqd: itemDraft.priceIqd,
                                        costIqd: itemDraft.costIqd,
                                        sortOrder: itemDraft.sortOrder,
                                        isActive: itemDraft.isActive,
                                        ...(itemDraft.clearImage ? { clearImage: true } : {}),
                                        ...(itemDraft.imageMimeType && itemDraft.imageBase64
                                          ? {
                                              imageMimeType: itemDraft.imageMimeType,
                                              imageBase64: itemDraft.imageBase64,
                                            }
                                          : {}),
                                      },
                                    });
                                  }}
                                  className="mt-4 space-y-3 border-t border-slate-200 pt-4"
                                >
                                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('اسم المنتوج (عربي)', 'Product Name (AR)')}
                                      </label>
                                      <input
                                        required
                                        value={itemDraft.nameAr}
                                        onChange={(e) => setItemDraft((d) => d && { ...d, nameAr: e.target.value })}
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('اسم المنتوج (إنجليزي)', 'Product Name (EN)')}
                                      </label>
                                      <input
                                        required
                                        dir="ltr"
                                        value={itemDraft.nameEn}
                                        onChange={(e) => setItemDraft((d) => d && { ...d, nameEn: e.target.value })}
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('القسم التابع له', 'Service Section')}
                                      </label>
                                      <select
                                        value={itemDraft.serviceId}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, serviceId: Number(e.target.value) })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                                      >
                                        {data.services.map((opt) => (
                                          <option key={opt.id} value={opt.id}>
                                            {locale === 'ar' ? opt.nameAr : opt.nameEn}
                                          </option>
                                        ))}
                                      </select>
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('طريقة التسعير', 'Pricing Method')}
                                      </label>
                                      <select
                                        value={itemDraft.pricingMethod}
                                        onChange={(e) =>
                                          setItemDraft(
                                            (d) => d && { ...d, pricingMethod: e.target.value as PricingMethod },
                                          )
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                                      >
                                        {PRICING_METHOD_OPTIONS.map((pm) => (
                                          <option key={pm} value={pm}>
                                            {getPricingMethodLabel(pm, locale)}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('الوحدة', 'Unit Label')}
                                      </label>
                                      <input
                                        required
                                        value={itemDraft.unitLabelAr}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, unitLabelAr: e.target.value })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('سعر المنتوج (د.ع)', 'Price (IQD)')}
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        step={250}
                                        required
                                        value={itemDraft.priceIqd}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, priceIqd: Number(e.target.value) })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('التكلفة (د.ع)', 'Cost (IQD)')}
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        step={250}
                                        value={itemDraft.costIqd}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, costIqd: Number(e.target.value) })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('الترتيب', 'Sort Order')}
                                      </label>
                                      <input
                                        type="number"
                                        min={0}
                                        value={itemDraft.sortOrder}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, sortOrder: Number(e.target.value) })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                                      />
                                    </div>

                                    <div className="sm:col-span-4 flex flex-wrap gap-3">
                                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={itemDraft.isActive}
                                          onChange={(e) =>
                                            setItemDraft((d) => d && { ...d, isActive: e.target.checked })
                                          }
                                        />
                                        <span>{t('ظاهر ومفعّل للعملاء', 'Active for Customers')}</span>
                                      </label>
                                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={itemDraft.requiresFabric}
                                          onChange={(e) =>
                                            setItemDraft((d) => d && { ...d, requiresFabric: e.target.checked })
                                          }
                                        />
                                        <span>{t('يتطلب اختيار قماش', 'Requires Fabric')}</span>
                                      </label>
                                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={itemDraft.requiresDimensions}
                                          onChange={(e) =>
                                            setItemDraft((d) => d && { ...d, requiresDimensions: e.target.checked })
                                          }
                                        />
                                        <span>{t('يتطلب أبعاد/مقاس', 'Requires Dimensions')}</span>
                                      </label>
                                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                                        <input
                                          type="checkbox"
                                          checked={itemDraft.requiresWeight}
                                          onChange={(e) =>
                                            setItemDraft((d) => d && { ...d, requiresWeight: e.target.checked })
                                          }
                                        />
                                        <span>{t('يتطلب وزن (كغم)', 'Requires Weight')}</span>
                                      </label>
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('تفاصيل / وصف المنتوج (عربي)', 'Product Description (AR)')}
                                      </label>
                                      <textarea
                                        rows={2}
                                        value={itemDraft.descriptionAr}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, descriptionAr: e.target.value })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[11px] font-semibold text-slate-600">
                                        {t('تفاصيل / وصف المنتوج (إنجليزي)', 'Product Description (EN)')}
                                      </label>
                                      <textarea
                                        rows={2}
                                        dir="ltr"
                                        value={itemDraft.descriptionEn}
                                        onChange={(e) =>
                                          setItemDraft((d) => d && { ...d, descriptionEn: e.target.value })
                                        }
                                        className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                                      />
                                    </div>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
                                        <ImagePlus className="h-3.5 w-3.5 text-blue-600" />
                                        <span>
                                          {itemDraft.imageBase64
                                            ? t('تم اختيار صورة جديدة', 'New Image Selected')
                                            : t('تغيير / رفع صورة المنتوج', 'Upload / Change Photo')}
                                        </span>
                                        <input
                                          type="file"
                                          accept="image/jpeg,image/png,image/webp"
                                          className="hidden"
                                          onChange={async (e) => {
                                            const file = e.target.files?.[0];
                                            if (!file) return;
                                            try {
                                              const enc = await readFileAsBase64(file);
                                              setItemDraft(
                                                (d) =>
                                                  d && {
                                                    ...d,
                                                    imageMimeType: enc.mimeType,
                                                    imageBase64: enc.base64Data,
                                                    clearImage: false,
                                                  },
                                              );
                                            } catch (err) {
                                              setFeedback({
                                                type: 'err',
                                                text: err instanceof Error ? err.message : 'Invalid image',
                                              });
                                            }
                                          }}
                                        />
                                      </label>
                                      {item.imageUrl && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setItemDraft(
                                              (d) =>
                                                d && {
                                                  ...d,
                                                  clearImage: true,
                                                  imageMimeType: undefined,
                                                  imageBase64: undefined,
                                                },
                                            )
                                          }
                                          className="rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                                        >
                                          {itemDraft.clearImage
                                            ? t('سيتم حذف الصورة', 'Image Will Clear')
                                            : t('حذف الصورة', 'Clear Photo')}
                                        </button>
                                      )}
                                    </div>

                                    <div className="flex items-center gap-2">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingItemId(null);
                                          setItemDraft(null);
                                        }}
                                        className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                                      >
                                        {t('إلغاء', 'Cancel')}
                                      </button>
                                      <button
                                        type="submit"
                                        disabled={updateItemMutation.isPending}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                                      >
                                        <Check className="h-3.5 w-3.5" />
                                        <span>{t('حفظ تعديلات المنتوج', 'Save Product')}</span>
                                      </button>
                                    </div>
                                  </div>
                                </form>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      ) : activeTab === 'fabrics' ? (
        <div className="space-y-5">
          {(showAddFabric || editingFabricId !== null) && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveFabricMutation.mutate();
              }}
              className="rounded-2xl border border-blue-200 bg-white p-6 space-y-4 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold text-slate-950">
                  {editingFabricId ? t('تعديل القماش', 'Edit Fabric') : t('إضافة قماش جديد للمكتبة المركزية', 'Add New Fabric')}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setShowAddFabric(false);
                    setEditingFabricId(null);
                  }}
                  aria-label={t('إغلاق نموذج القماش', 'Close fabric form')}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('الرمز', 'Code')}</label>
                  <input
                    required
                    dir="ltr"
                    placeholder="e.g. NATURAL_SILK"
                    value={fabricForm.code}
                    onChange={(e) => setFabricForm((p) => ({ ...p, code: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('الاسم بالعربية', 'Name (AR)')}</label>
                  <input
                    required
                    value={fabricForm.nameAr}
                    onChange={(e) => setFabricForm((p) => ({ ...p, nameAr: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('الاسم بالإنجليزية', 'Name (EN)')}</label>
                  <input
                    required
                    dir="ltr"
                    value={fabricForm.nameEn}
                    onChange={(e) => setFabricForm((p) => ({ ...p, nameEn: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('التصنيف', 'Category')}</label>
                  <select
                    value={fabricForm.category}
                    onChange={(e) => setFabricForm((p) => ({ ...p, category: e.target.value as FabricCategory }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="natural">{t('أقمشة طبيعية', 'Natural')}</option>
                    <option value="synthetic">{t('أقمشة صناعية', 'Synthetic')}</option>
                    <option value="blended_special">{t('أقمشة مخلوطة وخاصة', 'Blended & Special')}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600">{t('ملاحظات العناية (عربي)', 'Care Notes (AR)')}</label>
                  <input
                    value={fabricForm.careNotesAr}
                    onChange={(e) => setFabricForm((p) => ({ ...p, careNotesAr: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex items-end gap-3">
                  <div className="flex-1">
                    <label className="block text-[11px] font-semibold text-slate-600">{t('الترتيب', 'Order')}</label>
                    <input
                      type="number"
                      min={0}
                      value={fabricForm.sortOrder}
                      onChange={(e) => setFabricForm((p) => ({ ...p, sortOrder: Number(e.target.value) }))}
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      checked={fabricForm.isActive}
                      onChange={(e) => setFabricForm((p) => ({ ...p, isActive: e.target.checked }))}
                    />
                    <span>{t('مفعّل', 'Active')}</span>
                  </label>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddFabric(false);
                    setEditingFabricId(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="submit"
                  disabled={saveFabricMutation.isPending}
                  className="rounded-xl bg-blue-600 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {t('حفظ القماش', 'Save Fabric')}
                </button>
              </div>
            </form>
          )}

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-100 bg-slate-50 text-[11px] text-slate-600">
                <tr>
                  <th className="px-4 py-3 text-start">{t('الرمز', 'Code')}</th>
                  <th className="px-4 py-3 text-start">{t('الاسم بالعربية', 'Name AR')}</th>
                  <th className="px-4 py-3 text-start">{t('الاسم بالإنجليزية', 'Name EN')}</th>
                  <th className="px-4 py-3 text-start">{t('التصنيف', 'Category')}</th>
                  <th className="px-4 py-3 text-start">{t('ملاحظات العناية', 'Care Notes')}</th>
                  <th className="px-4 py-3 text-start">{t('الحالة', 'Status')}</th>
                  <th className="px-4 py-3 text-end">{t('الإجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.fabrics.map((f) => (
                  <tr key={f.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{f.code}</td>
                    <td className="px-4 py-3 font-bold text-slate-900">{f.nameAr}</td>
                    <td className="px-4 py-3 text-slate-600" dir="ltr">
                      {f.nameEn}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {f.category === 'natural'
                          ? t('طبيعي', 'Natural')
                          : f.category === 'synthetic'
                            ? t('صناعي', 'Synthetic')
                            : t('مخلوط / خاص', 'Blended')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{f.careNotesAr || '—'}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          f.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {f.isActive ? t('مفعّل', 'Active') : t('معطّل', 'Disabled')}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowAddFabric(false);
                            setEditingFabricId(f.id);
                            setFabricForm({
                              code: f.code,
                              nameAr: f.nameAr,
                              nameEn: f.nameEn,
                              category: f.category,
                              careNotesAr: f.careNotesAr ?? '',
                              careNotesEn: f.careNotesEn ?? '',
                              isActive: f.isActive,
                              sortOrder: f.sortOrder,
                            });
                          }}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:border-blue-600"
                        >
                          {t('تعديل', 'Edit')}
                        </button>
                        {confirmDeleteFabricId === f.id ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px]">
                            <button
                              type="button"
                              onClick={() => deleteFabricMutation.mutate(f.id)}
                              className="font-bold text-red-700"
                            >
                              {t('تأكيد', 'Confirm')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFabricId(null)}
                              className="text-slate-600"
                            >
                              {t('إلغاء', 'No')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFabricId(f.id)}
                            aria-label={`حذف قماش ${f.nameAr}`}
                            className="rounded-lg border border-rose-200 p-1 text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Availability & Pauses Matrix Tab */
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-950">
              {t('التحكم في توفر أقسام الخدمات الرئيسية', 'Service Sections Availability')}
            </h2>
            <div className="space-y-3">
              {data.services.map((srv) => {
                const draft = getAvailDraft('service', srv.id);
                const badge = formatAvailabilityBadge(availabilityByKey.get(`service:${srv.id}`), t);
                return (
                  <div key={srv.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">
                          {locale === 'ar' ? srv.nameAr : srv.nameEn}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{srv.code}</span>
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <button
                        type="button"
                        disabled={saveAvailabilityMutation.isPending}
                        onClick={() =>
                          saveAvailabilityMutation.mutate({ entityType: 'service', entityId: srv.id, draft })
                        }
                        className="rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        {t('حفظ القسم', 'Save Section')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-5">
                      <select
                        value={draft.status}
                        onChange={(e) => {
                          const nextSt = e.target.value as AvailabilityStatus;
                          updateAvailDraft('service', srv.id, {
                            status: nextSt,
                            acceptOrders: nextSt === 'available' || nextSt === 'restricted',
                            isVisible: nextSt !== 'unavailable',
                          });
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      >
                        <option value="available">{t('متاح (available)', 'Available')}</option>
                        <option value="paused">{t('متوقف مؤقتاً (paused)', 'Paused')}</option>
                        <option value="restricted">{t('مقيّد بكمية (restricted)', 'Restricted')}</option>
                        <option value="unavailable">{t('غير متاح (unavailable)', 'Unavailable')}</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        placeholder={t('أقصى كمية/طلب', 'Max qty/order')}
                        value={draft.maxQtyPerOrder}
                        onChange={(e) => updateAvailDraft('service', srv.id, { maxQtyPerOrder: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                      <input
                        type="datetime-local"
                        dir="ltr"
                        value={draft.resumeAt}
                        onChange={(e) => updateAvailDraft('service', srv.id, { resumeAt: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                      />
                      <input
                        placeholder={t('سبب الإيقاف (داخلي)', 'Internal Reason')}
                        value={draft.pauseReasonAr}
                        onChange={(e) => updateAvailDraft('service', srv.id, { pauseReasonAr: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                      <input
                        placeholder={t('رسالة العميل', 'Customer Message')}
                        value={draft.customerMessageAr}
                        onChange={(e) => updateAvailDraft('service', srv.id, { customerMessageAr: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-950">
              {t('التحكم في توفر المنتجات الفردية', 'Individual Products Availability')}
            </h2>
            <div className="space-y-2.5">
              {data.items.map((item) => {
                const draft = getAvailDraft('item', item.id);
                const badge = formatAvailabilityBadge(availabilityByKey.get(`item:${item.id}`), t);
                const linkedCount = (itemFabricsByItemId.get(item.id) ?? []).length;
                const firstLinkedName = linkedCount
                  ? fabricById.get((itemFabricsByItemId.get(item.id) ?? [])[0].fabricId)?.nameAr
                  : null;
                return (
                  <div key={item.id} className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900">
                          {locale === 'ar' ? item.nameAr : item.nameEn}
                        </span>
                        <span className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                        {firstLinkedName && (
                          <span className="text-[10px] text-slate-500">
                            ({linkedCount} {t('أقمشة', 'fabrics')})
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={saveAvailabilityMutation.isPending}
                        onClick={() =>
                          saveAvailabilityMutation.mutate({ entityType: 'item', entityId: item.id, draft })
                        }
                        className="rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        {t('حفظ التوفر', 'Save')}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-5">
                      <select
                        value={draft.status}
                        onChange={(e) => {
                          const nextSt = e.target.value as AvailabilityStatus;
                          updateAvailDraft('item', item.id, {
                            status: nextSt,
                            acceptOrders: nextSt === 'available' || nextSt === 'restricted',
                            isVisible: nextSt !== 'unavailable',
                          });
                        }}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs"
                      >
                        <option value="available">{t('متاح', 'Available')}</option>
                        <option value="paused">{t('متوقف مؤقتاً', 'Paused')}</option>
                        <option value="restricted">{t('مقيّد بكمية', 'Restricted')}</option>
                        <option value="unavailable">{t('غير متاح', 'Unavailable')}</option>
                      </select>
                      <input
                        type="number"
                        min={1}
                        placeholder={t('أقصى كمية', 'Max qty')}
                        value={draft.maxQtyPerOrder}
                        onChange={(e) => updateAvailDraft('item', item.id, { maxQtyPerOrder: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs"
                      />
                      <input
                        type="datetime-local"
                        dir="ltr"
                        value={draft.resumeAt}
                        onChange={(e) => updateAvailDraft('item', item.id, { resumeAt: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 font-mono text-xs"
                      />
                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={draft.acceptOrders}
                          onChange={(e) => updateAvailDraft('item', item.id, { acceptOrders: e.target.checked })}
                        />
                        <span>{t('يقبل الحجز', 'Accept Orders')}</span>
                      </label>
                      <input
                        placeholder={t('رسالة توضيحية للعميل', 'Customer notice')}
                        value={draft.customerMessageAr}
                        onChange={(e) => updateAvailDraft('item', item.id, { customerMessageAr: e.target.value })}
                        className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
