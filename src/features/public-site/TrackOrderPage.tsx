import React, { useState } from 'react';
import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, Truck } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
  ORDER_STATUS_LABELS_AR,
  ORDER_STATUS_LABELS_EN,
  type OrderStatus,
} from '../../utils/domainRules.ts';

interface TrackedOrder {
  orderNumber: string;
  status: OrderStatus;
  paymentStatus: string;
  serviceMode?: string;
  urgencyTier?: string;
  expectedReadyAt?: string | null;
  pickupCourierStatus?: string | null;
  pickupConfirmedByName?: string | null;
  totalIqd: number;
  paidIqd: number;
  remainingIqd: number;
  locationLabel: string;
  createdAt: string;
  items: Array<{ itemNameAr: string; quantity: number; lineTotalIqd: number }>;
  history: Array<{ newStatus: OrderStatus; note: string | null; createdAt: string }>;
}

export const TrackOrderPage: React.FC = () => {
  const { orderNumber } = useParams();
  const { t, locale } = useI18n();
  const [queryInput, setQueryInput] = useState(orderNumber || '');
  const [activeId, setActiveId] = useState(orderNumber || '');

  React.useEffect(() => {
    if (orderNumber) {
      setQueryInput(orderNumber);
      setActiveId(orderNumber);
    }
  }, [orderNumber]);

  const { data, isLoading, error } = useQuery({
    queryKey: ['track-order', activeId],
    enabled: Boolean(activeId.trim()),
    retry: false,
    queryFn: () => apiRequest<TrackedOrder>(`/api/public/orders/track/${encodeURIComponent(activeId.trim())}`),
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!queryInput.trim()) return;
    setActiveId(queryInput.trim());
  };

  return (
    <PageTransition className="mx-auto max-w-4xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">{t('تتبع حالة الطلب', 'Track Your Order')}</h1>
      <p className="mt-2 text-sm text-slate-600">
        {t('أدخل رقم الطلب (مثال: GHM-26...) أو امسح رمز QR المرفق مع الإيصال.', 'Enter your order number (e.g. GHM-26...) or scan the receipt QR code.')}
      </p>

      <form onSubmit={handleSearch} className="mt-6 flex gap-3">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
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

      {data && (
        <div className="mt-8 space-y-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <span className="text-xs text-slate-500">{t('رقم الطلب', 'Order No.')}</span>
              <h2 className="font-mono text-xl font-bold text-slate-950">{data.orderNumber}</h2>
              <p className="mt-1 text-xs text-slate-600">{data.locationLabel}</p>
            </div>
            <div className="text-end">
              <span className="text-xs text-slate-500">{t('الحالة الحالية', 'Current Status')}</span>
              <p className="mt-0.5 text-base font-bold text-blue-700">
                {locale === 'ar'
                  ? ORDER_STATUS_LABELS_AR[data.status] || data.status
                  : ORDER_STATUS_LABELS_EN[data.status] || data.status}
              </p>
              <p className="mt-0.5 text-[11px] font-semibold text-slate-500">
                {data.urgencyTier === 'express_24h'
                  ? t('مستعجل (24 ساعة)', 'Express 24h')
                  : t('قياسي (48 ساعة)', 'Standard 48h')}
                {data.expectedReadyAt ? ` · ${formatBaghdadDateTime(data.expectedReadyAt, locale)}` : ''}
              </p>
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
                {formatIqd(data.totalIqd, locale)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">{t('المدفوع', 'Paid')}</span>
              <p className="mt-1 font-mono font-semibold text-emerald-700 tabular-nums">
                {formatIqd(data.paidIqd, locale)}
              </p>
            </div>
            <div>
              <span className="text-slate-500">{t('المتبقي', 'Remaining')}</span>
              <p className="mt-1 font-mono font-semibold text-amber-700 tabular-nums">
                {formatIqd(data.remainingIqd, locale)}
              </p>
            </div>
          </div>

          <div>
            <h3 className="text-sm font-bold text-slate-900">{t('سجل مراحل التنفيذ', 'Execution Timeline')}</h3>
            <ol className="mt-4 space-y-3 border-s border-slate-200 ps-4">
              {data.history.map((h, i) => (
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
