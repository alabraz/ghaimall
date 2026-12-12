import React from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Edit3,
  MapPin,
  Store,
  Trash2,
} from 'lucide-react';
import {
  computeTurnaroundSchedule,
  formatBaghdadDateTime,
  formatIqd,
} from '../../utils/domainRules.ts';
import type { BookingStepNumber, ComputedBookingSummary } from '../../utils/bookingFlow.ts';

interface StepReviewConfirmProps {
  summary: ComputedBookingSummary;
  locationDisplay: string;
  categoryLabel?: string | null;
  fullName: string;
  phone: string;
  serviceMode: 'pickup_delivery' | 'direct_dropoff';
  isUrgent: boolean;
  pickupScheduledAt: string;
  paymentMethod: 'cash_on_delivery' | 'cash_at_store';
  onChangePaymentMethod: (method: 'cash_on_delivery' | 'cash_at_store') => void;
  notes: string;
  uploadedPhotosCount: number;
  onRemoveCartItem: (itemId: number) => void;
  onJumpToStep: (step: BookingStepNumber) => void;
  onBack: () => void;
  onSubmit: () => void;
  isSubmitting: boolean;
  formError: string | null;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

export const StepReviewConfirm: React.FC<StepReviewConfirmProps> = ({
  summary,
  locationDisplay,
  categoryLabel,
  fullName,
  phone,
  serviceMode,
  isUrgent,
  pickupScheduledAt,
  paymentMethod,
  onChangePaymentMethod,
  notes,
  uploadedPhotosCount,
  onRemoveCartItem,
  onJumpToStep,
  onBack,
  onSubmit,
  isSubmitting,
  formError,
  locale,
  t,
}) => {
  const PrevArrow = locale === 'ar' ? ArrowRight : ArrowLeft;
  const anchor = pickupScheduledAt ? new Date(pickupScheduledAt) : new Date();
  const turnaroundPreview = computeTurnaroundSchedule(
    Number.isNaN(anchor.getTime()) ? new Date() : anchor,
    isUrgent,
  );

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950 sm:text-xl">
            {t('راجع طلبك قبل التأكيد', 'Review your order before confirming')}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'تحقق من القطع والموقع والموعد والمبلغ المستحق، ويمكنك تعديل أي جزء بنقرة واحدة.',
              'Verify your items, unit, schedule, and total due.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <PrevArrow className="h-3.5 w-3.5" />
          <span>{t('تعديل الموعد', 'Edit Schedule')}</span>
        </button>
      </div>

      {/* 1. Selected Services & Items */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
        <div className="flex items-center justify-between border-b border-slate-200/80 pb-2.5">
          <div>
            <p className="text-xs font-bold text-slate-900">
              {t('الخدمات والقطع المختارة', 'Selected Services & Items')}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {summary.itemCount} {t('أصناف', 'items')} · {summary.totalPieces}{' '}
              {t('قطعة إجمالاً', 'total pieces')}
            </p>
          </div>
          <button
            type="button"
            aria-label={t('تعديل الخدمات المختارة', 'Edit Selected Services')}
            onClick={() => onJumpToStep(1)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
          >
            <Edit3 className="h-3.5 w-3.5" />
            <span>{t('تعديل', 'Edit')}</span>
          </button>
        </div>

        <ul className="divide-y divide-slate-200/70 pt-1">
          {summary.lines.map((line) => {
            const dimParts: string[] = [];
            if (line.dimensions?.weightKg) dimParts.push(`${line.dimensions.weightKg} كغم`);
            if (line.dimensions?.lengthM && line.dimensions?.widthM) {
              dimParts.push(`${line.dimensions.lengthM}×${line.dimensions.widthM} م`);
            } else if (line.dimensions?.lengthM) {
              dimParts.push(`${line.dimensions.lengthM} م`);
            }

            return (
              <li key={line.serviceItemId} className="flex items-start justify-between gap-3 py-3">
                <div className="flex items-start gap-3 min-w-0">
                  {line.visualUrl ? (
                    <img
                      src={line.visualUrl}
                      alt={line.name}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 shrink-0 rounded-xl border border-slate-200 object-cover"
                    />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-xs font-bold text-slate-400">
                      غ
                    </div>
                  )}

                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-950">
                      {line.name}{' '}
                      <span className="font-mono text-blue-700 tabular-nums">
                        × {line.quantity}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {[
                        locale === 'ar' ? line.serviceNameAr : line.serviceNameEn,
                        line.fabricName ? `${t('القماش:', 'Fabric:')} ${line.fabricName}` : null,
                        dimParts.length > 0 ? dimParts.join(' · ') : null,
                        line.notes || null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {!line.isInspection && (
                      <p className="mt-0.5 font-mono text-[10px] text-slate-400 tabular-nums">
                        {t('سعر الوحدة:', 'Unit:')} {formatIqd(line.unitPriceIqd, locale)}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-col items-end gap-1 shrink-0">
                  <span className="font-mono text-xs font-bold tabular-nums text-slate-950">
                    {line.isInspection ? (
                      <span className="text-amber-700">{t('يتطلب معاينة', 'Inspection')}</span>
                    ) : (
                      formatIqd(line.lineTotalIqd, locale)
                    )}
                  </span>
                  {summary.lines.length > 1 && (
                    <button
                      type="button"
                      aria-label={`${t('حذف', 'Remove')} ${line.name}`}
                      onClick={() => onRemoveCartItem(line.serviceItemId)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3 w-3" />
                      <span>{t('حذف', 'Remove')}</span>
                    </button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {/* 2. Location & Schedule Two-Column Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <MapPin className="h-4 w-4 text-blue-600" />
              <span>{t('موقع الاستلام والتسليم', 'Pickup Location')}</span>
            </span>
            <button
              type="button"
              aria-label={t('تعديل موقع الشقة', 'Edit Unit Location')}
              onClick={() => onJumpToStep(2)}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              {t('تعديل', 'Edit')}
            </button>
          </div>
          {categoryLabel && (
            <p className="mt-2 text-[11px] font-semibold text-slate-500">{categoryLabel}</p>
          )}
          <p className="mt-1 text-xs font-bold text-slate-950 tabular-nums leading-relaxed">
            {locationDisplay}
          </p>
          <p className="mt-2 text-[11px] text-slate-600">
            {fullName} · <span dir="ltr" className="font-mono tabular-nums">{phone}</span>
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <CalendarClock className="h-4 w-4 text-blue-600" />
              <span>{t('الموعد وسرعة التجهيز', 'Pickup & Turnaround')}</span>
            </span>
            <button
              type="button"
              aria-label={t('تعديل الموعد وبيانات التواصل', 'Edit Schedule and Contact')}
              onClick={() => onJumpToStep(3)}
              className="text-xs font-semibold text-blue-700 hover:underline"
            >
              {t('تعديل', 'Edit')}
            </button>
          </div>
          <p className="mt-2 text-xs font-bold text-slate-950">
            {serviceMode === 'pickup_delivery'
              ? t('استلام وتوصيل من باب الشقة', 'Doorstep Pickup & Delivery')
              : t('تسليم مباشر في مقر المغسلة', 'Direct Store Drop-off')}
          </p>
          {pickupScheduledAt && (
            <p className="mt-1 text-[11px] text-slate-700 tabular-nums">
              {t('موعد الاستلام:', 'Pickup slot:')}{' '}
              <strong className="font-mono">{formatBaghdadDateTime(pickupScheduledAt, locale)}</strong>
            </p>
          )}
          <p className="mt-1 text-[11px] text-slate-600 tabular-nums">
            {isUrgent ? t('مستعجل (24 ساعة)', 'Express 24h') : t('قياسي (48 ساعة)', 'Standard 48h')}
            {' · '}
            {t('الجاهزية المتوقعة:', 'Ready:')}{' '}
            {formatBaghdadDateTime(turnaroundPreview.expectedReadyAt, locale)}
          </p>
          {(notes.trim() || uploadedPhotosCount > 0) && (
            <p className="mt-1.5 text-[11px] text-blue-700">
              {[
                uploadedPhotosCount > 0
                  ? t(`${uploadedPhotosCount} صور مرفقة`, `${uploadedPhotosCount} photos`)
                  : null,
                notes.trim() ? t('ملاحظات مرفقة', 'Notes added') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </div>
      </div>

      {/* 3. Payment Method Cards */}
      <div>
        <p className="text-xs font-bold text-slate-800">{t('طريقة الدفع', 'Payment Method')}</p>
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onChangePaymentMethod('cash_on_delivery')}
            className={`flex min-h-[54px] items-center gap-3 rounded-xl border px-4 py-3 text-start transition-colors ${
              paymentMethod === 'cash_on_delivery'
                ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Banknote className={`h-4 w-4 shrink-0 ${paymentMethod === 'cash_on_delivery' ? 'text-blue-600' : 'text-slate-400'}`} />
            <span className="text-xs font-bold">
              {t('الدفع نقداً عند الاستلام / التسليم', 'Cash on Delivery')}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onChangePaymentMethod('cash_at_store')}
            className={`flex min-h-[54px] items-center gap-3 rounded-xl border px-4 py-3 text-start transition-colors ${
              paymentMethod === 'cash_at_store'
                ? 'border-blue-600 bg-blue-50/70 text-blue-950'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Store className={`h-4 w-4 shrink-0 ${paymentMethod === 'cash_at_store' ? 'text-blue-600' : 'text-slate-400'}`} />
            <span className="text-xs font-bold">
              {t('الدفع نقداً في مقر المغسلة', 'Cash at Store')}
            </span>
          </button>
        </div>
      </div>

      {/* 4. Transparent Financials */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-2 text-xs">
        <div className="flex justify-between text-slate-600">
          <span>{t('المجموع الفرعي للخدمات', 'Services Subtotal')}</span>
          <span className="font-mono font-semibold tabular-nums">
            {formatIqd(summary.subtotalIqd, locale)}
          </span>
        </div>

        <div className="flex justify-between text-slate-600">
          <span>{t('أجور التوصيل', 'Delivery Fee')}</span>
          <span className="font-mono font-semibold tabular-nums">
            {summary.deliveryFeeIqd === 0
              ? t('مجاني', 'Free')
              : formatIqd(summary.deliveryFeeIqd, locale)}
          </span>
        </div>

        {summary.urgencyFeeIqd > 0 && (
          <div className="flex justify-between font-semibold text-amber-800">
            <span>{t('رسوم الاستعجال (24 ساعة)', 'Express 24h Fee')}</span>
            <span className="font-mono tabular-nums">
              +{formatIqd(summary.urgencyFeeIqd, locale)}
            </span>
          </div>
        )}

        {summary.discountIqd > 0 && (
          <div className="flex justify-between font-semibold text-emerald-700">
            <span>{t('الخصم', 'Discount')}</span>
            <span className="font-mono tabular-nums">
              -{formatIqd(summary.discountIqd, locale)}
            </span>
          </div>
        )}

        <div className="flex justify-between border-t border-slate-200 pt-2.5 text-base font-bold text-slate-950">
          <span>
            {summary.hasInspectionItems
              ? t('الإجمالي المبدئي', 'Provisional Total')
              : t('الإجمالي النهائي المستحق', 'Final Total Due')}
          </span>
          <span className="font-mono text-blue-700 tabular-nums">
            {formatIqd(summary.totalIqd, locale)}
          </span>
        </div>
      </div>

      {summary.hasInspectionItems && (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <p className="leading-relaxed">
            {t(
              'يحتوي طلبك على أصناف تتطلب معاينة فنية؛ لذلك السعر الظاهر لا يشمل تسعير البنود الخاضعة للمعاينة وسيتم تأكيد تكلفتها عند الفحص.',
              'Your order includes inspection-required items; final pricing for those items will be confirmed after technician inspection.',
            )}
          </p>
        </div>
      )}

      {formError && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
          {formError}
        </p>
      )}

      <div className="flex items-center justify-between border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <PrevArrow className="h-4 w-4" />
          <span>{t('السابق', 'Back')}</span>
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={onSubmit}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-7 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>
            {isSubmitting
              ? t('جاري تأكيد الحجز...', 'Submitting...')
              : t('تأكيد الحجز', 'Confirm Booking')}
          </span>
        </button>
      </div>
    </section>
  );
};
