import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  CreditCard,
  DollarSign,
  Package,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { formatBaghdadDateTime, formatIqd } from '../../utils/domainRules.ts';

interface FinanceOverviewPayload {
  metrics: {
    invoicedSalesIqd: number;
    collectedCashIqd: number;
    accountsReceivableIqd: number;
    operatingExpensesIqd: number;
    personalWithdrawalsExcludedFromOpExIqd: number;
    netProfitIqd: number;
    profitMarginPct: number;
  };
  incomeStatement: {
    revenueIqd: number;
    cogsSuppliesIqd: number;
    grossProfitIqd: number;
    operatingExpensesIqd: number;
    totalExpensesIqd: number;
    netProfitLossIqd: number;
    isProfit: boolean;
    personalWithdrawalsIqd: number;
    accountsReceivableIqd: number;
    accountsPayableIqd: number;
    netCashPositionIqd: number;
  };
  detailedLedger: Array<{
    accountCode: string;
    accountNameAr: string;
    totalDebitIqd: number;
    totalCreditIqd: number;
    netBalanceIqd: number;
  }>;
  journalEntries: Array<{
    id: string;
    entryNumber: string;
    sourceType: string;
    description: string;
    entryDate: string;
    totalDebitIqd: number;
    totalCreditIqd: number;
    lines: Array<{
      id: string;
      accountCode: string;
      accountNameAr: string;
      debitIqd: number;
      creditIqd: number;
      memo: string | null;
    }>;
  }>;
  accounts: Array<{ id: number; code: string; nameAr: string; type: string; balanceIqd: number }>;
  payments: Array<{ id: string; method: string; amountIqd: number; collectedByName: string | null; createdAt: string }>;
  receipts: Array<{
    id: string;
    receiptNumber: string;
    receiptKind: string;
    amountIqd: number;
    issuedAt: string;
    orderNumber: string;
    orderTotalIqd: number;
    orderPaidIqd: number;
    orderRemainingIqd: number;
    customerName: string;
    customerPhone: string;
    buildingCode: string | null;
    floorNumber: number | null;
    apartmentNumber: string | null;
  }>;
  expenses: Array<{
    id: string;
    entryType: string;
    categoryAr: string;
    description: string;
    amountIqd: number;
    expenseDate: string;
  }>;
  suppliers: Array<{
    id: number;
    name: string;
    phone: string | null;
    category: string;
    suppliedMaterials: string | null;
    balanceDueIqd: number;
  }>;
  inventory: Array<{
    id: number;
    sku: string;
    nameAr: string;
    unitAr: string;
    quantityOnHand: number;
    unitCostIqd: number;
  }>;
  gatewayStatus: {
    superqi: { configured: boolean; statusLabel: string };
    zaincash: { configured: boolean; statusLabel: string };
  };
}

