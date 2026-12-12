import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Info, MapPin, RefreshCw } from 'lucide-react';
import {
  VisualLocationSelector,
  type SelectorApartment,
  type SelectorBuilding,
  type SelectorCategory,
} from '../../components/VisualLocationSelector.tsx';

interface SavedAddressItem {
  apartmentId: number;
  buildingId: number;
  categoryId: number;
  buildingCode: string;
  floorNumber: number;
  apartmentNumber: string;
  residencyType: 'owner' | 'tenant';
}

interface StepLocationProps {
  complex?: { nameAr?: string; nameEn?: string; city?: string } | null;
  stats?: {
    categoriesCount: number;
    buildingsCount: number;
    totalFloorsCount: number;
    apartmentsCount: number;
  } | null;
  categories: SelectorCategory[];
  buildings: SelectorBuilding[];
  floors: Array<{ floorNumber: number }>;
  apartments: SelectorApartment[];
  apartmentsLoading: boolean;
  selectedCategoryId: number | '';
  selectedBuildingId: number | '';
  selectedFloor: number | '';
  selectedApartmentId: number | '';
  residencyType: 'owner' | 'tenant';
  onSelectCategory: (id: number | '') => void;
  onSelectBuilding: (id: number | '') => void;
  onSelectFloor: (fl: number | '') => void;
  onSelectApartment: (id: number | '') => void;
  onChangeResidencyType: (val: 'owner' | 'tenant') => void;
  savedAddress: SavedAddressItem | null;
  isIdentityLocked: boolean;
  onApplySavedAddress: () => void;
  formError: string | null;
  onBack: () => void;
  onContinue: () => void;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

export const StepLocation: React.FC<StepLocationProps> = ({
  complex,
  stats,
  categories,
  buildings,
  floors,
  apartments,
  apartmentsLoading,
  selectedCategoryId,
  selectedBuildingId,
  selectedFloor,
  selectedApartmentId,
  residencyType,
  onSelectCategory,
  onSelectBuilding,
  onSelectFloor,
  onSelectApartment,
  onChangeResidencyType,
  savedAddress,
  isIdentityLocked,
  onApplySavedAddress,
  formError,
  onBack,
  onContinue,
  locale,
  t,
}) => {
  const [showChangePolicyNote, setShowChangePolicyNote] = useState(false);
  const [changingSavedGuestAddress, setChangingSavedGuestAddress] = useState(false);

  const NextArrow = locale === 'ar' ? ArrowLeft : ArrowRight;
  const PrevArrow = locale === 'ar' ? ArrowRight : ArrowLeft;

  const isUsingSaved =
    Boolean(savedAddress) && Number(selectedApartmentId) === savedAddress?.apartmentId;

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950 sm:text-xl">
            {t('أين نستلم ملابسك؟', 'Where should we collect your clothes?')}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'حدد موقع شقتك في مجمع دار السلام بخطوات متدرجة واضحة: الفئة ← البناية ← الطابق ← الشقة.',
              'Select your Dar Al-Salam unit step by step: Category -> Building -> Floor -> Apartment.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <PrevArrow className="h-3.5 w-3.5" />
          <span>{t('تعديل الخدمات', 'Edit Services')}</span>
        </button>
      </div>

      {/* Saved / Verified Resident Address Choice */}
      {savedAddress && (
        <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white">
                <MapPin className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold text-blue-900">
                  {t('الموقع المحفوظ في حسابك', 'Your Saved Unit')}
                </p>
                <p className="mt-0.5 text-sm font-bold text-slate-950 tabular-nums">
                  {t(
                    `مجمع دار السلام · بناية ${savedAddress.buildingCode} · الطابق ${savedAddress.floorNumber} · شقة ${savedAddress.apartmentNumber}`,
                    `Dar Al-Salam · Bldg ${savedAddress.buildingCode} · Fl ${savedAddress.floorNumber} · Apt ${savedAddress.apartmentNumber}`,
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setChangingSavedGuestAddress(false);
                  onApplySavedAddress();
                }}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors ${
                  isUsingSaved
                    ? 'bg-emerald-600 text-white'
                    : 'border border-blue-600 bg-white text-blue-700 hover:bg-blue-50'
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>{t('استخدام الموقع المحفوظ', 'Use Saved Unit')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (isIdentityLocked) {
                    setShowChangePolicyNote((v) => !v);
                  } else {
                    setChangingSavedGuestAddress(true);
                    onSelectCategory('');
                    onSelectBuilding('');
                    onSelectFloor('');
                    onSelectApartment('');
                  }
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>{t('تغيير الموقع', 'Change Unit')}</span>
              </button>
            </div>
          </div>

          {isIdentityLocked && showChangePolicyNote && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p className="leading-relaxed">
                {t(
                  'حسابك مرتبط رسمياً بهذه الشقة لضمان دقة التوصيل وعدم خلط عناوين السكان. إذا انتقلت إلى شقة جديدة، يرجى التواصل مع الإدارة أو التبديل إلى "تسليم مباشر في المغسلة" في الخطوة التالية.',
                  'Your resident account is verified to this unit for accurate delivery. Contact reception to update your registered unit or choose Direct Drop-off in the next step.',
                )}
              </p>
            </div>
          )}
        </div>
      )}

      {/* Visual Location Hierarchy (hidden only if identity locked by server; unlocked for guests, staff, or choosing new unit) */}
      {(!isIdentityLocked || changingSavedGuestAddress) && (
        <VisualLocationSelector
          complex={complex}
          stats={stats}
          categories={categories}
          buildings={buildings}
          floors={floors}
          apartments={apartments}
          apartmentsLoading={apartmentsLoading}
          selectedCategoryId={selectedCategoryId}
          selectedBuildingId={selectedBuildingId}
          selectedFloor={selectedFloor}
          selectedApartmentId={selectedApartmentId}
          onSelectCategory={onSelectCategory}
          onSelectBuilding={onSelectBuilding}
          onSelectFloor={onSelectFloor}
          onSelectApartment={onSelectApartment}
          lockedAddress={null}
          locale={locale}
          t={t}
        />
      )}

      {/* Compact Optional Residency Segmented Switch (only shown when apartment selected and not identity locked) */}
      {!isIdentityLocked && selectedApartmentId && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3">
          <span className="text-xs font-semibold text-slate-700">
            {t('صفة السكن في الشقة (اختياري)', 'Residency Type')}
          </span>
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {[
              { id: 'tenant' as const, label: t('مستأجر', 'Tenant') },
              { id: 'owner' as const, label: t('مالك', 'Owner') },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeResidencyType(opt.id)}
                className={`min-h-[36px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                  residencyType === opt.id
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:text-slate-950'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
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
          onClick={onContinue}
          className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 transition-colors"
        >
          <span>{t('المتابعة للموعد والتواصل', 'Continue to Schedule')}</span>
          <NextArrow className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
};
