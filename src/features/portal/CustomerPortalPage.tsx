import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Award,
  Bell,
  Building2,
  Camera,
  CheckCheck,
  Clock,
  FileSpreadsheet,
  LogOut,
  Package,
  Plus,
  Printer,
  Truck,
  Zap,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { AuthImage } from '../../components/AuthImage.tsx';
import { InvoicePrintModal } from '../../components/InvoicePrintModal.tsx';
import { QrCodeCanvas } from '../../components/QrCodeCanvas.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import {
  calculateLoyaltyPointsEarned,
  formatBaghdadDateTime,
  formatIqd,
  getLoyaltyTierInfo,
  getPickupCourierMessage,
  ORDER_STATUS_LABELS_AR,
  ORDER_STATUS_LABELS_EN,
  type OrderStatus,
} from '../../utils/domainRules.ts';

interface PortalOrderRow {
  id: string;
  orderNumber: string;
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
  qrToken?: string | null;
  items?: Array<{
    id: string;
    itemNameAr: string;
    itemNameEn?: string | null;
    quantity: number;
    unitPriceIqd: number;
    lineTotalIqd: number;
  }>;
}

interface PortalPayload {
  actor: {
    fullName: string;
    email: string | null;
    phone: string | null;
  };
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    primaryPhone: string;
    loyaltyPoints: number;
  } | null;
  addresses: Array<{
    id: string;
    residencyType: string;
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
  }>;
  orders: PortalOrderRow[];
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalIqd: number;
    status: string;
    issuedAt: string;
  }>;
  receipts: Array<{
    id: string;
    receiptNumber: string;
    amountIqd: number;
    receiptKind: string;
    issuedAt: string;
  }>;
  loyaltyLogs: Array<{
    id: string;
    pointsDelta: number;
    txType: string;
    note: string;
    createdAt: string;
  }>;
  loyaltySummary?: {
    balance: number;
    earnedTotal: number;
    redeemedTotal: number;
    tier: ReturnType<typeof getLoyaltyTierInfo>;
  } | null;
  photos: Array<{
    id: string;
    orderId: string;
    stage: string;
    damageNotes: string | null;
    createdAt: string;
  }>;
  notifications?: Array<{
    id: string;
    titleAr: string;
    titleEn: string;
    bodyAr: string;
    bodyEn: string;
    isRead: boolean;
    readAt?: string | null;
    actionUrl?: string | null;
    createdAt: string;
  }>;
}

