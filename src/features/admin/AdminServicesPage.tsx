import React, { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Edit3,
  ImagePlus,
  Layers,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { formatIqd } from '../../utils/domainRules.ts';

interface ServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  imageUrl: string | null;
  pricingMethod: 'per_piece' | 'per_kg' | 'per_sqm' | 'flat';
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
  imageUrl: string | null;
  priceIqd: number;
  costIqd: number;
  sortOrder: number;
  isActive: boolean;
}

interface ServicesPayload {
  services: ServiceRow[];
  items: ServiceItemRow[];
}

interface ServiceEditDraft {
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  termsAr: string;
  pricingMethod: 'per_piece' | 'per_kg' | 'per_sqm' | 'flat';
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
  priceIqd: number;
  costIqd: number;
  sortOrder: number;
  isActive: boolean;
  imageMimeType?: string;
  imageBase64?: string;
  clearImage?: boolean;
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

export const AdminServicesPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [showAddService, setShowAddService] = useState(false);
  const [addingItemForServiceId, setAddingItemForServiceId] = useState<number | null>(null);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceDraft, setServiceDraft] = useState<ServiceEditDraft | null>(null);
  const [editingItemId, setEditingItemId] = useState<number | null>(null);
  const [itemDraft, setItemDraft] = useState<ItemEditDraft | null>(null);
  const [collapsedSections, setCollapsedSections] = useState<Record<number, boolean>>({});
  const [confirmDeleteServiceId, setConfirmDeleteServiceId] = useState<number | null>(null);
  const [confirmDeleteItemId, setConfirmDeleteItemId] = useState<number | null>(null);

  const [newSrv, setNewSrv] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    termsAr: '',
    pricingMethod: 'per_piece' as 'per_piece' | 'per_kg' | 'per_sqm' | 'flat',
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

  const invalidateCatalog = () => {
    void qc.invalidateQueries({ queryKey: ['admin-services'] });
    void qc.invalidateQueries({ queryKey: ['public-services'] });
  };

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
      priceIqd: item.priceIqd,
      costIqd: item.costIqd,
      sortOrder: item.sortOrder ?? 0,
      isActive: item.isActive,
    });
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
            {t('إدارة الخدمات والأقسام والمنتجات والأسعار', 'Services, Sections, Products & IQD Pricing')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'عدّل اسم كل خدمة، صورتها، ووصفها، وأدر المنتجات داخل كل قسم بتغيير اسم المنتوج وصورته وسعره وكامل تفاصيله.',
              'Edit every service section name, photo, and details, plus manage every product inside each section.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddService((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          <span>{t('إضافة قسم خدمة جديد', 'New Service Section')}</span>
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
            <button type="button" onClick={() => setShowAddService(false)} className="text-slate-400 hover:text-slate-700">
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
            <div>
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

      {isLoading || !data ? (
        <div className="h-44 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <div className="space-y-6">
          {data.services.map((srv) => {
            const sectionItems = itemsByServiceId.get(srv.id) ?? [];
            const isEditingService = editingServiceId === srv.id && serviceDraft !== null;
            const isCollapsed = collapsedSections[srv.id] ?? false;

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
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            srv.isActive
                              ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border border-slate-200 bg-slate-100 text-slate-500'
                          }`}
                        >
                          {srv.isActive ? t('خدمة مفعّلة', 'Active') : t('متوقفة', 'Inactive')}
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
                      <p className="mt-0.5 text-xs text-slate-600 max-w-2xl">
                        {locale === 'ar' ? srv.descriptionAr : srv.descriptionEn}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-4 text-[11px] text-slate-500">
                        <span>
                          {t('السعر الابتدائي:', 'Base Price:')}{' '}
                          <strong className="font-mono text-slate-900">{formatIqd(srv.basePriceIqd, locale)}</strong>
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
                      <span>{t('تعديل اسم وتفاصيل الخدمة', 'Edit Service Details')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        updateServiceMutation.mutate({
                          serviceId: srv.id,
                          payload: { isActive: !srv.isActive },
                        })
                      }
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      {srv.isActive ? t('إيقاف', 'Disable') : t('تفعيل', 'Enable')}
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

                      <div className="sm:col-span-2 flex flex-wrap items-end gap-2">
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
                      <input
                        required
                        placeholder={t('الوحدة (قطعة / طقم / زوج)', 'Unit')}
                        value={newItem.unitLabelAr}
                        onChange={(e) => setNewItem((p) => ({ ...p, unitLabelAr: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                      />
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
                        placeholder={t('تفاصيل / وصف المنتوج (عربي)', 'Details (AR)')}
                        value={newItem.descriptionAr}
                        onChange={(e) => setNewItem((p) => ({ ...p, descriptionAr: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:col-span-2"
                      />
                      <input
                        dir="ltr"
                        placeholder="Product Details (EN)"
                        value={newItem.descriptionEn}
                        onChange={(e) => setNewItem((p) => ({ ...p, descriptionEn: e.target.value }))}
                        className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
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
                          return (
                            <div
                              key={item.id}
                              className={`rounded-xl border p-3.5 transition-colors ${
                                item.isActive ? 'border-slate-200 bg-white' : 'border-slate-200/70 bg-slate-50 opacity-75'
                              }`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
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
                                        {item.unitLabelAr}
                                      </span>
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
                                      {formatIqd(item.priceIqd, locale)}
                                      <span className="ms-2 font-normal text-slate-400">
                                        ({t('التكلفة:', 'Cost:')} {formatIqd(item.costIqd, locale)})
                                      </span>
                                    </p>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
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
                                    <span>{t('تعديل المنتوج وكل تفاصيله', 'Edit Product')}</span>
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
                                  className="mt-4 border-t border-slate-200 pt-4 space-y-3"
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
                                    <div className="flex items-end">
                                      <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 w-full">
                                        <input
                                          type="checkbox"
                                          checked={itemDraft.isActive}
                                          onChange={(e) =>
                                            setItemDraft((d) => d && { ...d, isActive: e.target.checked })
                                          }
                                        />
                                        <span>{t('ظاهر ومفعّل للعملاء', 'Active for Customers')}</span>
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
      )}
    </PageTransition>
  );
};
