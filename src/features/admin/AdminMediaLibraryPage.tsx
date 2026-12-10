import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ImagePlus,
  Sparkles,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';

interface MediaAssetRow {
  id: string;
  serviceId: number;
  serviceItemId: number | null;
  fabricId: number | null;
  titleAr: string;
  titleEn: string;
  publicUrl: string;
  sourceType: string;
  promptUsed: string | null;
  isDefault: boolean;
  isActive: boolean;
  serviceNameAr: string | null;
  itemNameAr: string | null;
  fabricNameAr: string | null;
}

interface MediaLibraryPayload {
  assets: MediaAssetRow[];
  services: Array<{ id: number; nameAr: string; nameEn: string; code: string }>;
  items: Array<{ id: number; serviceId: number; nameAr: string; nameEn: string }>;
  fabrics: Array<{ id: number; nameAr: string; nameEn: string; code: string }>;
  missingCombinations: Array<{
    serviceId: number;
    serviceNameAr: string;
    serviceItemId: number;
    itemNameAr: string;
    fabricId: number | null;
    fabricNameAr: string;
  }>;
  prompts: Array<{
    id: string;
    serviceCode: string;
    serviceTitleAr: string;
    itemLabelAr: string;
    fabricLabelAr: string;
    promptEn: string;
  }>;
  nanoBananaModel: string;
  geminiConfigured: boolean;
}