export const AdminFinancePage: React.FC = () => {
  const { actor } = useAuth();
  const { t, locale } = useI18n();
  const qc = useQueryClient();
  const isTopAdmin = Boolean(actor?.roles.includes('ADMIN') || actor?.roles.includes('SUPER_ADMIN'));

  const [tab, setTab] = useState<'collect' | 'supplies' | 'expenses' | 'journal' | 'accounts'>('collect');
  const [feedback, setFeedback] = useState<string | null>(null);

  // Payment form
  const [payOrderId, setPayOrderId] = useState('');
  const [payMethod, setPayMethod] = useState<'cash_at_store' | 'cash_on_delivery' | 'superqi' | 'zaincash'>('cash_at_store');
  const [payAmount, setPayAmount] = useState(0);
  const [payRef, setPayRef] = useState('');

  // Cleaning supplies & supplier linked form
  const [supplyForm, setSupplyForm] = useState({
    itemNameAr: '',
    unitAr: 'عبوة',
    quantity: 1,
    unitCostIqd: 15000,
    supplierName: '',
    supplierPhone: '+964770',
    suppliedMaterials: '',
    paymentType: 'cash' as 'cash' | 'credit',
  });

  // Expense / Withdrawal form
  const [entryType, setEntryType] = useState<'operating_expense' | 'personal_withdrawal' | 'asset_purchase' | 'inventory_purchase'>('operating_expense');
  const [expCategory, setExpCategory] = useState('مواد غسيل ومنظفات');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState(0);
  const [expDate, setExpDate] = useState(new Date().toISOString().slice(0, 10));

  // Reset modal
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [resetConfirmText, setResetConfirmText] = useState('');

  const { data, isLoading } = useQuery<FinanceOverviewPayload>({
    queryKey: ['admin-finance-overview'],
    queryFn: () => apiRequest<FinanceOverviewPayload>('/api/admin/finance/overview', { requireAuthToken: true }),
  });

  const { data: ordersData } = useQuery<{
    orders: Array<{ id: string; orderNumber: string; customerName: string; remainingIqd: number; totalIqd: number }>;
  }>({
    queryKey: ['admin-orders-for-pay'],
    queryFn: () => apiRequest('/api/admin/orders', { requireAuthToken: true }),
  });

  const paymentMutation = useMutation({
    mutationFn: () =>
      apiRequest<{ receipt: { receiptNumber: string } }>('/api/admin/finance/payments', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          orderId: payOrderId,
          method: payMethod,
          amountIqd: payAmount,
          externalTxRef: payRef || undefined,
        }),
      }),
    onSuccess: (res) => {
      setFeedback(t(`تم تسجيل الدفعة وإصدار وصل ${res.receipt.receiptNumber} وتحديث الوصل والعميل`, `Payment recorded (${res.receipt.receiptNumber})`));
      setPayAmount(0);
      setPayRef('');
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders-for-pay'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر تسجيل الدفعة', 'Payment failed'));
    },
  });

  const cleaningSupplyMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/finance/cleaning-supplies', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify(supplyForm),
      }),
    onSuccess: () => {
      setFeedback(t('تم تسجيل مادة التنظيف والمورد وتحديث المخزون والقيد المزدوج المالي', 'Cleaning supply & supplier recorded cleanly'));
      setSupplyForm({
        itemNameAr: '',
        unitAr: 'عبوة',
        quantity: 1,
        unitCostIqd: 15000,
        supplierName: '',
        supplierPhone: '+964770',
        suppliedMaterials: '',
        paymentType: 'cash',
      });
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر حفظ مادة التنظيف', 'Failed to add supply'));
    },
  });

  const expenseMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/finance/expenses', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({
          entryType,
          categoryAr: expCategory,
          description: expDesc,
          amountIqd: expAmount,
          expenseDate: expDate,
        }),
      }),
    onSuccess: () => {
      setFeedback(t('تم تسجيل القيد المالي والقيد المزدوج بنجاح', 'Financial entry recorded'));
      setExpDesc('');
      setExpAmount(0);
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر حفظ القيد', 'Entry failed'));
    },
  });

  const resetDashboardMutation = useMutation({
    mutationFn: () =>
      apiRequest('/api/admin/finance/reset-dashboard', {
        method: 'POST',
        requireAuthToken: true,
        body: JSON.stringify({ confirmText: resetConfirmText }),
      }),
    onSuccess: () => {
      setResetModalOpen(false);
      setResetConfirmText('');
      setFeedback(t('تم تصفير لوحة المؤشرات المالية وسجلات القيود بنجاح', 'Financial dashboard reset to zero'));
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
      void qc.invalidateQueries({ queryKey: ['admin-reports-summary'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
    },
    onError: (err: unknown) => {
      setFeedback(err instanceof Error ? err.message : t('تعذر تصفير لوحة المؤشرات', 'Reset failed'));
    },
  });

  const unpaidOrders = (ordersData?.orders ?? []).filter((o) => o.remainingIqd > 0);
  const selectedPayOrder = unpaidOrders.find((o) => o.id === payOrderId);

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('المالية والمحاسبة بنظام القيد المزدوج ومواد التنظيف', 'Double-Entry Accounting, Cash & Cleaning Supplies')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'إدارة التحصيل النقدي والجزئي، أدوات التنظيف والموردين، قائمة الدخل والربح والخسائر، دفتر الأستاذ والقيود المزدوجة.',
              'Partial & full IQD collections, cleaning supplies linked to suppliers & accounting, P&L statement, and balanced double-entry journals.',
            )}
          </p>
        </div>

        {isTopAdmin && (
          <button
            type="button"
            onClick={() => {
              setResetConfirmText('');
              setResetModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('تصفير لوحة المؤشرات المالية', 'Reset Financial Dashboard')}</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {feedback}
        </div>
      )}

      {/* Metrics & Gateway Status */}
      {!isLoading && data && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">{t('المبيعات المفوترة', 'Invoiced Sales')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-950 tabular-nums">
                {formatIqd(data.metrics.invoicedSalesIqd, locale)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">{t('التحصيل الفعلي', 'Collected Cash')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                {formatIqd(data.metrics.collectedCashIqd, locale)}
              </p>
              <p className="mt-1 text-[11px] text-amber-700 tabular-nums">
                {t('الذمم المترتبة:', 'Receivables:')} {formatIqd(data.metrics.accountsReceivableIqd, locale)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">{t('المصاريف والمواد التشغيلية', 'OpEx & Supplies')}</p>
              <p className="mt-1 font-mono text-xl font-bold text-slate-900 tabular-nums">
                {formatIqd(data.metrics.operatingExpensesIqd, locale)}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <p className="text-xs text-slate-500">{t('صافي الربح / الخسارة', 'Net Profit / Loss')}</p>
              <p
                className={`mt-1 font-mono text-xl font-bold tabular-nums ${
                  data.incomeStatement.isProfit ? 'text-blue-700' : 'text-red-700'
                }`}
              >
                {formatIqd(data.incomeStatement.netProfitLossIqd, locale)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {t('السحوبات الشخصية:', 'Drawings:')} {formatIqd(data.metrics.personalWithdrawalsExcludedFromOpExIqd, locale)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[
              { name: 'SuperQi (سوبر كي)', status: data.gatewayStatus.superqi },
              { name: 'ZainCash Iraq (زين كاش)', status: data.gatewayStatus.zaincash },
            ].map((gw) => (
              <div key={gw.name} className="flex items-center justify-between rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center gap-3">
                  <CreditCard className="h-5 w-5 text-blue-600" />
                  <div>
                    <p className="text-sm font-bold text-slate-950">{gw.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {gw.status.configured
                        ? t('مهيأة ببيانات الاعتماد الرسمية', 'Official merchant credentials active')
                        : t('بانتظار مفاتيح التاجر الرسمية في الخادم', 'Awaiting official merchant credentials')}
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1 text-xs font-semibold ${
                    gw.status.configured ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {gw.status.configured ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
                  {gw.status.statusLabel}
                </span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'collect', label: t('التحصيل والإيصالات', 'Collections & Receipts') },
          { id: 'supplies', label: t('أدوات التنظيف والموردين', 'Cleaning Supplies & Suppliers') },
          { id: 'expenses', label: t('المصاريف والسحوبات', 'Expenses & Drawings') },
          { id: 'journal', label: t('القيود المزدوجة والقوائم المالية', 'Double-Entry & P&L') },
          { id: 'accounts', label: t('شجرة الحسابات', 'Chart of Accounts') },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id as typeof tab)}
            className={`rounded-xl px-4 py-2 text-xs font-semibold ${
              tab === item.id
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Collections & Enriched Receipts */}
      {tab === 'collect' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              paymentMutation.mutate();
            }}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <DollarSign className="h-4 w-4 text-emerald-600" />
              <h2 className="text-sm font-bold text-slate-950">
                {t('تسجيل دفعة جزئية أو كاملة وإصدار وصل', 'Record Partial/Full Payment & Receipt')}
              </h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700">{t('الطلب المستحق', 'Unpaid/Partial Order')}</label>
              <select
                required
                value={payOrderId}
                onChange={(e) => {
                  const id = e.target.value;
                  setPayOrderId(id);
                  const ord = unpaidOrders.find((o) => o.id === id);
                  if (ord) setPayAmount(ord.remainingIqd);
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
              >
                <option value="">{t('اختر طلباً...', 'Select order...')}</option>
                {unpaidOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} — {o.customerName} ({t('متبقي', 'Due')} {formatIqd(o.remainingIqd, locale)})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('طريقة الدفع', 'Method')}</label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
                >
                  <option value="cash_at_store">{t('نقداً في المغسلة', 'Cash at Store')}</option>
                  <option value="cash_on_delivery">{t('نقداً عند التسليم (COD)', 'Cash on Delivery')}</option>
                  <option value="superqi">SuperQi</option>
                  <option value="zaincash">ZainCash</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('المبلغ الواصل الآن (د.ع)', 'Amount Paid Now (IQD)')}</label>
                <input
                  type="number"
                  required
                  min={250}
                  max={selectedPayOrder?.remainingIqd || undefined}
                  value={payAmount}
                  onChange={(e) => setPayAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            {selectedPayOrder && (
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs flex justify-between">
                <span>{t('المتبقي على الطلب بعد هذه الدفعة:', 'Remaining after payment:')}</span>
                <strong className="font-mono text-amber-700">
                  {formatIqd(Math.max(0, selectedPayOrder.remainingIqd - (payAmount || 0)), locale)}
                </strong>
              </div>
            )}

            {(payMethod === 'superqi' || payMethod === 'zaincash') && (
              <div>
                <label className="block text-xs font-semibold text-slate-700">
                  {t('رقم المرجع الإلكتروني (مطلوب)', 'External Transaction Ref')}
                </label>
                <input
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={!payOrderId || payAmount <= 0 || paymentMutation.isPending}
              className="w-full rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {t('تسجيل الدفعة وتحديث الوصل والعميل', 'Record Payment & Sync Receipt')}
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-bold text-slate-950">{t('أحدث إيصالات التحصيل', 'Recent Collection Receipts')}</h2>
            <div className="mt-4 space-y-2.5 max-h-96 overflow-y-auto">
              {(data?.receipts ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">{t('لا توجد إيصالات تحصيل مسجلة بعد', 'No receipts recorded yet')}</p>
              ) : (
                data?.receipts.map((r) => (
                  <div key={r.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-slate-950">{r.receiptNumber}</span>
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="font-bold text-blue-800">{r.customerName}</span>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        +{formatIqd(r.amountIqd, locale)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span>
                        {r.orderNumber}
                        {r.buildingCode
                          ? ` · بناية ${r.buildingCode} · ط ${r.floorNumber ?? '—'} · شقة ${r.apartmentNumber ?? '—'}`
                          : ` · ${r.customerPhone}`}
                      </span>
                      <span>
                        {t('متبقي:', 'Due:')}{' '}
                        <strong className={r.orderRemainingIqd === 0 ? 'text-emerald-700' : 'text-amber-700'}>
                          {formatIqd(r.orderRemainingIqd, locale)}
                        </strong>
                        {' · '}
                        {formatBaghdadDateTime(r.issuedAt, locale)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Cleaning Supplies & Suppliers */}
      {tab === 'supplies' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                cleaningSupplyMutation.mutate();
              }}
              className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-950">
                  {t('إضافة مادة / أداة تنظيف وربطها بالمورد والمالية', 'Add Cleaning Material Linked to Supplier & Finance')}
                </h2>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('اسم مادة التنظيف / الأداة', 'Material Name')}</label>
                  <input
                    required
                    value={supplyForm.itemNameAr}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, itemNameAr: e.target.value }))}
                    placeholder={t('مسحوق غسيل أوتوماتيك 10 كغم', 'Detergent / Fabric Softener')}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('الوحدة', 'Unit')}</label>
                  <input
                    required
                    value={supplyForm.unitAr}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, unitAr: e.target.value }))}
                    placeholder={t('عبوة / كيس / جالون', 'Box / Gallon')}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('الكمية', 'Quantity')}</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={supplyForm.quantity}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, quantity: Math.max(1, Number(e.target.value)) }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('سعر الوحدة (د.ع)', 'Unit Price (IQD)')}</label>
                  <input
                    type="number"
                    required
                    min={250}
                    value={supplyForm.unitCostIqd}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, unitCostIqd: Number(e.target.value) }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('اسم المورد', 'Supplier Name')}</label>
                  <input
                    required
                    value={supplyForm.supplierName}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, supplierName: e.target.value }))}
                    placeholder={t('شركة النقاء للمنظفات', 'Supplier Company')}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('هاتف المورد', 'Supplier Phone')}</label>
                  <input
                    required
                    dir="ltr"
                    value={supplyForm.supplierPhone}
                    onChange={(e) => setSupplyForm((p) => ({ ...p, supplierPhone: e.target.value }))}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-left font-mono text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('ماذا يورد لنا المورد؟', 'Supplied Materials Description')}</label>
                <input
                  required
                  value={supplyForm.suppliedMaterials}
                  onChange={(e) => setSupplyForm((p) => ({ ...p, suppliedMaterials: e.target.value }))}
                  placeholder={t('منظفات غسيل، معطرات، أكياس تغليف، علاّقات ملابس', 'Detergents, hangers, bags...')}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="radio"
                      checked={supplyForm.paymentType === 'cash'}
                      onChange={() => setSupplyForm((p) => ({ ...p, paymentType: 'cash' }))}
                    />
                    {t('شراء نقدي مباشر (يُخصم من الصندوق)', 'Cash Purchase')}
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="radio"
                      checked={supplyForm.paymentType === 'credit'}
                      onChange={() => setSupplyForm((p) => ({ ...p, paymentType: 'credit' }))}
                    />
                    {t('شراء آجل (ذمم دائنة للمورد)', 'Credit / Payable')}
                  </label>
                </div>
                <strong className="font-mono text-blue-800">
                  {t('الإجمالي:', 'Total:')} {formatIqd(supplyForm.quantity * supplyForm.unitCostIqd, locale)}
                </strong>
              </div>

              <button
                type="submit"
                disabled={cleaningSupplyMutation.isPending}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-blue-600 py-2.5 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('إضافة المادة وربط السعر بالمالية', 'Add Cleaning Supply & Post Accounting Entry')}</span>
              </button>
            </form>

            {/* Suppliers Directory */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-3">
              <h2 className="text-sm font-bold text-slate-950">{t('دليل الموردين ومستحقاتهم', 'Suppliers & Materials Supplied')}</h2>
              <div className="space-y-2 max-h-96 overflow-y-auto">
                {(data?.suppliers ?? []).length === 0 ? (
                  <p className="text-xs text-slate-500">{t('لا يوجد موردون مضافون بعد', 'No suppliers yet')}</p>
                ) : (
                  data?.suppliers.map((s) => (
                    <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="font-bold text-slate-950">{s.name}</p>
                        <span dir="ltr" className="font-mono text-slate-600">{s.phone || '—'}</span>
                      </div>
                      <p className="text-slate-600">
                        {t('يورد لنا:', 'Supplies:')} {s.suppliedMaterials || s.category}
                      </p>
                      {s.balanceDueIqd > 0 && (
                        <p className="font-mono text-[11px] font-bold text-amber-700">
                          {t('ذمة دائنة للمورد:', 'Payable Due:')} {formatIqd(s.balanceDueIqd, locale)}
                        </p>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Inventory Stock Table */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-950">{t('مخزون مواد التنظيف وأسعار التكلفة', 'Cleaning Supplies Stock & Cost')}</h3>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 text-start font-semibold">SKU</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('المادة', 'Material')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('الكمية المتوفرة', 'Quantity')}</th>
                  <th className="px-4 py-2.5 text-end font-semibold">{t('سعر الوحدة', 'Unit Cost')}</th>
                  <th className="px-4 py-2.5 text-end font-semibold">{t('القيمة الإجمالية', 'Total Value')}</th>
                </tr>
              </thead>
              <tbody>
                {(data?.inventory ?? []).map((item) => (
                  <tr key={item.id} className="border-b border-slate-100">
                    <td className="px-4 py-2.5 font-mono text-slate-500">{item.sku}</td>
                    <td className="px-4 py-2.5 font-bold text-slate-900">{item.nameAr}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {item.quantityOnHand} {item.unitAr}
                    </td>
                    <td className="px-4 py-2.5 text-end font-mono">{formatIqd(item.unitCostIqd, locale)}</td>
                    <td className="px-4 py-2.5 text-end font-mono font-bold text-slate-950">
                      {formatIqd(item.quantityOnHand * item.unitCostIqd, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab 3: Expenses & Drawings */}
      {tab === 'expenses' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              expenseMutation.mutate();
            }}
            className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <h2 className="text-sm font-bold text-slate-950">
              {t('تسجيل مصروف تشغيلي أو سحب شخصي', 'Record Expense or Owner Withdrawal')}
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={entryType}
                onChange={(e) => setEntryType(e.target.value as typeof entryType)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs"
              >
                <option value="operating_expense">{t('مصروف تشغيلي', 'Operating Expense')}</option>
                <option value="inventory_purchase">{t('شراء مخزون/منظفات', 'Inventory Purchase')}</option>
                <option value="asset_purchase">{t('شراء أصول ومعدات', 'Asset Purchase')}</option>
                <option value="personal_withdrawal">{t('سحب شخصي للمالك (مستبعد من المصاريف)', 'Personal Withdrawal (Excl. OpEx)')}</option>
              </select>
              <input
                type="date"
                value={expDate}
                onChange={(e) => setExpDate(e.target.value)}
                className="rounded-xl border border-slate-200 px-3 py-2 font-mono text-xs"
              />
            </div>
            <input
              required
              value={expCategory}
              onChange={(e) => setExpCategory(e.target.value)}
              placeholder={t('التصنيف', 'Category')}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              required
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
              placeholder={t('البيان / الوصف', 'Description')}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="number"
              required
              min={250}
              value={expAmount}
              onChange={(e) => setExpAmount(Number(e.target.value))}
              placeholder={t('المبلغ (د.ع)', 'Amount IQD')}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
            />
            <button
              type="submit"
              disabled={expenseMutation.isPending}
              className="w-full rounded-xl bg-slate-900 py-2.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t('تسجيل القيد المالي', 'Save Financial Entry')}
            </button>
          </form>

          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-sm font-bold text-slate-950">{t('سجل القيود المصروفة', 'Expense & Withdrawal Log')}</h2>
            <div className="mt-4 space-y-2 max-h-96 overflow-y-auto">
              {(data?.expenses ?? []).map((ex) => (
                <div key={ex.id} className="flex items-center justify-between rounded-xl border border-slate-100 px-3 py-2.5 text-xs">
                  <div>
                    <p className="font-bold text-slate-900">{ex.categoryAr} — {ex.description}</p>
                    <p className="text-[11px] text-slate-500">
                      {ex.entryType === 'personal_withdrawal'
                        ? t('سحب شخصي (خارج المصاريف)', 'Personal Withdrawal')
                        : ex.entryType === 'inventory_purchase'
                          ? t('مشتريات مواد تنظيف ومخزون', 'Cleaning Supplies Inventory')
                          : ex.entryType}{' '}
                      · {ex.expenseDate}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-slate-900 tabular-nums">
                    {formatIqd(ex.amountIqd, locale)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Tab 4: Double-Entry Journal, P&L Income Statement, & Detailed Ledger */}
      {tab === 'journal' && data && (
        <div className="space-y-6">
          {/* Income Statement (P&L) */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2 pb-4 border-b border-slate-100">
              <BookOpen className="h-4 w-4 text-blue-600" />
              <h2 className="text-sm font-bold text-slate-950">
                {t('قائمة الدخل والربح والخسائر (Income Statement & P&L)', 'Income Statement & P&L')}
              </h2>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
              <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('إجمالي الإيرادات والمبيعات المفوترة', 'Total Billed Revenue')}</span>
                  <strong className="font-mono text-slate-950">{formatIqd(data.incomeStatement.revenueIqd, locale)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('تكلفة مواد التنظيف والمستلزمات', 'Cleaning Supplies Cost')}</span>
                  <strong className="font-mono text-red-700">-{formatIqd(data.incomeStatement.cogsSuppliesIqd, locale)}</strong>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-2">
                  <span className="font-semibold text-slate-800">{t('مجمل الربح التشغيلي', 'Gross Profit')}</span>
                  <strong className="font-mono text-slate-950">{formatIqd(data.incomeStatement.grossProfitIqd, locale)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('المصاريف التشغيلية العمومية', 'Operating Expenses')}</span>
                  <strong className="font-mono text-red-700">-{formatIqd(data.incomeStatement.operatingExpensesIqd, locale)}</strong>
                </div>
                <div className="flex justify-between border-t border-slate-300 pt-2 text-sm">
                  <span className="font-bold text-slate-950">
                    {data.incomeStatement.isProfit ? t('صافي الربح النهائي', 'Net Profit') : t('صافي الخسارة', 'Net Loss')}
                  </span>
                  <strong className={`font-mono ${data.incomeStatement.isProfit ? 'text-emerald-700' : 'text-red-700'}`}>
                    {formatIqd(data.incomeStatement.netProfitLossIqd, locale)}
                  </strong>
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('النقد المحصّل الفعلي', 'Collected Cash')}</span>
                  <strong className="font-mono text-emerald-700">{formatIqd(data.metrics.collectedCashIqd, locale)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('ذمم العملاء المترتبة (المتبقي)', 'Accounts Receivable')}</span>
                  <strong className="font-mono text-amber-700">{formatIqd(data.incomeStatement.accountsReceivableIqd, locale)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('ذمم الموردين الدائنة', 'Accounts Payable (Suppliers)')}</span>
                  <strong className="font-mono text-slate-900">{formatIqd(data.incomeStatement.accountsPayableIqd, locale)}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">{t('المسحوبات الشخصية (مستقلة عن الأرباح)', 'Owner Personal Withdrawals')}</span>
                  <strong className="font-mono text-slate-700">{formatIqd(data.incomeStatement.personalWithdrawalsIqd, locale)}</strong>
                </div>
                <div className="flex justify-between border-t border-slate-300 pt-2 text-sm">
                  <span className="font-bold text-slate-950">{t('صافي السيولة النقدية بعد المصاريف', 'Net Cash Position')}</span>
                  <strong className="font-mono text-blue-700">{formatIqd(data.incomeStatement.netCashPositionIqd, locale)}</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Detailed Account Ledger (Trial Summary) */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-5 py-3.5">
              <h3 className="text-sm font-bold text-slate-950">
                {t('قائمة التفاصيل ودفتر الأستاذ للحسابات (مدين / دائن)', 'Detailed Ledger Summary (Debit / Credit)')}
              </h3>
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-4 py-2.5 text-start font-semibold">{t('رمز الحساب', 'Code')}</th>
                  <th className="px-4 py-2.5 text-start font-semibold">{t('اسم الحساب', 'Account Name')}</th>
                  <th className="px-4 py-2.5 text-end font-semibold">{t('إجمالي المدين', 'Total Debit')}</th>
                  <th className="px-4 py-2.5 text-end font-semibold">{t('إجمالي الدائن', 'Total Credit')}</th>
                  <th className="px-4 py-2.5 text-end font-semibold">{t('صافي الحركة', 'Net Balance')}</th>
                </tr>
              </thead>
              <tbody>
                {data.detailedLedger.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-6 text-center text-slate-500">
                      {t('لا توجد قيود مزدوجة مرحّلة بعد', 'No journal postings yet')}
                    </td>
                  </tr>
                ) : (
                  data.detailedLedger.map((row) => (
                    <tr key={row.accountCode} className="border-b border-slate-100">
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{row.accountCode}</td>
                      <td className="px-4 py-2.5 font-semibold text-slate-800">{row.accountNameAr}</td>
                      <td className="px-4 py-2.5 text-end font-mono text-blue-700">{formatIqd(row.totalDebitIqd, locale)}</td>
                      <td className="px-4 py-2.5 text-end font-mono text-emerald-700">{formatIqd(row.totalCreditIqd, locale)}</td>
                      <td className="px-4 py-2.5 text-end font-mono font-bold text-slate-950">
                        {formatIqd(row.netBalanceIqd, locale)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Balanced Journal Entries List */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
            <h3 className="text-sm font-bold text-slate-950">
              {t('سجل القيود المحاسبية المزدوجة المتوازنة', 'Balanced Double-Entry Journal Vouchers')}
            </h3>
            {data.journalEntries.length === 0 ? (
              <p className="text-xs text-slate-500">{t('لم يتم ترحيل قيود يومية بعد', 'No journal entries yet')}</p>
            ) : (
              <div className="space-y-3">
                {data.journalEntries.map((je) => (
                  <div key={je.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-bold text-blue-700">{je.entryNumber}</span>
                        <span className="mx-2 text-slate-300">·</span>
                        <span className="font-semibold text-slate-900">{je.description}</span>
                      </div>
                      <span className="font-mono text-slate-500">{je.entryDate}</span>
                    </div>
                    <div className="divide-y divide-slate-200/70 rounded-lg border border-slate-200 bg-white">
                      {je.lines.map((line) => (
                        <div key={line.id} className="grid grid-cols-12 items-center px-3 py-1.5">
                          <span className="col-span-2 font-mono font-bold text-slate-600">{line.accountCode}</span>
                          <span className="col-span-6 text-slate-800">{line.accountNameAr}</span>
                          <span className="col-span-2 text-end font-mono text-blue-700">
                            {line.debitIqd > 0 ? formatIqd(line.debitIqd, locale) : '—'}
                          </span>
                          <span className="col-span-2 text-end font-mono text-emerald-700">
                            {line.creditIqd > 0 ? formatIqd(line.creditIqd, locale) : '—'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 5: Chart of Accounts */}
      {tab === 'accounts' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-4 py-3 text-start font-semibold">{t('الرمز', 'Code')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('الحساب', 'Account')}</th>
                <th className="px-4 py-3 text-start font-semibold">{t('النوع', 'Type')}</th>
                <th className="px-4 py-3 text-end font-semibold">{t('الرصيد (د.ع)', 'Balance (IQD)')}</th>
              </tr>
            </thead>
            <tbody>
              {(data?.accounts ?? []).map((acc) => (
                <tr key={acc.id} className="border-b border-slate-100">
                  <td className="px-4 py-3 font-mono font-bold text-slate-900">{acc.code}</td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{acc.nameAr}</td>
                  <td className="px-4 py-3 font-mono text-slate-500">{acc.type}</td>
                  <td className="px-4 py-3 text-end font-mono font-bold text-slate-950 tabular-nums">
                    {formatIqd(acc.balanceIqd, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Guarded Reset Financial Dashboard Modal */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-red-700">
                {t('تصفير لوحة المؤشرات المالية', 'Reset Financial Dashboard')}
              </h3>
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-700">
              {t(
                'تحذير: سيؤدي هذا الإجراء إلى تصفير كافة الإيصالات والمدفوعات والمصاريف والقيود المزدوجة وأرصدة الحسابات (مع توثيق العملية في سجل التدقيق الأمني).',
                'Warning: This clears all receipts, payments, expenses, journal entries, and account balances.',
              )}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('اكتب كلمة RESET للمتابعة:', 'Type RESET to confirm:')}
              </label>
              <input
                dir="ltr"
                value={resetConfirmText}
                onChange={(e) => setResetConfirmText(e.target.value)}
                placeholder="RESET"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-left font-mono text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetModalOpen(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={resetConfirmText !== 'RESET' || resetDashboardMutation.isPending}
                onClick={() => resetDashboardMutation.mutate()}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {resetDashboardMutation.isPending ? t('جارٍ التصفير...', 'Resetting...') : t('تأكيد التصفير', 'Confirm Reset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
