import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Edit3,
  Globe,
  Inbox,
  Link2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlink,
  Upload,
  Webhook,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import {
  canDisconnectWhatsApp,
  DEFAULT_SITE_CONFIG,
  formatBaghdadDateTime,
  type SiteConfig,
} from '../../utils/domainRules.ts';

interface WhatsAppTemplateRow {
  id: string;
  key: string;
  metaTemplateName: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  language: string;
  titleAr: string;
  bodyAr: string;
  variables?: string[];
  metaStatus: 'LOCAL_DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED';
  isActive: boolean;
}

interface WhatsAppStatusPayload {
  isConfigured: boolean;
  statusLabel: string;
  missingFields: string[];
  graphApiVersion: string;
  templates: WhatsAppTemplateRow[];
}

interface ConnectionDetailsPayload {
  connection: {
    id: string;
    status: string;
    businessPhoneLocal: string;
    businessPhoneIntl: string;
    businessAccountName: string | null;
    wabaId: string | null;
    phoneNumberId: string | null;
    coexistenceEligible: boolean;
    coexistenceMode: string;
    coexistenceReasonAr: string | null;
    webhookVerified: boolean;
    tokenStatus: string;
    lastConnectedAt: string | null;
    lastSuccessAt: string | null;
    lastError: string | null;
  };
  envReadiness: {
    isConfigured: boolean;
    hasEmbeddedSignupConfig: boolean;
    metaAppIdPresent: boolean;
    metaConfigIdPresent: boolean;
    graphApiVersion: string;
    missingFields: string[];
    missingEmbeddedSignupFields: string[];
  };
  coexistence: {
    eligible: boolean;
    mode: string;
    blockersAr: string[];
    blockersEn: string[];
    summaryAr: string;
  };
}

interface OutboxItemRow {
  id: string;
  recipientPhone: string;
  eventType: string;
  status: string;
  attempts: number;
  maxAttempts: number;
  lastError: string | null;
  nextRetryAt: string | null;
  createdAt: string;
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
  const { actor } = useAuth();
  const { siteConfig, refreshSiteConfig } = useSiteSettings();
  const qc = useQueryClient();
  const isSuperAdmin = canDisconnectWhatsApp(actor?.roles ?? []);

