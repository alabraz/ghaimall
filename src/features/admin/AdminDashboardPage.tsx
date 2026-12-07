import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  ClipboardList,
  DollarSign,
  RotateCcw,
  TrendingUp,
  Truck,
  X,
} from 'lucide-react';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { formatIqd, hasPermission } from '../../utils/domainRules.ts';

interface ReportsSummary {
  kpis: {
    totalOrders: number;
    inProgressCount: number;
    readyCount: number;
    deliveredCount: number;
    completionRatePct: number;
    returnRatePct: number;
    avgOrderValueIqd: number;
  };
  financial: {
    invoicedSalesIqd: number;
    collectedCashIqd: number;
    accountsReceivableIqd: number;
    operatingExpensesIqd: number;
    personalWithdrawalsExcludedFromOpExIqd: number;
    netProfitIqd: number;
    profitMarginPct: number;
  };
  byCategory: Array<{ categoryCode: string; orders: number; salesIqd: number }>;
  byBuilding: Array<{ buildingCode: string; orders: number; salesIqd: number }>;
  topServices: Array<{ nameAr: string; quantity: number; revenueIqd: number }>;
}

export const AdminDashboardPage: React.FC = () => {
  const { actor } = useAuth();
  const { t, locale, dir } = useI18n();
  const qc = useQueryClient();
  const canReadReports = hasPermission(actor?.roles ?? [], 'reports.read');
  const isTopAdmin = Boolean(actor?.roles.includes('ADMIN') || actor?.roles.includes('SUPER_ADMIN'));

  const [resetTarget, setResetTarget] = useState<'dashboard' | 'orders' | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  const { data, isLoading } = useQuery<ReportsSummary>({
    queryKey: ['admin-reports-summary'],
    enabled: canReadReports,
    queryFn: () =>
      apiRequest<ReportsSummary>('/api/admin/finance/reports/summary', {
        requireAuthToken: true,
      }),
  });

  const resetMutation = useMutation({
    mutationFn: (mode: 'dashboard' | 'orders') =>
      apiRequest<{ message?: string }>(
        mode === 'orders' ? '/api/admin/finance/reset-orders' : '/api/admin/finance/reset-dashboard',
        {
          method: 'POST',
          requireAuthToken: true,
          body: JSON.stringify({ confirmText }),
        },
      ),
    onSuccess: (res, mode) => {
      setResetTarget(null);
      setConfirmText('');
      setResetFeedback(
        res.message ||
          (mode === 'orders'
            ? t('تم تصفير لوحة الطلبات بالكامل', 'Orders board reset to zero')
            : t('تم تصفير لوحة المؤشرات المالية', 'Financial dashboard reset to zero')),
      );
      void qc.invalidateQueries({ queryKey: ['admin-reports-summary'] });
      void qc.invalidateQueries({ queryKey: ['admin-finance-overview'] });
      void qc.invalidateQueries({ queryKey: ['admin-orders'] });
      void qc.invalidateQueries({ queryKey: ['admin-delivery'] });
    },
    onError: (err: unknown) => {
      setResetFeedback(err instanceof Error ? err.message : t('تعذر تنفيذ التصفير', 'Reset failed'));
    },
  });

  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  if (!canReadReports) {
    return (
      <PageTransition className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          <h1 className="text-xl font-bold text-slate-950">
            {t(`مرحباً، ${actor?.fullName}`, `Welcome, ${actor?.fullName}`)}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {t(
              'هذه المساحة تعرض الأدوات والمهام المصرح بها لدورك الوظيفي فقط.',
              'Workspace scoped strictly to your operational role permissions.',
            )}
          </p>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Link
              to="/admin/orders"
              className="flex items-center justify-between rounded-xl border border-slate-200 p-4 hover:border-blue-600"
            >
              <div className="flex items-center gap-3">
                <ClipboardList className="h-5 w-5 text-blue-600" />
                <span className="text-sm font-bold text-slate-900">{t('إدارة الطلبات والصور', 'Orders & Photos')}</span>
              </div>
              <ArrowIcon className="h-4 w-4 text-slate-400" />
            </Link>
            <Link
              to="/admin/delivery"
              className="flex items-center justify-between rounded-xl border border-slate-200 p-4 hover:border-blue-600"
            >
              <div className="flex items-center gap-3">
                <Truck className="h-5 w-5 text-emerald-600" />
                <span className="text-sm font-bold text-slate-900">{t('مهام الاستلام والتوصيل', 'Delivery Tasks')}</span>
              </div>
              <ArrowIcon className="h-4 w-4 text-slate-400" />
            </Link>
          </div>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-950">
            {t('لوحة المؤشرات التنفيذية والمجمع', 'Executive & Complex Overview')}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t(
              'مراقبة المبيعات، التحصيل، الذمم، والأداء عبر فئات دار السلام (A–E)',
              'Real-time sales, cash collections, receivables, and Dar Al-Salam A–E analytics',
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            to="/admin/orders"
            className="rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {t('إدارة الطلبات', 'Manage Orders')}
          </Link>
          <Link
            to="/admin/buildings"
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:border-blue-600"
          >
            {t('مستكشف 36 بناية', '36 Buildings Explorer')}
          </Link>
          {isTopAdmin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setConfirmText('');
                  setResetTarget('dashboard');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('تصفير لوحة المؤشرات', 'Reset KPIs')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmText('');
                  setResetTarget('orders');
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('تصفير لوحة الطلبات', 'Reset Orders Board')}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {resetFeedback && (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-xs font-medium text-blue-900">
          {resetFeedback}
        </div>
      )}

      {isLoading || !data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        <>
          {/* Financial KPIs */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('إجمالي المبيعات المفوترة', 'Invoiced Sales')}</span>
                <TrendingUp className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-950 tabular-nums">
                {formatIqd(data.financial.invoicedSalesIqd, locale)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {t('متوسط الطلب:', 'Avg order:')} {formatIqd(data.kpis.avgOrderValueIqd, locale)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('التحصيل النقدي الفعلي', 'Collected Cash')}</span>
                <DollarSign className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-emerald-700 tabular-nums">
                {formatIqd(data.financial.collectedCashIqd, locale)}
              </p>
              <p className="mt-1 text-[11px] text-amber-700 tabular-nums">
                {t('الذمم المستحقة:', 'Receivables:')} {formatIqd(data.financial.accountsReceivableIqd, locale)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('صافي الربح التشغيلي', 'Net Operating Profit')}</span>
                <CheckCircle2 className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-950 tabular-nums">
                {formatIqd(data.financial.netProfitIqd, locale)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {t('هامش الربح:', 'Margin:')} {data.financial.profitMarginPct}% ·{' '}
                {t('مصاريف تشغيل:', 'OpEx:')} {formatIqd(data.financial.operatingExpensesIqd, locale)}
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{t('حركة الطلبات والجودة', 'Orders & Quality')}</span>
                <ClipboardList className="h-4 w-4 text-slate-700" />
              </div>
              <p className="mt-2 font-mono text-xl font-bold text-slate-950 tabular-nums">
                {data.kpis.totalOrders} {t('طلب', 'Orders')}
              </p>
              <p className="mt-1 text-[11px] text-slate-500 tabular-nums">
                {t('إنجاز:', 'Done:')} {data.kpis.completionRatePct}% · {t('مرتجع:', 'Ret:')} {data.kpis.returnRatePct}%
              </p>
            </div>
          </div>

          {/* Operational Funnel + Withdrawal Transparency Notice */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{t('قيد التنفيذ', 'In Progress')}</p>
              <p className="mt-1 font-mono text-lg font-bold text-blue-700 tabular-nums">
                {data.kpis.inProgressCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{t('جاهز للتسليم', 'Ready')}</p>
              <p className="mt-1 font-mono text-lg font-bold text-emerald-700 tabular-nums">
                {data.kpis.readyCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">{t('مكتمل / مُسلّم', 'Delivered')}</p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-900 tabular-nums">
                {data.kpis.deliveredCount}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">
                {t('سحوبات شخصية (مستبعدة من المصاريف)', 'Owner Drawings (Excl. OpEx)')}
              </p>
              <p className="mt-1 font-mono text-lg font-bold text-slate-700 tabular-nums">
                {formatIqd(data.financial.personalWithdrawalsExcludedFromOpExIqd, locale)}
              </p>
            </div>
          </div>

          {/* Complex Breakdown + Top Services */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex items-center gap-2">
                <Building2 className="h-4 w-4 text-blue-600" />
                <h2 className="text-sm font-bold text-slate-950">
                  {t('الطلبات والمبيعات حسب الفئة (A–E)', 'Performance by Category (A–E)')}
                </h2>
              </div>
              <div className="mt-4 space-y-3">
                {data.byCategory.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('لا توجد بيانات فئات بعد', 'No category orders yet')}</p>
                ) : (
                  data.byCategory.map((cat) => (
                    <div key={cat.categoryCode} className="flex items-center justify-between text-xs border-b border-slate-100 pb-2">
                      <span className="font-bold text-slate-900">
                        {t(`الفئة ${cat.categoryCode}`, `Category ${cat.categoryCode}`)}
                      </span>
                      <span className="text-slate-600 tabular-nums">
                        {cat.orders} {t('طلب', 'orders')} · {formatIqd(cat.salesIqd, locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {data.byBuilding.length > 0 && (
                <div className="mt-6">
                  <p className="text-xs font-semibold text-slate-500">
                    {t('الأبنية الأكثر طلباً في دار السلام', 'Top Active Buildings')}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {data.byBuilding.slice(0, 6).map((b) => (
                      <div key={b.buildingCode} className="rounded-xl border border-slate-100 bg-slate-50 p-2.5 text-xs">
                        <p className="font-bold text-slate-900">{b.buildingCode}</p>
                        <p className="text-slate-500 tabular-nums">{b.orders} {t('طلب', 'orders')}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6">
              <h2 className="text-sm font-bold text-slate-950">
                {t('الخدمات الأكثر طلباً وإيراداً', 'Top Services by Revenue')}
              </h2>
              <div className="mt-4 space-y-3">
                {data.topServices.length === 0 ? (
                  <p className="text-xs text-slate-500">{t('لا توجد بنود خدمات مباعة بعد', 'No service items recorded yet')}</p>
                ) : (
                  data.topServices.map((srv) => (
                    <div key={srv.nameAr} className="flex items-center justify-between border-b border-slate-100 pb-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{srv.nameAr}</p>
                        <p className="text-slate-500 tabular-nums">{srv.quantity} {t('قطعة / وحدة', 'units')}</p>
                      </div>
                      <span className="font-mono font-bold text-slate-950 tabular-nums">
                        {formatIqd(srv.revenueIqd, locale)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Guarded Reset Confirmation Modal */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl border border-red-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-red-700">
                {resetTarget === 'orders'
                  ? t('تأكيد تصفير لوحة الطلبات', 'Confirm Orders Board Reset')
                  : t('تأكيد تصفير لوحة المؤشرات المالية', 'Confirm KPIs Dashboard Reset')}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-700">
              {resetTarget === 'orders'
                ? t(
                    'تحذير حرج: سيتم حذف جميع الطلبات والفواتير والصور ومهام التوصيل والقيود المزدوجة وإعادة الترقيم للبداية مع حفظ سجل التدقيق.',
                    'Critical warning: Deletes all orders, invoices, photos, delivery tasks, and journals cleanly with audit logging.',
                  )
                : t(
                    'تحذير: سيتم تصفير جميع المدفوعات والمصاريف والقيود المزدوجة وأرصدة الحسابات في لوحة المؤشرات مع بقاء بيانات العملاء والأبنية.',
                    'Warning: Resets payments, expenses, journals, and balances cleanly while keeping residents and buildings intact.',
                  )}
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700">
                {t('اكتب كلمة RESET للمتابعة:', 'Type RESET to confirm:')}
              </label>
              <input
                dir="ltr"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="RESET"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-3 py-2 text-left font-mono text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                type="button"
                disabled={confirmText !== 'RESET' || resetMutation.isPending}
                onClick={() => resetMutation.mutate(resetTarget)}
                className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                {resetMutation.isPending ? t('جارٍ التنفيذ...', 'Resetting...') : t('تأكيد التصفير النهائي', 'Execute Reset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </PageTransition>
  );
};
