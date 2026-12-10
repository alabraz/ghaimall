import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlarmClock,
  CheckCircle2,
  PauseCircle,
  Play,
  Plus,
  RefreshCw,
  ScrollText,
  XCircle,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatBaghdadDateTime,
  RECURRENCE_RULES,
  REMINDER_TYPES,
  REMINDER_TYPE_LABELS_AR,
  REMINDER_TYPE_LABELS_EN,
  type RecurrenceRule,
  type ReminderType,
} from '../../utils/domainRules.ts';

interface ChannelCapability {
  channel: 'in_site' | 'web_push' | 'whatsapp' | 'email';
  configured: boolean;
  labelAr: string;
  labelEn: string;
  statusNoteAr: string;
}

interface ReminderRow {
  id: string;
  customerId: string;
  orderId: string | null;
  reminderType: ReminderType;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  channelsJson: string[];
  scheduledFor: string;
  recurrenceRule: RecurrenceRule;
  status: string;
  skipReason: string | null;
  lastError: string | null;
  sentAt: string | null;
  customerName: string | null;
  customerPhone: string | null;
  orderNumber: string | null;
  orderStatus: string | null;
  orderPaymentStatus: string | null;
  logs: Array<{
    id: string;
    channel: string;
    status: string;
    errorMessage: string | null;
    createdAt: string;
  }>;
}

interface RemindersPayload {
  reminders: ReminderRow[];
  customers: Array<{
    id: string;
    fullName: string;
    primaryPhone: string;
    email: string | null;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    customerId: string;
    status: string;
    paymentStatus: string;
    remainingIqd: number;
  }>;
  channelCapabilities: ChannelCapability[];
}

