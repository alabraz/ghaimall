import React, { useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Lock, PackageCheck, Search, ShieldCheck, Truck } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
  ORDER_STATUS_LABELS_AR,
  ORDER_STATUS_LABELS_EN,
  TRACKING_STAGE_LABELS_AR,
  TRACKING_STAGE_LABELS_EN,
  type OrderStatus,
  type TrackingStageCode,
} from '../../utils/domainRules.ts';

interface TrackedOrder {
  verificationRequired?: boolean;
  orderNumber: string;
  status: OrderStatus;
  trackingStage?: TrackingStageCode;
  paymentStatus?: string;
  serviceMode?: string;
  urgencyTier?: string;
  expectedReadyAt?: string | null;
  pickupScheduledAt?: string | null;
  pickupCourierStatus?: string | null;
  pickupConfirmedByName?: string | null;
  totalIqd?: number;
  paidIqd?: number;
  remainingIqd?: number;
  locationLabel?: string;
  createdAt?: string;
  updatedAt?: string;
  items?: Array<{ itemNameAr: string; quantity: number; lineTotalIqd: number }>;
  history?: Array<{ newStatus: OrderStatus; note: string | null; createdAt: string }>;
}

const STAGE_BADGE_STYLES: Record<TrackingStageCode, string> = {
  RECEIVED: 'border-slate-200 bg-slate-100 text-slate-800',
  PROCESSING: 'border-blue-200 bg-blue-50 text-blue-800',
  READY: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  DELIVERED: 'border-teal-200 bg-teal-50 text-teal-800',
  CANCELLED: 'border-rose-200 bg-rose-50 text-rose-800',
};

