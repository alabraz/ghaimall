import React, { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlarmClock,
  Camera,
  Clock,
  Columns2,
  DollarSign,
  Inbox,
  MessageCircle,
  Printer,
  RotateCcw,
  Search,
  Truck,
  Upload,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react';
import { CameraCaptureModal } from '../../components/CameraCaptureModal.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { AuthImage } from '../../components/AuthImage.tsx';
import { InvoicePrintModal } from '../../components/InvoicePrintModal.tsx';
import { WhatsAppSendModal } from '../../components/WhatsAppSendModal.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import {
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
  ORDER_STATUS_LABELS_AR,
  ORDER_STATUS_LABELS_EN,
  ORDER_STATUSES,
  PHOTO_STAGES,
  type OrderStatus,
  type PhotoStage,
} from '../../utils/domainRules.ts';
import { buildFullOrderWhatsAppMessage } from '../../utils/receiptExport.ts';

interface OrderSummary {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  serviceMode?: string;
  urgencyTier?: string;
  urgencyFeeIqd?: number;
  expectedReadyAt?: string | null;
  pickupCourierStatus?: string | null;
  pickupConfirmedByName?: string | null;
  paymentStatus: string;
  totalIqd: number;
  paidIqd: number;
  remainingIqd: number;
  createdAt: string;
  customerName: string;
  customerPhone: string;
  buildingCode: string | null;
  floorNumber: number | null;
  apartmentNumber: string | null;
}

interface ResidentSearchSummary {
  ordersCount: number;
  totalBilledIqd: number;
  totalPaidIqd: number;
  totalRemainingIqd: number;
  customerNames: string[];
}

interface OrderDetailPayload {
  order: {
    id: string;
    orderNumber: string;
    invoiceNumber?: string;
    status: OrderStatus;
    serviceMode?: string;
    urgencyTier?: string;
    urgencyFeeIqd?: number;
    expectedReadyAt?: string | null;
    pickupCourierStatus?: string | null;
    pickupConfirmedByName?: string | null;
    assignedCourierName?: string | null;
    paymentStatus: string;
    subtotalIqd: number;
    discountIqd: number;
    deliveryFeeIqd: number;
    totalIqd: number;
    paidIqd: number;
    remainingIqd: number;
    createdAt: string;
    notes: string | null;
  };
  customer: {
    id: string;
    fullName: string;
    primaryPhone: string;
    customerCode: string;
  };
  apartment: {
    buildingCode?: string;
    floorNumber?: number;
    apartmentNumber?: string;
  } | null;
  items: Array<{
    id: string;
    itemNameAr: string;
    itemNameEn: string | null;
    fabricNameAr?: string | null;
    pricingMethod?: string | null;
    dimensionsJson?: { weightKg?: number; lengthM?: number; widthM?: number; areaSqm?: number } | null;
    notes?: string | null;
    quantity: number;
    unitPriceIqd: number;
    lineTotalIqd: number;
  }>;
  history: Array<{
    id: string;
    previousStatus: string | null;
    newStatus: string;
    changedByName: string | null;
    note: string | null;
    createdAt: string;
  }>;
  photos: Array<{
    id: string;
    stage: PhotoStage;
    damageNotes: string | null;
    isCustomerVisible: boolean;
    uploadedByName: string | null;
    createdAt: string;
  }>;
  payments?: Array<{
    id: string;
    method: string;
    amountIqd: number;
    collectedByName: string | null;
    createdAt: string;
  }>;
}