export const AdminRemindersPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();

  const [customerId, setCustomerId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [reminderType, setReminderType] = useState<ReminderType>('pickup_slot');
  const [scheduledFor, setScheduledFor] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState<RecurrenceRule>('none');
  const [channels, setChannels] = useState<Array<'in_site' | 'web_push' | 'whatsapp' | 'email'>>(['in_site']);
  const [titleAr, setTitleAr] = useState('');
  const [bodyAr, setBodyAr] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery<RemindersPayload>({
    queryKey: ['admin-reminders'],
    queryFn: () =>
      apiRequest<RemindersPayload>('/api/admin/reminders', { requireAuthToken: true }),
    refetchInterval: 20_000,
  });

  const customerOrders = useMemo(() => {
    const all = data?.orders ?? [];
    if (!customerId) return all;
    return all.filter((o) => o.customerId === customerId);
  }, [data?.orders, customerId]);

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/reminders', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId,
          orderId: orderId || null,
          reminderType,
          titleAr,
          bodyAr,
          channels,
          scheduledFor,
          recurrenceRule,
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم إنشاء التذكير المجدول بنجاح.', 'Reminder scheduled successfully.'));
      setTitleAr('');
      setBodyAr('');
      void qc.invalidateQueries({ queryKey: ['admin-reminders'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const runAction = useMutation({
    mutationFn: ({ id, action }: { id?: string; action: 'pause' | 'resume' | 'cancel' | 'retry' | 'run-due' }) => {
      const path = id ? `/api/admin/reminders/${id}/${action}` : '/api/admin/reminders/run-due';
      return apiRequest(path, { method: 'POST', requireAuthToken: true });
    },
    onSuccess: () => {
      setFeedback(t('تم تنفيذ الإجراء وتحديث حالة التذكيرات.', 'Action completed.'));
      void qc.invalidateQueries({ queryKey: ['admin-reminders'] });
    },
    onError: (err: Error) => setFeedback(err.message),
  });

  const toggleChannel = (ch: 'in_site' | 'web_push' | 'whatsapp' | 'email') => {
    setChannels((prev) => {
      if (prev.includes(ch)) {
        return prev.length === 1 ? prev : prev.filter((x) => x !== ch);
      }
      return [...prev, ch];
    });
  };

  const filteredReminders = useMemo(() => {
    const list = data?.reminders ?? [];
    if (statusFilter === 'all') return list;
    return list.filter((r) => r.status === statusFilter);
  }, [data?.reminders, statusFilter]);

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-950">
            {t('نظام التذكيرات المجدولة المستقل (عملاء ورسائل)', 'Customer Reminders Scheduler')}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'جدولة تذكيرات الاستلام والجاهزية والفواتير والمتابعة الدورية مع الإيقاف/الإلغاء التلقائي عند السداد أو الإلغاء.',
              'Schedule one-time or recurring reminders with Baghdad scheduling, auto-skip for paid invoices, and full dispatch logs.',
            )}
          </p>
        </div>

        <button
          type="button"
          disabled={runAction.isPending}
          onClick={() => runAction.mutate({ action: 'run-due' })}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
        >
          <Play className="h-3.5 w-3.5 text-blue-600" />
          <span>{t('تشغيل التذكيرات المستحقة الآن', 'Run Due Reminders Now')}</span>
        </button>
      </div>

      {/* Honest 4-Channel Capability Matrix */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(data?.channelCapabilities ?? []).map((cap) => (
          <div
            key={cap.channel}
            className={`rounded-2xl border p-4 text-xs ${
              cap.configured
                ? 'border-emerald-200 bg-emerald-50/40'
                : 'border-amber-200 bg-amber-50/40'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-slate-950">{locale === 'ar' ? cap.labelAr : cap.labelEn}</p>
              {cap.configured ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              ) : (
                <AlarmClock className="h-4 w-4 text-amber-600 shrink-0" />
              )}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">{cap.statusNoteAr}</p>
          </div>
        ))}
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-semibold text-blue-900">
          {feedback}
        </div>
      )}

      {/* Create Reminder Form */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-950">
          <Plus className="h-4 w-4 text-blue-600" />
          <span>{t('جدولة تذكير جديد', 'Schedule New Reminder')}</span>
        </h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('العميل *', 'Customer *')}</label>
            <select
              value={customerId}
              onChange={(e) => {
                setCustomerId(e.target.value);
                setOrderId('');
              }}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">{t('اختر العميل...', 'Select customer...')}</option>
              {(data?.customers ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} — {c.primaryPhone}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('الطلب المرتبط (اختياري)', 'Linked Order')}</label>
            <select
              value={orderId}
              onChange={(e) => setOrderId(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              <option value="">{t('بدون ربط بطلب', 'None')}</option>
              {customerOrders.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.orderNumber} ({o.status} / {o.paymentStatus})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('نوع التذكير', 'Reminder Type')}</label>
            <select
              value={reminderType}
              onChange={(e) => setReminderType(e.target.value as ReminderType)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {REMINDER_TYPES.map((rt) => (
                <option key={rt} value={rt}>
                  {locale === 'ar' ? REMINDER_TYPE_LABELS_AR[rt] : REMINDER_TYPE_LABELS_EN[rt]}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('التكرار', 'Recurrence')}</label>
            <select
              value={recurrenceRule}
              onChange={(e) => setRecurrenceRule(e.target.value as RecurrenceRule)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
            >
              {RECURRENCE_RULES.map((rule) => (
                <option key={rule} value={rule}>
                  {rule === 'none'
                    ? t('مرة واحدة فقط', 'One-time')
                    : rule === 'weekly'
                      ? t('أسبوعياً', 'Weekly')
                      : rule === 'biweekly'
                        ? t('كل أسبوعين', 'Biweekly')
                        : t('شهرياً', 'Monthly')}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('عنوان التذكير *', 'Title *')}</label>
            <input
              value={titleAr}
              onChange={(e) => setTitleAr(e.target.value)}
              placeholder={t('تذكير بموعد استلام الملابس', 'Pickup reminder')}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('موعد الإرسال (بغداد) *', 'Schedule Date/Time *')}</label>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700">{t('قنوات الإرسال', 'Channels')}</label>
            <div className="mt-2 flex flex-wrap gap-3 text-xs">
              {(
                [
                  { id: 'in_site', label: t('داخل الموقع', 'In-Site') },
                  { id: 'web_push', label: 'Web Push' },
                  { id: 'whatsapp', label: 'WhatsApp' },
                  { id: 'email', label: 'Email' },
                ] as const
              ).map((ch) => (
                <label key={ch.id} className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={channels.includes(ch.id)}
                    onChange={() => toggleChannel(ch.id)}
                  />
                  <span>{ch.label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label className="block text-xs font-semibold text-slate-700">{t('نص رسالة التذكير *', 'Reminder Body *')}</label>
            <textarea
              rows={2}
              value={bodyAr}
              onChange={(e) => setBodyAr(e.target.value)}
              placeholder={t('مرحباً، نذكركم بموعد...', 'Reminder details...')}
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
          </div>
          <button
            type="button"
            disabled={createMutation.isPending || !customerId || !scheduledFor || !titleAr.trim() || !bodyAr.trim()}
            onClick={() => createMutation.mutate()}
            className="rounded-xl bg-blue-600 px-5 py-3 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50 shrink-0"
          >
            {createMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('حفظ وجدولة التذكير', 'Schedule Reminder')}
          </button>
        </div>
      </div>

      {/* Scheduled Reminders Table */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-bold text-slate-950">{t('جدول التذكيرات وسجل التنفيذ', 'Reminders & Dispatch Logs')}</h2>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {['all', 'scheduled', 'paused', 'sent', 'skipped', 'cancelled', 'failed'].map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`rounded-lg px-2.5 py-1 font-semibold ${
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
          <div className="space-y-3">
            {filteredReminders.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-200 p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold text-blue-700">
                      {REMINDER_TYPE_LABELS_AR[r.reminderType] || r.reminderType} ·{' '}
                      {r.recurrenceRule === 'none' ? t('مرة واحدة', 'Once') : r.recurrenceRule} ·{' '}
                      {(r.channelsJson ?? []).join(', ')}
                    </p>
                    <p className="text-sm font-bold text-slate-950">{r.titleAr}</p>
                    <p className="text-slate-600">{r.bodyAr}</p>
                    <p className="text-[11px] text-slate-500">
                      {r.customerName} ({r.customerPhone}) {r.orderNumber ? `· ${r.orderNumber}` : ''} ·{' '}
                      <span className="font-mono">{formatBaghdadDateTime(r.scheduledFor, locale)}</span>
                    </p>
                    {(r.skipReason || r.lastError) && (
                      <p className="text-[11px] font-semibold text-amber-700">
                        {r.skipReason || r.lastError}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <span className="font-mono font-bold text-slate-800">{r.status}</span>
                    {r.status === 'scheduled' && (
                      <button
                        type="button"
                        onClick={() => runAction.mutate({ id: r.id, action: 'pause' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <PauseCircle className="h-3 w-3" />
                        <span>{t('إيقاف مؤقت', 'Pause')}</span>
                      </button>
                    )}
                    {r.status === 'paused' && (
                      <button
                        type="button"
                        onClick={() => runAction.mutate({ id: r.id, action: 'resume' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-blue-200 px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        <Play className="h-3 w-3" />
                        <span>{t('استئناف', 'Resume')}</span>
                      </button>
                    )}
                    {['scheduled', 'failed', 'paused'].includes(r.status) && (
                      <button
                        type="button"
                        onClick={() => runAction.mutate({ id: r.id, action: 'retry' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-700 hover:bg-emerald-50"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>{t('إرسال الآن', 'Run Now')}</span>
                      </button>
                    )}
                    {!['cancelled', 'sent'].includes(r.status) && (
                      <button
                        type="button"
                        onClick={() => runAction.mutate({ id: r.id, action: 'cancel' })}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 px-2.5 py-1 font-semibold text-rose-700 hover:bg-rose-50"
                      >
                        <XCircle className="h-3 w-3" />
                        <span>{t('إلغاء', 'Cancel')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setExpandedLogId((cur) => (cur === r.id ? null : r.id))}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 font-semibold text-slate-600 hover:bg-slate-50"
                    >
                      <ScrollText className="h-3 w-3" />
                      <span>{t(`السجل (${r.logs.length})`, `Logs (${r.logs.length})`)}</span>
                    </button>
                  </div>
                </div>

                {expandedLogId === r.id && (
                  <div className="mt-3 border-t border-slate-100 pt-3 space-y-1.5">
                    {r.logs.length === 0 ? (
                      <p className="text-slate-400">{t('لا توجد محاولات إرسال مسجلة بعد.', 'No dispatch attempts yet.')}</p>
                    ) : (
                      r.logs.map((l) => (
                        <div key={l.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-[11px]">
                          <span className="font-mono font-semibold text-slate-800">
                            {l.channel} → {l.status}
                          </span>
                          <span className="text-slate-600">{l.errorMessage || t('تم التسليم', 'Delivered')}</span>
                          <span className="font-mono text-slate-400">{formatBaghdadDateTime(l.createdAt, locale)}</span>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </PageTransition>
  );
};
