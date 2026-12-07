import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, ImagePlus, Plus, Sparkles, Upload } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { formatIqd } from '../../utils/domainRules.ts';

interface ServicesPayload {
  services: Array<{
    id: number;
    code: string;
    nameAr: string;
    nameEn: string;
    descriptionAr: string;
    imageUrl: string | null;
    pricingMethod: string;
    basePriceIqd: number;
    estimatedHours: number;
    isActive: boolean;
  }>;
  items: Array<{
    id: number;
    serviceId: number;
    nameAr: string;
    nameEn: string;
    unitLabelAr: string;
    imageUrl: string | null;
    priceIqd: number;
    costIqd: number;
    isActive: boolean;
  }>;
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

  const [serviceDrafts, setServiceDrafts] = useState<
    Record<number, { basePriceIqd?: number; estimatedHours?: number }>
  >({});
  const [editingPrice, setEditingPrice] = useState<Record<number, number>>({});
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showAddItem, setShowAddItem] = useState(false);

  const [newSrv, setNewSrv] = useState({
    code: '',
    nameAr: '',
    nameEn: '',
    descriptionAr: '',
    descriptionEn: '',
    pricingMethod: 'per_piece' as 'per_piece' | 'per_kg' | 'per_sqm' | 'flat',
    basePriceIqd: 2500,
    estimatedHours: 48,
    imageMimeType: undefined as string | undefined,
    imageBase64: undefined as string | undefined,
  });

  const [newItem, setNewItem] = useState({
    serviceId: 0,
    nameAr: '',
    nameEn: '',
    unitLabelAr: 'قطعة',
    priceIqd: 3000,
    imageMimeType: undefined as string | undefined,
    imageBase64: undefined as string | undefined,
  });

  const { data, isLoading } = useQuery<ServicesPayload>({
    queryKey: ['admin-services'],
    queryFn: () => apiRequest<ServicesPayload>('/api/admin/services', { requireAuthToken: true }),
  });

  const updateServiceMutation = useMutation({
    mutationFn: ({
      serviceId,
      payload,
    }: {
      serviceId: number;
      payload: Record<string, unknown>;
    }) =>
      apiRequest(`/api/admin/services/${serviceId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: (_data, vars) => {
      setUploadError(null);
      setServiceDrafts((prev) => {
        const copy = { ...prev };
        delete copy[vars.serviceId];
        return copy;
      });
      void qc.invalidateQueries({ queryKey: ['admin-services'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
    onError: (err: unknown) => {
      setUploadError(err instanceof Error ? err.message : t('تعذر تحديث الخدمة', 'Update failed'));
    },
  });

  const updateItemMutation = useMutation({
    mutationFn: ({
      itemId,
      payload,
    }: {
      itemId: number;
      payload: Record<string, unknown>;
    }) =>
      apiRequest(`/api/admin/services/items/${itemId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: () => {
      setUploadError(null);
      void qc.invalidateQueries({ queryKey: ['admin-services'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
    onError: (err: unknown) => {
      setUploadError(err instanceof Error ? err.message : t('تعذر تحديث القطعة', 'Item update failed'));
    },
  });

  const createServiceMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/services', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(newSrv),
      }),
    onSuccess: () => {
      setShowAdd(false);
      setNewSrv({
        code: '',
        nameAr: '',
        nameEn: '',
        descriptionAr: '',
        descriptionEn: '',
        pricingMethod: 'per_piece',
        basePriceIqd: 2500,
        estimatedHours: 48,
        imageMimeType: undefined,
        imageBase64: undefined,
      });
      void qc.invalidateQueries({ queryKey: ['admin-services'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
  });

  const createItemMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/services/${newItem.serviceId || data?.services[0]?.id}/items`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          nameAr: newItem.nameAr,
          nameEn: newItem.nameEn,
          unitLabelAr: newItem.unitLabelAr,
          priceIqd: newItem.priceIqd,
          imageMimeType: newItem.imageMimeType,
          imageBase64: newItem.imageBase64,
        }),
      }),
    onSuccess: () => {
      setShowAddItem(false);
      setNewItem({
        serviceId: 0,
        nameAr: '',
        nameEn: '',
        unitLabelAr: 'قطعة',
        priceIqd: 3000,
        imageMimeType: undefined,
        imageBase64: undefined,
      });
      void qc.invalidateQueries({ queryKey: ['admin-services'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
  });

  const handleServiceImageSelect = async (serviceId: number, file?: File) => {
    if (!file) return;
    try {
      const encoded = await readFileAsBase64(file);
      updateServiceMutation.mutate({
        serviceId,
        payload: {
          imageMimeType: encoded.mimeType,
          imageBase64: encoded.base64Data,
        },
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t('صورة غير صالحة', 'Invalid image'));
    }
  };

  const handleItemImageSelect = async (itemId: number, file?: File) => {
    if (!file) return;
    try {
      const encoded = await readFileAsBase64(file);
      updateItemMutation.mutate({
        itemId,
        payload: {
          imageMimeType: encoded.mimeType,
          imageBase64: encoded.base64Data,
        },
      });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : t('صورة غير صالحة', 'Invalid image'));
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('إدارة الخدمات والقطع والأسعار والصور', 'Services, Garments, IQD Pricing & Images')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'تعديل أسعار الخدمات والقطع بالدينار العراقي وإرفاق صور واضحة لتمييز كل خدمة عند الحجز.',
              'Configure service tiers, garment IQD prices, and upload clear service/item images for customers.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setShowAddItem((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
          >
            <Plus className="h-4 w-4 text-blue-600" />
            <span>{t('إضافة قطعة / بند', 'New Garment Item')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>{t('إضافة خدمة جديدة', 'New Service')}</span>
          </button>
        </div>
      </div>

      {uploadError && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          {uploadError}
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createServiceMutation.mutate();
          }}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-950">
            {t('إضافة خدمة جديدة وإرفاق صورتها', 'Create New Service with Image')}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <input
              required
              dir="ltr"
              placeholder="CODE (e.g. THOBE_CARE)"
              value={newSrv.code}
              onChange={(e) => setNewSrv((p) => ({ ...p, code: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <input
              required
              placeholder={t('الاسم بالعربية', 'Arabic Name')}
              value={newSrv.nameAr}
              onChange={(e) => setNewSrv((p) => ({ ...p, nameAr: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder="English Name"
              value={newSrv.nameEn}
              onChange={(e) => setNewSrv((p) => ({ ...p, nameEn: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              required
              placeholder={t('الوصف بالعربية', 'Arabic Description')}
              value={newSrv.descriptionAr}
              onChange={(e) => setNewSrv((p) => ({ ...p, descriptionAr: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm sm:col-span-2"
            />
            <input
              required
              placeholder="English Description"
              value={newSrv.descriptionEn}
              onChange={(e) => setNewSrv((p) => ({ ...p, descriptionEn: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <input
              type="number"
              min={0}
              placeholder={t('السعر الأساسي', 'Base Price IQD')}
              value={newSrv.basePriceIqd}
              onChange={(e) => setNewSrv((p) => ({ ...p, basePriceIqd: Number(e.target.value) }))}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <input
              type="number"
              min={1}
              placeholder={t('ساعات التجهيز', 'Est. Hours')}
              value={newSrv.estimatedHours}
              onChange={(e) => setNewSrv((p) => ({ ...p, estimatedHours: Number(e.target.value) }))}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
              <ImagePlus className="h-4 w-4 text-blue-600" />
              <span>{newSrv.imageBase64 ? t('تم اختيار صورة', 'Image Ready') : t('إرفاق صورة للخدمة', 'Attach Service Image')}</span>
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
                    setUploadError(err instanceof Error ? err.message : 'Invalid image');
                  }
                }}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={createServiceMutation.isPending}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              {t('حفظ الخدمة', 'Save Service')}
            </button>
          </div>
        </form>
      )}

      {showAddItem && data && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createItemMutation.mutate();
          }}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-950">
            {t('إضافة قطعة جديدة مع السعر والصورة', 'Add Garment Item with Price & Image')}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-5">
            <select
              value={newItem.serviceId || data.services[0]?.id || 0}
              onChange={(e) => setNewItem((p) => ({ ...p, serviceId: Number(e.target.value) }))}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
            >
              {data.services.map((s) => (
                <option key={s.id} value={s.id}>
                  {locale === 'ar' ? s.nameAr : s.nameEn}
                </option>
              ))}
            </select>
            <input
              required
              placeholder={t('اسم القطعة (مثال: دشداشة)', 'Item Name (AR)')}
              value={newItem.nameAr}
              onChange={(e) => setNewItem((p) => ({ ...p, nameAr: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              required
              placeholder="Item Name (EN)"
              value={newItem.nameEn}
              onChange={(e) => setNewItem((p) => ({ ...p, nameEn: e.target.value }))}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="number"
              required
              min={0}
              step={250}
              value={newItem.priceIqd}
              onChange={(e) => setNewItem((p) => ({ ...p, priceIqd: Number(e.target.value) }))}
              className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
            <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600">
              <ImagePlus className="h-4 w-4 text-blue-600" />
              <span>{newItem.imageBase64 ? t('تم إرفاق صورة', 'Attached') : t('صورة القطعة', 'Item Photo')}</span>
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
                    setUploadError(err instanceof Error ? err.message : 'Invalid image');
                  }
                }}
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              disabled={createItemMutation.isPending}
              className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t('إضافة القطعة', 'Create Item')}
            </button>
          </div>
        </form>
      )}

      {isLoading || !data ? (
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : (
        <div className="space-y-6">
          {/* Services Grid with Image Upload & Inline Base Price Edit */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.services.map((srv) => {
              const draft = serviceDrafts[srv.id] ?? {};
              const priceDraft = draft.basePriceIqd ?? srv.basePriceIqd;
              const hoursDraft = draft.estimatedHours ?? srv.estimatedHours;
              const isDirty = priceDraft !== srv.basePriceIqd || hoursDraft !== srv.estimatedHours;

              return (
                <div key={srv.id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="relative h-36 bg-slate-100">
                    {srv.imageUrl ? (
                      <img
                        src={srv.imageUrl}
                        alt={srv.nameAr}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs text-slate-400">
                        {t('لا توجد صورة للخدمة', 'No service image')}
                      </div>
                    )}
                    <label className="absolute bottom-2 end-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-blue-700">
                      <Upload className="h-3 w-3" />
                      <span>{t('تغيير / إرفاق صورة', 'Upload Image')}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="hidden"
                        onChange={(e) => void handleServiceImageSelect(srv.id, e.target.files?.[0])}
                      />
                    </label>
                  </div>

                  <div className="p-5 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-[11px] font-semibold text-blue-700">{srv.code}</span>
                        <h2 className="mt-0.5 text-base font-bold text-slate-950">
                          {locale === 'ar' ? srv.nameAr : srv.nameEn}
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          updateServiceMutation.mutate({
                            serviceId: srv.id,
                            payload: { isActive: !srv.isActive },
                          })
                        }
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                          srv.isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                        }`}
                      >
                        {srv.isActive ? t('مفعلة', 'Active') : t('متوقفة', 'Inactive')}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block text-[11px] text-slate-500">
                          {t('السعر الأساسي (د.ع)', 'Base Price (IQD)')}
                        </label>
                        <input
                          type="number"
                          min={0}
                          step={250}
                          value={priceDraft}
                          onChange={(e) =>
                            setServiceDrafts((prev) => ({
                              ...prev,
                              [srv.id]: { ...prev[srv.id], basePriceIqd: Number(e.target.value) },
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-500">
                          {t('مدة التجهيز (ساعة)', 'SLA (Hours)')}
                        </label>
                        <input
                          type="number"
                          min={1}
                          value={hoursDraft}
                          onChange={(e) =>
                            setServiceDrafts((prev) => ({
                              ...prev,
                              [srv.id]: { ...prev[srv.id], estimatedHours: Number(e.target.value) },
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <span className="font-mono text-xs font-bold text-slate-700 tabular-nums">
                        {formatIqd(srv.basePriceIqd, locale)}
                      </span>
                      <button
                        type="button"
                        disabled={!isDirty || updateServiceMutation.isPending}
                        onClick={() =>
                          updateServiceMutation.mutate({
                            serviceId: srv.id,
                            payload: { basePriceIqd: priceDraft, estimatedHours: hoursDraft },
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white disabled:opacity-30 hover:bg-blue-700"
                      >
                        <Check className="h-3 w-3" />
                        <span>{t('حفظ السعر', 'Save Price')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Items Pricing Table with Image Attachment */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <Sparkles className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-950">
                {t('تسعير وصور القطع التفصيلية (تعديل مباشر)', 'Garment Item Price & Photo List')}
              </h2>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start font-semibold">{t('الصورة', 'Image')}</th>
                    <th className="py-2 text-start font-semibold">{t('القطعة', 'Garment Item')}</th>
                    <th className="py-2 text-start font-semibold">{t('الوحدة', 'Unit')}</th>
                    <th className="py-2 text-end font-semibold">{t('السعر (د.ع)', 'Price (IQD)')}</th>
                    <th className="py-2 text-end font-semibold">{t('حفظ', 'Update')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((item) => {
                    const draft = editingPrice[item.id] ?? item.priceIqd;
                    const dirty = draft !== item.priceIqd;
                    return (
                      <tr key={item.id} className="border-b border-slate-100">
                        <td className="py-2.5">
                          <div className="flex items-center gap-2">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.nameAr}
                                className="h-10 w-10 rounded-lg border border-slate-200 object-cover"
                              />
                            ) : (
                              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50 text-[10px] text-slate-400">
                                —
                              </div>
                            )}
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-blue-600">
                              <ImagePlus className="h-3 w-3 text-blue-600" />
                              <span>{t('إرفاق صورة', 'Photo')}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="hidden"
                                onChange={(e) => void handleItemImageSelect(item.id, e.target.files?.[0])}
                              />
                            </label>
                          </div>
                        </td>
                        <td className="py-2.5 font-semibold text-slate-900">
                          {locale === 'ar' ? item.nameAr : item.nameEn}
                        </td>
                        <td className="py-2.5 text-slate-600">{item.unitLabelAr}</td>
                        <td className="py-2.5 text-end">
                          <input
                            type="number"
                            min={0}
                            step={250}
                            value={draft}
                            onChange={(e) =>
                              setEditingPrice((p) => ({ ...p, [item.id]: Number(e.target.value) }))
                            }
                            className="w-28 rounded-lg border border-slate-200 px-2.5 py-1 text-end font-mono tabular-nums"
                          />
                        </td>
                        <td className="py-2.5 text-end">
                          <button
                            type="button"
                            disabled={!dirty || updateItemMutation.isPending}
                            onClick={() =>
                              updateItemMutation.mutate({
                                itemId: item.id,
                                payload: { priceIqd: draft },
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1 text-[11px] font-semibold text-white disabled:opacity-30 hover:bg-blue-700"
                          >
                            <Check className="h-3 w-3" />
                            <span>{t('تحديث السعر', 'Save')}</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
