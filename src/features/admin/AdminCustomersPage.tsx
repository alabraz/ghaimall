import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Award, Inbox, MessageCircle, Plus, Search, User, X } from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { WhatsAppSendModal } from '../../components/WhatsAppSendModal.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { formatBaghdadDateTime, formatIqd, getLoyaltyTierInfo } from '../../utils/domainRules.ts';

interface CustomerRow {
  id: string;
  customerCode: string;
  fullName: string;
  email?: string | null;
  primaryPhone: string;
  loyaltyPoints: number;
  loyaltyTier?: ReturnType<typeof getLoyaltyTierInfo>;
  ordersCount: number;
  totalSpentIqd: number;
  balanceDueIqd: number;
  addresses: Array<{
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
    categoryCode: string;
  }>;
}

interface CustomerDetailPayload {
  customer: {
    id: string;
    customerCode: string;
    fullName: string;
    email?: string | null;
    primaryPhone: string;
    loyaltyPoints: number;
    notes: string | null;
  };
  addresses: Array<{
    id: string;
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
    residencyType: string;
  }>;
  orders: Array<{
    id: string;
    orderNumber: string;
    status: string;
    totalIqd: number;
    remainingIqd: number;
    createdAt: string;
  }>;
  payments: Array<{
    id: string;
    amountIqd: number;
    method: string;
    createdAt: string;
  }>;
  loyaltyTransactions?: Array<{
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
  };
  whatsappMessages?: Array<{
    id: string;
    direction: string;
    payloadPreview: string;
    status: string;
    createdAt: string;
  }>;
  whatsappConsent?: {
    id: string;
    utilityOptIn: boolean;
    marketingOptIn: boolean;
    updatedAt: string;
  } | null;
}

interface ComplexTreePayload {
  buildings: Array<{
    id: number;
    categoryCode: string;
    buildingCode: string;
    totalFloors: number;
    apartmentsPerFloor: number;
  }>;
}

