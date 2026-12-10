import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  Clock,
  Play,
  RefreshCw,
  Send,
  Users,
  XCircle,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatBaghdadDateTime,
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LABELS_AR,
  NOTIFICATION_TYPE_LABELS_EN,
  type NotificationType,
} from '../../utils/domainRules.ts';

interface AdminNotificationsPayload {
  notifications: Array<{
    id: string;
    customerId: string | null;
    orderId: string | null;
    notificationType: string;
    priority: string;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    bodyEn: string;
    channel: string;
    deliveryStatus: string;
    isRead: boolean;
    readAt: string | null;
    scheduledFor: string | null;
    sentAt: string | null;
    actionUrl: string | null;
    createdAt: string;
    customerName: string | null;
    customerPhone: string | null;
    orderNumber: string | null;
  }>;
  customers: Array<{
    id: string;
    fullName: string;
    primaryPhone: string;
    customerCode: string;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    customerId: string;
    status: string;
  }>;
  capabilities: {
    inSiteActive: boolean;
    webPushConfigured: boolean;
    activePushSubscriptions: number;
    whatsappConfigured: boolean;
  };
}

export const AdminNotificationsPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();

  const [targetMode, setTargetMode] = useState<'single' | 'multi' | 'all'>('single');
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [multiCustomerIds, setMultiCustomerIds] = useState<string[]>([]);
  const [orderId, setOrderId] = useState('');
  const [notificationType, setNotificationType] = useState<NotificationType>('ADMIN_NOTICE');
  const [priority, setPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [scheduleMode, setScheduleMode] = useState<'now' | 'later'>('now');
  const [scheduledFor, setScheduledFor] = useState('');
  const [sendWebPush, setSendWebPush] = useState(true);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [actionUrl, setActionUrl] = useState('/portal?tab=orders');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery<AdminNotificationsPayload>({
    queryKey: ['admin-notifications'],
    queryFn: () =>
      apiRequest<AdminNotificationsPayload>('/api/admin/notifications', { requireAuthToken: true }),
    refetchInterval: 20_000,
  });

  const customerOrders = useMemo(() => {
    const all = data?.orders ?? [];
    if (targetMode === 'single' && selectedCustomerId) {
      return all.filter((o) => o.customerId === selectedCustomerId);
    }
    return all;
  }, [data?.orders, targetMode, selectedCustomerId]);

  const sendMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ createdCount: number; scheduled: boolean }>('/api/admin/notifications', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          targetMode,
          customerIds:
            targetMode === 'single'
              ? selectedCustomerId
                ? [selectedCustomerId]
                : []
              : targetMode === 'multi'
                ? multiCustomerIds
                : undefined,
          orderId: orderId || null,
          notificationType,
          priority,
          titleAr,
          titleEn: titleEn || undefined,
          bodyAr,
          bodyEn: bodyEn || undefined,
          actionUrl: actionUrl.trim() || null,
          scheduledFor: scheduleMode === 'later' && scheduledFor ? scheduledFor : null,
          sendWebPush,
        }),
      }),
    onSuccess: (res) => {
      setFeedback(
        res.scheduled
          ? t(`تمت جدولة ${res.createdCount} إشعار بنجاح.`, `Scheduled ${res.createdCount} notifications.`)
          : t(`تم إرسال ${res.createdCount} إشعار للعملاء بنجاح.`, `Dispatched ${res.createdCount} notifications.`),
      );
      setTitleAr('');
      setTitleEn('');
      setBodyAr('');
      setBodyEn('');
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/admin/notifications/${id}/cancel`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تم إلغاء الإشعار المجدول.', 'Scheduled notification cancelled.'));
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
  });

  const retryMutation = useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/api/admin/notifications/${id}/retry`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      setFeedback(t('تمت إعادة محاولة إرسال الإشعار.', 'Retry executed.'));
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
  });

  const processDueMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ processed: number }>('/api/admin/notifications/process-due', {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: (res) => {
      setFeedback(t(`تمت معالجة ${res.processed} إشعارات مجدولة مستحقة.`, `Processed ${res.processed} due items.`));
      void qc.invalidateQueries({ queryKey: ['admin-notifications'] });
    },
  });

  const filteredRows = useMemo(() => {
    const rows = data?.notifications ?? [];
    if (statusFilter === 'all') return rows;
    return rows.filter((r) => r.deliveryStatus === statusFilter);
  }, [data?.notifications, statusFilter]);

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-950">
            {t('مركز إشعارات العملاء والإرسال المجدول', 'Customer Notifications & Broadcasts')}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'إرسال تنبيهات فورية أو مجدولة للعملاء داخل الموقع وعبر إشعارات المتصفح (Web Push).',
              'Send live or Baghdad-scheduled alerts to individual or all customers.',
            )}
          </p>
        </div>

        <button
          type="button"
          disabled={processDueMutation.isPending}
          onClick={() => processDueMutation.mutate()}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
        >
          <Play className="h-3.5 w-3.5 text-blue-600" />
          <span>{t('تشغيل المجدول المستحق الآن', 'Run Due Scheduled Now')}</span>
        </button>
      </div>

      {/* Channel Readiness Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 text-xs">
          <p className="font-bold text-emerald-900">{t('الإشعارات الفورية داخل الموقع', 'In-Site Live Alerts')}</p>
          <p className="mt-1 text-emerald-800">{t('نشطة ومباشرة (Realtime + تحديث تلقائي)', 'Active (Realtime + Poll)')}</p>
        </div>
        <div
          className={`rounded-2xl border p-4 text-xs ${
            data?.capabilities.webPushConfigured
              ? 'border-blue-200 bg-blue-50/50'
              : 'border-amber-200 bg-amber-50/50'
          }`}
        >
          <p className="font-bold text-slate-950">{t('إشعارات المتصفح (Web Push)', 'Browser Web Push')}</p>
          <p className="mt-1 text-slate-700 tabular-nums">
            {data?.capabilities.webPushConfigured
              ? t(
                  `مفعّل · ${data.capabilities.activePushSubscriptions} جهاز مشترك`,
                  `Configured · ${data.capabilities.activePushSubscriptions} active devices`,
                )
              : t('يتطلب ضبط VAPID_PUBLIC_KEY و VAPID_PRIVATE_KEY', 'Requires VAPID server keys')}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs">
          <p className="font-bold text-slate-950">{t('إجمالي الإشعارات المسجلة', 'Recorded Alerts')}</p>
          <p className="mt-1 font-mono text-base font-bold text-slate-900 tabular-nums">
            {data?.notifications.length ?? 0}
          </p>
        </div>
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
          {feedback}
        </div>
      )}

      {/* Compose Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
          <Send className="h-4 w-4 text-blue-600" />
          <span>{t('إنشاء وإرسال إشعار جديد', 'Compose & Dispatch Notification')}</span>
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الفئة المستهدفة', 'Audience')}</label>
            <select
              value={targetMode}
              onChange={(e) => setTargetMode(e.target.value as typeof targetMode)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="single">{t('عميل واحد محدد', 'Single Customer')}</option>
              <option value="multi">{t('عدة عملاء محددين', 'Selected Customers')}</option>
              <option value="all">{t('جميع العملاء المسجلين', 'All Customers Broadcast')}</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('نوع الإشعار', 'Notification Type')}</label>
            <select
              value={notificationType}
              onChange={(e) => setNotificationType(e.target.value as NotificationType)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {NOTIFICATION_TYPES.map((nt) => (
                <option key={nt} value={nt}>
                  {locale === 'ar' ? NOTIFICATION_TYPE_LABELS_AR[nt] : NOTIFICATION_TYPE_LABELS_EN[nt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الأولوية', 'Priority')}</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="normal">{t('عادي', 'Normal')}</option>
              <option value="high">{t('مهم', 'High')}</option>
              <option value="urgent">{t('عاجل', 'Urgent')}</option>
            </select>
          </div>
        </div>

        {targetMode === 'single' && (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('اختر العميل', 'Select Customer')}</label>
              <select
                value={selectedCustomerId}
                onChange={(e) => setSelectedCustomerId(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">{t('اختر من القائمة...', 'Select customer...')}</option>
                {(data?.customers ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} — {c.primaryPhone} ({c.customerCode})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('ربط بطلب (اختياري)', 'Linked Order (Optional)')}</label>
              <select
                value={orderId}
                onChange={(e) => {
                  setOrderId(e.target.value);
                  const found = customerOrders.find((o) => o.id === e.target.value);
                  if (found) setActionUrl(`/track/${found.orderNumber}`);
                }}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="">{t('بدون ربط بطلب', 'None')}</option>
                {customerOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} ({o.status})
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {targetMode === 'multi' && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              <Users className="h-3.5 w-3.5 text-blue-600" />
              <span>
                {t(`حدد العملاء (${multiCustomerIds.length} مختار):`, `Select customers (${multiCustomerIds.length} selected):`)}
              </span>
            </p>
            <div className="mt-2 grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-3">
              {(data?.customers ?? []).map((c) => {
                const checked = multiCustomerIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        setMultiCustomerIds((prev) =>
                          e.target.checked ? [...prev, c.id] : prev.filter((id) => id !== c.id),
                        );
                      }}
                    />
                    <span className="truncate font-medium">{c.fullName}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('عنوان الإشعار (عربي) *', 'Title (Arabic) *')}</label>
            <input
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={t('مثال: طلبك جاهز للتسليم اليوم', 'Order Ready for Delivery')}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('العنوان بالإنجليزية (اختياري)', 'Title (English, Optional)')}</label>
            <input
              value={titleEn}
              onChange={(e) => setTitleEn(e.target.value)}
              placeholder="Order Update"
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('نص الإشعار (عربي) *', 'Message (Arabic) *')}</label>
            <textarea
              rows={2}
              value={bodyAr}
              onChange={(e) => setBodyAr(e.target.value)}
              placeholder={t('اكتب تفاصيل الإشعار الموجه للعميل...', 'Enter notification body...')}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('رابط الإجراء داخل الموقع', 'Action URL')}</label>
            <input
              dir="ltr"
              value={actionUrl}
              onChange={(e) => setActionUrl(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
              <input
                type="radio"
                checked={scheduleMode === 'now'}
                onChange={() => setScheduleMode('now')}
              />
              <span>{t('إرسال فوري الآن', 'Send Immediately')}</span>
            </label>
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
              <input
                type="radio"
                checked={scheduleMode === 'later'}
                onChange={() => setScheduleMode('later')}
              />
              <span>{t('جدولة لاحقاً (بتوقيت بغداد)', 'Schedule Later')}</span>
            </label>
            {scheduleMode === 'later' && (
              <input
                type="datetime-local"
                value={scheduledFor}
                onChange={(e) => setScheduledFor(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs"
              />
            )}
            <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={sendWebPush}
                onChange={(e) => setSendWebPush(e.target.checked)}
              />
              <span>{t('تضمين Web Push للمشتركين', 'Also dispatch Web Push')}</span>
            </label>
          </div>

          <button
            type="button"
            disabled={sendMutation.isPending || !titleAr.trim() || !bodyAr.trim()}
            onClick={() => sendMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {scheduleMode === 'later' ? <Clock className="h-4 w-4" /> : <Bell className="h-4 w-4" />}
            <span>
              {sendMutation.isPending
                ? t('جارٍ التنفيذ...', 'Processing...')
                : scheduleMode === 'later'
                  ? t('جدولة الإشعار', 'Schedule Notification')
                  : t('إرسال الإشعار الآن', 'Send Notification Now')}
            </span>
          </button>
        </div>
      </div>

      {/* History Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-950">{t('سجل الإشعارات الصادرة والمجدولة', 'Sent & Scheduled Notifications')}</h2>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'scheduled', 'sent', 'failed', 'cancelled'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-3 py-1 font-semibold ${
                  statusFilter === st ? 'bg-slate-900 text-white' : 'border border-slate-200 bg-white text-slate-600'
                }`}
              >
                {st === 'all' ? t('الكل', 'All') : st}
              </button>
            ))}
          </div>
        </div>

        {isLoading ? (
          <div className="h-32 animate-pulse rounded-xl bg-slate-100" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-start text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('العميل / الطلب', 'Customer & Order')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('الإشعار', 'Notification')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('الحالة والقراءة', 'Status')}</th>
                  <th className="px-3 py-2.5 text-start font-semibold">{t('التوقيت', 'Timing')}</th>
                  <th className="px-3 py-2.5 text-end font-semibold">{t('إجراءات', 'Actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((n) => (
                  <tr key={n.id} className="hover:bg-slate-50/60">
                    <td className="px-3 py-2.5">
                      <p className="font-bold text-slate-900">{n.customerName || t('زائر / عام', 'Guest / All')}</p>
                      <p className="font-mono text-[11px] text-slate-500">{n.orderNumber || n.customerPhone || '—'}</p>
                    </td>
                    <td className="px-3 py-2.5 max-w-sm">
                      <p className="text-[11px] font-semibold text-blue-700">
                        {NOTIFICATION_TYPE_LABELS_AR[n.notificationType as NotificationType] || n.notificationType} · {n.priority}
                      </p>
                      <p className="font-bold text-slate-950">{n.titleAr}</p>
                      <p className="text-slate-600 line-clamp-2">{n.bodyAr}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-800">{n.deliveryStatus}</p>
                      <p className={n.isRead ? 'text-emerald-700' : 'text-amber-700'}>
                        {n.isRead ? t('مقروء', 'Read') : t('غير مقروء', 'Unread')}
                      </p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                      {n.scheduledFor
                        ? `${t('مجدول:', 'Sched:')} ${formatBaghdadDateTime(n.scheduledFor, locale)}`
                        : formatBaghdadDateTime(n.createdAt, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end">
                      <div className="flex justify-end gap-1.5">
                        {n.deliveryStatus === 'scheduled' && (
                          <button
                            type="button"
                            onClick={() => cancelMutation.mutate(n.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                          >
                            <XCircle className="h-3 w-3" />
                            <span>{t('إلغاء', 'Cancel')}</span>
                          </button>
                        )}
                        {n.deliveryStatus === 'failed' && (
                          <button
                            type="button"
                            onClick={() => retryMutation.mutate(n.id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>{t('إعادة المحاولة', 'Retry')}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </PageTransition>
  );
};
