import React, { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Globe,
  MapPin,
  MessageCircle,
  Send,
  Upload,
  Webhook,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { DEFAULT_SITE_CONFIG, formatBaghdadDateTime, type SiteConfig } from '../../utils/domainRules.ts';

interface WhatsAppStatusPayload {
  isConfigured: boolean;
  statusLabel: string;
  missingFields: string[];
  graphApiVersion: string;
  templates: Array<{
    key: string;
    metaTemplateName: string;
    titleAr: string;
    bodyAr: string;
  }>;
}

interface WhatsAppMessagesPayload {
  messages: Array<{
    id: string;
    phoneNumber: string;
    messageType: string;
    templateName: string | null;
    payloadPreview: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

interface ConsentRow {
  id: string;
  visitorKey: string;
  customerId: string | null;
  profileId: string | null;
  cookiesAccepted: boolean;
  notificationsEnabled: boolean;
  locationEnabled: boolean;
  latitude: number | null;
  longitude: number | null;
  displayName: string;
  phone: string | null;
  email: string | null;
  updatedAt: string;
}

export const AdminWhatsAppSettingsPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { siteConfig, refreshSiteConfig } = useSiteSettings();
  const qc = useQueryClient();

  const [siteForm, setSiteForm] = useState<SiteConfig>(siteConfig || DEFAULT_SITE_CONFIG);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  // Notification dispatcher state
  const [notifyTarget, setNotifyTarget] = useState<ConsentRow | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('إشعار من مغسلة غيمة لوندري');
  const [notifyBody, setNotifyBody] = useState('');
  const [notifyAlsoWa, setNotifyAlsoWa] = useState(false);

  useEffect(() => {
    setSiteForm(siteConfig);
  }, [siteConfig]);

  const { data: status } = useQuery<WhatsAppStatusPayload>({
    queryKey: ['whatsapp-status'],
    queryFn: () => apiRequest<WhatsAppStatusPayload>('/api/whatsapp/status', { requireAuthToken: true }),
  });

  const { data: logs } = useQuery<WhatsAppMessagesPayload>({
    queryKey: ['whatsapp-messages'],
    queryFn: () => apiRequest<WhatsAppMessagesPayload>('/api/whatsapp/messages', { requireAuthToken: true }),
  });

  const { data: consentsData } = useQuery<{ consents: ConsentRow[] }>({
    queryKey: ['admin-visitor-consents'],
    queryFn: () => apiRequest<{ consents: ConsentRow[] }>('/api/admin/settings/consents', { requireAuthToken: true }),
  });

  const saveSiteMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/settings/site', {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify(siteForm),
      }),
    onSuccess: async () => {
      await refreshSiteConfig();
      setSettingsMsg(t('تم حفظ إعدادات الموقع والهوية وتحديث جميع الصفحات والوصولات فوراً', 'Site settings updated across app & receipts'));
    },
    onError: (err: unknown) => {
      setSettingsMsg(err instanceof Error ? err.message : t('تعذر حفظ الإعدادات', 'Failed to save settings'));
    },
  });

  const uploadLogoMutation = useMutation({
    mutationFn: (payload: { mimeType: string; base64Data: string }) =>
      apiRequest<{ logoUrl: string; siteConfig: SiteConfig }>('/api/admin/settings/logo', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(payload),
      }),
    onSuccess: async (res) => {
      setSiteForm(res.siteConfig);
      await refreshSiteConfig();
      setSettingsMsg(t('تم تحديث شعار غيمة لوندري عبر الموقع والفواتير بنجاح', 'Logo updated site-wide'));
    },
    onError: (err: unknown) => {
      setSettingsMsg(err instanceof Error ? err.message : t('فشل رفع الشعار', 'Logo upload failed'));
    },
  });

  const sendNotifMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/settings/notify', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId: notifyTarget?.customerId ?? null,
          profileId: notifyTarget?.profileId ?? null,
          visitorKey: notifyTarget?.visitorKey ?? null,
          titleAr: notifyTitle,
          bodyAr: notifyBody,
          sendViaWhatsapp: notifyAlsoWa,
          phoneNumber: notifyTarget?.phone ?? null,
        }),
      }),
    onSuccess: () => {
      setSettingsMsg(t('تم إرسال الإشعار المباشر للزائر/العميل بنجاح', 'Notification dispatched'));
      setNotifyBody('');
      setNotifyTarget(null);
      void qc.invalidateQueries({ queryKey: ['whatsapp-messages'] });
    },
    onError: (err: unknown) => {
      setSettingsMsg(err instanceof Error ? err.message : t('تعذر إرسال الإشعار', 'Dispatch failed'));
    },
  });

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSettingsMsg(t('يرجى اختيار شعار بصيغة JPG أو PNG أو WEBP', 'Use JPG/PNG/WEBP'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        uploadLogoMutation.mutate({ mimeType: file.type, base64Data: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/whatsapp/webhook`
      : 'https://ghaymalaundary.store/api/whatsapp/webhook';

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">
          {t('إعدادات الموقع والهوية، موافقات الزوار وواتساب', 'Site Identity, Visitor Consents & WhatsApp Settings')}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {t(
            'تعديل الشعار، رقم الهاتف، الإيميل الرسمي، الوصف والرابط الرسمي، وإدارة إشعارات الزوار والعملاء وتكامل Meta WhatsApp.',
            'Manage site logo, contact phone, official email, descriptions, consented visitors/customers notifications, and Meta WhatsApp Cloud API.',
          )}
        </p>
      </div>

      {settingsMsg && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {settingsMsg}
        </div>
      )}

      {/* 1. Site Identity & Contact Settings Editor */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveSiteMutation.mutate();
        }}
        className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <Globe className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t('إعدادات هوية الموقع ومعلومات التواصل (تنعكس تلقائياً في الموقع والوصل)', 'Site Brand Identity & Contact Details')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('التغييرات تحدث فوراً في الهيدر، الفوتر، صفحة تواصل معنا، وبطاقات الدخول والوصولات.', 'Syncs dynamically across Header, Footer, Contact page, and Receipts.')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <BrandMark size="sm" />
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600">
              <Upload className="h-3.5 w-3.5 text-blue-600" />
              <span>{t('رفع شعار جديد', 'Upload New Logo')}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                onChange={handleLogoFile}
              />
            </label>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('اسم المشروع (عربي)', 'Brand Name (AR)')}</label>
            <input
              required
              value={siteForm.brandNameAr}
              onChange={(e) => setSiteForm((p) => ({ ...p, brandNameAr: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('اسم المشروع (إنجليزي)', 'Brand Name (EN)')}</label>
            <input
              required
              dir="ltr"
              value={siteForm.brandNameEn}
              onChange={(e) => setSiteForm((p) => ({ ...p, brandNameEn: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الرابط الرسمي للموقع', 'Official Website URL')}</label>
            <input
              required
              type="url"
              dir="ltr"
              value={siteForm.websiteUrl}
              onChange={(e) => setSiteForm((p) => ({ ...p, websiteUrl: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('رقم هاتف الدعم والواتساب', 'Support Phone')}</label>
            <input
              required
              dir="ltr"
              value={siteForm.supportPhone}
              onChange={(e) => setSiteForm((p) => ({ ...p, supportPhone: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('البريد الإلكتروني الرسمي للموقع', 'Support Email')}</label>
            <input
              required
              type="email"
              dir="ltr"
              value={siteForm.supportEmail}
              onChange={(e) => setSiteForm((p) => ({ ...p, supportEmail: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('ساعات العمل (عربي)', 'Working Hours (AR)')}</label>
            <input
              required
              value={siteForm.hoursAr}
              onChange={(e) => setSiteForm((p) => ({ ...p, hoursAr: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الوصف التعريفي للموقع (عربي)', 'Site Description (AR)')}</label>
            <textarea
              required
              rows={2}
              value={siteForm.descriptionAr}
              onChange={(e) => setSiteForm((p) => ({ ...p, descriptionAr: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الوصف التعريفي للموقع (إنجليزي)', 'Site Description (EN)')}</label>
            <textarea
              required
              dir="ltr"
              rows={2}
              value={siteForm.descriptionEn}
              onChange={(e) => setSiteForm((p) => ({ ...p, descriptionEn: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saveSiteMutation.isPending}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saveSiteMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ إعدادات الموقع', 'Save Site Settings')}
          </button>
        </div>
      </form>

      {/* 2. Consented Visitors & Customers Notification Dispatch Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-blue-600" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t('الزوار والعملاء المفعلون للكوكيز والإشعارات والموقع', 'Visitors & Customers with Enabled Notifications / Location / Cookies')}
              </h2>
              <p className="text-xs text-slate-500">
                {t('أرسل إشعاراً مباشراً عبر الموقع أو رسالة واتساب لأي عميل أو زائر مفعل.', 'Send in-site alerts or WhatsApp updates to enabled visitors & customers.')}
              </p>
            </div>
          </div>
          <span className="rounded-xl bg-blue-50 px-3 py-1 font-mono text-xs font-bold text-blue-800">
            {(consentsData?.consents ?? []).length} {t('مسجل', 'Active')}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2.5 text-start font-semibold">{t('العميل / الزائر', 'Customer / Visitor')}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t('الكوكيز', 'Cookies')}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t('الإشعارات', 'Notifications')}</th>
                <th className="px-3 py-2.5 text-start font-semibold">{t('الموقع GPS', 'GPS Location')}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t('إرسال إشعار', 'Notify')}</th>
              </tr>
            </thead>
            <tbody>
              {(consentsData?.consents ?? []).length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-500">
                    {t('لا توجد موافقات مسجلة من الزوار أو العملاء بعد', 'No visitor or customer consent records yet')}
                  </td>
                </tr>
              ) : (
                consentsData?.consents.map((c) => (
                  <tr key={c.id} className="border-b border-slate-100">
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-slate-950">{c.displayName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {c.phone || c.email || c.visitorKey}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={c.cookiesAccepted ? 'font-bold text-emerald-700' : 'text-slate-400'}>
                        {c.cookiesAccepted ? t('مفعّل', 'Accepted') : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={c.notificationsEnabled ? 'font-bold text-emerald-700' : 'text-slate-400'}>
                        {c.notificationsEnabled ? t('مفعّلة', 'Enabled') : '—'}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      {c.locationEnabled && c.latitude != null && c.longitude != null ? (
                        <a
                          href={`https://maps.google.com/?q=${c.latitude},${c.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-blue-700 hover:underline"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span>{c.latitude.toFixed(4)}, {c.longitude.toFixed(4)}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-end">
                      <button
                        type="button"
                        onClick={() => {
                          setNotifyTarget(c);
                          setNotifyAlsoWa(Boolean(c.phone));
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                      >
                        <Send className="h-3 w-3" />
                        <span>{t('إرسال إشعار', 'Dispatch Alert')}</span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {notifyTarget && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <strong className="text-blue-950">
                {t('إرسال إشعار مباشر إلى:', 'Dispatch to:')} {notifyTarget.displayName}
              </strong>
              <button
                type="button"
                onClick={() => setNotifyTarget(null)}
                className="text-slate-500 hover:text-slate-800"
              >
                {t('إلغاء', 'Cancel')}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                value={notifyTitle}
                onChange={(e) => setNotifyTitle(e.target.value)}
                placeholder={t('عنوان الإشعار', 'Title')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              />
              {notifyTarget.phone && (
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={notifyAlsoWa}
                    onChange={(e) => setNotifyAlsoWa(e.target.checked)}
                  />
                  <span>{t(`إرسال نسخة أيضاً عبر واتساب (${notifyTarget.phone})`, `Also send WhatsApp`)}</span>
                </label>
              )}
            </div>
            <textarea
              rows={2}
              value={notifyBody}
              onChange={(e) => setNotifyBody(e.target.value)}
              placeholder={t('نص الإشعار للعميل أو الزائر...', 'Notification body...')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={!notifyBody.trim() || sendNotifMutation.isPending}
              onClick={() => sendNotifMutation.mutate()}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {sendNotifMutation.isPending ? t('جارٍ الإرسال...', 'Sending...') : t('إرسال الإشعار الآن', 'Send Notification')}
            </button>
          </div>
        )}
      </div>

      {/* 3. Meta WhatsApp Status Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <MessageCircle className="h-6 w-6 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                Meta WhatsApp Cloud API ({status?.graphApiVersion || 'v21.0'})
              </h2>
              <p className="text-xs text-slate-500">
                {status?.isConfigured
                  ? t('التكامل مفعّل وجاهز للإرسال الفوري', 'Configured and ready for live message dispatch')
                  : t(
                      'التكامل غير مهيأ — يرجى إضافة المتغيرات البيئية الرسمية في الخادم لتفعيل الإرسال الحي',
                      'Not Configured — provide Meta Cloud API environment secrets to enable live sending',
                    )}
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold ${
              status?.isConfigured
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            {status?.isConfigured ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
            {status?.statusLabel || 'Not Configured'}
          </span>
        </div>

        {status && !status.isConfigured && status.missingFields.length > 0 && (
          <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
            <p className="font-semibold">{t('المتغيرات المطلوبة في الخادم:', 'Required Server Environment Variables:')}</p>
            <p className="mt-1 font-mono text-slate-900">{status.missingFields.join(' · ')}</p>
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs">
          <Webhook className="h-4 w-4 text-blue-600" />
          <span className="font-semibold text-slate-700">{t('رابط Webhook الرسمي:', 'Official Webhook Endpoint:')}</span>
          <code className="font-mono text-blue-700">{webhookUrl}</code>
        </div>
      </div>

      {/* 12 Templates */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-bold text-slate-950">
          {t('القوالب العربية الـ 12 المعتمدة', '12 Official Arabic Notification Templates')}
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {(status?.templates ?? []).map((tpl) => (
            <div key={tpl.key} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">{tpl.titleAr}</span>
                <span className="font-mono text-[11px] text-blue-700">{tpl.metaTemplateName}</span>
              </div>
              <p className="mt-2 leading-relaxed text-slate-600">{tpl.bodyAr}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Message Delivery Log */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-sm font-bold text-slate-950">{t('سجل رسائل WhatsApp', 'Message Delivery Log')}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-start font-semibold">{t('الرقم', 'Phone')}</th>
                <th className="py-2 text-start font-semibold">{t('القالب / المحتوى', 'Template / Body')}</th>
                <th className="py-2 text-start font-semibold">{t('الحالة', 'Status')}</th>
                <th className="py-2 text-end font-semibold">{t('الوقت', 'Time')}</th>
              </tr>
            </thead>
            <tbody>
              {(logs?.messages ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-6 text-center text-slate-500">
                    {t('لا توجد محاولات إرسال مسجلة بعد', 'No WhatsApp messages logged yet')}
                  </td>
                </tr>
              ) : (
                logs?.messages.map((m) => (
                  <tr key={m.id} className="border-b border-slate-100">
                    <td className="py-2.5 font-mono text-slate-900">{m.phoneNumber}</td>
                    <td className="py-2.5 max-w-md">
                      <p className="font-mono text-[11px] text-blue-700">{m.templateName || m.messageType}</p>
                      <p className="truncate text-slate-700">{m.payloadPreview}</p>
                      {m.errorMessage && <p className="text-[11px] text-amber-700">{m.errorMessage}</p>}
                    </td>
                    <td className="py-2.5 font-mono font-bold text-slate-800">{m.status}</td>
                    <td className="py-2.5 text-end text-slate-500 tabular-nums">
                      {formatBaghdadDateTime(m.createdAt, locale)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </PageTransition>
  );
};
