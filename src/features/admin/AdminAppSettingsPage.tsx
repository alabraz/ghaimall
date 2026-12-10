import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Download,
  RefreshCw,
  Save,
  Smartphone,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { DEFAULT_PWA_CONFIG, type PwaConfig } from '../../utils/domainRules.ts';

export const AdminAppSettingsPage: React.FC = () => {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { refreshPwaConfig } = useSiteSettings();
  const { isInstalled, isInstallable, platform } = usePWAInstall();

  const [form, setForm] = useState<PwaConfig>(DEFAULT_PWA_CONFIG);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<'icon' | 'splash' | null>(null);

  const { data, isLoading } = useQuery<{ pwaConfig: PwaConfig; updatedAt: string | null }>({
    queryKey: ['admin-pwa-settings'],
    queryFn: () => apiRequest('/api/admin/settings/pwa', { requireAuthToken: true }),
  });

  useEffect(() => {
    if (data?.pwaConfig) {
      setForm({ ...DEFAULT_PWA_CONFIG, ...data.pwaConfig });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (payload: PwaConfig) =>
      apiRequest<{ pwaConfig: PwaConfig }>('/api/admin/settings/pwa', {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: async () => {
      setFeedback({
        type: 'ok',
        msg: t(
          'تم حفظ إعدادات تطبيق الويب التقدمي (PWA) وتحديث البيانات الوصفية بنجاح.',
          'PWA app settings saved successfully.',
        ),
      });
      await refreshPwaConfig();
      await qc.invalidateQueries({ queryKey: ['admin-pwa-settings'] });
    },
    onError: (err: unknown) => {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : t('تعذر حفظ الإعدادات', 'Failed to save settings'),
      });
    },
  });

  const handleImageUpload = async (target: 'icon' | 'splash', file: File) => {
    setUploadingTarget(target);
    setFeedback(null);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('READ_FAILED'));
        reader.readAsDataURL(file);
      });
      const mimeType =
        file.type === 'image/png' || file.type === 'image/webp' || file.type === 'image/jpeg'
          ? file.type
          : 'image/png';
      const res = await apiRequest<{ url: string }>('/api/admin/settings/pwa-icon', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ target, mimeType, base64Data: dataUrl }),
      });
      setForm((prev) =>
        target === 'splash' ? { ...prev, splashImageUrl: res.url } : { ...prev, iconUrl: res.url },
      );
      await refreshPwaConfig();
      setFeedback({
        type: 'ok',
        msg:
          target === 'icon'
            ? t('تم رفع أيقونة التطبيق الجديدة بنجاح.', 'App icon uploaded successfully.')
            : t('تم رفع صورة شاشة البداية بنجاح.', 'Splash image uploaded successfully.'),
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : t('فشل رفع الصورة', 'Upload failed'),
      });
    } finally {
      setUploadingTarget(null);
    }
  };

  if (isLoading) {
    return <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-950">
            {t('إعدادات التطبيق وتثبيت PWA', 'App Settings & PWA Installation')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'التحكم باسم التطبيق، الأيقونة، شاشة التشغيل، ألوان المتصفح، ونصوص التثبيت على Android وiOS.',
              'Control app identity, icon, splash screen, theme colors, and Android/iOS install guidance.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold ${
              isInstalled
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-white text-slate-700'
            }`}
          >
            {isInstalled ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : <Smartphone className="h-4 w-4 text-blue-600" />}
            <span>
              {isInstalled
                ? t('وضع التطبيق المثبت (Standalone)', 'Running in Standalone PWA Mode')
                : t(`الجهاز الحالي: ${platform}`, `Current browser: ${platform}`)}
            </span>
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 font-medium text-slate-600">
            <Download className="h-3.5 w-3.5 text-blue-600" />
            <span>
              {isInstallable
                ? t('مؤشر التثبيت التلقائي جاهز', 'Install prompt ready')
                : t('التثبيت اليدوي/Safari متاح', 'Manual/Safari guide active')}
            </span>
          </span>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-700'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            saveMutation.mutate(form);
          }}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('اسم التطبيق الكامل', 'Application Name')}</span>
              <input
                type="text"
                required
                value={form.appName}
                onChange={(e) => setForm((f) => ({ ...f, appName: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('الاسم المختصر (≤ 12 حرفاً للأيقونة)', 'Short Name (≤ 12 chars)')}</span>
              <input
                type="text"
                required
                maxLength={12}
                value={form.shortName}
                onChange={(e) => setForm((f) => ({ ...f, shortName: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('وصف التطبيق (عربي)', 'Description (AR)')}</span>
              <textarea
                rows={2}
                required
                value={form.descriptionAr}
                onChange={(e) => setForm((f) => ({ ...f, descriptionAr: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('وصف التطبيق (إنجليزي)', 'Description (EN)')}</span>
              <textarea
                rows={2}
                required
                value={form.descriptionEn}
                onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                dir="ltr"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('لون الشريط الرئيسي (Theme)', 'Theme Color')}</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  value={form.themeColor}
                  onChange={(e) => setForm((f) => ({ ...f, themeColor: e.target.value }))}
                  className="h-10 w-12 rounded-lg border border-slate-200 p-0.5"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={form.themeColor}
                  onChange={(e) => setForm((f) => ({ ...f, themeColor: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              <span>{t('لون الخلفية (Background)', 'Background Color')}</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  value={form.backgroundColor}
                  onChange={(e) => setForm((f) => ({ ...f, backgroundColor: e.target.value }))}
                  className="h-10 w-12 rounded-lg border border-slate-200 p-0.5"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={form.backgroundColor}
                  onChange={(e) => setForm((f) => ({ ...f, backgroundColor: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            </label>

            <label className="block text-xs font-medium text-slate-700">
              <span>{t('خلفية شاشة التشغيل (Splash)', 'Splash Screen BG')}</span>
              <div className="mt-1.5 flex items-center gap-2">
                <input
                  type="color"
                  value={form.splashBgColor}
                  onChange={(e) => setForm((f) => ({ ...f, splashBgColor: e.target.value }))}
                  className="h-10 w-12 rounded-lg border border-slate-200 p-0.5"
                />
                <input
                  type="text"
                  dir="ltr"
                  value={form.splashBgColor}
                  onChange={(e) => setForm((f) => ({ ...f, splashBgColor: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('نص بانر التثبيت (عربي)', 'Install Banner Copy (AR)')}</span>
              <input
                type="text"
                required
                value={form.installBannerTextAr}
                onChange={(e) => setForm((f) => ({ ...f, installBannerTextAr: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('نص بانر التثبيت (إنجليزي)', 'Install Banner Copy (EN)')}</span>
              <input
                type="text"
                dir="ltr"
                required
                value={form.installBannerTextEn}
                onChange={(e) => setForm((f) => ({ ...f, installBannerTextEn: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('توجيه iOS Safari (عربي)', 'iOS Safari Instructions (AR)')}</span>
              <textarea
                rows={2}
                required
                value={form.iosInstructionsAr}
                onChange={(e) => setForm((f) => ({ ...f, iosInstructionsAr: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
            <label className="block text-xs font-medium text-slate-700">
              <span>{t('توجيه iOS Safari (إنجليزي)', 'iOS Safari Instructions (EN)')}</span>
              <textarea
                rows={2}
                dir="ltr"
                required
                value={form.iosInstructionsEn}
                onChange={(e) => setForm((f) => ({ ...f, iosInstructionsEn: e.target.value }))}
                className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-3">
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={form.showInstallButton}
                onChange={(e) => setForm((f) => ({ ...f, showInstallButton: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>{t('إظهار زر تثبيت التطبيق', 'Show Install App CTA')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={form.enableOfflinePage}
                onChange={(e) => setForm((f) => ({ ...f, enableOfflinePage: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>{t('تفعيل صفحة عدم الاتصال الآمنة', 'Safe Offline Fallback')}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
              <input
                type="checkbox"
                checked={form.enablePushNotifications}
                onChange={(e) =>
                  setForm((f) => ({ ...f, enablePushNotifications: e.target.checked }))
                }
                className="h-4 w-4 rounded border-slate-300 text-blue-600"
              />
              <span>{t('تفعيل ربط إشعارات الدفع', 'Enable Web Push')}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={() => setForm(DEFAULT_PWA_CONFIG)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('استعادة الإعدادات القياسية', 'Reset Defaults')}</span>
            </button>

            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              <span>{saveMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ إعدادات التطبيق', 'Save App Settings')}</span>
            </button>
          </div>
        </form>

        {/* Live Asset & Preview Column */}
        <aside className="space-y-4 lg:col-span-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-950">
              {t('معاينة الأيقونة وشاشة التشغيل', 'Icon & Splash Preview')}
            </h2>

            <div
              className="flex flex-col items-center justify-center rounded-2xl border border-slate-200 p-6 text-center"
              style={{ backgroundColor: form.splashBgColor }}
            >
              <img
                src={form.iconUrl}
                alt={form.appName}
                className="h-20 w-20 rounded-2xl border border-slate-200 bg-white object-cover shadow-sm"
              />
              <p className="mt-3 text-sm font-bold text-slate-950">{form.appName}</p>
              <p className="text-[11px] font-mono text-slate-500">{form.shortName}</p>
              <span
                className="mt-3 inline-block h-1.5 w-16 rounded-full"
                style={{ backgroundColor: form.themeColor }}
              />
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-800">{t('أيقونة التطبيق (PNG/WEBP)', 'App Icon')}</p>
                <p className="mt-1 truncate font-mono text-[11px] text-slate-500" dir="ltr">
                  {form.iconUrl}
                </p>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-blue-600">
                  <Upload className="h-3.5 w-3.5 text-blue-600" />
                  <span>
                    {uploadingTarget === 'icon'
                      ? t('جارٍ الرفع...', 'Uploading...')
                      : t('رفع أيقونة جديدة', 'Upload Icon')}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageUpload('icon', file);
                    }}
                  />
                </label>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="font-semibold text-slate-800">{t('صورة شاشة البداية (Splash)', 'Splash Image')}</p>
                <p className="mt-1 truncate font-mono text-[11px] text-slate-500" dir="ltr">
                  {form.splashImageUrl}
                </p>
                <label className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700 hover:border-blue-600">
                  <Upload className="h-3.5 w-3.5 text-blue-600" />
                  <span>
                    {uploadingTarget === 'splash'
                      ? t('جارٍ الرفع...', 'Uploading...')
                      : t('رفع صورة البداية', 'Upload Splash')}
                  </span>
                  <input
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageUpload('splash', file);
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3 text-[11px] leading-relaxed text-blue-900">
              {t(
                'سياسة الخصوصية لـ PWA: ملفات الواجهة الساكنة فقط تُحفظ في الذاكرة المحلية للعمل المحدود، ولا يتم تخزين الطلبات أو الفواتير أو صور العملاء الحساسة في ذاكرة التصفح العامة.',
                'PWA Privacy Boundary: Only static UI shell files are cached offline. Customer orders, invoices, and private garment photos are excluded.',
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