export const AdminMediaLibraryPage: React.FC = () => {
  const { t } = useI18n();
  const qc = useQueryClient();

  const [viewTab, setViewTab] = useState<'gallery' | 'missing' | 'studio'>('gallery');
  const [filterServiceId, setFilterServiceId] = useState<number | 'all'>('all');
  const [defaultOnly, setDefaultOnly] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);

  // Target binding form (shared for Upload & Nano Banana)
  const [serviceId, setServiceId] = useState<number | ''>('');
  const [serviceItemId, setServiceItemId] = useState<number | ''>('');
  const [fabricId, setFabricId] = useState<number | ''>('');
  const [titleAr, setTitleAr] = useState('');
  const [prompt, setPrompt] = useState('');
  const [uploadMime, setUploadMime] = useState<'image/jpeg' | 'image/png' | 'image/webp' | null>(null);
  const [uploadBase64, setUploadBase64] = useState<string | null>(null);

  const { data, isLoading } = useQuery<MediaLibraryPayload>({
    queryKey: ['admin-media-library'],
    queryFn: () => apiRequest<MediaLibraryPayload>('/api/admin/media-assets', { requireAuthToken: true }),
  });

  const filteredItemsForService = useMemo(() => {
    const all = data?.items ?? [];
    if (!serviceId) return all;
    return all.filter((i) => i.serviceId === Number(serviceId));
  }, [data?.items, serviceId]);

  const filteredAssets = useMemo(() => {
    const all = data?.assets ?? [];
    return all.filter((a) => {
      if (filterServiceId !== 'all' && a.serviceId !== filterServiceId) return false;
      if (defaultOnly && !a.isDefault) return false;
      return true;
    });
  }, [data?.assets, filterServiceId, defaultOnly]);

  const uploadMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/media-assets/upload', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          serviceId: Number(serviceId),
          serviceItemId: serviceItemId ? Number(serviceItemId) : null,
          fabricId: fabricId ? Number(fabricId) : null,
          titleAr,
          mimeType: uploadMime,
          base64Data: uploadBase64,
          promptUsed: prompt || null,
          isDefault: true,
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم رفع الصورة وربطها بالخدمة/القطعة/القماش بنجاح.', 'Asset uploaded and linked.'));
      setUploadBase64(null);
      setUploadMime(null);
      setTitleAr('');
      void qc.invalidateQueries({ queryKey: ['admin-media-library'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const generateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/media-assets/generate', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          serviceId: Number(serviceId),
          serviceItemId: serviceItemId ? Number(serviceItemId) : null,
          fabricId: fabricId ? Number(fabricId) : null,
          titleAr: titleAr || 'صورة مولدة بـ Nano Banana',
          prompt,
          aspectRatio: '4:3',
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم توليد الصورة عبر Nano Banana وحفظها في المكتبة بنجاح.', 'Generated and saved via Nano Banana.'));
      void qc.invalidateQueries({ queryKey: ['admin-media-library'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const setDefaultMutation = useMutation({
    mutationFn: (assetId: string) =>
      apiRequest(`/api/admin/media-assets/${assetId}`, {
        method: 'PATCH',
        requireAuthToken: true,
        body: JSON.stringify({ isDefault: true }),
      }),
    onSuccess: () => {
      setFeedback(t('تم تعيين الصورة كافتراضية لهذا البند/القماش.', 'Default asset updated.'));
      void qc.invalidateQueries({ queryKey: ['admin-media-library'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (assetId: string) =>
      apiRequest(`/api/admin/media-assets/${assetId}`, {
        method: 'DELETE',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تم حذف الأصل البصري.', 'Asset deleted.'));
      void qc.invalidateQueries({ queryKey: ['admin-media-library'] });
      void qc.invalidateQueries({ queryKey: ['public-services'] });
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFeedback(t('الصيغ المسموحة فقط: JPG / PNG / WEBP', 'Only JPG/PNG/WEBP supported'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadMime(file.type as 'image/jpeg' | 'image/png' | 'image/webp');
        setUploadBase64(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const prefillSlot = (slot: {
    serviceId: number;
    serviceItemId: number;
    fabricId: number | null;
    itemNameAr: string;
    fabricNameAr: string;
  }) => {
    setServiceId(slot.serviceId);
    setServiceItemId(slot.serviceItemId);
    setFabricId(slot.fabricId ?? '');
    setTitleAr(`${slot.itemNameAr} — ${slot.fabricNameAr}`);
    setPrompt(
      `Clean editorial studio garment photography for Ghayma Laundry: ${slot.itemNameAr} (${slot.fabricNameAr}), soft neutral off-white background, crisp natural fabric texture, no text, no watermarks.`,
    );
    setViewTab('studio');
  };

  const copyPrompt = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPromptId(id);
      window.setTimeout(() => setCopiedPromptId(null), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-950">
            {t('مكتبة الأصول البصرية واستوديو Nano Banana', 'Visual Assets Library & Nano Banana Studio')}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'ربط صور احترافية بكل خدمة وقطعة ونوع قماش لعرضها ديناميكياً في صفحة الحجز والأسعار.',
              'Manage service, garment item, and fabric-specific photos stored persistently without Base64 DB bloat.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap gap-2 text-xs">
          {[
            { id: 'gallery', label: t(`المكتبة (${data?.assets.length ?? 0})`, `Gallery (${data?.assets.length ?? 0})`) },
            {
              id: 'missing',
              label: t(
                `التركيبات الناقصة (${data?.missingCombinations.length ?? 0})`,
                `Missing Slots (${data?.missingCombinations.length ?? 0})`,
              ),
            },
            { id: 'studio', label: t('رفع صورة / استوديو Nano Banana', 'Upload & Nano Banana Studio') },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setViewTab(tab.id as typeof viewTab)}
              className={`rounded-xl px-3.5 py-2 font-semibold transition-colors ${
                viewTab === tab.id
                  ? 'bg-blue-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Coverage Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <p className="text-slate-500">{t('إجمالي الصور المحفوظة', 'Stored Visual Assets')}</p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-950 tabular-nums">
            {data?.assets.length ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 text-xs">
          <p className="text-amber-800">{t('تركيبات قطعة × قماش تحتاج صورة مخصصة', 'Item × Fabric Missing Slots')}</p>
          <p className="mt-1 font-mono text-2xl font-bold text-amber-950 tabular-nums">
            {data?.missingCombinations.length ?? 0}
          </p>
        </div>
        <div
          className={`rounded-2xl border p-4 text-xs ${
            data?.geminiConfigured
              ? 'border-emerald-200 bg-emerald-50/50'
              : 'border-slate-200 bg-white'
          }`}
        >
          <p className="font-bold text-slate-900">
            Nano Banana ({data?.nanoBananaModel || 'gemini-3.1-flash-lite-image'})
          </p>
          <p className="mt-1 text-slate-600">
            {data?.geminiConfigured
              ? t('مفتاح GEMINI_API_KEY مفعّل للتوليد المباشر', 'GEMINI_API_KEY configured for live generation')
              : t('الرفع اليدوي + مكتبة البرومبتات جاهزة (أضف GEMINI_API_KEY للتوليد المباشر)', 'Upload + Prompt catalog ready (set GEMINI_API_KEY for live generation)')}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
          {feedback}
        </div>
      )}

      {/* TAB 1: GALLERY */}
      {viewTab === 'gallery' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterServiceId('all')}
                className={`rounded-lg px-3 py-1.5 font-semibold ${
                  filterServiceId === 'all' ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
                }`}
              >
                {t('جميع الأقسام', 'All Services')}
              </button>
              {(data?.services ?? []).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setFilterServiceId(s.id)}
                  className={`rounded-lg px-3 py-1.5 font-semibold ${
                    filterServiceId === s.id ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-700'
                  }`}
                >
                  {s.nameAr}
                </button>
              ))}
            </div>
            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={defaultOnly}
                onChange={(e) => setDefaultOnly(e.target.checked)}
              />
              <span>{t('الافتراضية فقط', 'Defaults Only')}</span>
            </label>
          </div>

          {isLoading ? (
            <div className="h-48 animate-pulse rounded-2xl bg-slate-100" />
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {filteredAssets.map((a) => (
                <div key={a.id} className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
                  <div className="relative h-44 bg-slate-100">
                    <img src={a.publicUrl} alt={a.titleAr} className="h-full w-full object-cover" />
                    {a.isDefault && (
                      <span className="absolute top-2.5 end-2.5 rounded-lg bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white">
                        {t('افتراضي', 'Default')}
                      </span>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 text-xs">
                    <div>
                      <p className="font-bold text-slate-950">{a.titleAr}</p>
                      <p className="mt-1 text-[11px] text-slate-500">
                        {[
                          a.serviceNameAr,
                          a.itemNameAr,
                          a.fabricNameAr || t('عام للقطعة', 'Default variant'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      <p className="mt-1 font-mono text-[10px] text-slate-400">{a.sourceType}</p>
                    </div>
                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                      {!a.isDefault ? (
                        <button
                          type="button"
                          onClick={() => setDefaultMutation.mutate(a.id)}
                          className="inline-flex items-center gap-1 font-semibold text-blue-700 hover:underline"
                        >
                          <Star className="h-3.5 w-3.5" />
                          <span>{t('تعيين كافتراضي', 'Set Default')}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] font-semibold text-emerald-700">{t('الصورة المعتمدة', 'Active Default')}</span>
                      )}
                      <button
                        type="button"
                        onClick={() => deleteMutation.mutate(a.id)}
                        className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>{t('حذف', 'Delete')}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MISSING COMBINATIONS */}
      {viewTab === 'missing' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-950">
            {t('تركيبات العناصر والأقمشة التي لا تملك صورة مخصصة بعد', 'Item × Fabric Combinations Without Dedicated Photo')}
          </h2>
          {(data?.missingCombinations ?? []).length === 0 ? (
            <p className="py-8 text-center text-xs text-emerald-700 font-semibold">
              {t('جميع العناصر والأقمشة مغطاة بالصور!', 'All combinations have visual coverage!')}
            </p>
          ) : (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {(data?.missingCombinations ?? []).map((slot, idx) => (
                <div
                  key={`${slot.serviceItemId}-${slot.fabricId ?? 'def'}-${idx}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-slate-950">{slot.itemNameAr}</p>
                    <p className="text-slate-500">
                      {slot.serviceNameAr} · {slot.fabricNameAr}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => prefillSlot(slot)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-700 shrink-0"
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{t('رفع / توليد صورة', 'Add Photo')}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: UPLOAD & NANO BANANA STUDIO + PROMPT LIBRARY */}
      {viewTab === 'studio' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
              <Sparkles className="h-4 w-4 text-blue-600" />
              <span>{t('رفع أو توليد أصل بصري وربطه بالكتالوج', 'Upload or Generate & Link Visual Asset')}</span>
            </h2>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700">{t('الخدمة *', 'Service *')}</label>
                <select
                  value={serviceId}
                  onChange={(e) => {
                    setServiceId(e.target.value ? Number(e.target.value) : '');
                    setServiceItemId('');
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                >
                  <option value="">{t('اختر الخدمة...', 'Select...')}</option>
                  {(data?.services ?? []).map((s) => (
                    <option key={s.id} value={s.id}>{s.nameAr}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700">{t('القطعة (اختياري)', 'Item (Optional)')}</label>
                <select
                  value={serviceItemId}
                  onChange={(e) => setServiceItemId(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                >
                  <option value="">{t('صورة عامة للخدمة', 'Service-wide')}</option>
                  {filteredItemsForService.map((it) => (
                    <option key={it.id} value={it.id}>{it.nameAr}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700">{t('القماش (اختياري)', 'Fabric (Optional)')}</label>
                <select
                  value={fabricId}
                  onChange={(e) => setFabricId(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-2.5 py-2"
                >
                  <option value="">{t('الصورة الافتراضية', 'Default variant')}</option>
                  {(data?.fabrics ?? []).map((f) => (
                    <option key={f.id} value={f.id}>{f.nameAr}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="text-xs">
              <label className="block font-semibold text-slate-700">{t('عنوان الصورة بالعربية *', 'Asset Title *')}</label>
              <input
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                placeholder={t('مثال: قميص كوي بخار — قماش حرير', 'Steamed silk shirt')}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2"
              />
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <p className="font-bold text-slate-900">{t('الخيار أ: رفع صورة جاهزة (JPG / PNG / WEBP)', 'Option A: Upload Image File')}</p>
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3.5 py-2 font-semibold text-slate-800 hover:border-blue-600">
                <Upload className="h-4 w-4 text-blue-600" />
                <span>{uploadBase64 ? t('تم اختيار الملف بنجاح', 'File Selected') : t('اختيار ملف صورة', 'Choose Image')}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
              </label>
              {uploadBase64 && (
                <img src={uploadBase64} alt="Preview" className="h-28 rounded-xl border border-slate-200 object-cover" />
              )}
              <button
                type="button"
                disabled={uploadMutation.isPending || !serviceId || !titleAr.trim() || !uploadBase64}
                onClick={() => uploadMutation.mutate()}
                className="w-full rounded-xl bg-slate-900 py-2.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {uploadMutation.isPending ? t('جارٍ الرفع...', 'Uploading...') : t('حفظ وربط الصورة المرفوعة', 'Upload & Link Asset')}
              </button>
            </div>

            <div className="rounded-xl border border-blue-200 bg-blue-50/40 p-4 space-y-3 text-xs">
              <p className="font-bold text-slate-900">
                {t('الخيار ب: توليد مباشر عبر Nano Banana', 'Option B: Generate via Nano Banana')}
              </p>
              <textarea
                rows={3}
                dir="ltr"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Clean studio editorial photography of..."
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-[11px]"
              />
              <button
                type="button"
                disabled={generateMutation.isPending || !serviceId || prompt.trim().length < 10}
                onClick={() => generateMutation.mutate()}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 py-2.5 font-bold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Sparkles className="h-4 w-4" />
                <span>
                  {generateMutation.isPending
                    ? t('جارٍ التوليد بـ Nano Banana...', 'Generating...')
                    : t('توليد وحفظ بالذكاء الاصطناعي (Nano Banana)', 'Generate & Save with Nano Banana')}
                </span>
              </button>
            </div>
          </div>

          {/* Built-in Prompt Library */}
          <div className="lg:col-span-6 rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-950">
              {t('مكتبة برومبتات Nano Banana المنسقة لخدمات غيمة لوندري', 'Nano Banana Curated Prompt Library')}
            </h2>
            <div className="max-h-[560px] space-y-3 overflow-y-auto pe-1">
              {(data?.prompts ?? []).map((p) => (
                <div key={p.id} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3.5 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-bold text-slate-950">
                        {p.itemLabelAr} · {p.fabricLabelAr}
                      </p>
                      <p className="text-[11px] text-blue-700">{p.serviceTitleAr}</p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void copyPrompt(p.id, p.promptEn)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-semibold text-slate-700 hover:border-blue-500"
                      >
                        {copiedPromptId === p.id ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedPromptId === p.id ? t('نُسخ', 'Copied') : t('نسخ', 'Copy')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPrompt(p.promptEn);
                          setTitleAr(`${p.itemLabelAr} — ${p.fabricLabelAr}`);
                          const matchingSvc = (data?.services ?? []).find((s) => s.code === p.serviceCode);
                          if (matchingSvc) setServiceId(matchingSvc.id);
                        }}
                        className="rounded-lg bg-slate-900 px-2.5 py-1 font-semibold text-white hover:bg-blue-700"
                      >
                        {t('تعبئة في الاستوديو', 'Use in Studio')}
                      </button>
                    </div>
                  </div>
                  <p dir="ltr" className="rounded-lg bg-white p-2 font-mono text-[11px] leading-relaxed text-slate-600 border border-slate-100">
                    {p.promptEn}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