export const AdminOrdersPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [searchParams] = useSearchParams();

  // Multi-field search filters
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [searchQ, setSearchQ] = useState(() => searchParams.get('q') || '');
  const [buildingFilter, setBuildingFilter] = useState('');
  const [floorFilter, setFloorFilter] = useState('');
  const [apartmentFilter, setApartmentFilter] = useState('');
  const [priceFilter, setPriceFilter] = useState('');

  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus>('Received');
  const [statusNote, setStatusNote] = useState('');

  // Partial / Full payment inline state
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<'cash_at_store' | 'cash_on_delivery'>('cash_at_store');
  const [payMessage, setPayMessage] = useState<string | null>(null);
  const [bizWaFeedback, setBizWaFeedback] = useState<string | null>(null);

  // Photo Upload + Camera state
  const [photoStage, setPhotoStage] = useState<PhotoStage>('Direct Reception');
  const [photoNote, setPhotoNote] = useState('');
  const [photoVisible, setPhotoVisible] = useState(true);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [compareMode, setCompareMode] = useState(false);
  const [zoomPhotoId, setZoomPhotoId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  // Modals
  const [printOpen, setPrintOpen] = useState(false);
  const [waOpen, setWaOpen] = useState(false);
  const [waPresetMode, setWaPresetMode] = useState<'text' | 'template'>('text');
  const [waPresetTemplate, setWaPresetTemplate] = useState<string>('order_ready');

  const { data, isLoading } = useQuery<{
    orders: OrderSummary[];
    residentSummary: ResidentSearchSummary | null;
  }>({
    queryKey: ['admin-orders', statusFilter, searchQ, buildingFilter, floorFilter, apartmentFilter, priceFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (searchQ) qs.set('q', searchQ);
      if (buildingFilter) qs.set('building', buildingFilter);
      if (floorFilter) qs.set('floor', floorFilter);
      if (apartmentFilter) qs.set('apartment', apartmentFilter);
      if (priceFilter) qs.set('price', priceFilter);
      return apiRequest(`/api/admin/orders?${qs.toString()}`, { requireAuthToken: true });
    },
  });

  const { data: detail, refetch: refetchDetail } = useQuery<OrderDetailPayload>({
    queryKey: ['admin-order-detail', selectedOrderId],
    enabled: Boolean(selectedOrderId),
    queryFn: async () => {
      const res = await apiRequest<OrderDetailPayload>(`/api/admin/orders/${selectedOrderId}`, {
        requireAuthToken: true,
      });
      setPayAmount(res.order.remainingIqd > 0 ? res.order.remainingIqd : 0);
      return res;
    },
  });

  const transitionMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/orders/${selectedOrderId}/status`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ newStatus: nextStatus, note: statusNote || undefined }),
      }),
    onSuccess: () => {
      setStatusNote('');
      void refetchDetail();
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
  });

  const recordPaymentMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ receipt: { receiptNumber: string } }>('/api/admin/finance/payments', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          orderId: selectedOrderId,
          method: payMethod,
          amountIqd: payAmount,
        }),
      }),
    onSuccess: (res) => {
      setPayMessage(
        t(
          `تم تسجيل الدفعة وإصدار وصل ${res.receipt.receiptNumber} وتحديث المتبقي في النظام وحساب العميل`,
          `Payment recorded (${res.receipt.receiptNumber}) and synced`,
        ),
      );
      void refetchDetail();
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    },
    onError: (err: unknown) => {
      setPayMessage(err instanceof Error ? err.message : t('تعذر تسجيل الدفعة', 'Payment failed'));
    },
  });

  const resendBizWaMutation = useMutation({
    mutationFn: (orderId: string) =>
      apiRequest<{
        businessWhatsapp: {
          dispatched: boolean;
          waMeUrl: string;
          targetNumber: string;
          status: string;
        };
      }>(`/api/admin/orders/${orderId}/resend-whatsapp`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: (res) => {
      if (res.businessWhatsapp.dispatched) {
        setBizWaFeedback(
          t(
            `تم إعادة إرسال تنبيه الإدارة إلى ${res.businessWhatsapp.targetNumber} عبر Cloud API`,
            `Business alert sent to ${res.businessWhatsapp.targetNumber}`,
          ),
        );
      } else {
        setBizWaFeedback(
          t(
            `تم تجهيز رسالة الإدارة إلى ${res.businessWhatsapp.targetNumber} — تفتح الآن في واتساب`,
            `Opening WhatsApp alert for ${res.businessWhatsapp.targetNumber}`,
          ),
        );
        window.open(res.businessWhatsapp.waMeUrl, '_blank', 'noopener,noreferrer');
      }
    },
    onError: (err: unknown) => {
      setBizWaFeedback(err instanceof Error ? err.message : t('تعذر إرسال التنبيه', 'Resend failed'));
    },
  });

  const uploadPhotoMutation = useMutation({
    mutationFn: (payload: { mimeType: string; base64Data: string }) =>
      apiRequest(`/api/admin/orders/${selectedOrderId}/photos`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          stage: photoStage,
          mimeType: payload.mimeType,
          base64Data: payload.base64Data,
          damageNotes: photoNote || undefined,
          isCustomerVisible: photoVisible,
        }),
      }),
    onSuccess: () => {
      setPhotoNote('');
      setPhotoError(null);
      void refetchDetail();
    },
    onError: (err: unknown) => {
      setPhotoError(err instanceof Error ? err.message : t('فشل رفع الصورة', 'Upload failed'));
    },
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setPhotoError(t('الصيغ المسموحة فقط: JPG / PNG / WEBP', 'Only JPG/PNG/WEBP supported'));
      return;
    }
    if (file.size > 4_200_000) {
      setPhotoError(t('الحد الأقصى لحجم الصورة 4 ميجابايت', 'Max file size is 4MB'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        uploadPhotoMutation.mutate({ mimeType: file.type, base64Data: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const beforePhotos = (detail?.photos ?? []).filter(
    (p) => p.stage === 'Customer Booking' || p.stage === 'Before Pickup' || p.stage === 'Direct Reception',
  );
  const afterPhotos = (detail?.photos ?? []).filter(
    (p) => p.stage === 'Quality Inspection' || p.stage === 'Before Delivery',
  );

  const autoWhatsAppText = useMemo(() => {
    if (!detail) return '';
    return buildFullOrderWhatsAppMessage({
      order: detail.order,
      customer: detail.customer,
      apartment: detail.apartment,
      items: detail.items,
    });
  }, [detail]);

  const hasAnyFilter = Boolean(statusFilter || searchQ || buildingFilter || floorFilter || apartmentFilter || priceFilter);

  return (
    <PageTransition className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-950">
          {t('إدارة الطلبات ومراحل التشغيل والتصوير', 'Orders Pipeline & Garment Photo Docs')}
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          {t(
            'بحث متقدم برقم الطلب أو السعر أو البناية والطابق والشقة لعرض سجل العميل والمبالغ الواصلة والمترتبة مع الدفع الجزئي والتصوير.',
            'Search by order #, price, building, floor, or apartment to audit paid/due balances, collect partial payments, and capture photos.',
          )}
        </p>
      </div>

      {/* Advanced Search & Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder={t('رقم الطلب / اسم العميل / الهاتف...', 'Order #, customer, phone...')}
              className="w-full rounded-xl border border-slate-200 bg-white py-2 ps-9 pe-3 text-xs focus:border-blue-600 focus:outline-none"
            />
          </div>

          <input
            value={buildingFilter}
            onChange={(e) => setBuildingFilter(e.target.value)}
            placeholder={t('البناية (مثال AA1)', 'Building (e.g. AA1)')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />

          <input
            value={floorFilter}
            onChange={(e) => setFloorFilter(e.target.value)}
            placeholder={t('رقم الطابق', 'Floor #')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />

          <input
            value={apartmentFilter}
            onChange={(e) => setApartmentFilter(e.target.value)}
            placeholder={t('رقم الشقة', 'Apt #')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:border-blue-600 focus:outline-none"
          />

          <input
            value={priceFilter}
            onChange={(e) => setPriceFilter(e.target.value)}
            placeholder={t('سعر الطلب (د.ع)', 'Order Total IQD')}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
          >
            <option value="">{t('جميع الحالات (12)', 'All Statuses (12)')}</option>
            {ORDER_STATUSES.map((st) => (
              <option key={st} value={st}>
                {locale === 'ar' ? ORDER_STATUS_LABELS_AR[st] : ORDER_STATUS_LABELS_EN[st]}
              </option>
            ))}
          </select>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter('');
                setSearchQ('');
                setBuildingFilter('');
                setFloorFilter('');
                setApartmentFilter('');
                setPriceFilter('');
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{t('مسح البحث', 'Clear Filters')}</span>
            </button>
          )}
        </div>
      </div>

      {/* Matched Resident / Apartment Financial Ledger Banner */}
      {data?.residentSummary && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-blue-200/70">
            <p className="text-xs font-bold text-blue-950">
              {t('ملخص سجل العميل / الشقة المطابقة للبحث:', 'Matched Customer / Apartment Summary:')}{' '}
              <span className="text-blue-700">{data.residentSummary.customerNames.join(' · ')}</span>
            </p>
            <span className="font-mono text-xs font-semibold text-blue-800">
              {data.residentSummary.ordersCount} {t('طلب', 'Orders')}
            </span>
          </div>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-white p-3 border border-blue-100">
              <p className="text-slate-500">{t('إجمالي مبالغ الطلبات', 'Total Invoiced')}</p>
              <p className="mt-1 font-mono text-base font-bold text-slate-950 tabular-nums">
                {formatIqd(data.residentSummary.totalBilledIqd, locale)}
              </p>
            </div>
            <div className="rounded-xl bg-white p-3 border border-emerald-200">
              <p className="text-emerald-700">{t('المبالغ الواصلة (المدفوعة)', 'Paid Amount')}</p>
              <p className="mt-1 font-mono text-base font-bold text-emerald-700 tabular-nums">
                {formatIqd(data.residentSummary.totalPaidIqd, locale)}
              </p>
            </div>
            <div className="rounded-xl bg-white p-3 border border-amber-200">
              <p className="text-amber-700">{t('المبالغ المترتبة عليه (المتبقية)', 'Remaining Balance Due')}</p>
              <p className="mt-1 font-mono text-base font-bold text-amber-700 tabular-nums">
                {formatIqd(data.residentSummary.totalRemainingIqd, locale)}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Orders Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 text-start font-semibold">{t('رقم الطلب', 'Order #')}</th>
              <th className="px-4 py-3 text-start font-semibold">{t('العميل والشقة', 'Customer & Apt')}</th>
              <th className="px-4 py-3 text-start font-semibold">{t('الأولوية / التسليم', 'SLA')}</th>
              <th className="px-4 py-3 text-start font-semibold">{t('المرحلة', 'Stage')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('الإجمالي', 'Total')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('الواصل', 'Paid')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('المتبقي', 'Remaining')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('إجراء', 'Open')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={8} className="p-6 text-center text-slate-500">
                  {t('جارٍ التحميل...', 'Loading...')}
                </td>
              </tr>
            ) : (data?.orders ?? []).length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-slate-500">
                  {t('لا توجد طلبات مطابقة', 'No matching orders')}
                </td>
              </tr>
            ) : (
              data?.orders.map((o) => {
                const isUrgent = o.urgencyTier === 'express_24h';
                return (
                  <tr key={o.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-950">{o.orderNumber}</p>
                      <p className="text-[11px] text-slate-400">{formatBaghdadDateTime(o.createdAt, locale)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{o.customerName}</p>
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        {o.buildingCode
                          ? `${o.buildingCode} · ${t('ط', 'Fl')} ${o.floorNumber ?? '—'} · ${o.apartmentNumber}`
                          : o.customerPhone}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                          isUrgent
                            ? 'border-amber-200 bg-amber-50 text-amber-800'
                            : 'border-slate-200 bg-slate-50 text-slate-700'
                        }`}
                      >
                        {isUrgent ? <Zap className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                        <span>{isUrgent ? t('مستعجل 24 س', '24h Express') : t('قياسي 48 س', '48h Standard')}</span>
                      </span>
                    </td>
                    <td className="px-4 py-3 font-semibold text-blue-700">
                      {locale === 'ar' ? ORDER_STATUS_LABELS_AR[o.status] : ORDER_STATUS_LABELS_EN[o.status]}
                    </td>
                    <td className="px-4 py-3 text-end font-mono font-bold tabular-nums">
                      {formatIqd(o.totalIqd, locale)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-emerald-700 tabular-nums">
                      {formatIqd(o.paidIqd, locale)}
                    </td>
                    <td className="px-4 py-3 text-end font-mono text-amber-700 tabular-nums">
                      {formatIqd(o.remainingIqd, locale)}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => {
                          setPayMessage(null);
                          setSelectedOrderId(o.id);
                          setNextStatus(o.status);
                        }}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-blue-600"
                      >
                        {t('إدارة الطلب', 'Manage')}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Order Detail Drawer */}
      {selectedOrderId && detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="h-full w-full max-w-2xl overflow-y-auto bg-white p-6 shadow-2xl space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <p className="font-mono text-lg font-bold text-slate-950">{detail.order.orderNumber}</p>
                <p className="text-xs text-slate-600">
                  {detail.customer.fullName} · <span dir="ltr" className="font-mono">{detail.customer.primaryPhone}</span>
                </p>
                {detail.apartment?.buildingCode && (
                  <p className="mt-0.5 text-xs font-semibold text-blue-700 tabular-nums">
                    {t(
                      `بناية ${detail.apartment.buildingCode} · الطابق ${detail.apartment.floorNumber ?? '—'} · شقة ${detail.apartment.apartmentNumber ?? '—'}`,
                      `Bldg ${detail.apartment.buildingCode} · Fl ${detail.apartment.floorNumber ?? '—'} · Apt ${detail.apartment.apartmentNumber ?? '—'}`,
                    )}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPrintOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-blue-600"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t('فاتورة / وصل PNG & PDF', 'Receipt & Print')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWaPresetMode('text');
                    setWaPresetTemplate('order_ready');
                    setWaOpen(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{t('واتساب العميل', 'Customer WA')}</span>
                </button>
                <button
                  type="button"
                  disabled={resendBizWaMutation.isPending}
                  onClick={() => resendBizWaMutation.mutate(detail.order.id)}
                  className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{t('إشعار الإدارة 07887771110', 'Alert 07887771110')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(null);
                    setBizWaFeedback(null);
                  }}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  aria-label={t('إغلاق', 'Close')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick WhatsApp Templates, Inbox & Reminder Actions */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  setWaPresetMode('template');
                  setWaPresetTemplate('order_created');
                  setWaOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                <MessageCircle className="h-3 w-3" />
                <span>{t('تأكيد الحجز واتساب', 'Confirm Booking WA')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setWaPresetMode('template');
                  setWaPresetTemplate('order_ready');
                  setWaOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-white px-2.5 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                <MessageCircle className="h-3 w-3" />
                <span>{t('تنبيه الجاهزية واتساب', 'Ready Alert WA')}</span>
              </button>
              <Link
                to={`/admin/whatsapp-inbox?phone=${encodeURIComponent(detail.customer.primaryPhone)}&customerId=${encodeURIComponent(detail.customer.id)}&orderId=${encodeURIComponent(detail.order.id)}`}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-2.5 py-1.5 font-semibold text-blue-800 hover:bg-blue-50"
              >
                <Inbox className="h-3 w-3" />
                <span>{t('فتح المحادثة في صندوق الوارد', 'Open in WA Inbox')}</span>
              </Link>
              <Link
                to={`/admin/reminders?orderId=${encodeURIComponent(detail.order.id)}`}
                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-white px-2.5 py-1.5 font-semibold text-amber-900 hover:bg-amber-50"
              >
                <AlarmClock className="h-3 w-3" />
                <span>{t('تذكير العميل', 'Schedule Reminder')}</span>
              </Link>
            </div>

            {bizWaFeedback && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-900">
                {bizWaFeedback}
              </div>
            )}

            {/* Live Courier Pickup Status Banner */}
            <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900">
              <Truck className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" />
              <span>
                {getPickupCourierMessage(
                  detail.order.pickupCourierStatus,
                  detail.order.pickupConfirmedByName || detail.order.assignedCourierName,
                  locale,
                  detail.order.serviceMode,
                )}
              </span>
            </div>

            {/* Order Items & SLA Summary */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">
                  {detail.order.urgencyTier === 'express_24h'
                    ? t('طلب مستعجل (خلال 24 ساعة)', 'Express 24h Turnaround')
                    : t('التجهيز القياسي (بعد 48 ساعة)', 'Standard 48h Turnaround')}
                </span>
                {detail.order.expectedReadyAt && (
                  <span className="font-mono text-slate-600">
                    {t('الجاهزية:', 'Ready:')} {formatBaghdadDateTime(detail.order.expectedReadyAt, locale)}
                  </span>
                )}
              </div>
              <div className="divide-y divide-slate-200/70 border-t border-slate-200 pt-2">
                {detail.items.map((it) => {
                  const isInspection = it.pricingMethod === 'inspection';
                  const dimLabel = it.dimensionsJson
                    ? [
                        it.dimensionsJson.weightKg ? `${it.dimensionsJson.weightKg} كغم` : null,
                        it.dimensionsJson.lengthM && it.dimensionsJson.widthM
                          ? `${it.dimensionsJson.lengthM}×${it.dimensionsJson.widthM} م`
                          : it.dimensionsJson.lengthM
                            ? `${it.dimensionsJson.lengthM} م`
                            : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')
                    : null;
                  return (
                    <div key={it.id} className="flex items-start justify-between gap-2 py-1.5">
                      <div>
                        <span className="font-semibold text-slate-900">
                          {it.itemNameAr} × <strong className="font-mono">{it.quantity}</strong>
                        </span>
                        {(it.fabricNameAr || dimLabel || it.notes) && (
                          <span className="block text-[11px] text-slate-500">
                            {[
                              it.fabricNameAr ? `قماش: ${it.fabricNameAr}` : null,
                              dimLabel,
                              it.notes,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                      </div>
                      <span className="font-mono font-semibold tabular-nums">
                        {isInspection ? (
                          <span className="text-amber-700">{t('يتطلب معاينة', 'Inspection')}</span>
                        ) : (
                          formatIqd(it.lineTotalIqd, locale)
                        )}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="grid grid-cols-3 gap-2 border-t border-slate-200 pt-2 text-xs">
                <div>
                  <span className="text-slate-500 block">{t('الإجمالي', 'Total')}</span>
                  <span className="font-mono font-bold text-slate-950">{formatIqd(detail.order.totalIqd, locale)}</span>
                </div>
                <div>
                  <span className="text-emerald-700 block">{t('الواصل', 'Paid')}</span>
                  <span className="font-mono font-bold text-emerald-700">{formatIqd(detail.order.paidIqd, locale)}</span>
                </div>
                <div>
                  <span className="text-amber-700 block">{t('المتبقي', 'Remaining')}</span>
                  <span className="font-mono font-bold text-amber-700">{formatIqd(detail.order.remainingIqd, locale)}</span>
                </div>
              </div>
            </div>

            {/* Inline Partial / Full Payment Collection */}
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <DollarSign className="h-4 w-4 text-emerald-700" />
                  <h3 className="text-xs font-bold text-slate-900">
                    {t('تسجيل دفعة مالية (دفع جزئي أو كلي وتحديث الوصل)', 'Record Partial or Full Payment')}
                  </h3>
                </div>
                {detail.order.remainingIqd > 0 && (
                  <button
                    type="button"
                    onClick={() => setPayAmount(detail.order.remainingIqd)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline"
                  >
                    {t('تعبئة كامل المتبقي', 'Fill Remaining')}
                  </button>
                )}
              </div>

              {payMessage && (
                <div className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-xs font-medium text-blue-900">
                  {payMessage}
                </div>
              )}

              {detail.order.remainingIqd === 0 ? (
                <p className="text-xs font-semibold text-emerald-800">
                  {t('تم تسديد كامل مبلغ هذا الطلب بنجاح.', 'Order is fully paid.')}
                </p>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    recordPaymentMutation.mutate();
                  }}
                  className="grid grid-cols-1 gap-2 sm:grid-cols-4"
                >
                  <input
                    type="number"
                    required
                    min={250}
                    max={detail.order.remainingIqd}
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    placeholder={t('المبلغ د.ع', 'Amount IQD')}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="cash_at_store">{t('نقداً في المغسلة', 'Cash at Store')}</option>
                    <option value="cash_on_delivery">{t('نقداً عند التسليم', 'COD')}</option>
                  </select>
                  <div className="flex items-center text-[11px] text-slate-500 px-1">
                    {t('متبقي بعد الدفعة:', 'After:')} {formatIqd(Math.max(0, detail.order.remainingIqd - (payAmount || 0)), locale)}
                  </div>
                  <button
                    type="submit"
                    disabled={payAmount <= 0 || payAmount > detail.order.remainingIqd || recordPaymentMutation.isPending}
                    className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {recordPaymentMutation.isPending ? t('جارٍ الحفظ...', 'Saving...') : t('تسجيل الدفعة', 'Record Payment')}
                  </button>
                </form>
              )}

              {(detail.payments ?? []).length > 0 && (
                <div className="border-t border-emerald-200/70 pt-2 space-y-1">
                  {detail.payments?.map((p) => (
                    <div key={p.id} className="flex justify-between text-[11px] text-slate-700">
                      <span>
                        {p.method} · {p.collectedByName || '—'} · {formatBaghdadDateTime(p.createdAt, locale)}
                      </span>
                      <span className="font-mono font-bold text-emerald-700">+{formatIqd(p.amountIqd, locale)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Transition Pipeline */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <h3 className="text-xs font-bold text-slate-900">
                {t('تحديث المرحلة التشغيلية', 'Update Operational Stage')}
              </h3>
              <div className="flex flex-wrap gap-2">
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold"
                >
                  {ORDER_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {locale === 'ar' ? ORDER_STATUS_LABELS_AR[st] : ORDER_STATUS_LABELS_EN[st]}
                    </option>
                  ))}
                </select>
                <input
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder={t('ملاحظة تشغيلية (اختياري)', 'Stage note (optional)')}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={transitionMutation.isPending}
                  onClick={() => transitionMutation.mutate()}
                  className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  {t('تحديث المرحلة', 'Apply')}
                </button>
              </div>
            </div>

            {/* Photo Documentation Upload + Camera + Before/After Comparison */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-blue-600" />
                  <h3 className="text-xs font-bold text-slate-900">
                    {t('توثيق صور الملابس (صور العميل والتشغيل)', 'Garment Photo Documentation')}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setCompareMode((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold ${
                    compareMode ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-slate-200 text-slate-700'
                  }`}
                >
                  <Columns2 className="h-3.5 w-3.5" />
                  <span>{t('مقارنة قبل / بعد', 'Before / After Compare')}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  value={photoStage}
                  onChange={(e) => setPhotoStage(e.target.value as PhotoStage)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  {PHOTO_STAGES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
                <input
                  value={photoNote}
                  onChange={(e) => setPhotoNote(e.target.value)}
                  placeholder={t('ملاحظة حالة/تلف/بقعة...', 'Stain or damage note...')}
                  className="rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={photoVisible}
                    onChange={(e) => setPhotoVisible(e.target.checked)}
                  />
                  <span>{t('إظهار الصورة في بوابة العميل', 'Visible in Customer Portal')}</span>
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{t('التقاط صورة بالكاميرا', 'Take Camera Photo')}</span>
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700">
                    <Upload className="h-3.5 w-3.5" />
                    <span>{t('رفع من الصور', 'Upload Photo')}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {photoError && <p className="text-xs text-red-600">{photoError}</p>}

              {compareMode ? (
                <div className="grid grid-cols-2 gap-4 border-t border-slate-100 pt-4">
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">{t('قبل المعالجة / من العميل', 'Before Processing')}</p>
                    {beforePhotos[0] ? (
                      <AuthImage
                        photoId={beforePhotos[0].id}
                        alt="Before"
                        onClick={() => setZoomPhotoId(beforePhotos[0].id)}
                        className="h-44 w-full rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                        {t('لا توجد صورة قبل', 'No before photo')}
                      </div>
                    )}
                  </div>
                  <div>
                    <p className="mb-2 text-xs font-bold text-slate-700">{t('بعد الجودة / قبل التسليم', 'After Quality')}</p>
                    {afterPhotos[0] ? (
                      <AuthImage
                        photoId={afterPhotos[0].id}
                        alt="After"
                        onClick={() => setZoomPhotoId(afterPhotos[0].id)}
                        className="h-44 w-full rounded-xl border border-slate-200 object-cover"
                      />
                    ) : (
                      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                        {t('لا توجد صورة بعد', 'No after photo')}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {detail.photos.map((ph) => (
                    <div key={ph.id} className="group relative overflow-hidden rounded-xl border border-slate-200">
                      <AuthImage
                        photoId={ph.id}
                        alt={ph.stage}
                        onClick={() => setZoomPhotoId(ph.id)}
                        className="h-28 w-full object-cover"
                      />
                      <span className="pointer-events-none absolute end-2 top-2 rounded-md bg-slate-900/70 p-1 text-white opacity-0 group-hover:opacity-100">
                        <ZoomIn className="h-3 w-3" />
                      </span>
                      <div className="p-2 text-[11px]">
                        <p className="font-bold text-slate-900">
                          {ph.stage === 'Customer Booking' ? t('مرفق العميل عند الحجز', 'Customer Booking') : ph.stage}
                        </p>
                        {ph.damageNotes && <p className="text-slate-500 truncate">{ph.damageNotes}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Status Audit Timeline */}
            <div>
              <h3 className="text-xs font-bold text-slate-700">{t('سجل المراحل', 'Status History')}</h3>
              <div className="mt-2 space-y-2">
                {detail.history.map((h) => (
                  <div key={h.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-slate-900">
                        {locale === 'ar'
                          ? ORDER_STATUS_LABELS_AR[h.newStatus as OrderStatus] || h.newStatus
                          : ORDER_STATUS_LABELS_EN[h.newStatus as OrderStatus] || h.newStatus}
                      </span>
                      {h.note && <span className="ms-2 text-slate-500">— {h.note}</span>}
                    </div>
                    <span className="text-[11px] text-slate-400">
                      {h.changedByName || '—'} · {formatBaghdadDateTime(h.createdAt, locale)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <InvoicePrintModal
            open={printOpen}
            onClose={() => setPrintOpen(false)}
            order={detail.order}
            customer={detail.customer}
            apartment={detail.apartment}
            items={detail.items}
            onOpenWhatsApp={() => {
              setPrintOpen(false);
              setWaOpen(true);
            }}
          />

          <WhatsAppSendModal
            open={waOpen}
            onClose={() => setWaOpen(false)}
            phoneNumber={detail.customer.primaryPhone}
            customerId={detail.customer.id}
            orderId={detail.order.id}
            customerName={detail.customer.fullName}
            orderNumber={detail.order.orderNumber}
            defaultMode={waPresetMode}
            initialCustomText={waPresetMode === 'text' ? autoWhatsAppText : undefined}
            defaultTemplateKey={waPresetTemplate}
          />

          <CameraCaptureModal
            open={cameraOpen}
            onClose={() => setCameraOpen(false)}
            onCapture={(photo) => uploadPhotoMutation.mutate(photo)}
          />

          {zoomPhotoId && (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/85 p-4"
              onClick={() => setZoomPhotoId(null)}
            >
              <AuthImage
                photoId={zoomPhotoId}
                alt="Zoomed garment"
                className="max-h-[85vh] max-w-full rounded-2xl object-contain"
              />
            </div>
          )}
        </div>
      )}
    </PageTransition>
  );
};
