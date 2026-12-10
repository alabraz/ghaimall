import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Award,
  Bell,
  BellOff,
  BellRing,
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
import { PageTransition, StepTransition } from '../../components/MotionPrimitives.tsx';
import { AuthImage } from '../../components/AuthImage.tsx';
import { InvoicePrintModal } from '../../components/InvoicePrintModal.tsx';
import { PWAInstallButton } from '../../components/PWAInstallButton.tsx';
import { QrCodeCanvas } from '../../components/QrCodeCanvas.tsx';
import { usePWAInstall } from '../../hooks/usePWAInstall.ts';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import {
  fetchServerPushConfig,
  getPushCapabilityState,
  subscribeToBrowserPush,
  unsubscribeFromBrowserPush,
  type PushCapabilityState,
  type ServerPushConfig,
} from '../../lib/webPushClient.ts';
import {
  calculateLoyaltyPointsEarned,
  formatBaghdadDateTime,
  formatIqd,
  getLoyaltyTierInfo,
  getPickupCourierMessage,
  NOTIFICATION_TYPE_LABELS_AR,
  NOTIFICATION_TYPE_LABELS_EN,
  ORDER_STATUS_LABELS_AR,
  ORDER_STATUS_LABELS_EN,
  type NotificationType,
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

interface PortalNotificationRow {
  id: string;
  orderId?: string | null;
  notificationType?: string | null;
  priority?: string | null;
  titleAr: string;
  titleEn: string;
  bodyAr: string;
  bodyEn: string;
  channel: string;
  deliveryStatus: string;
  isRead: boolean;
  readAt?: string | null;
  isArchived?: boolean;
  actionUrl?: string | null;
  createdAt: string;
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
  notifications?: PortalNotificationRow[];
}

interface PortalPrefsPayload {
  preferences: {
    inAppEnabled: boolean;
    webPushEnabled: boolean;
    whatsappEnabled: boolean;
    smsEnabled: boolean;
    marketingOptIn: boolean;
  };
  pushConfig: ServerPushConfig;
  hasActivePushSubscription: boolean;
}

type PortalTab = 'orders' | 'notifications' | 'invoices' | 'loyalty' | 'residence';

export const CustomerPortalPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { logout, isStaff, getIdToken } = useAuth();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialTab = ((): PortalTab => {
    const q = searchParams.get('tab');
    if (q === 'notifications' || q === 'invoices' || q === 'loyalty' || q === 'residence') {
      return q;
    }
    return 'orders';
  })();

  const [activeTab, setActiveTab] = useState<PortalTab>(initialTab);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'UNREAD' | 'READ' | 'ARCHIVED'>('ALL');
  const [redeemPoints, setRedeemPoints] = useState(10);
  const [redeemFeedback, setRedeemFeedback] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<PortalOrderRow | null>(null);
  const [pushState, setPushState] = useState<PushCapabilityState | null>(null);
  const [serverPush, setServerPush] = useState<ServerPushConfig>({ configured: false, vapidPublicKey: null });
  const [pushFeedback, setPushFeedback] = useState<string | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const { isInstalled: pwaInstalled, requiresHomeScreenForPush } = usePWAInstall();

  useEffect(() => {
    const q = searchParams.get('tab');
    if (
      q === 'orders' ||
      q === 'notifications' ||
      q === 'invoices' ||
      q === 'loyalty' ||
      q === 'residence'
    ) {
      setActiveTab(q);
    }
  }, [searchParams]);

  const selectTab = (next: PortalTab) => {
    setActiveTab(next);
    setSearchParams(next === 'orders' ? {} : { tab: next }, { replace: true });
  };

  useEffect(() => {
    void getPushCapabilityState().then(setPushState);
    void fetchServerPushConfig().then(setServerPush);
  }, []);

  const { data, isLoading, error } = useQuery<PortalPayload>({
    queryKey: ['portal-me'],
    queryFn: () => apiRequest<PortalPayload>('/api/portal/me', { requireAuthToken: true }),
    refetchInterval: 15_000,
  });

  const { data: notifListData } = useQuery<{
    notifications: PortalNotificationRow[];
    unreadCount: number;
  }>({
    queryKey: ['portal-notifications-tab', notifFilter],
    queryFn: () =>
      apiRequest(`/api/portal/notifications?status=${notifFilter}`, {
        requireAuthToken: true,
      }),
    enabled: activeTab === 'notifications',
    refetchInterval: 12_000,
  });

  const { data: prefsData } = useQuery<PortalPrefsPayload>({
    queryKey: ['portal-notif-prefs'],
    queryFn: () =>
      apiRequest<PortalPrefsPayload>('/api/portal/notification-preferences', {
        requireAuthToken: true,
      }),
    enabled: activeTab === 'notifications',
  });

  const markNotifsReadMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/portal/notifications/read-all', { method: 'POST', requireAuthToken: true }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
      void qc.invalidateQueries({ queryKey: ['portal-notifications-tab'] });
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
    },
  });

  const markSingleNotifReadMutation = useMutation({
    mutationFn: (notificationId: string) =>
      apiRequest(`/api/portal/notifications/${notificationId}/read`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
      void qc.invalidateQueries({ queryKey: ['portal-notifications-tab'] });
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
    },
  });

  const archiveNotifMutation = useMutation({
    mutationFn: (notificationId: string) =>
      apiRequest(`/api/portal/notifications/${notificationId}/archive`, {
        method: 'POST',
        requireAuthToken: true,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['portal-me'] });
      void qc.invalidateQueries({ queryKey: ['portal-notifications-tab'] });
      void qc.invalidateQueries({ queryKey: ['public-notifications'] });
    },
  });

  const savePrefsMutation = useMutation({
    mutationFn: (patch: {
      inAppEnabled?: boolean;
      webPushEnabled?: boolean;
      whatsappEnabled?: boolean;
      marketingOptIn?: boolean;
    }) =>
      apiRequest('/api/portal/notification-preferences', {
        method: 'PUT',
        requireAuthToken: true,
        body: JSON.stringify(patch),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['portal-notif-prefs'] });
    },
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

  const handleEnableWebPush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    const result = await subscribeToBrowserPush(getIdToken);
    setPushFeedback(result.message);
    setPushState(await getPushCapabilityState());
    void qc.invalidateQueries({ queryKey: ['portal-notif-prefs'] });
    setPushBusy(false);
  };

  const handleDisableWebPush = async () => {
    setPushBusy(true);
    setPushFeedback(null);
    await unsubscribeFromBrowserPush(getIdToken);
    setPushFeedback(t('تم إيقاف اشتراك إشعارات المتصفح على هذا الجهاز.', 'Browser Web Push disabled on this device.'));
    setPushState(await getPushCapabilityState());
    void qc.invalidateQueries({ queryKey: ['portal-notif-prefs'] });
    setPushBusy(false);
  };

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
  const unreadNotifsCount = (data.notifications ?? []).filter((n) => !n.isRead).length;
  const activeNotifsList = notifListData?.notifications ?? data.notifications ?? [];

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

          <PWAInstallButton variant="compact" showInstalledBadge />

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

      {/* Quick Unread Alert Strip on non-notifications tabs */}
      {activeTab !== 'notifications' && unreadNotifsCount > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-blue-900">
            <BellRing className="h-4 w-4 text-blue-600" />
            <span>
              {t(
                `لديك ${unreadNotifsCount} إشعارات غير مقروءة حول طلباتك والتنبيهات`,
                `You have ${unreadNotifsCount} unread notifications`,
              )}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => selectTab('notifications')}
              className="font-semibold text-blue-700 hover:underline"
            >
              {t('فتح مركز الإشعارات', 'Open Notifications Center')}
            </button>
            <button
              type="button"
              onClick={() => markNotifsReadMutation.mutate()}
              className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 font-semibold text-blue-700 hover:bg-blue-100"
            >
              {t('تحديد الكل كمقروء', 'Mark All Read')}
            </button>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'orders', label: t('طلباتي والوصل والصور', 'Orders, Receipts & Photos'), icon: Package },
          {
            id: 'notifications',
            label: `${t('الإشعارات والتنبيهات', 'Notifications')}${unreadNotifsCount > 0 ? ` (${unreadNotifsCount})` : ''}`,
            icon: Bell,
          },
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
              onClick={() => selectTab(tab.id as PortalTab)}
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

      {/* Tab Content */}
      <StepTransition stepKey={activeTab} className="mt-6">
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
                          <span>·</span>
                          <span className={`inline-flex items-center gap-1 font-semibold ${isUrgent ? 'text-amber-700' : 'text-slate-600'}`}>
                            {isUrgent ? <Zap className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                            <span>{isUrgent ? t('مستعجل 24 ساعة', '24h Express') : t('قياسي 48 ساعة', '48h Standard')}</span>
                          </span>
                        </div>
                        <p className="mt-1 text-base font-bold text-blue-700">
                          {locale === 'ar' ? ORDER_STATUS_LABELS_AR[order.status] : ORDER_STATUS_LABELS_EN[order.status] || order.status}
                        </p>
                        <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Truck className="h-3.5 w-3.5 text-blue-600 shrink-0" />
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

        {activeTab === 'notifications' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Notifications Inbox */}
            <div className="lg:col-span-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: t('النشطة', 'Active') },
                      { id: 'UNREAD', label: t('غير مقروء', 'Unread') },
                      { id: 'READ', label: t('المقروءة', 'Read') },
                      { id: 'ARCHIVED', label: t('الأرشيف', 'Archived') },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setNotifFilter(f.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                        notifFilter === f.id
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {unreadNotifsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => markNotifsReadMutation.mutate()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>{t('تحديد الكل كمقروء', 'Mark All Read')}</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                {activeNotifsList.length === 0 ? (
                  <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
                    {t('لا توجد إشعارات في هذا التصنيف حالياً.', 'No notifications in this filter.')}
                  </div>
                ) : (
                  activeNotifsList.map((n) => {
                    const typeKey = (n.notificationType || 'ORDER_UPDATE') as NotificationType;
                    const typeLabel =
                      locale === 'ar'
                        ? NOTIFICATION_TYPE_LABELS_AR[typeKey] || 'إشعار'
                        : NOTIFICATION_TYPE_LABELS_EN[typeKey] || 'Alert';
                    return (
                      <div
                        key={n.id}
                        className={`rounded-2xl border p-4 transition-colors ${
                          n.isRead
                            ? 'border-slate-200 bg-white text-slate-700'
                            : 'border-blue-300 bg-blue-50/40 text-slate-950'
                        }`}
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="space-y-1">
                            <p className="text-[11px] font-semibold text-blue-700">
                              {typeLabel}
                              {n.priority === 'urgent' ? ` · ${t('عاجل', 'Urgent')}` : ''}
                              {n.priority === 'high' ? ` · ${t('مهم', 'High')}` : ''}
                            </p>
                            <h3 className="text-sm font-bold text-slate-950">
                              {locale === 'ar' ? n.titleAr : n.titleEn}
                            </h3>
                            <p className="text-xs leading-relaxed text-slate-600">
                              {locale === 'ar' ? n.bodyAr : n.bodyEn}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            {!n.isRead && (
                              <button
                                type="button"
                                onClick={() => markSingleNotifReadMutation.mutate(n.id)}
                                className="rounded-lg border border-blue-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-blue-700 hover:bg-blue-50"
                              >
                                {t('تمت القراءة', 'Mark read')}
                              </button>
                            )}
                            {!n.isArchived && (
                              <button
                                type="button"
                                onClick={() => archiveNotifMutation.mutate(n.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                              >
                                <Archive className="h-3 w-3" />
                                <span>{t('أرشفة', 'Archive')}</span>
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-500">
                          <span className="font-mono tabular-nums">
                            {formatBaghdadDateTime(n.createdAt, locale)}
                          </span>
                          {n.actionUrl && (
                            <Link
                              to={n.actionUrl}
                              onClick={() => {
                                if (!n.isRead) markSingleNotifReadMutation.mutate(n.id);
                              }}
                              className="font-semibold text-blue-700 hover:underline"
                            >
                              {t('عرض التفاصيل ←', 'View Details →')}
                            </Link>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Channel & Web Push Preferences */}
            <aside className="lg:col-span-4 space-y-4">
              <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-950">
                  {t('إعدادات إشعارات المتصفح والتنبيهات', 'Browser Push & Channel Settings')}
                </h2>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1.5">
                  <p className="font-bold text-slate-900">
                    {t('1. التنبيهات الفورية داخل الموقع', '1. Live In-Site Alerts')}
                  </p>
                  <p className="text-emerald-700 font-semibold">
                    {t('مفعلة وتعمل تلقائياً بدون إعادة تحميل الصفحة', 'Active with live updates')}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-2.5">
                  <p className="font-bold text-slate-900">
                    {t('2. إشعارات المتصفح في الخلفية (Web Push)', '2. Browser Web Push')}
                  </p>
                  {requiresHomeScreenForPush && !pwaInstalled && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] leading-relaxed text-amber-900">
                      <p className="font-semibold">
                        {t(
                          'مطلوب تثبيت التطبيق على الشاشة الرئيسية في iOS أولاً:',
                          'iOS Home Screen install required first:',
                        )}
                      </p>
                      <p className="mt-1">
                        {t(
                          'لتفعيل إشعارات الخلفية على أجهزة iPhone وiPad، أضف تطبيق غيمة إلى الشاشة الرئيسية عبر Safari ثم افتحه من الأيقونة.',
                          'On iPhone/iPad, add Ghaima to your Home Screen via Safari and open it from the icon to enable Web Push.',
                        )}
                      </p>
                      <div className="mt-2">
                        <PWAInstallButton variant="compact" />
                      </div>
                    </div>
                  )}
                  <p className="text-slate-600 leading-relaxed">
                    {!pushState?.supported
                      ? t('المتصفح الحالي لا يدعم Web Push.', 'Browser does not support Web Push.')
                      : !serverPush.configured && !prefsData?.pushConfig.configured
                        ? t(
                            'يتطلب تفعيل مفاتيح VAPID على الخادم لإرسال إشعارات الخلفية؛ يمكنك مع ذلك تفعيل التنبيهات داخل الموقع.',
                            'Requires server VAPID keys for background push dispatch.',
                          )
                        : pushState.hasLocalSubscription || prefsData?.hasActivePushSubscription
                          ? t('تم تفعيل إشعارات المتصفح على هذا الجهاز بنجاح.', 'Web Push is active on this browser.')
                          : pushState.permission === 'denied'
                            ? t('تم حظر الإشعارات في إعدادات المتصفح.', 'Notification permission is blocked in browser.')
                            : t('اضغط لتفعيل استلام تنبيهات الجاهزية والمواعيد حتى عند إغلاق الصفحة.', 'Click below to opt in to browser alerts.')}
                  </p>

                  {pushState?.supported && (serverPush.configured || prefsData?.pushConfig.configured) && (
                    <div className="flex flex-wrap gap-2">
                      {!pushState.hasLocalSubscription ? (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={() => void handleEnableWebPush()}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
                        >
                          <BellRing className="h-3.5 w-3.5" />
                          <span>{pushBusy ? t('جارٍ التفعيل...', 'Enabling...') : t('تفعيل إشعارات المتصفح', 'Enable Web Push')}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={pushBusy}
                          onClick={() => void handleDisableWebPush()}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <BellOff className="h-3.5 w-3.5" />
                          <span>{t('إيقاف على هذا الجهاز', 'Disable on Device')}</span>
                        </button>
                      )}
                    </div>
                  )}

                  {pushFeedback && <p className="text-[11px] font-semibold text-blue-700">{pushFeedback}</p>}
                </div>

                {prefsData && (
                  <div className="space-y-3 border-t border-slate-100 pt-3 text-xs">
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="font-medium text-slate-800">
                        {t('إشعارات WhatsApp للطلبات', 'WhatsApp Order Updates')}
                      </span>
                      <input
                        type="checkbox"
                        checked={prefsData.preferences.whatsappEnabled}
                        onChange={(e) =>
                          savePrefsMutation.mutate({ whatsappEnabled: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-3 cursor-pointer">
                      <span className="font-medium text-slate-800">
                        {t('التذكيرات الدورية والعروض', 'Periodic Care & Offers')}
                      </span>
                      <input
                        type="checkbox"
                        checked={prefsData.preferences.marketingOptIn}
                        onChange={(e) =>
                          savePrefsMutation.mutate({ marketingOptIn: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-slate-300 text-blue-600"
                      />
                    </label>
                  </div>
                )}
              </div>
            </aside>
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
      </StepTransition>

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
