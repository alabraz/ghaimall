import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  Clock,
  ImagePlus,
  MapPin,
  Store,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import {
  computeTurnaroundSchedule,
  EXPRESS_24H_SURCHARGE_IQD,
  formatBaghdadDateTime,
  formatIqd,
} from '../../utils/domainRules.ts';
import type { PickupDayOption } from '../../utils/bookingFlow.ts';

export interface UploadedBookingPhotoLite {
  localId: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
  previewUrl: string;
  damageNotes: string;
}

interface StepScheduleContactProps {
  scheduleDays: PickupDayOption[];
  selectedSlotIso: string;
  onSelectSlot: (iso: string) => void;
  serviceMode: 'pickup_delivery' | 'direct_dropoff';
  onChangeServiceMode: (mode: 'pickup_delivery' | 'direct_dropoff') => void;
  isUrgent: boolean;
  onChangeUrgent: (urgent: boolean) => void;
  fullName: string;
  phone: string;
  onChangeFullName: (val: string) => void;
  onChangePhone: (val: string) => void;
  isIdentityLocked: boolean;
  notes: string;
  onChangeNotes: (val: string) => void;
  bookingPhotos: UploadedBookingPhotoLite[];
  photoError: string | null;
  onUploadPhotos: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenCamera: () => void;
  onUpdatePhotoNote: (localId: string, note: string) => void;
  onRemovePhoto: (localId: string) => void;
  geoLocation: { lat: string; lng: string; accuracy: number } | null;
  geoBusy: boolean;
  geoError: string | null;
  onDetectGps: () => void;
  formError: string | null;
  onBack: () => void;
  onContinue: () => void;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

export const StepScheduleContact: React.FC<StepScheduleContactProps> = ({
  scheduleDays,
  selectedSlotIso,
  onSelectSlot,
  serviceMode,
  onChangeServiceMode,
  isUrgent,
  onChangeUrgent,
  fullName,
  phone,
  onChangeFullName,
  onChangePhone,
  isIdentityLocked,
  notes,
  onChangeNotes,
  bookingPhotos,
  photoError,
  onUploadPhotos,
  onOpenCamera,
  onUpdatePhotoNote,
  onRemovePhoto,
  geoLocation,
  geoBusy,
  geoError,
  onDetectGps,
  formError,
  onBack,
  onContinue,
  locale,
  t,
}) => {
  const NextArrow = locale === 'ar' ? ArrowLeft : ArrowRight;
  const PrevArrow = locale === 'ar' ? ArrowRight : ArrowLeft;

  const initialDayKey = useMemo(() => {
    const matching = scheduleDays.find((d) =>
      d.slots.some((s) => s.isoString === selectedSlotIso),
    );
    if (matching) return matching.dateKey;
    return (
      scheduleDays.find((d) => d.hasAvailableSlots)?.dateKey ??
      scheduleDays[0]?.dateKey ??
      ''
    );
  }, [scheduleDays, selectedSlotIso]);

  const [selectedDayKey, setSelectedDayKey] = useState<string>(initialDayKey);
  const [extrasOpen, setExtrasOpen] = useState<boolean>(
    Boolean(notes.trim() || bookingPhotos.length > 0 || geoLocation),
  );

  const activeDay = useMemo(
    () => scheduleDays.find((d) => d.dateKey === selectedDayKey) ?? scheduleDays[0] ?? null,
    [scheduleDays, selectedDayKey],
  );

  const turnaroundAnchor = useMemo(() => {
    if (selectedSlotIso) {
      const parsed = new Date(selectedSlotIso);
      if (!Number.isNaN(parsed.getTime())) return parsed;
    }
    return new Date();
  }, [selectedSlotIso]);

  const turnaroundPreview = computeTurnaroundSchedule(turnaroundAnchor, isUrgent);

  return (
    <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-950 sm:text-xl">
            {t('متى يناسبك الاستلام؟', 'When works best for pickup?')}
          </h2>
          <p className="mt-1 text-xs text-slate-600">
            {t(
              'اختر اليوم والوقت بتوقيت بغداد وأدخل بيانات التواصل لتأكيد الموعد.',
              'Pick your preferred Baghdad day & window and confirm your contact info.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <PrevArrow className="h-3.5 w-3.5" />
          <span>{t('تعديل الموقع', 'Edit Location')}</span>
        </button>
      </div>

      {/* 1. Service Mode Toggle */}
      <div>
        <p className="text-xs font-bold text-slate-800">
          {t('طريقة الاستلام والتسليم', 'Pickup & Delivery Method')}
        </p>
        <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onChangeServiceMode('pickup_delivery')}
            className={`flex min-h-[68px] items-start gap-3 rounded-2xl border p-4 text-start transition-colors ${
              serviceMode === 'pickup_delivery'
                ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Truck
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                serviceMode === 'pickup_delivery' ? 'text-blue-600' : 'text-slate-400'
              }`}
            />
            <div>
              <p className="text-sm font-bold text-slate-950">
                {t('استلام وتوصيل لباب الشقة', 'Doorstep Pickup & Delivery')}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {t('توصيل مجاني للطلبات فوق 25,000 د.ع', 'Free delivery over 25,000 IQD')}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeServiceMode('direct_dropoff')}
            className={`flex min-h-[68px] items-start gap-3 rounded-2xl border p-4 text-start transition-colors ${
              serviceMode === 'direct_dropoff'
                ? 'border-blue-600 bg-blue-50/70 ring-1 ring-blue-600/20'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Store
              className={`mt-0.5 h-5 w-5 shrink-0 ${
                serviceMode === 'direct_dropoff' ? 'text-blue-600' : 'text-slate-400'
              }`}
            />
            <div>
              <p className="text-sm font-bold text-slate-950">
                {t('تسليم مباشر في مقر المغسلة', 'Direct Store Drop-off')}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {t('بدون رسوم توصيل في جميع الحالات', 'Zero delivery fee')}
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* 2. Asia/Baghdad Calendar & Time Slots */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-blue-600" />
            <h3 className="text-xs font-bold text-slate-900">
              {serviceMode === 'pickup_delivery'
                ? t('اختر يوم ووقت وصول المندوب (توقيت بغداد)', 'Select Pickup Day & Slot (Baghdad)')
                : t('موعد التسليم المفضل بالمغسلة (اختياري)', 'Preferred Drop-off Window')}
            </h3>
          </div>
          <span className="text-[11px] font-medium text-slate-500">
            {t('الأوقات الفائتة معطلة تلقائياً', 'Past windows disabled')}
          </span>
        </div>

        {/* Horizontal Day Cards */}
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {scheduleDays.map((day) => {
            const isSelectedDay = activeDay?.dateKey === day.dateKey;
            return (
              <button
                key={day.dateKey}
                type="button"
                disabled={!day.hasAvailableSlots}
                onClick={() => {
                  setSelectedDayKey(day.dateKey);
                  const firstValid = day.slots.find((s) => !s.disabled);
                  if (firstValid) {
                    onSelectSlot(firstValid.isoString);
                  }
                }}
                className={`flex min-h-[58px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition-colors ${
                  isSelectedDay
                    ? 'border-blue-600 bg-blue-600 text-white'
                    : day.hasAvailableSlots
                      ? 'border-slate-200 bg-white text-slate-800 hover:border-blue-400'
                      : 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400 opacity-70'
                }`}
              >
                <span className="text-xs font-bold">{locale === 'ar' ? day.titleAr : day.titleEn}</span>
                <span
                  className={`mt-0.5 text-[10px] tabular-nums ${
                    isSelectedDay ? 'text-blue-100' : 'text-slate-500'
                  }`}
                >
                  {locale === 'ar' ? day.subLabelAr : day.subLabelEn}
                </span>
              </button>
            );
          })}
        </div>

        {/* Time Slots for Selected Day */}
        {activeDay && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {activeDay.slots.map((slot) => {
              const isSelectedSlot = selectedSlotIso === slot.isoString;
              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={slot.disabled}
                  onClick={() => onSelectSlot(slot.isoString)}
                  className={`flex min-h-[52px] items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-start transition-colors ${
                    slot.disabled
                      ? 'cursor-not-allowed border-slate-200 bg-slate-100/80 text-slate-400'
                      : isSelectedSlot
                        ? 'border-blue-600 bg-white ring-2 ring-blue-600/20 text-blue-900'
                        : 'border-slate-200 bg-white text-slate-800 hover:border-blue-400'
                  }`}
                >
                  <div>
                    <p className="text-xs font-bold">
                      {locale === 'ar' ? slot.periodAr : slot.periodEn}
                    </p>
                    <p dir="ltr" className="mt-0.5 font-mono text-xs tabular-nums">
                      {locale === 'ar' ? slot.labelAr : slot.labelEn}
                    </p>
                  </div>
                  {slot.disabled ? (
                    <span className="text-[10px] font-semibold text-slate-400">
                      {locale === 'ar' ? slot.disabledReasonAr : slot.disabledReasonEn}
                    </span>
                  ) : isSelectedSlot ? (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Check className="h-3.5 w-3.5" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. Turnaround Speed */}
      <div>
        <p className="text-xs font-bold text-slate-800">{t('سرعة التنفيذ والتجهيز', 'Turnaround Speed')}</p>
        <div className="mt-2.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => onChangeUrgent(false)}
            className={`flex min-h-[64px] items-start gap-3 rounded-2xl border p-4 text-start transition-colors ${
              !isUrgent
                ? 'border-blue-600 bg-blue-50/70'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Clock className={`mt-0.5 h-5 w-5 shrink-0 ${!isUrgent ? 'text-blue-600' : 'text-slate-400'}`} />
            <div>
              <p className="text-sm font-bold text-slate-950">
                {t('قياسي — خلال 48 ساعة', 'Standard — 48 Hours')}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-600">
                {t('مشمول بالسعر الأساسي', 'Included at no extra cost')}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onChangeUrgent(true)}
            className={`flex min-h-[64px] items-start gap-3 rounded-2xl border p-4 text-start transition-colors ${
              isUrgent
                ? 'border-amber-600 bg-amber-50/80'
                : 'border-slate-200 bg-white hover:bg-slate-50'
            }`}
          >
            <Zap className={`mt-0.5 h-5 w-5 shrink-0 ${isUrgent ? 'text-amber-600' : 'text-slate-400'}`} />
            <div>
              <p className="text-sm font-bold text-slate-950">
                {t('مستعجل — خلال 24 ساعة', 'Express — 24 Hours')}
              </p>
              <p className="mt-0.5 font-mono text-[11px] font-bold text-amber-800 tabular-nums">
                +{formatIqd(EXPRESS_24H_SURCHARGE_IQD, locale)}
              </p>
            </div>
          </button>
        </div>

        <p className="mt-2 text-xs text-slate-600">
          {t('موعد الجاهزية التقديري:', 'Estimated ready time:')}{' '}
          <strong className="font-mono text-slate-900 tabular-nums">
            {formatBaghdadDateTime(turnaroundPreview.expectedReadyAt, locale)}
          </strong>
        </p>
      </div>

      {/* 4. Minimal Contact Info (Name & Phone only, no forced registration) */}
      <div className="border-t border-slate-100 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-950">
            {t('بيانات التواصل السريعة', 'Quick Contact Details')}
          </h3>
          {!isIdentityLocked && (
            <span className="text-[11px] text-slate-500">
              {t('لا يُطلب إنشاء حساب لإتمام الحجز', 'No account required')}
            </span>
          )}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="booking-full-name" className="block text-xs font-semibold text-slate-700">
              {t('الاسم', 'Name')} <span className="text-red-600">*</span>
            </label>
            <input
              id="booking-full-name"
              required
              autoComplete="name"
              readOnly={isIdentityLocked}
              value={fullName}
              onChange={(e) => onChangeFullName(e.target.value)}
              placeholder={t('الاسم الثنائي', 'Your name')}
              className={`mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm focus:border-blue-600 focus:outline-none ${
                isIdentityLocked ? 'cursor-not-allowed bg-slate-100 text-slate-700' : 'bg-white'
              }`}
            />
          </div>

          <div>
            <label htmlFor="booking-phone" className="block text-xs font-semibold text-slate-700">
              {t('رقم الهاتف', 'Phone Number')} <span className="text-red-600">*</span>
            </label>
            <input
              id="booking-phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              dir="ltr"
              required
              readOnly={isIdentityLocked}
              value={phone}
              onChange={(e) => onChangePhone(e.target.value)}
              placeholder="0770 000 0000"
              className={`mt-1.5 min-h-[48px] w-full rounded-xl border border-slate-200 px-3.5 py-2.5 font-mono text-base sm:text-sm focus:border-blue-600 focus:outline-none ${
                isIdentityLocked ? 'cursor-not-allowed bg-slate-100 text-slate-700' : 'bg-white'
              }`}
            />
          </div>
        </div>
      </div>

      {/* 5. Collapsed Progressive Optional Extras (Notes, Photos, GPS Pin) */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/50">
        <button
          type="button"
          aria-expanded={extrasOpen}
          onClick={() => setExtrasOpen((v) => !v)}
          className="flex min-h-[48px] w-full items-center justify-between gap-3 px-4 py-3 text-start text-xs font-bold text-slate-800 hover:bg-slate-100/60 rounded-2xl transition-colors"
        >
          <span>
            {t(
              'إضافات اختيارية: ملاحظات خاصة، صور ملابس، أو موقع GPS',
              'Optional: Special notes, garment photos, or GPS pin',
            )}
            {(bookingPhotos.length > 0 || notes.trim() || geoLocation) && (
              <span className="ms-2 font-mono text-blue-700">
                · {t('مفعّل', 'Added')}
              </span>
            )}
          </span>
          <ChevronDown
            className={`h-4 w-4 text-slate-500 transition-transform ${
              extrasOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {extrasOpen && (
          <div className="border-t border-slate-200/80 p-4 space-y-4">
            <div>
              <label htmlFor="booking-notes" className="block text-xs font-semibold text-slate-700">
                {t('ملاحظات للمندوب أو المغسلة (اختياري)', 'Courier / Care Notes (Optional)')}
              </label>
              <textarea
                id="booking-notes"
                rows={2}
                value={notes}
                onChange={(e) => onChangeNotes(e.target.value)}
                placeholder={t('مثال: الانتباه لبقعة قهوة أو الاتصال قبل الوصول...', 'Optional care or courier note...')}
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>

            {serviceMode === 'pickup_delivery' && (
              <div>
                <button
                  type="button"
                  disabled={geoBusy}
                  onClick={onDetectGps}
                  className={`inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors ${
                    geoLocation
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-blue-500'
                  }`}
                >
                  <MapPin className="h-4 w-4 text-blue-600" />
                  <span>
                    {geoBusy
                      ? t('جارٍ تحديد الموقع...', 'Locating...')
                      : geoLocation
                        ? t(`تم إرفاق GPS (±${geoLocation.accuracy}م)`, `GPS attached (±${geoLocation.accuracy}m)`)
                        : t('إرفاق موقع GPS لمساعدة المندوب (اختياري)', 'Share GPS Pin (Optional)')}
                  </span>
                </button>
                {geoError && <p className="mt-1.5 text-xs text-red-600">{geoError}</p>}
              </div>
            )}

            <div className="border-t border-slate-200/70 pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-700">
                  {t('صور توثيق الملابس (اختياري، حتى 6 صور)', 'Garment Photos (Optional, up to 6)')}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onOpenCamera}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{t('كاميرا', 'Camera')}</span>
                  </button>
                  <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{t('من الصور', 'Gallery')}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={onUploadPhotos}
                    />
                  </label>
                </div>
              </div>

              {photoError && <p className="mt-2 text-xs text-red-600">{photoError}</p>}

              {bookingPhotos.length > 0 && (
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {bookingPhotos.map((ph) => (
                    <div key={ph.localId} className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white p-2">
                      <img
                        src={ph.previewUrl}
                        alt={t('صورة مرفقة', 'Attached garment')}
                        className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 object-cover"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <input
                          value={ph.damageNotes}
                          onChange={(e) => onUpdatePhotoNote(ph.localId, e.target.value)}
                          placeholder={t('وصف مختصر...', 'Short note...')}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-base sm:text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => onRemovePhoto(ph.localId)}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>{t('حذف', 'Remove')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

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
          <span>{t('مراجعة الطلب', 'Review Order')}</span>
          <NextArrow className="h-4 w-4" />
        </button>
      </div>
    </section>
  );
};