export const TrackOrderPage: React.FC = () => {
  const { orderNumber } = useParams();
  const [searchParams] = useSearchParams();
  const tokenFromQuery = searchParams.get('token') || '';
  const { t, locale } = useI18n();
  const [queryInput, setQueryInput] = useState(orderNumber || '');
  const [activeId, setActiveId] = useState(orderNumber || '');
  const [phoneInput, setPhoneInput] = useState('');
  const [submittedPhone, setSubmittedPhone] = useState('');

  React.useEffect(() => {
    if (orderNumber) {
      setQueryInput(orderNumber);
      setActiveId(orderNumber);
      setSubmittedPhone('');
    }
  }, [orderNumber]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['track-order', activeId, tokenFromQuery, submittedPhone],
    enabled: Boolean(activeId.trim()),
    retry: false,
    queryFn: () => {
      const params = new URLSearchParams();
      if (tokenFromQuery) params.set('token', tokenFromQuery);
      if (submittedPhone.trim()) params.set('phone', submittedPhone.trim());
      const qs = params.toString();
      return apiRequest<TrackedOrder>(
        `/api/public/orders/track/${encodeURIComponent(activeId.trim())}${qs ? `?${qs}` : ''}`,
        { requireAuthToken: false },
      );
    },
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryInput.trim()) return;
    setSubmittedPhone('');
    setActiveId(queryInput.trim());
  };

  const handlePhoneVerify = (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneInput.trim().length < 4) return;
    setSubmittedPhone(phoneInput.trim());
  };

  const stageCode: TrackingStageCode = data?.trackingStage || 'RECEIVED';

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">{t('تتبع حالة الطلب', 'Track Your Order')}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {t(
          'أدخل رقم الطلب (مثال: GHM-26...) أو امسح رمز QR المرفق مع الإيصال لمتابعة المراحل والفاتورة بأمان.',
          'Enter your order number (e.g. GHM-26...) or scan your receipt QR token.',
        )}
      </p>

      <form onSubmit={handleSearch} className="mt-6 flex gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            aria-label={t('رقم الطلب أو رمز QR', 'Order Number or QR Token')}
            placeholder={t('رقم الطلب أو رمز QR', 'Order Number or QR Token')}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 ps-10 pe-4 font-mono text-sm focus:border-blue-600 focus:outline-none"
          />
        </div>
        <button
          type="submit"
          className="rounded-xl bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          {t('تتبع', 'Track')}
        </button>
      </form>

      {isLoading && (
        <div className="mt-8 h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      )}

      {error && (
        <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error instanceof Error ? error.message : t('لم يتم العثور على الطلب', 'Order not found')}
        </div>
      )}

      {/* Privacy Verification Gate when querying by orderNumber alone without auth/QR/phone */}
      {data && data.verificationRequired && (
        <div className="mt-8 rounded-2xl border border-blue-200 bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <span className="text-xs text-slate-500">{t('رقم الطلب', 'Order No.')}</span>
              <h2 className="font-mono text-xl font-bold text-slate-950">{data.orderNumber}</h2>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold ${STAGE_BADGE_STYLES[stageCode]}`}
            >
              <PackageCheck className="h-3.5 w-3.5" />
              <span>
                {locale === 'ar' ? TRACKING_STAGE_LABELS_AR[stageCode] : TRACKING_STAGE_LABELS_EN[stageCode]}
              </span>
            </span>
          </div>

          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {t('مطلوب تأكيد الهوية لعرض التفاصيل المالية وموقع الشقة', 'Phone Verification Required')}
              </p>
              <p className="mt-1 text-amber-800">
                {t(
                  'حفاظاً على خصوصية عملاء غيمة لوندري، أدخل رقم الهاتف المسجل في الطلب (أو آخر 4 أرقام منه) لعرض تفاصيل القطع والمبالغ وسجل المراحل.',
                  'Enter the customer phone number (or last 4 digits) associated with this order to view full details.',
                )}
              </p>
            </div>
          </div>

          <form onSubmit={handlePhoneVerify} className="flex flex-wrap gap-3">
            <input
              dir="ltr"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder={t('رقم الهاتف أو آخر 4 أرقام (مثال: 1234)', 'Phone or last 4 digits')}
              aria-label={t('رقم الهاتف للتحقق', 'Verification phone number')}
              className="flex-1 min-w-52 rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-sm focus:border-blue-600 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <ShieldCheck className="h-4 w-4" />
              <span>{t('تحقق وعرض التفاصيل', 'Verify & View')}</span>
            </button>
          </form>
        </div>
      )}

      {/* Full Verified Order Details */}
      {data && !data.verificationRequired && (
        <div className="mt-8 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <span className="text-xs text-slate-500">{t('رقم الطلب', 'Order No.')}</span>
              <h2 className="font-mono text-xl font-bold text-slate-950">{data.orderNumber}</h2>
              <p className="mt-1 text-xs text-slate-600">{data.locationLabel}</p>
            </div>
            <div className="text-end space-y-1">
              <span
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 text-xs font-bold ${STAGE_BADGE_STYLES[stageCode]}`}
              >
                {locale === 'ar'
                  ? TRACKING_STAGE_LABELS_AR[stageCode]
                  : TRACKING_STAGE_LABELS_EN[stageCode]}
              </span>
              <p className="text-sm font-bold text-blue-700">
                {locale === 'ar'
                  ? ORDER_STATUS_LABELS_AR[data.status] || data.status
                  : ORDER_STATUS_LABELS_EN[data.status] || data.status}
              </p>
              <p className="text-[11px] font-semibold text-slate-500">
                {data.urgencyTier === 'express_24h'
                  ? t('مستعجل (24 ساعة)', 'Express 24h')
                  : t('قياسي (48 ساعة)', 'Standard 48h')}
                {data.expectedReadyAt ? ` · ${t('التسليم المتوقع:', 'Expected:')} ${formatBaghdadDateTime(data.expectedReadyAt, locale)}` : ''}
              </p>
              {data.updatedAt && (
                <p className="text-[11px] text-slate-400">
                  {t('آخر تحديث:', 'Last updated:')} {formatBaghdadDateTime(data.updatedAt, locale)}
                </p>
              )}
            </div>
          </div>

          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-xs font-semibold ${
              data.pickupCourierStatus === 'picked_up' ||
              data.pickupCourierStatus === 'handed_to_ghayma'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            <Truck className="h-4 w-4 shrink-0" />
            <span>
              {getPickupCourierMessage(
                data.pickupCourierStatus,
                data.pickupConfirmedByName,
                locale,
                data.serviceMode,
              )}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-4 border-b border-slate-100 pb-4 text-xs">
            <div>
              <span className="text-slate-500">{t('الإجمالي', 'Total')}</span>
              <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                {formatIqd(data.totalIqd ?? 0, locale)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">{t('المدفوع', 'Paid')}</span>
              <p className="mt-1 font-mono font-semibold text-emerald-700 tabular-nums">
                {formatIqd(data.paidIqd ?? 0, locale)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">{t('المتبقي', 'Remaining')}</span>
              <p className="mt-1 font-mono font-semibold text-amber-700 tabular-nums">
                {formatIqd(data.remainingIqd ?? 0, locale)}
              </p>
            </div>
          </div>

          {data.items && data.items.length > 0 && (
            <div className="border-b border-slate-100 pb-4">
              <h3 className="text-sm font-bold text-slate-900">{t('القطع والخدمات المطلوبة', 'Order Items')}</h3>
              <div className="mt-3 space-y-2">
                {data.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-slate-900">
                      {item.itemNameAr} × {item.quantity}
                    </span>
                    <span className="font-mono font-bold text-slate-800 tabular-nums">
                      {formatIqd(item.lineTotalIqd, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-bold text-slate-900">{t('سجل مراحل التنفيذ', 'Execution Timeline')}</h3>
            <ol className="mt-4 space-y-3 border-s border-slate-200 ps-4">
              {(data.history ?? []).map((h, i) => (
                <li key={i} className="text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-900">
                      {locale === 'ar' ? ORDER_STATUS_LABELS_AR[h.newStatus] || h.newStatus : h.newStatus}
                    </span>
                    <span className="font-mono text-slate-400 tabular-nums">
                      {formatBaghdadDateTime(h.createdAt, locale)}
                    </span>
                  </div>
                  {h.note && <p className="mt-1 text-slate-600">{h.note}</p>}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
