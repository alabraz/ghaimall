import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import type { BookingStepNumber } from '../../utils/bookingFlow.ts';

interface BookingProgressBarProps {
  currentStep: BookingStepNumber;
  onSelectStep: (step: BookingStepNumber) => void;
  t: (ar: string, en: string) => string;
}

export const BookingProgressBar: React.FC<BookingProgressBarProps> = ({
  currentStep,
  onSelectStep,
  t,
}) => {
  const shouldReduce = useReducedMotion();

  const steps: Array<{ num: BookingStepNumber; label: string; shortLabel: string }> = [
    { num: 1, label: t('الخدمات', 'Services'), shortLabel: t('الخدمات', 'Services') },
    { num: 2, label: t('الموقع', 'Location'), shortLabel: t('الموقع', 'Location') },
    { num: 3, label: t('الموعد والتواصل', 'Schedule'), shortLabel: t('الموعد', 'Schedule') },
    { num: 4, label: t('التأكيد', 'Confirm'), shortLabel: t('التأكيد', 'Confirm') },
  ];

  const progressPct = ((currentStep - 1) / (steps.length - 1)) * 100;

  return (
    <div className="mb-6 rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold text-blue-700 tabular-nums">
            {t(`الخطوة ${currentStep} من 4`, `Step ${currentStep} of 4`)}
          </p>
          <h1 className="mt-0.5 text-xl font-bold tracking-tight text-slate-950 sm:text-2xl">
            {t('حجز خدمة غيمة لوندري', 'Book Ghayma Laundry')}
          </h1>
        </div>
        <p className="hidden text-xs text-slate-500 sm:block">
          {t('يمكنك الرجوع وتعديل أي خطوة مع حفظ اختياراتك', 'Tap any step to edit without losing items')}
        </p>
      </div>

      {/* Hairline animated progress track */}
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
        <motion.div
          className="h-full rounded-full bg-blue-600"
          initial={false}
          animate={{ width: `${Math.max(8, progressPct)}%` }}
          transition={shouldReduce ? { duration: 0 } : { duration: 0.32, ease: GHAIMA_EASE }}
        />
      </div>

      {/* 4 Interactive Step Nodes */}
      <nav
        aria-label={t('خطوات الحجز', 'Booking Steps')}
        className="mt-3.5 grid grid-cols-4 gap-1.5 sm:gap-3"
      >
        {steps.map((st) => {
          const isCurrent = currentStep === st.num;
          const isDone = currentStep > st.num;
          return (
            <button
              key={st.num}
              type="button"
              onClick={() => onSelectStep(st.num)}
              aria-current={isCurrent ? 'step' : undefined}
              className={`group flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold transition-colors sm:justify-start sm:px-3 ${
                isCurrent
                  ? 'border-blue-600 bg-blue-50/80 text-blue-800'
                  : isDone
                    ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-50'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50'
              }`}
            >
              <span
                className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold tabular-nums ${
                  isCurrent
                    ? 'bg-blue-600 text-white'
                    : isDone
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                }`}
              >
                {isDone ? <Check className="h-3 w-3" /> : st.num}
              </span>
              <span className="truncate sm:hidden">{st.shortLabel}</span>
              <span className="hidden truncate sm:inline">{st.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};