export const CustomerPortalPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { logout, isStaff } = useAuth();
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<'orders' | 'invoices' | 'loyalty' | 'residence'>('orders');
  const [redeemPoints, setRedeemPoints] = useState(10);
  const [redeemFeedback, setRedeemFeedback] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<PortalOrderRow | null>(null);

  const { data, isLoading, error } = useQuery<PortalPayload>({
    queryKey: ['portal-me'],
    queryFn: () => apiRequest<PortalPayload>('/api/portal/me', { requireAuthToken: true }),
    refetchInterval: 20_000,
  });

  const markNotifsReadMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/portal/notifications/read-all', { method: 'POST', requireAuthToken: true }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal-me'] }),
  });

  const markSingleNotifReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      apiRequest(`/api/portal/notifications/${notificationId}/read`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['portal-me'] }),
  });

  const redeemMutation = useMutation({
    mutationFn: (points: number) =>
      apiRequest<{ newBalance: number; discountIqd: number }>('/api/portal/loyalty/redeem', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ points }),
      }),
    onSuccess: (res) => {
      setRedeemFeedback(
        t(
          `تم استبدال النقاط بنجاح برصيد خصم ${formatIqd(res.discountIqd, 'ar')}`,
          `Redeemed successfully for ${formatIqd(res.discountIqd, 'en')} discount`,
        ),
      );
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
    },
    onError: (err: unknown) => {
      setRedeemFeedback(err instanceof Error ? err.message : t('تعذر استبدال النقاط', 'Redemption failed'));
    },
  });

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
        <div className="h-40 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14 text-center sm:px-6">
        <p className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {error instanceof Error ? error.message : t('تعذر تحميل البوابة', 'Failed to load portal')}
        </p>
      </div>
    );
  }

  const loyaltyBalance = data.customer?.loyaltyPoints ?? 0;
  const loyaltyTier = data.loyaltySummary?.tier ?? getLoyaltyTierInfo(loyaltyBalance);
  const earnedTotal = data.loyaltySummary?.earnedTotal ?? 0;
  const redeemedTotal = data.loyaltySummary?.redeemedTotal ?? 0;

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Header Summary */}
      <div className="flex flex-col justify-between gap-6 rounded-2xl border border-slate-200 bg-white p-6 md:flex-row md:items-center">
        <div>
          <p className="text-xs font-semibold text-blue-700">
            {t('بوابة عميل غيمة لوندري', 'Ghayma Customer Portal')}
            {data.customer ? ` · ${data.customer.customerCode}` : ''}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950">{data.actor.fullName}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {data.actor.phone || data.actor.email || '—'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {data.customer && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-2 text-center">
              <p className="text-[11px] font-medium text-amber-800">
                {t('نقاط الولاء', 'Loyalty Points')} · {locale === 'ar' ? loyaltyTier.labelAr : loyaltyTier.labelEn}
              </p>
              <p className="font-mono text-lg font-bold text-amber-950 tabular-nums">
                {loyaltyBalance} ({formatIqd(loyaltyTier.cashValueIqd, locale)})
              </p>
            </div>
          )}

          {isStaff && (
            <Link
              to="/admin"
              className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
            >
              {t('الانتقال إلى لوحة الإدارة', 'Open Admin ERP')}
            </Link>
          )}

          <Link
            to="/book"
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <Plus className="h-4 w-4" />
            <span>{t('طلب غسيل جديد', 'New Order')}</span>
          </Link>

          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>{t('خروج', 'Sign Out')}</span>
          </button>
        </div>
      </div>

      {/* Live Customer Notifications */}
      {data.notifications && data.notifications.length > 0 && (
        <div className="mt-5 rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-900">
              <Bell className="h-4 w-4 text-blue-600" />
              <span>
                {t('إشعارات الطلبات والمندوب', 'Live Order & Courier Notifications')} (
                {data.notifications.filter((n) => !n.isRead).length} {t('جديد', 'unread')})
              </span>
            </div>
            {data.notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={() => markNotifsReadMutation.mutate()}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 border border-blue-200 hover:bg-blue-100"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                <span>{t('تحديد كمقروء', 'Mark Read')}</span>
              </button>
            )}
          </div>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.notifications.slice(0, 6).map((n) => (
              <div
                key={n.id}
                className={`rounded-xl border px-3 py-2.5 text-xs ${
                  n.isRead ? 'border-slate-200 bg-white text-slate-700' : 'border-blue-300 bg-white text-slate-900 font-medium'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-bold text-slate-950">{locale === 'ar' ? n.titleAr : n.titleEn}</p>
                  {!n.isRead ? (
                    <button
                      type="button"
                      onClick={() => markSingleNotifReadMutation.mutate(n.id)}
                      className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                    >
                      {t('تحديد كمقروء', 'Mark Read')}
                    </button>
                  ) : (
                    <span className="text-[10px] text-emerald-700 font-semibold shrink-0">
                      {t('مقروء', 'Read')}
                    </span>
                  )}
                </div>
                <p className="mt-0.5 text-slate-600">{locale === 'ar' ? n.bodyAr : n.bodyEn}</p>
                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
                  <span>{formatBaghdadDateTime(n.createdAt, locale)}</span>
                  {n.actionUrl && (
                    <Link
                      to={n.actionUrl}
                      onClick={() => {
                        if (!n.isRead) markSingleNotifReadMutation.mutate(n.id);
                      }}
                      className="font-semibold text-blue-700 hover:underline"
                    >
                      {t('متابعة الطلب ←', 'Track Order →')}
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'orders', label: t('طلباتي والوصل والصور', 'Orders, Receipts & Photos'), icon: Package },
          { id: 'invoices', label: t('الفواتير والإيصالات', 'Invoices & Receipts'), icon: FileSpreadsheet },
          { id: 'loyalty', label: t('نقاط الولاء والمكافآت', 'Loyalty & Rewards'), icon: Award },
          { id: 'residence', label: t('شقتي في دار السلام', 'My Apartment'), icon: Building2 },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:text-slate-950'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="mt-6">
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {data.orders.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
                <p className="text-sm text-slate-600">
                  {t('لا توجد طلبات مرتبطة بحسابك حتى الآن.', 'No orders linked to your account yet.')}
                </p>
                <Link
                  to="/book"
                  className="mt-4 inline-flex rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-semibold text-white"
                >
                  {t('احجز أول طلب لك الآن', 'Book Your First Order')}
                </Link>
              </div>
            ) : (
              data.orders.map((order) => {
                const orderPhotos = data.photos.filter((p) => p.orderId === order.id);
                const isUrgent = order.urgencyTier === 'express_24h';
                return (
                  <div key={order.id} className="rounded-2xl border border-slate-200 bg-white p-6">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono font-bold text-slate-900">{order.orderNumber}</span>
                          <span>·</span>
                          <span>{formatBaghdadDateTime(order.createdAt, locale)}</span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${
                              isUrgent
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {isUrgent ? <Zap className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                            <span>{isUrgent ? t('مستعجل 24 ساعة', '24h Express') : t('قياسي 48 ساعة', '48h Standard')}</span>
                          </span>
                        </div>
                        <p className="mt-1 text-base font-bold text-blue-700">
                          {locale === 'ar' ? ORDER_STATUS_LABELS_AR[order.status] : ORDER_STATUS_LABELS_EN[order.status] || order.status}
                        </p>
                        <p
                          className={`mt-1.5 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                            order.pickupCourierStatus === 'picked_up' ||
                            order.pickupCourierStatus === 'handed_to_ghayma'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                              : 'border-blue-200 bg-blue-50 text-blue-800'
                          }`}
                        >
                          <Truck className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {getPickupCourierMessage(
                              order.pickupCourierStatus,
                              order.pickupConfirmedByName || order.assignedCourierName,
                              locale,
                              order.serviceMode,
                            )}
                          </span>
                        </p>
                        {order.expectedReadyAt && (
                          <p className="mt-1 text-xs text-slate-500">
                            {t('موعد الجاهزية:', 'Ready at:')} {formatBaghdadDateTime(order.expectedReadyAt, locale)}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-4">
                        <div className="text-end text-xs">
                          <p className="font-bold text-slate-900 tabular-nums">
                            {formatIqd(order.totalIqd, locale)}
                          </p>
                          <p className="text-slate-500 tabular-nums">
                            {t('المدفوع:', 'Paid:')} {formatIqd(order.paidIqd, locale)} ·{' '}
                            {t('المتبقي:', 'Due:')} {formatIqd(order.remainingIqd, locale)}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReceiptOrder(order)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600 hover:bg-blue-50"
                        >
                          <Printer className="h-3.5 w-3.5 text-blue-600" />
                          <span>{t('عرض / تحميل الوصل PNG', 'Receipt PNG & PDF')}</span>
                        </button>
                        <QrCodeCanvas
                          value={`${window.location.origin}/track-order/${order.orderNumber}${order.qrToken ? `?token=${order.qrToken}` : ''}`}
                          size={60}
                        />
                      </div>
                    </div>

                    {orderPhotos.length > 0 && (
                      <div className="mt-4 border-t border-slate-100 pt-4">
                        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Camera className="h-3.5 w-3.5 text-blue-600" />
                          <span>{t('صور توثيق الملابس:', 'Verified Garment Photos:')}</span>
                        </p>
                        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                          {orderPhotos.map((ph) => (
                            <div key={ph.id} className="overflow-hidden rounded-xl border border-slate-200">
                              <AuthImage
                                photoId={ph.id}
                                alt={ph.stage}
                                className="h-28 w-full object-cover"
                              />
                              <div className="p-2 text-[11px] text-slate-600">
                                <p className="font-semibold text-slate-800">{ph.stage}</p>
                                {ph.damageNotes && <p className="truncate">{ph.damageNotes}</p>}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {activeTab === 'invoices' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-950">{t('الفواتير', 'Invoices')}</h2>
              <div className="mt-4 space-y-2">
                {data.invoices.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('لا توجد فواتير بعد', 'No invoices yet')}</p>
                ) : (
                  data.invoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-slate-900">{inv.invoiceNumber}</p>
                        <p className="text-slate-500">{formatBaghdadDateTime(inv.issuedAt, locale)}</p>
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">
                        {formatIqd(inv.totalIqd, locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-base font-bold text-slate-950">{t('إيصالات الدفع', 'Payment Receipts')}</h2>
              <div className="mt-4 space-y-2">
                {data.receipts.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('لا توجد إيصالات دفع مسجلة', 'No receipts yet')}</p>
                ) : (
                  data.receipts.map((rcp) => (
                    <div
                      key={rcp.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-mono font-bold text-slate-900">{rcp.receiptNumber}</p>
                        <p className="text-slate-500">{formatBaghdadDateTime(rcp.issuedAt, locale)}</p>
                      </div>
                      <span className="font-bold text-emerald-700 tabular-nums">
                        {formatIqd(rcp.amountIqd, locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'loyalty' && (
          <div className="space-y-6">
            {/* Organized Loyalty KPI Row */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold text-slate-500">{t('الرصيد المتاح', 'Available Points')}</p>
                <p className="mt-2 font-mono text-2xl font-bold text-slate-950 tabular-nums">
                  {loyaltyBalance} {t('نقطة', 'pts')}
                </p>
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
                <p className="text-xs font-semibold text-emerald-800">{t('القيمة النقدية للخصم', 'Discount Cash Value')}</p>
                <p className="mt-2 font-mono text-2xl font-bold text-emerald-900 tabular-nums">
                  {formatIqd(loyaltyTier.cashValueIqd, locale)}
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold text-slate-500">{t('مستوى العضوية', 'Membership Tier')}</p>
                <p className="mt-2 text-lg font-bold text-blue-700">
                  {locale === 'ar' ? loyaltyTier.labelAr : loyaltyTier.labelEn}
                </p>
                {loyaltyTier.nextTierPoints && (
                  <p className="mt-1 text-[11px] text-slate-500">
                    {t(
                      `متبقي ${loyaltyTier.remainingToNext} نقطة للمستوى التالي`,
                      `${loyaltyTier.remainingToNext} pts to next tier`,
                    )}
                  </p>
                )}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-xs font-semibold text-slate-500">{t('إجمالي المكتسب / المستبدل', 'Earned / Redeemed')}</p>
                <p className="mt-2 font-mono text-sm font-bold text-slate-900 tabular-nums">
                  +{earnedTotal} / -{redeemedTotal}
                </p>
                <p className="mt-1 text-[11px] text-slate-500">
                  {t('1,000 د.ع = نقطة · 1 نقطة = 50 د.ع', '1,000 IQD = 1 pt · 1 pt = 50 IQD')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-6">
                <p className="text-xs font-semibold text-slate-500">{t('استبدال النقاط إلى خصم', 'Redeem Points for Discount')}</p>
                <p className="mt-1 text-xs text-slate-600">
                  {t('الحد الأدنى للاستبدال 10 نقاط (بقيمة 500 د.ع)', 'Minimum 10 points (500 IQD discount)')}
                </p>

                <div className="mt-5 space-y-3 border-t border-slate-100 pt-4">
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('عدد النقاط للاستبدال', 'Points to Redeem')}
                  </label>
                  <input
                    type="number"
                    min={10}
                    step={10}
                    value={redeemPoints}
                    onChange={(e) => setRedeemPoints(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                  />
                  <button
                    type="button"
                    disabled={redeemMutation.isPending || !data.customer || loyaltyBalance < 10}
                    onClick={() => redeemMutation.mutate(redeemPoints)}
                    className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    {t('تطبيق الاستبدال', 'Redeem Points')}
                  </button>
                  {redeemFeedback && (
                    <p className="text-xs font-medium text-blue-700">{redeemFeedback}</p>
                  )}
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-2">
                <h2 className="text-base font-bold text-slate-950">{t('سجل حركات الولاء الدقيق', 'Detailed Loyalty Ledger')}</h2>
                <div className="mt-4 space-y-2">
                  {data.loyaltyLogs.length === 0 ? (
                    <p className="text-xs text-slate-500">{t('لا توجد حركات نقاط بعد', 'No loyalty history yet')}</p>
                  ) : (
                    data.loyaltyLogs.map((log) => (
                      <div
                        key={log.id}
                        className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{log.note}</p>
                          <p className="text-slate-500">
                            {log.txType.toUpperCase()} · {formatBaghdadDateTime(log.createdAt, locale)}
                          </p>
                        </div>
                        <span
                          className={`font-mono font-bold tabular-nums ${
                            log.pointsDelta >= 0 ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {log.pointsDelta >= 0 ? `+${log.pointsDelta}` : log.pointsDelta}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'residence' && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-base font-bold text-slate-950">
              {t('الشقق المرتبطة في مجمع دار السلام', 'Linked Dar Al-Salam Apartments')}
            </h2>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {data.addresses.length === 0 ? (
                <p className="text-xs text-slate-500">
                  {t(
                    'لم يتم ربط شقة بعد — عند إجراء أول حجز سيتم ربط شقتك تلقائياً.',
                    'No apartment linked yet — placing your first booking links your unit automatically.',
                  )}
                </p>
              ) : (
                data.addresses.map((addr) => (
                  <div key={addr.id} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <p className="text-sm font-bold text-slate-950 tabular-nums">
                      {t(
                        `بناية ${addr.buildingCode} · الطابق ${addr.floorNumber} · شقة ${addr.apartmentNumber}`,
                        `Building ${addr.buildingCode} · Floor ${addr.floorNumber} · Apt ${addr.apartmentNumber}`,
                      )}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t('الصفة:', 'Residency:')} {addr.residencyType === 'owner' ? t('مالك', 'Owner') : t('مستأجر', 'Tenant')}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>

      {receiptOrder && (
        <InvoicePrintModal
          open={Boolean(receiptOrder)}
          onClose={() => setReceiptOrder(null)}
          order={{
            ...receiptOrder,
            estimatedLoyaltyPoints: calculateLoyaltyPointsEarned(receiptOrder.totalIqd),
          }}
          customer={
            data.customer
              ? {
                  fullName: data.customer.fullName,
                  primaryPhone: data.customer.primaryPhone,
                  customerCode: data.customer.customerCode,
                }
              : {
                  fullName: data.actor.fullName,
                  primaryPhone: data.actor.phone || '—',
                }
          }
          apartment={data.addresses[0] ?? null}
          items={receiptOrder.items ?? []}
        />
      )}
    </PageTransition>
  );
};