export const AdminCustomersPage: React.FC = () => {
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const [searchQ, setSearchQ] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [waModalOpen, setWaModalOpen] = useState(false);

  const [pointsDelta, setPointsDelta] = useState<number>(20);
  const [pointsNote, setPointsNote] = useState<string>('مكافأة ولاء من إدارة غيمة');

  const [newCustomer, setNewCustomer] = useState({
    fullName: '',
    primaryPhone: '+964770',
    email: '',
    residencyType: 'tenant' as 'owner' | 'tenant',
    notes: '',
  });
  const [selectedBuildingId, setSelectedBuildingId] = useState<number>(0);
  const [selectedFloor, setSelectedFloor] = useState<number>(1);
  const [selectedApartmentId, setSelectedApartmentId] = useState<number>(0);

  const { data, isLoading } = useQuery<{ customers: CustomerRow[] }>({
    queryKey: ['admin-customers', searchQ, categoryFilter],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (searchQ) qs.set('q', searchQ);
      if (categoryFilter) qs.set('category', categoryFilter);
      return apiRequest(`/api/admin/customers?${qs.toString()}`, { requireAuthToken: true });
    },
  });

  const { data: detail, refetch: refetchDetail } = useQuery<CustomerDetailPayload>({
    queryKey: ['admin-customer-detail', selectedCustomerId],
    enabled: Boolean(selectedCustomerId),
    queryFn: () =>
      apiRequest<CustomerDetailPayload>(`/api/admin/customers/${selectedCustomerId}`, {
        requireAuthToken: true,
      }),
  });

  const { data: tree } = useQuery<ComplexTreePayload>({
    queryKey: ['public-complex-tree'],
    enabled: showCreate,
    queryFn: () => apiRequest('/api/public/complex'),
  });

  const { data: buildingApts } = useQuery<{
    apartments: Array<{ id: number; floorNumber: number; apartmentNumber: string }>;
  }>({
    queryKey: ['public-building-apts', selectedBuildingId],
    enabled: showCreate && selectedBuildingId > 0,
    queryFn: () => apiRequest(`/api/public/complex/buildings/${selectedBuildingId}/apartments`),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/customers', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          ...newCustomer,
          apartmentId: selectedApartmentId,
        }),
      }),
    onSuccess: () => {
      setShowCreate(false);
      setNewCustomer({ fullName: '', primaryPhone: '+964770', email: '', residencyType: 'tenant', notes: '' });
      void qc.invalidateQueries({ queryKey: ['admin-customers'] });
    },
  });

  const adjustLoyaltyMutation = useMutation({
    mutationFn: () =>
      apiRequest(`/api/admin/customers/${selectedCustomerId}/loyalty`, {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ pointsDelta, note: pointsNote }),
      }),
    onSuccess: () => {
      void refetchDetail();
      void qc.invalidateQueries({ queryKey: ['admin-customers'] });
    },
  });

  const waConsentMutation = useMutation({
    mutationFn: (marketingOptIn: boolean) =>
      apiRequest('/api/whatsapp/consents', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          customerId: detail!.customer.id,
          phoneNumber: detail!.customer.primaryPhone,
          utilityOptIn: true,
          marketingOptIn,
        }),
      }),
    onSuccess: () => {
      void refetchDetail();
    },
  });

  const aptsOnFloor = (buildingApts?.apartments ?? []).filter((a) => a.floorNumber === selectedFloor);
  const activeBuilding = tree?.buildings.find((b) => b.id === selectedBuildingId);

  const customerWaText = useMemo(() => {
    if (!detail) return '';
    const addr = detail.addresses[0];
    const addrLine = addr
      ? `العنوان: مجمع دار السلام — بناية ${addr.buildingCode} — الطابق ${addr.floorNumber} — شقة ${addr.apartmentNumber}`
      : 'العنوان: مجمع دار السلام السكني';
    return [
      `مرحباً ${detail.customer.fullName}،`,
      `رقم الهاتف: ${detail.customer.primaryPhone}`,
      addrLine,
      `رصيد نقاط الولاء الحالي: ${detail.customer.loyaltyPoints} نقطة`,
      '',
      'غيمة',
    ].join('\n');
  }, [detail]);

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">{t('إدارة العملاء وCRM والولاء', 'Customers, CRM & Loyalty')}</h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'سجل السكان في دار السلام، الأرصدة، فئات ونقاط الولاء المنظمة، وسجل الطلبات والمدفوعات.',
              'Dar Al-Salam resident CRM with balances, structured loyalty tiers, order history, and WhatsApp.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
        >
          <Plus className="h-4 w-4" />
          <span>{t('إضافة عميل جديد', 'Add Customer')}</span>
        </button>
      </div>

      {showCreate && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-950">
            {t('تسجيل عميل وربطه بشقة في دار السلام', 'Register Customer & Link Apartment')}
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('الاسم الكامل', 'Full Name')}</label>
              <input
                required
                value={newCustomer.fullName}
                onChange={(e) => setNewCustomer((p) => ({ ...p, fullName: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('رقم الهاتف', 'Phone')}</label>
              <input
                required
                dir="ltr"
                value={newCustomer.primaryPhone}
                onChange={(e) => setNewCustomer((p) => ({ ...p, primaryPhone: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('البناية', 'Building')}</label>
              <select
                required
                value={selectedBuildingId || ''}
                onChange={(e) => {
                  setSelectedBuildingId(Number(e.target.value));
                  setSelectedFloor(1);
                  setSelectedApartmentId(0);
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">{t('اختر البناية...', 'Select building...')}</option>
                {(tree?.buildings ?? []).map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.buildingCode} (Cat {b.categoryCode})
                  </option>
                ))}
              </select>
            </div>
            {activeBuilding && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('الطابق', 'Floor')}</label>
                  <select
                    value={selectedFloor}
                    onChange={(e) => {
                      setSelectedFloor(Number(e.target.value));
                      setSelectedApartmentId(0);
                    }}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    {Array.from({ length: activeBuilding.totalFloors }, (_, i) => activeBuilding.totalFloors - i).map(
                      (fl) => (
                        <option key={fl} value={fl}>
                          {t(`الطابق ${fl}`, `Floor ${fl}`)}
                        </option>
                      ),
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('الشقة', 'Apartment')}</label>
                  <select
                    required
                    value={selectedApartmentId || ''}
                    onChange={(e) => setSelectedApartmentId(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">{t('اختر الشقة...', 'Select apt...')}</option>
                    {aptsOnFloor.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.apartmentNumber}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('الصفة', 'Residency')}</label>
              <select
                value={newCustomer.residencyType}
                onChange={(e) => setNewCustomer((p) => ({ ...p, residencyType: e.target.value as 'owner' | 'tenant' }))}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                <option value="owner">{t('مالك', 'Owner')}</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
            >
              {t('إلغاء', 'Cancel')}
            </button>
            <button
              type="submit"
              disabled={!selectedApartmentId || createMutation.isPending}
              className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              {t('حفظ العميل', 'Save Customer')}
            </button>
          </div>
        </form>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {['', 'A', 'B', 'C', 'D', 'E'].map((cat) => (
            <button
              key={cat || 'all'}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              {cat ? t(`فئة ${cat}`, `Cat ${cat}`) : t('الكل', 'All')}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder={t('ابحث بالاسم، الهاتف، الشقة، البناية...', 'Search name, phone, apt...')}
            className="w-full rounded-xl border border-slate-200 bg-white py-2 ps-9 pe-3 text-xs focus:border-blue-600 focus:outline-none"
          />
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <th className="px-4 py-3 text-start font-semibold">{t('العميل', 'Customer')}</th>
              <th className="px-4 py-3 text-start font-semibold">{t('العنوان السكني', 'Apartment')}</th>
              <th className="px-4 py-3 text-center font-semibold">{t('الطلبات', 'Orders')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('المصروف', 'Total Spent')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('المتبقي', 'Balance Due')}</th>
              <th className="px-4 py-3 text-center font-semibold">{t('الولاء والفئة', 'Loyalty')}</th>
              <th className="px-4 py-3 text-end font-semibold">{t('التفاصيل', 'View')}</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={7} className="p-6 text-center text-slate-500">
                  {t('جارٍ التحميل...', 'Loading...')}
                </td>
              </tr>
            ) : (data?.customers ?? []).length === 0 ? (
              <tr>
                <td colSpan={7} className="p-8 text-center text-slate-500">
                  {t('لا يوجد عملاء مطابقون', 'No customers found')}
                </td>
              </tr>
            ) : (
              data?.customers.map((c) => {
                const tier = c.loyaltyTier ?? getLoyaltyTierInfo(c.loyaltyPoints);
                return (
                  <tr key={c.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-slate-950">{c.fullName}</p>
                      <p dir="ltr" className="text-start font-mono text-[11px] text-slate-500">{c.primaryPhone}</p>
                      {c.email && (
                        <p dir="ltr" className="text-start font-mono text-[11px] text-blue-700">{c.email}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {c.addresses[0]
                        ? `${c.addresses[0].buildingCode} · ${t('ط', 'Fl')} ${c.addresses[0].floorNumber} · ${c.addresses[0].apartmentNumber}`
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-center font-mono tabular-nums">{c.ordersCount}</td>
                    <td className="px-4 py-3 text-end font-mono tabular-nums">{formatIqd(c.totalSpentIqd, locale)}</td>
                    <td className="px-4 py-3 text-end font-mono font-semibold text-amber-700 tabular-nums">
                      {formatIqd(c.balanceDueIqd, locale)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <p className="font-mono font-bold text-blue-700 tabular-nums">{c.loyaltyPoints}</p>
                      <p className="text-[10px] text-slate-500">{locale === 'ar' ? tier.labelAr : tier.labelEn}</p>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => setSelectedCustomerId(c.id)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-800 hover:border-blue-600"
                      >
                        {t('ملف 360°', 'View 360°')}
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Customer 360 Drawer */}
      {selectedCustomerId && detail && (
        <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs" role="dialog" aria-modal="true">
          <div className="h-full w-full max-w-xl overflow-y-auto bg-white p-6 shadow-2xl space-y-6">
            <div className="flex items-start justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
                  <User className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-slate-950">{detail.customer.fullName}</h2>
                  <p dir="ltr" className="text-start font-mono text-xs text-slate-500">
                    {detail.customer.customerCode} · {detail.customer.primaryPhone}
                  </p>
                  {detail.customer.email && (
                    <p dir="ltr" className="text-start font-mono text-xs text-blue-700">
                      {detail.customer.email}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  to={`/admin/whatsapp-inbox?phone=${encodeURIComponent(detail.customer.primaryPhone)}&customerId=${encodeURIComponent(detail.customer.id)}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100"
                >
                  <Inbox className="h-3.5 w-3.5" />
                  <span>{t('بدء محادثة WhatsApp', 'Start WA Chat')}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => setWaModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>{t('إرسال سريع', 'Quick WA')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCustomerId(null)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                  aria-label={t('إغلاق', 'Close')}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Organized Loyalty Summary & Adjustment */}
            {(() => {
              const tier = detail.loyaltySummary?.tier ?? getLoyaltyTierInfo(detail.customer.loyaltyPoints);
              return (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Award className="h-4 w-4 text-amber-700" />
                      <h3 className="text-xs font-bold text-slate-900">
                        {t('نقاط الولاء ومكافآت العميل', 'Customer Loyalty Summary')}
                      </h3>
                    </div>
                    <span className="font-mono text-sm font-bold text-amber-900 tabular-nums">
                      {detail.customer.loyaltyPoints} {t('نقطة', 'pts')} ({formatIqd(tier.cashValueIqd, locale)})
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
                    <div className="rounded-lg border border-amber-200/80 bg-white p-2">
                      <p className="text-slate-500">{t('المستوى', 'Tier')}</p>
                      <p className="font-bold text-slate-900">{locale === 'ar' ? tier.labelAr : tier.labelEn}</p>
                    </div>
                    <div className="rounded-lg border border-amber-200/80 bg-white p-2">
                      <p className="text-slate-500">{t('مكتسبة', 'Earned')}</p>
                      <p className="font-mono font-bold text-emerald-700 tabular-nums">
                        +{detail.loyaltySummary?.earnedTotal ?? 0}
                      </p>
                    </div>
                    <div className="rounded-lg border border-amber-200/80 bg-white p-2">
                      <p className="text-slate-500">{t('مستبدلة', 'Redeemed')}</p>
                      <p className="font-mono font-bold text-amber-700 tabular-nums">
                        -{detail.loyaltySummary?.redeemedTotal ?? 0}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      type="number"
                      value={pointsDelta}
                      onChange={(e) => setPointsDelta(Number(e.target.value))}
                      className="w-24 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                    />
                    <input
                      value={pointsNote}
                      onChange={(e) => setPointsNote(e.target.value)}
                      placeholder={t('سبب الإضافة / التعديل', 'Adjustment note')}
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      disabled={adjustLoyaltyMutation.isPending || !pointsDelta}
                      onClick={() => adjustLoyaltyMutation.mutate()}
                      className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                    >
                      {t('تعديل النقاط', 'Apply')}
                    </button>
                  </div>
                </div>
              );
            })()}

            <div>
              <h3 className="text-xs font-bold text-slate-700">{t('الشقق المرتبطة', 'Linked Apartments')}</h3>
              <div className="mt-2 space-y-2">
                {detail.addresses.map((a) => (
                  <div key={a.id} className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs tabular-nums">
                    {t(
                      `بناية ${a.buildingCode} · الطابق ${a.floorNumber} · شقة ${a.apartmentNumber}`,
                      `Bldg ${a.buildingCode} · Floor ${a.floorNumber} · Apt ${a.apartmentNumber}`,
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-xs font-bold text-slate-700">{t('سجل الطلبات', 'Orders History')}</h3>
              <div className="mt-2 space-y-2">
                {detail.orders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-4 py-2.5 text-xs">
                    <div>
                      <p className="font-mono font-bold text-slate-900">{o.orderNumber}</p>
                      <p className="text-slate-500">{formatBaghdadDateTime(o.createdAt, locale)}</p>
                    </div>
                    <div className="text-end">
                      <p className="font-bold text-slate-900 tabular-nums">{formatIqd(o.totalIqd, locale)}</p>
                      <p className="text-blue-700">{o.status}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* WhatsApp Consent & Recent Messages */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-slate-900">{t('التواصل وموافقة التسويق عبر واتساب', 'WhatsApp Marketing Consent & Log')}</h3>
                <label className="flex items-center gap-2 font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(detail.whatsappConsent?.marketingOptIn)}
                    disabled={waConsentMutation.isPending}
                    onChange={(e) => waConsentMutation.mutate(e.target.checked)}
                  />
                  <span>{t('موافقة العروض والتسويق', 'Marketing Opt-In')}</span>
                </label>
              </div>

              {(detail.whatsappMessages ?? []).length === 0 ? (
                <p className="text-[11px] text-slate-500">{t('لا توجد رسائل واتساب مسجلة لهذا العميل بعد.', 'No WhatsApp messages yet.')}</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {detail.whatsappMessages!.slice(0, 6).map((m) => (
                    <div key={m.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                      <div className="flex items-center justify-between text-[10px] text-slate-500">
                        <span className="font-mono font-bold text-slate-800">{m.direction} · {m.status}</span>
                        <span>{formatBaghdadDateTime(m.createdAt, locale)}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-700 line-clamp-2">{m.payloadPreview}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <WhatsAppSendModal
            open={waModalOpen}
            onClose={() => setWaModalOpen(false)}
            phoneNumber={detail.customer.primaryPhone}
            customerId={detail.customer.id}
            customerName={detail.customer.fullName}
            defaultMode="text"
            initialCustomText={customerWaText}
          />
        </div>
      )}
    </PageTransition>
  );
};