  const [siteForm, setSiteForm] = useState<SiteConfig>(siteConfig || DEFAULT_SITE_CONFIG);
  const [settingsMsg, setSettingsMsg] = useState<{ type: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Notification dispatcher state
  const [notifyTarget, setNotifyTarget] = useState<ConsentRow | null>(null);
  const [notifyTitle, setNotifyTitle] = useState('إشعار من مغسلة غيمة لوندري');
  const [notifyBody, setNotifyBody] = useState('');
  const [notifyAlsoWa, setNotifyAlsoWa] = useState(false);

  // Coexistence inspector controls
  const [linkedDevicesCount, setLinkedDevicesCount] = useState<number>(1);
  const [portfolioVerified, setPortfolioVerified] = useState<boolean>(true);
  const [metaCoexistenceApproved, setMetaCoexistenceApproved] = useState<boolean>(false);

  // Embedded signup form modal
  const [showSignupDialog, setShowSignupDialog] = useState(false);
  const [signupCode, setSignupCode] = useState('');
  const [signupWabaId, setSignupWabaId] = useState('');
  const [signupPhoneNumberId, setSignupPhoneNumberId] = useState('');
  const [signupCoexistence, setSignupCoexistence] = useState(true);

  // Template manager state
  const [editingTemplate, setEditingTemplate] = useState<Partial<WhatsAppTemplateRow> | null>(null);

  useEffect(() => {
    setSiteForm(siteConfig);
  }, [siteConfig]);

  const { data: status } = useQuery<WhatsAppStatusPayload>({
    queryKey: ['whatsapp-status'],
    queryFn: () => apiRequest<WhatsAppStatusPayload>('/api/whatsapp/status', { requireAuthToken: true }),
  });

  const { data: connDetails, refetch: refetchConnection } = useQuery<ConnectionDetailsPayload>({
    queryKey: ['whatsapp-connection'],
    queryFn: () => apiRequest<ConnectionDetailsPayload>('/api/whatsapp/connection', { requireAuthToken: true }),
  });

  const { data: outboxData } = useQuery<{ items: OutboxItemRow[] }>({
    queryKey: ['whatsapp-outbox'],
    queryFn: () => apiRequest<{ items: OutboxItemRow[] }>('/api/whatsapp/outbox', { requireAuthToken: true }),
    refetchInterval: 20_000,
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
      setSettingsMsg({
        type: 'ok',
        text: t('تم حفظ إعدادات الموقع والهوية وتحديث جميع الصفحات والوصولات فوراً', 'Site settings updated across app & receipts'),
      });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : t('تعذر حفظ الإعدادات', 'Failed') });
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
      setSettingsMsg({ type: 'ok', text: t('تم تحديث شعار غيمة لوندري عبر الموقع والفواتير بنجاح', 'Logo updated site-wide') });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : t('فشل رفع الشعار', 'Logo upload failed') });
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
      setSettingsMsg({ type: 'ok', text: t('تم إرسال الإشعار المباشر للزائر/العميل بنجاح', 'Notification dispatched') });
      setNotifyBody('');
      setNotifyTarget(null);
      void qc.invalidateQueries({ queryKey: ['whatsapp-messages'] });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : t('تعذر إرسال الإشعار', 'Dispatch failed') });
    },
  });

  const testConnectionMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; statusLabel: string; verifiedName?: string; error?: string }>('/api/whatsapp/test', {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-connection'] });
      void qc.invalidateQueries({ queryKey: ['whatsapp-status'] });
      if (res.ok) {
        setSettingsMsg({
          type: 'ok',
          text: t(`نجح اختبار الاتصال الحي بـ Meta API (${res.verifiedName || res.statusLabel})`, `Live connection OK: ${res.statusLabel}`),
        });
      } else {
        setSettingsMsg({ type: 'warn', text: res.error || res.statusLabel });
      }
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'Test failed' });
    },
  });

  const coexistenceCheckMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ coexistence: { eligible: boolean; mode: string; summaryAr: string } }>(
        '/api/whatsapp/coexistence-check',
        {
          method: 'POST',
          requireAuthToken: true,
          body: JSON.stringify({
            linkedDevicesCount,
            existingBusinessPortfolioVerified: portfolioVerified,
            hasOfficialMetaApproval: metaCoexistenceApproved,
          }),
        },
      ),
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-connection'] });
      setSettingsMsg({
        type: res.coexistence.eligible ? 'ok' : 'warn',
        text: res.coexistence.summaryAr,
      });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'Check failed' });
    },
  });

  const embeddedSignupMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ ok: boolean; noteAr?: string; error?: string }>('/api/whatsapp/connect/embedded-signup', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          code: signupCode.trim(),
          wabaId: signupWabaId.trim() || undefined,
          phoneNumberId: signupPhoneNumberId.trim() || undefined,
          coexistenceRequested: signupCoexistence,
        }),
      }),
    onSuccess: (res) => {
      setShowSignupDialog(false);
      setSignupCode('');
      void qc.invalidateQueries({ queryKey: ['whatsapp-connection'] });
      void qc.invalidateQueries({ queryKey: ['whatsapp-status'] });
      setSettingsMsg({ type: 'ok', text: res.noteAr || t('تمت معالجة ربط Embedded Signup', 'Embedded Signup updated') });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : t('فشل تبادل رمز Meta', 'Embedded Signup failed') });
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/whatsapp/disconnect', {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-connection'] });
      void qc.invalidateQueries({ queryKey: ['whatsapp-status'] });
      setSettingsMsg({ type: 'warn', text: t('تم فصل قناة WhatsApp الرسمية بأمان.', 'WhatsApp channel disconnected.') });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'Disconnect failed' });
    },
  });

  const saveTemplateMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/whatsapp/templates', {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify({
          key: editingTemplate?.key,
          metaTemplateName: editingTemplate?.metaTemplateName,
          category: editingTemplate?.category || 'UTILITY',
          language: editingTemplate?.language || 'ar',
          titleAr: editingTemplate?.titleAr,
          bodyAr: editingTemplate?.bodyAr,
          variables: editingTemplate?.variables || [],
          metaStatus: editingTemplate?.metaStatus || 'LOCAL_DRAFT',
          isActive: editingTemplate?.isActive ?? true,
        }),
      }),
    onSuccess: () => {
      setEditingTemplate(null);
      void qc.invalidateQueries({ queryKey: ['whatsapp-status'] });
      setSettingsMsg({ type: 'ok', text: t('تم حفظ قالب WhatsApp في قاعدة البيانات.', 'Template saved.') });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'Template save failed' });
    },
  });

  const retryOutboxMutation = useMutation({
    mutationFn: (outboxId: string) =>
      apiRequest(`/api/whatsapp/outbox/${outboxId}/retry`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['whatsapp-outbox'] });
      void qc.invalidateQueries({ queryKey: ['whatsapp-messages'] });
      setSettingsMsg({ type: 'ok', text: t('تمت معالجة إعادة محاولة الإرسال من الصندوق الصادر.', 'Outbox retry processed.') });
    },
    onError: (err: unknown) => {
      setSettingsMsg({ type: 'err', text: err instanceof Error ? err.message : 'Retry failed' });
    },
  });

  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setSettingsMsg({ type: 'err', text: t('يرجى اختيار شعار بصيغة JPG أو PNG أو WEBP', 'Use JPG/PNG/WEBP') });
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

  const conn = connDetails?.connection;
  const coex = connDetails?.coexistence;

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('إعدادات الموقع والهوية، وقنوات WhatsApp الرسمية', 'Site Identity & Official Meta WhatsApp Settings')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'تعديل الشعار ومعلومات التواصل، وإدارة تكامل Meta WhatsApp Business ووضع التعايش (Coexistence) والقوالب المعتمدة وصندوق إعادة الإرسال.',
              'Manage site branding, Meta WhatsApp Cloud API & Coexistence eligibility, approved templates, and outbox retries.',
            )}
          </p>
        </div>

        <Link
          to="/admin/whatsapp-inbox"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
        >
          <Inbox className="h-4 w-4" />
          <span>{t('فتح صندوق محادثات WhatsApp', 'Open WhatsApp Inbox')}</span>
        </Link>
      </div>

      {settingsMsg && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            settingsMsg.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : settingsMsg.type === 'warn'
                ? 'border-amber-200 bg-amber-50 text-amber-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          {settingsMsg.text}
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
                {t('1. إعدادات هوية الموقع ومعلومات التواصل', '1. Site Brand Identity & Contact Details')}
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
                {t('2. الزوار والعملاء المفعلون للكوكيز والإشعارات والموقع', '2. Visitors & Customers with Enabled Alerts')}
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

      {/* 3. Official Meta WhatsApp Cloud API, Embedded Signup & Coexistence Inspector */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <MessageCircle className="h-6 w-6 text-emerald-600" />
            <div>
              <h2 className="text-base font-bold text-slate-950">
                {t('3. ربط WhatsApp الرسمي ووضع التعايش (Meta Cloud API & Coexistence)', '3. Official Meta WhatsApp & Coexistence')}
              </h2>
              <p className="text-xs text-slate-500">
                {t(
                  'ربط رسمي عبر خادم غيمة دون أي مكتبات غير رسمية أو QR وهمي، مع فحص أهلية التعايش لرقم +9647887771110.',
                  'Official server-side Meta Cloud API & Coexistence check for +9647887771110.',
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void refetchConnection()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('تحديث الحالة', 'Refresh')}</span>
            </button>
            <button
              type="button"
              disabled={testConnectionMutation.isPending}
              onClick={() => testConnectionMutation.mutate()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t('اختبار الاتصال الحي', 'Test Connection')}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSignupDialog((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Link2 className="h-3.5 w-3.5" />
              <span>{t('Meta Embedded Signup', 'Meta Embedded Signup')}</span>
            </button>
            {isSuperAdmin && (
              <button
                type="button"
                disabled={disconnectMutation.isPending}
                onClick={() => disconnectMutation.mutate()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
              >
                <Unlink className="h-3.5 w-3.5" />
                <span>{t('قطع الاتصال (SUPER_ADMIN)', 'Disconnect')}</span>
              </button>
            )}
          </div>
        </div>

        {/* Connection Metrics */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500">{t('حالة القناة الرسمية', 'Channel Status')}</p>
            <p className="mt-1 font-mono font-bold text-slate-950">{conn?.status || status?.statusLabel || 'disconnected'}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {t('التوكن:', 'Token:')} <span className="font-mono">{conn?.tokenStatus || 'missing'}</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500">{t('رقم الأعمال الرسمي', 'Business Phone')}</p>
            <p dir="ltr" className="mt-1 font-mono font-bold text-slate-950">
              +{conn?.businessPhoneIntl || '9647887771110'}
            </p>
            <p dir="ltr" className="mt-0.5 font-mono text-[11px] text-slate-500">
              {conn?.businessPhoneLocal || '07887771110'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500">WABA ID / Phone Number ID</p>
            <p dir="ltr" className="mt-1 font-mono text-[11px] font-bold text-slate-900 truncate">
              WABA: {conn?.wabaId || '—'}
            </p>
            <p dir="ltr" className="mt-0.5 font-mono text-[11px] text-slate-600 truncate">
              PID: {conn?.phoneNumberId || '—'}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-slate-500">{t('أهلية التعايش وWebhook', 'Coexistence & Webhook')}</p>
            <p className="mt-1 font-bold text-slate-900">
              {coex?.eligible ? t('مؤهل للتعايش', 'Coexistence Ready') : t('وضع التحقق / غير مهيأ', coex?.mode || 'not_configured')}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-600">
              Webhook: {conn?.webhookVerified ? t('موثق', 'Verified') : t('بانتظار أول تحقق', 'Pending')}
            </p>
          </div>
        </div>

        {/* Missing Server Env Names Only (zero secrets!) */}
        {connDetails && (!connDetails.envReadiness.isConfigured || !connDetails.envReadiness.hasEmbeddedSignupConfig) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1.5">
            <div className="flex items-center gap-2 font-bold">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              <span>{t('متغيرات الخادم المطلوبة للتشغيل الرسمي الكامل (الأسماء فقط):', 'Required Server Env Var Names:')}</span>
            </div>
            {connDetails.envReadiness.missingFields.length > 0 && (
              <p className="font-mono text-[11px]">Cloud API: {connDetails.envReadiness.missingFields.join(' · ')}</p>
            )}
            {connDetails.envReadiness.missingEmbeddedSignupFields.length > 0 && (
              <p className="font-mono text-[11px]">
                Embedded Signup: {connDetails.envReadiness.missingEmbeddedSignupFields.join(' · ')}
              </p>
            )}
          </div>
        )}

        {/* Coexistence Inspector */}
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-blue-950">
                {t('فحص أهلية وضع التعايش (WhatsApp Business App + Cloud API معاً)', 'Coexistence Eligibility Inspector')}
              </h3>
              <p className="mt-0.5 text-[11px] text-blue-900">
                {conn?.coexistenceReasonAr || coex?.summaryAr}
              </p>
            </div>
            <button
              type="button"
              disabled={coexistenceCheckMutation.isPending}
              onClick={() => coexistenceCheckMutation.mutate()}
              className="rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {t('فحص أهلية التعايش الآن', 'Run Coexistence Check')}
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-700">
                {t('الأجهزة المرتبطة حالياً بالهاتف (0-20)', 'Linked Devices Count (0-20)')}
              </label>
              <input
                type="number"
                min={0}
                max={20}
                value={linkedDevicesCount}
                onChange={(e) => setLinkedDevicesCount(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs"
              />
            </div>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={portfolioVerified}
                onChange={(e) => setPortfolioVerified(e.target.checked)}
              />
              <span>{t('توثيق Meta Business Portfolio مكتمل', 'Business Portfolio Verified')}</span>
            </label>
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={metaCoexistenceApproved}
                onChange={(e) => setMetaCoexistenceApproved(e.target.checked)}
              />
              <span>{t('تفعيل Tech Provider / التعايش في Meta', 'Meta Coexistence Approved')}</span>
            </label>
          </div>

          {(coex?.blockersAr ?? []).length > 0 && (
            <ul className="space-y-1 border-t border-blue-200/70 pt-2 text-[11px] text-amber-900">
              {coex!.blockersAr.map((b, idx) => (
                <li key={idx} className="flex items-start gap-1.5">
                  <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Embedded Signup Dialog */}
        {showSignupDialog && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
            <h3 className="text-xs font-bold text-emerald-950">
              {t('إتمام تبادل رمز Meta Embedded Signup على الخادم', 'Server-Side Meta Embedded Signup Exchange')}
            </h3>
            <p className="text-[11px] text-emerald-900">
              {t(
                'أدخل رمز التفويض (Authorization Code) الناتج من نافذة Meta Embedded Signup الرسمية ليتم تبادله على الخادم دون كشف أي أسرار في المتصفح.',
                'Paste the Authorization Code returned by Meta Embedded Signup to exchange safely on the server.',
              )}
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <input
                dir="ltr"
                value={signupCode}
                onChange={(e) => setSignupCode(e.target.value)}
                placeholder="Meta Authorization Code"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
              />
              <input
                dir="ltr"
                value={signupWabaId}
                onChange={(e) => setSignupWabaId(e.target.value)}
                placeholder="WABA ID (optional)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
              />
              <input
                dir="ltr"
                value={signupPhoneNumberId}
                onChange={(e) => setSignupPhoneNumberId(e.target.value)}
                placeholder="Phone Number ID (optional)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={signupCoexistence}
                  onChange={(e) => setSignupCoexistence(e.target.checked)}
                />
                <span>{t('طلب وضع التعايش مع تطبيق الهاتف (Coexistence)', 'Request Coexistence Mode')}</span>
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSignupDialog(false)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  {t('إلغاء', 'Cancel')}
                </button>
                <button
                  type="button"
                  disabled={!signupCode.trim() || embeddedSignupMutation.isPending}
                  onClick={() => embeddedSignupMutation.mutate()}
                  className="rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {t('تبادل الرمز وحفظ الربط', 'Exchange & Connect')}
                </button>
              </div>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs">
          <Webhook className="h-4 w-4 text-blue-600" />
          <span className="font-semibold text-slate-700">{t('رابط Webhook الرسمي:', 'Official Webhook Endpoint:')}</span>
          <code className="font-mono text-blue-700">{webhookUrl}</code>
        </div>
      </div>

      {/* 4. Approved Templates Manager */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-950">
              {t('4. مدير قوالب WhatsApp المعتمدة في قاعدة البيانات', '4. Database WhatsApp Templates Manager')}
            </h2>
            <p className="text-xs text-slate-500">
              {t('تُستخدم القوالب لإعادة فتح التواصل بعد انتهاء نافذة الـ 24 ساعة وتنبيهات المراحل.', 'Used for out-of-window notifications and order stage alerts.')}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setEditingTemplate({
                key: '',
                metaTemplateName: '',
                category: 'UTILITY',
                language: 'ar',
                titleAr: '',
                bodyAr: '',
                metaStatus: 'LOCAL_DRAFT',
                isActive: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{t('إضافة / تعديل قالب', 'Add Template')}</span>
          </button>
        </div>

        {editingTemplate && (
          <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 space-y-3 text-xs">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <input
                dir="ltr"
                value={editingTemplate.key || ''}
                onChange={(e) => setEditingTemplate((p) => ({ ...p, key: e.target.value }))}
                placeholder="Template key (e.g. order_ready)"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
              <input
                dir="ltr"
                value={editingTemplate.metaTemplateName || ''}
                onChange={(e) => setEditingTemplate((p) => ({ ...p, metaTemplateName: e.target.value }))}
                placeholder="Meta template name"
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              />
              <input
                value={editingTemplate.titleAr || ''}
                onChange={(e) => setEditingTemplate((p) => ({ ...p, titleAr: e.target.value }))}
                placeholder={t('عنوان القالب بالعربية', 'Arabic Title')}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              />
              <select
                value={editingTemplate.category || 'UTILITY'}
                onChange={(e) =>
                  setEditingTemplate((p) => ({
                    ...p,
                    category: e.target.value as 'UTILITY' | 'MARKETING' | 'AUTHENTICATION',
                  }))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2"
              >
                <option value="UTILITY">UTILITY</option>
                <option value="MARKETING">MARKETING</option>
                <option value="AUTHENTICATION">AUTHENTICATION</option>
              </select>
              <select
                value={editingTemplate.metaStatus || 'LOCAL_DRAFT'}
                onChange={(e) =>
                  setEditingTemplate((p) => ({
                    ...p,
                    metaStatus: e.target.value as 'LOCAL_DRAFT' | 'PENDING' | 'APPROVED' | 'REJECTED',
                  }))
                }
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono"
              >
                <option value="LOCAL_DRAFT">LOCAL_DRAFT</option>
                <option value="PENDING">PENDING</option>
                <option value="APPROVED">APPROVED</option>
                <option value="REJECTED">REJECTED</option>
              </select>
              <label className="flex items-center gap-2 px-2 font-semibold">
                <input
                  type="checkbox"
                  checked={editingTemplate.isActive ?? true}
                  onChange={(e) => setEditingTemplate((p) => ({ ...p, isActive: e.target.checked }))}
                />
                <span>{t('مفعّل', 'Active')}</span>
              </label>
            </div>
            <textarea
              rows={3}
              value={editingTemplate.bodyAr || ''}
              onChange={(e) => setEditingTemplate((p) => ({ ...p, bodyAr: e.target.value }))}
              placeholder={t('نص القالب (مثال: مرحباً {{customerName}}...)', 'Template body...')}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={saveTemplateMutation.isPending}
                onClick={() => saveTemplateMutation.mutate()}
                className="rounded-xl bg-blue-600 px-4 py-1.5 font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t('حفظ القالب', 'Save Template')}
              </button>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {(status?.templates ?? []).map((tpl) => (
            <div key={tpl.key} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{tpl.titleAr}</span>
                <div className="flex items-center gap-2">
                  <span className="rounded-md bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700 border border-slate-200">
                    {tpl.metaStatus || 'LOCAL_DRAFT'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingTemplate(tpl)}
                    className="rounded-md p-1 text-blue-700 hover:bg-blue-50"
                    title={t('تعديل القالب', 'Edit')}
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <p className="font-mono text-[11px] text-blue-700">{tpl.metaTemplateName} · {tpl.category || 'UTILITY'}</p>
              <p className="leading-relaxed text-slate-600">{tpl.bodyAr}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 5. Outbox & Retry Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-950">
            {t('5. الصندوق الصادر ومحاولات إعادة الإرسال (Transactional Outbox)', '5. WhatsApp Outbox & Retries')}
          </h2>
          <span className="font-mono text-xs text-slate-500">{(outboxData?.items ?? []).length}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-start font-semibold">{t('المستلم / الحدث', 'Recipient / Event')}</th>
                <th className="py-2 text-start font-semibold">{t('الحالة', 'Status')}</th>
                <th className="py-2 text-start font-semibold">{t('المحاولات', 'Attempts')}</th>
                <th className="py-2 text-end font-semibold">{t('إجراء', 'Action')}</th>
              </tr>
            </thead>
            <tbody>
              {(outboxData?.items ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-5 text-center text-slate-500">
                    {t('لا توجد عناصر في الصندوق الصادر حالياً', 'Outbox is empty')}
                  </td>
                </tr>
              ) : (
                outboxData!.items.map((item) => (
                  <tr key={item.id} className="border-b border-slate-100">
                    <td className="py-2.5">
                      <p dir="ltr" className="text-start font-mono font-bold text-slate-900">{item.recipientPhone}</p>
                      <p className="text-[11px] text-slate-500">{item.eventType}</p>
                      {item.lastError && <p className="text-[11px] text-amber-700">{item.lastError}</p>}
                    </td>
                    <td className="py-2.5 font-mono font-bold text-slate-800">{item.status}</td>
                    <td className="py-2.5 font-mono">{item.attempts}/{item.maxAttempts}</td>
                    <td className="py-2.5 text-end">
                      {item.status !== 'sent' && (
                        <button
                          type="button"
                          disabled={retryOutboxMutation.isPending}
                          onClick={() => retryOutboxMutation.mutate(item.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>{t('إعادة المحاولة', 'Retry')}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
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
                    <td dir="ltr" className="py-2.5 text-start font-mono text-slate-900">{m.phoneNumber}</td>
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
