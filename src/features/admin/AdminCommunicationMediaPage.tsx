import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileWarning,
  HardDrive,
  Lock,
  MessageCircle,
  Play,
  QrCode,
  RefreshCw,
  ScrollText,
  Send,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  buildReadyWhatsAppText,
  formatBaghdadDateTime,
  normalizePhoneDigits,
} from '../../utils/domainRules.ts';
import {
  buildWhatsAppDispatchUrl,
  disconnectWhatsAppQrSession,
  loadWhatsAppQrSession,
  markWhatsAppQrLinked,
  type WhatsAppQrSessionState,
} from '../../lib/whatsappSession.ts';

interface OverviewPayload {
  permissions: {
    isSuperAdmin: boolean;
    canManageMedia: boolean;
    canEditRetentionHours: boolean;
    canManageWhatsapp: boolean;
    canRevealPhone: boolean;
  };
  storageStatus: {
    s3Configured: boolean;
    bucketName: string | null;
    modeLabel: string;
  };
  mediaStats: {
    totalCount: number;
    activeCount: number;
    scheduledCount: number;
    deletedCount: number;
    failedCount: number;
    totalStorageBytesActive: number;
    freedStorageBytes: number;
  };
  mediaJobs: Array<{
    id: string;
    orderId: string;
    orderNumber: string;
    orderStatus: string;
    deliveredAt: string | null;
    scheduledFor: string;
    status: string;
    attempts: number;
    maxAttempts: number;
    lastError: string | null;
    photoCount: number;
  }>;
  deletionLogs: Array<{
    id: string;
    orderNumber: string | null;
    objectKey: string;
    storageProvider: string;
    freedBytes: number;
    status: string;
    errorMessage: string | null;
    executedBy: string;
    createdAt: string;
  }>;
  whatsappStatus: {
    isConfigured: boolean;
    statusLabel: string;
    missingFields: string[];
    graphApiVersion: string;
    templates: Array<{
      key: string;
      metaTemplateName: string;
      titleAr: string;
      bodyPreviewAr: string;
    }>;
  };
  settings: {
    autoSendOnReady: boolean;
    autoSendEvents: Record<string, boolean>;
    selectedTemplateKey: string;
    customReadyMessageAr: string | null;
    mediaRetentionHours: number;
    autoDeleteMediaEnabled: boolean;
    updatedAt: string;
  };
  notifications: Array<{
    id: string;
    orderNumber: string | null;
    customerName: string | null;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    channel: string;
    deliveryStatus: string;
    isRead: boolean;
    readAt: string | null;
    createdAt: string;
  }>;
  messageLogs: Array<{
    id: string;
    direction: string;
    eventType: string | null;
    orderNumber: string | null;
    customerName: string | null;
    phoneNumberMasked: string;
    messageType: string;
    templateName: string | null;
    payloadPreview: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminCommunicationMediaPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'media' | 'whatsapp' | 'notifications' | 'logs'>('media');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [revealedPhones, setRevealedPhones] = useState<Record<string, string>>({});

  // Settings form state
  const [autoSendOnReady, setAutoSendOnReady] = useState(true);
  const [autoSendEvents, setAutoSendEvents] = useState<Record<string, boolean>>({
    order_ready: true,
    order_created: false,
    clothes_received: false,
    order_delivered: false,
  });
  const [customReadyMessageAr, setCustomReadyMessageAr] = useState('');
  const [autoDeleteMediaEnabled, setAutoDeleteMediaEnabled] = useState(true);
  const [mediaRetentionHours, setMediaRetentionHours] = useState(48);

  // Open Customer Chat helper state (Mode A)
  const [chatPhone, setChatPhone] = useState('0770');
  const [chatMessage, setChatMessage] = useState('مرحباً، طلبكم من مغسلة غيمة لوندري جاهز للتسليم.');
  const [qrSession, setQrSession] = useState<WhatsAppQrSessionState>(() => loadWhatsAppQrSession());

  useEffect(() => {
    const syncQr = () => setQrSession(loadWhatsAppQrSession());
    window.addEventListener('ghaima-wa-qr-updated', syncQr);
    return () => window.removeEventListener('ghaima-wa-qr-updated', syncQr);
  }, []);

  const { data, isLoading, error } = useQuery<OverviewPayload>({
    queryKey: ['admin-comm-media-overview'],
    queryFn: () => apiRequest<OverviewPayload>('/api/admin/comm-media/overview', { requireAuthToken: true }),
    refetchInterval: 20_000,
  });

  useEffect(() => {
    if (!data?.settings) return;
    setAutoSendOnReady(data.settings.autoSendOnReady);
    setAutoSendEvents(data.settings.autoSendEvents ?? { order_ready: true });
    setCustomReadyMessageAr(data.settings.customReadyMessageAr ?? '');
    setAutoDeleteMediaEnabled(data.settings.autoDeleteMediaEnabled);
    setMediaRetentionHours(data.settings.mediaRetentionHours ?? 48);
  }, [data?.settings]);

  const saveSettingsMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/comm-media/settings', {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify({
          autoSendOnReady,
          autoSendEvents,
          customReadyMessageAr: customReadyMessageAr.trim() || null,
          autoDeleteMediaEnabled,
          ...(data?.permissions.canEditRetentionHours ? { mediaRetentionHours } : {}),
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم حفظ إعدادات التواصل والوسائط بنجاح', 'Communication & media settings saved'));
      void qc.invalidateQueries({ queryKey: ['admin-comm-media-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر حفظ الإعدادات', 'Failed to save settings'));
    },
  });

  const runCleanupMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ processedJobs: number; deletedFiles: number; failedFiles: number }>(
        '/api/admin/comm-media/media/run-cleanup',
        { method: 'POST', requireAuthToken: true },
      ),
    onSuccess: (res) => {
      setFeedback(
        t(
          `تم فحص المهام المستحقة: معالجة ${res.processedJobs} طلب، حذف ${res.deletedFiles} ملف، أخطاء ${res.failedFiles}`,
          `Cleanup finished: ${res.processedJobs} jobs, ${res.deletedFiles} deleted, ${res.failedFiles} failed`,
        ),
      );
      void qc.invalidateQueries({ queryKey: ['admin-comm-media-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('فشل تشغيل التنظيف', 'Cleanup failed'));
    },
  });

  const retryJobMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest(`/api/admin/comm-media/media/jobs/${orderId}/retry`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تمت إعادة جدولة ومعالجة مهمة حذف الوسائط', 'Media deletion job retried'));
      void qc.invalidateQueries({ queryKey: ['admin-comm-media-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر إعادة المحاولة', 'Retry failed'));
    },
  });

  const cancelJobMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest(`/api/admin/comm-media/media/jobs/${orderId}/cancel`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تم إلغاء الحذف التلقائي المجدول لهذا الطلب', 'Scheduled deletion cancelled'));
      void qc.invalidateQueries({ queryKey: ['admin-comm-media-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر الإلغاء', 'Cancel failed'));
    },
  });

  const revealPhoneMutation = useMutation({
    mutationFn: (messageId: string) =>
      apiRequest<{ messageId: string; phoneNumber: string }>(
        `/api/admin/comm-media/messages/${messageId}/reveal-phone`,
        { method: 'POST', requireAuthToken: true },
      ),
    onSuccess: (res) => {
      setRevealedPhones((prev) => ({ ...prev, [res.messageId]: res.phoneNumber }));
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('غير مصرح بكشف الرقم', 'Cannot reveal phone'));
    },
  });

  const waMeHref = buildWhatsAppDispatchUrl({
    phoneNumber: chatPhone,
    message: chatMessage,
    qrLinked: qrSession.linked,
  });

  const logQrChatMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/whatsapp/send', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          phoneNumber: chatPhone,
          messageType: 'text',
          channelMode: 'whatsapp_web_qr',
          customText: chatMessage,
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم تسجيل الرسالة وإرسالها عبر جلسة واتساب ويب المربوطة', 'Logged and opened via linked WhatsApp Web'));
      void qc.invalidateQueries({ queryKey: ['admin-comm-media-overview'] });
    },
  });
  const previewReadyText = buildReadyWhatsAppText({
    customerName: 'سارة علي',
    orderNumber: 'GHM-261045',
    readyAtLabel: 'اليوم 05:30 مساءً',
    trackUrl:
      typeof window !== 'undefined'
        ? `${window.location.origin}/track-order/GHM-261045`
        : 'https://ghaymalaundary.store/track-order/GHM-261045',
    customTemplateAr: customReadyMessageAr || null,
  });

  if (isLoading) {
    return (
      <PageTransition className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </PageTransition>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
        {error instanceof Error ? error.message : t('تعذر تحميل مركز التواصل والوسائط', 'Failed to load')}
      </div>
    );
  }

  const webhookUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/api/whatsapp/webhook`
      : 'https://ghaymalaundary.store/api/whatsapp/webhook';

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('مركز التواصل والوسائط', 'Communication & Media Center')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'إدارة الاحتفاظ التلقائي بالصور بعد التسليم (48 ساعة)، مركز WhatsApp الرسمي وWhatsApp Web، الإشعارات، وسجلات الرسائل.',
              'Manage 48h post-delivery media retention, official Meta WhatsApp Cloud API & WhatsApp Web, notifications, and privacy-masked logs.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold ${
              data.storageStatus.s3Configured
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-slate-200 bg-slate-100 text-slate-700'
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>{data.storageStatus.modeLabel}</span>
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold ${
              data.whatsappStatus.isConfigured
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-amber-200 bg-amber-50 text-amber-800'
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            <span>{data.whatsappStatus.statusLabel}</span>
          </span>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3" role="tablist">
        {[
          { id: 'media', label: t('1. إدارة الوسائط والحذف', '1. Media Management'), icon: HardDrive },
          { id: 'whatsapp', label: t('2. مركز WhatsApp', '2. WhatsApp Center'), icon: MessageCircle },
          { id: 'notifications', label: t('3. مركز الإشعارات', '3. Notification Center'), icon: Bell },
          { id: 'logs', label: t('4. سجل الرسائل', '4. Message Logs'), icon: ScrollText },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SECTION 1: MEDIA MANAGEMENT */}
      {activeTab === 'media' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">{t('إجمالي الصور', 'Total Photos')}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-950">{data.mediaStats.totalCount}</p>
            </div>
            <div className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4">
              <p className="text-[11px] font-semibold text-blue-700">{t('صور نشطة', 'Active')}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-blue-900">{data.mediaStats.activeCount}</p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4">
              <p className="text-[11px] font-semibold text-amber-800">{t('مجدولة للحذف (48س)', 'Scheduled')}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-900">{data.mediaStats.scheduledCount}</p>
            </div>
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4">
              <p className="text-[11px] font-semibold text-emerald-800">{t('محذوفة تلقائياً', 'Auto Deleted')}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-900">{data.mediaStats.deletedCount}</p>
            </div>
            <div className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4">
              <p className="text-[11px] font-semibold text-rose-700">{t('أخطاء الحذف', 'Failed')}</p>
              <p className="mt-1 font-mono text-2xl font-bold text-rose-900">{data.mediaStats.failedCount}</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4">
              <p className="text-[11px] font-semibold text-slate-500">{t('المساحة النشطة / المحررة', 'Active / Freed')}</p>
              <p className="mt-1 font-mono text-xs font-bold text-slate-900">
                {formatBytes(data.mediaStats.totalStorageBytesActive)}
              </p>
              <p className="font-mono text-[11px] text-emerald-700">
                +{formatBytes(data.mediaStats.freedStorageBytes)} {t('محررة', 'freed')}
              </p>
            </div>
          </div>

          {/* Retention Policy Controls */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-950">
                  {t('سياسة الاحتفاظ التلقائي بالصور بعد التسليم', 'Post-Delivery Media Retention Policy')}
                </h2>
                <p className="text-xs text-slate-500">
                  {t(
                    'تُحفظ الصور طوال مراحل التنظيف والجاهزية، ويبدأ العد التنازلي للحذف فقط عند التحول إلى "تم التسليم". تبقى الفواتير والبيانات المالية دائمة.',
                    'Photos are preserved while processing or Ready. Countdown starts strictly on Delivered; invoices & accounting stay permanent.',
                  )}
                </p>
              </div>
              {data.permissions.canManageMedia && (
                <button
                  type="button"
                  disabled={runCleanupMutation.isPending}
                  onClick={() => runCleanupMutation.mutate()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>{t('تنفيذ فحص الحذف المستحق الآن', 'Run Due Cleanup Now')}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3 border-t border-slate-100 pt-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <input
                  type="checkbox"
                  checked={autoDeleteMediaEnabled}
                  disabled={!data.permissions.canManageMedia}
                  onChange={(e) => setAutoDeleteMediaEnabled(e.target.checked)}
                />
                <span>{t('تفعيل الحذف التلقائي بعد التسليم', 'Enable automated post-delivery media cleanup')}</span>
              </label>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <span>{t('مدة الاحتفاظ بعد التسليم (بالساعات)', 'Retention Hours After Delivery')}</span>
                  {!data.permissions.canEditRetentionHours && <Lock className="h-3.5 w-3.5 text-amber-600" />}
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={mediaRetentionHours}
                  disabled={!data.permissions.canEditRetentionHours}
                  onChange={(e) => setMediaRetentionHours(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm disabled:bg-slate-100 disabled:text-slate-500"
                />
                {!data.permissions.canEditRetentionHours && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    {t('تعديل مدة الاحتفاظ محصور بصلاحية SUPER_ADMIN فقط.', 'Restricted to SUPER_ADMIN only.')}
                  </p>
                )}
              </div>

              <div className="flex items-end">
                <button
                  type="button"
                  disabled={!data.permissions.canManageMedia || saveSettingsMutation.isPending}
                  onClick={() => saveSettingsMutation.mutate()}
                  className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {t('حفظ سياسة الوسائط', 'Save Policy')}
                </button>
              </div>
            </div>
          </div>

          {/* Deletion Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-950">
              {t('الطلبات المجدولة للحذف التلقائي', 'Scheduled Deletion Queue')}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="px-3 py-2.5 text-start font-semibold">{t('الطلب', 'Order')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('تاريخ التسليم', 'Delivered At')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('موعد الحذف', 'Scheduled For')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('الصور', 'Photos')}</th>
                    <th className="px-3 py-2.5 text-start font-semibold">{t('الحالة', 'Job Status')}</th>
                    <th className="px-3 py-2.5 text-end font-semibold">{t('إجراء', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.mediaJobs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-center text-slate-500">
                        {t('لا توجد مهام حذف مجدولة حالياً', 'No scheduled media deletion jobs')}
                      </td>
                    </tr>
                  ) : (
                    data.mediaJobs.map((j) => (
                      <tr key={j.id} className="border-b border-slate-100">
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-bold text-slate-950">{j.orderNumber}</span>
                          <span className="block text-[11px] text-slate-500">{j.orderStatus}</span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 tabular-nums">
                          {j.deliveredAt ? formatBaghdadDateTime(j.deliveredAt, locale) : '—'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3 text-amber-600" />
                            {formatBaghdadDateTime(j.scheduledFor, locale)}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold">{j.photoCount}</td>
                        <td className="px-3 py-2.5">
                          <span className="font-mono font-bold text-slate-900">{j.status}</span>
                          {j.lastError && <p className="text-[11px] text-rose-600">{j.lastError}</p>}
                        </td>
                        <td className="px-3 py-2.5 text-end">
                          <div className="inline-flex items-center gap-1.5">
                            {data.permissions.canManageMedia && (j.status === 'failed' || j.status === 'pending') && (
                              <button
                                type="button"
                                onClick={() => retryJobMutation.mutate(j.orderId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-blue-800 hover:bg-blue-100"
                              >
                                <RefreshCw className="h-3 w-3" />
                                <span>{t('إعادة محاولة', 'Retry')}</span>
                              </button>
                            )}
                            {data.permissions.canManageMedia && j.status === 'pending' && (
                              <button
                                type="button"
                                onClick={() => cancelJobMutation.mutate(j.orderId)}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>{t('إلغاء', 'Cancel')}</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Deletion Audit Logs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-950">
              {t('سجل عمليات حذف الوسائط التدقيقي', 'Media Deletion Audit Logs')}
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 text-start">{t('الطلب / المسار', 'Order / Object Key')}</th>
                    <th className="py-2 text-start">{t('المزود', 'Provider')}</th>
                    <th className="py-2 text-start">{t('النتيجة', 'Status')}</th>
                    <th className="py-2 text-start">{t('الحجم المحرر', 'Freed')}</th>
                    <th className="py-2 text-end">{t('الوقت', 'Time')}</th>
                  </tr>
                </thead>
                <tbody>
                  {data.deletionLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-500">
                        {t('لا توجد عمليات حذف منفذة بعد', 'No media deletion logs yet')}
                      </td>
                    </tr>
                  ) : (
                    data.deletionLogs.map((l) => (
                      <tr key={l.id} className="border-b border-slate-100">
                        <td className="py-2.5">
                          <span className="font-mono font-bold text-slate-900">{l.orderNumber || '—'}</span>
                          <span className="block font-mono text-[11px] text-slate-500 truncate max-w-xs">{l.objectKey}</span>
                          {l.errorMessage && <span className="block text-[11px] text-amber-700">{l.errorMessage}</span>}
                        </td>
                        <td className="py-2.5 font-mono">{l.storageProvider}</td>
                        <td className="py-2.5 font-mono font-bold">{l.status}</td>
                        <td className="py-2.5 font-mono">{formatBytes(l.freedBytes)}</td>
                        <td className="py-2.5 text-end text-slate-500 tabular-nums">
                          {formatBaghdadDateTime(l.createdAt, locale)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: WHATSAPP CENTER (Strict Separation: Mode A Web QR vs Mode B Official Meta Cloud API) */}
      {activeTab === 'whatsapp' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Mode A: WhatsApp Web — QR Connection */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="inline-block rounded-lg border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                    Mode A
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                      qrSession.linked
                        ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                        : 'border border-amber-200 bg-amber-50 text-amber-800'
                    }`}
                  >
                    {qrSession.linked ? t('مربوط عبر QR', 'QR Linked') : t('بانتظار ربط QR', 'Not Linked Yet')}
                  </span>
                </div>
                <h2 className="mt-1.5 text-base font-bold text-slate-950">
                  {t('WhatsApp Web — الربط عبر QR', 'WhatsApp Web — QR Connection')}
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {t(
                    'اربط جهاز العمل مرة واحدة بمسح رمز QR لتفتح جميع محادثات العملاء وتُرسل الرسائل مباشرة من داخل النظام.',
                    'Link this workstation once via QR so all customer chats launch directly into your connected session.',
                  )}
                </p>
              </div>
              <QrCode className="h-6 w-6 text-blue-600 shrink-0" />
            </div>

            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                {t(
                  'ملاحظة أمنية: هذا الوضع يفتح الجلسة الرسمية من المتصفح فقط (Linked Devices -> Link a Device -> Scan QR) ولا يصل إلى الكوكيز أو يستخدم مكتبات غير رسمية.',
                  'Security Notice: Uses official browser WhatsApp Web session only; no unofficial scraping libraries.',
                )}
              </span>
            </div>

            <div className="flex flex-wrap gap-2.5">
              <a
                href="https://web.whatsapp.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <ExternalLink className="h-4 w-4" />
                <span>{t('فتح شاشة QR على واتساب ويب', 'Open WhatsApp Web QR')}</span>
              </a>

              {qrSession.linked ? (
                <button
                  type="button"
                  onClick={() => setQrSession(disconnectWhatsAppQrSession())}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 hover:bg-rose-100"
                >
                  <span>{t('إلغاء حالة الربط', 'Disconnect QR State')}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setQrSession(markWhatsAppQrLinked());
                    setFeedback(t('تم تأكيد ربط جلسة WhatsApp Web via QR داخل النظام', 'WhatsApp Web QR linked in system'));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <span>{t('تأكيد إتمام مسح QR والربط', 'Confirm QR Linked')}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-800 hover:border-blue-600"
              >
                <QrCode className="h-4 w-4 text-blue-600" />
                <span>{t('تعليمات الربط', 'Instructions')}</span>
              </button>
            </div>

            {/* In-System Customer Chat Desk */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900">
                {t('إرسال محادثة فورية للعميل وتوثيقها داخل النظام', 'In-System Customer Chat Dispatch')}
              </h3>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  dir="ltr"
                  value={chatPhone}
                  onChange={(e) => setChatPhone(e.target.value)}
                  placeholder="0770..."
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-left font-mono text-xs"
                />
                <input
                  value={chatMessage}
                  onChange={(e) => setChatMessage(e.target.value)}
                  placeholder={t('نص الرسالة المقترح...', 'Message preview...')}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
              </div>
              <a
                href={waMeHref}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => {
                  if (normalizePhoneDigits(chatPhone).length < 7 || !chatMessage.trim()) {
                    e.preventDefault();
                    setFeedback(t('أدخل رقم هاتف صحيح ونص رسالة أولاً', 'Enter valid phone and message'));
                    return;
                  }
                  logQrChatMutation.mutate();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Send className="h-3.5 w-3.5" />
                <span>
                  {qrSession.linked
                    ? t('إرسال عبر واتساب المربوط (QR)', 'Send via Linked WhatsApp (QR)')
                    : t('فتح محادثة العميل عبر واتساب', 'Open Customer Chat')}
                </span>
              </a>
            </div>
          </div>

          {/* Mode B: Official Meta WhatsApp Business Cloud API */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <span className="inline-block rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                  Mode B
                </span>
                <h2 className="mt-1 text-base font-bold text-slate-950">
                  Meta WhatsApp Business Cloud API ({data.whatsappStatus.graphApiVersion})
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  {t(
                    'القناة الرسمية للإرسال التلقائي عند جاهزية الطلب والتحقق من Webhook عبر الخادم.',
                    'Official server-side API for automated Ready notifications and HMAC-verified webhooks.',
                  )}
                </p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-bold shrink-0 ${
                  data.whatsappStatus.isConfigured
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-amber-200 bg-amber-50 text-amber-800'
                }`}
              >
                {data.whatsappStatus.isConfigured ? (
                  <CheckCircle2 className="h-4 w-4" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
                <span>{data.whatsappStatus.statusLabel}</span>
              </span>
            </div>

            {!data.whatsappStatus.isConfigured && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                <p className="font-bold text-slate-900">WhatsApp API: Not Configured</p>
                <p className="mt-1 text-slate-600">
                  {t(
                    'للتفعيل، أضف متغيرات البيئة التالية في الخادم (Hostinger / .env) دون كشفها في الواجهة:',
                    'Add these backend environment variables on the server:',
                  )}
                </p>
                <p className="mt-1 font-mono text-[11px] text-slate-900">
                  {data.whatsappStatus.missingFields.join(' · ')}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5 text-xs">
              <span className="font-semibold text-slate-700">{t('Webhook Endpoint:', 'Webhook Endpoint:')} </span>
              <code className="font-mono text-blue-700">{webhookUrl}</code>
            </div>

            {/* Auto-send settings & Ready message template */}
            <div className="space-y-3 border-t border-slate-100 pt-3">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-900">
                <input
                  type="checkbox"
                  checked={autoSendOnReady}
                  onChange={(e) => {
                    setAutoSendOnReady(e.target.checked);
                    setAutoSendEvents((prev) => ({ ...prev, order_ready: e.target.checked }));
                  }}
                />
                <span>
                  {t(
                    'تفعيل الإرسال التلقائي عند تحول حالة الطلب إلى "جاهز للتسليم (Ready)"',
                    'Auto-send completion message when order status becomes Ready',
                  )}
                </span>
              </label>

              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t(
                    'قالب رسالة الجاهزية المخصص (المتغيرات: {{customerName}}, {{orderNumber}}, {{deliveryDate}}, {{trackUrl}})',
                    'Custom Ready Message Template',
                  )}
                </label>
                <textarea
                  rows={3}
                  value={customReadyMessageAr}
                  onChange={(e) => setCustomReadyMessageAr(e.target.value)}
                  placeholder={t(
                    'اتركه فارغاً لاستخدام القالب الافتراضي المعتمد لغيمة لوندري...',
                    'Leave empty to use default Ghayma Ready template...',
                  )}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-xs">
                <p className="font-bold text-emerald-900">{t('معاينة حية لرسالة الجاهزية:', 'Live Ready Message Preview:')}</p>
                <pre className="mt-1.5 whitespace-pre-wrap font-sans text-slate-800 leading-relaxed">
                  {previewReadyText}
                </pre>
              </div>

              <button
                type="button"
                disabled={!data.permissions.canManageWhatsapp || saveSettingsMutation.isPending}
                onClick={() => saveSettingsMutation.mutate()}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {t('حفظ إعدادات الإرسال التلقائي', 'Save WhatsApp Automation')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: NOTIFICATION CENTER */}
      {activeTab === 'notifications' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t('مركز إشعارات العملاء داخل الموقع', 'In-App Customer Notifications Center')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'يعمل دائماً عند جاهزية الطلبات أو تحديثاتها حتى في حال عدم تفعيل WhatsApp API.',
                'Always delivers order alerts inside the website & customer portal regardless of WhatsApp availability.',
              )}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 text-start font-semibold">{t('العميل / الطلب', 'Customer / Order')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('الإشعار', 'Alert')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('حالة القراءة', 'Read Status')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{t('الوقت', 'Created')}</th>
                </tr>
              </thead>
              <tbody>
                {data.notifications.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-slate-500">
                      {t('لا توجد إشعارات مسجلة بعد', 'No notifications recorded yet')}
                    </td>
                  </tr>
                ) : (
                  data.notifications.map((n) => (
                    <tr key={n.id} className="border-b border-slate-100">
                      <td className="px-3 py-2.5">
                        <p className="font-bold text-slate-900">{n.customerName || 'زائر'}</p>
                        <p className="font-mono text-[11px] text-blue-700">{n.orderNumber || '—'}</p>
                      </td>
                      <td className="px-3 py-2.5 max-w-md">
                        <p className="font-semibold text-slate-900">{n.titleAr}</p>
                        <p className="text-slate-600 truncate">{n.bodyAr}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        {n.isRead ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            <span>
                              {t('مقروء', 'READ')}
                              {n.readAt ? ` · ${formatBaghdadDateTime(n.readAt, locale)}` : ''}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 text-[11px] font-bold text-blue-800">
                            {t('غير مقروء', 'UNREAD')}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-end text-slate-500 tabular-nums">
                        {formatBaghdadDateTime(n.createdAt, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SECTION 4: MESSAGE LOGS (Masked Phones + Role-Authorized Audited Reveal) */}
      {activeTab === 'logs' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-950">
              {t('سجل رسائل WhatsApp الصادرة والواردة', 'WhatsApp Outbound & Inbound Message Logs')}
            </h2>
            <p className="text-xs text-slate-500">
              {t(
                'تُخفى أرقام الهواتف جزئياً لحماية الخصوصية، ويُسجل كل طلب كشف رقم في سجل التدقيق الأمني.',
                'Phone numbers are partially masked by default; authorized full reveal is audit-logged.',
              )}
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2.5 text-start font-semibold">{t('الاتجاه / الطلب', 'Dir / Order')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('رقم الهاتف', 'Phone')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('المحتوى', 'Content')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('الحالة', 'Status')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{t('الوقت', 'Time')}</th>
                </tr>
              </thead>
              <tbody>
                {data.messageLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      {t('لا توجد رسائل مسجلة بعد', 'No message logs yet')}
                    </td>
                  </tr>
                ) : (
                  data.messageLogs.map((m) => (
                    <tr key={m.id} className="border-b border-slate-100">
                      <td className="px-3 py-2.5">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 font-mono text-[10px] font-bold ${
                            m.direction === 'inbound'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-blue-50 text-blue-800'
                          }`}
                        >
                          {m.direction === 'inbound' ? t('وارد', 'INBOUND') : t('صادر', 'OUTBOUND')}
                        </span>
                        <p className="mt-0.5 font-mono text-[11px] font-bold text-slate-900">
                          {m.orderNumber || m.customerName || '—'}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <span dir="ltr" className="font-mono text-slate-900">
                            {revealedPhones[m.id] || m.phoneNumberMasked}
                          </span>
                          {data.permissions.canRevealPhone && !revealedPhones[m.id] && (
                            <button
                              type="button"
                              onClick={() => revealPhoneMutation.mutate(m.id)}
                              title={t('كشف الرقم (يُسجل في التدقيق)', 'Reveal phone (audited)')}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:border-blue-600 hover:text-blue-700"
                            >
                              <Eye className="h-3 w-3" />
                              <span>{t('كشف', 'Reveal')}</span>
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 max-w-md">
                        {m.templateName && (
                          <p className="font-mono text-[11px] text-blue-700">{m.templateName}</p>
                        )}
                        <p className="text-slate-700 line-clamp-2">{m.payloadPreview}</p>
                        {m.errorMessage && (
                          <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-700">
                            <FileWarning className="h-3 w-3" />
                            <span>{m.errorMessage}</span>
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono font-bold text-slate-800">{m.status}</td>
                      <td className="px-3 py-2.5 text-end text-slate-500 tabular-nums">
                        {formatBaghdadDateTime(m.createdAt, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* WhatsApp Web QR Connection Modal */}
      {showQrModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-950">
                {t('خطوات ربط WhatsApp Web عبر رمز QR', 'Link WhatsApp Web via QR Code')}
              </h3>
              <button
                type="button"
                aria-label={t('إغلاق', 'Close')}
                onClick={() => setShowQrModal(false)}
                className="rounded-lg p-1 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="space-y-2.5 text-xs text-slate-700 list-decimal list-inside leading-relaxed">
              <li>{t('افتح تطبيق WhatsApp على هاتف العمل المعتمد.', 'Open WhatsApp on the business mobile phone.')}</li>
              <li>{t('انتقل إلى: الإعدادات > الأجهزة المرتبطة (Linked Devices).', 'Go to Linked Devices.')}</li>
              <li>{t('اضغط على "ربط جهاز (Link a Device)".', 'Tap "Link a Device".')}</li>
              <li>{t('افتح https://web.whatsapp.com من الزر أدناه وامسح رمز QR.', 'Open web.whatsapp.com below and scan the QR code.')}</li>
            </ol>
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
              {t(
                'تنبيه: جلسة WhatsApp Web تعمل داخل متصفح الموظف فقط ولا توفر إرسالاً تلقائياً عبر الخادم — للإرسال التلقائي استخدم Meta Cloud API.',
                'Note: WhatsApp Web runs strictly in your browser without server automation.',
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {t('إغلاق', 'Close')}
              </button>
              <a
                href="https://web.whatsapp.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>{t('فتح web.whatsapp.com', 'Open web.whatsapp.com')}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  setQrSession(markWhatsAppQrLinked());
                  setShowQrModal(false);
                  setFeedback(t('تم تفعيل الربط عبر QR داخل النظام', 'QR session activated in system'));
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                <span>{t('تم مسح QR وتفعيل الربط', 'Confirm QR Linked')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
