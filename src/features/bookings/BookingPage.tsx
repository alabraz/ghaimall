import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ChevronUp, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { CameraCaptureModal } from '../../components/CameraCaptureModal.tsx';
import { PageTransition, StepTransition } from '../../components/MotionPrimitives.tsx';
import type {
  SelectorApartment,
  SelectorBuilding,
  SelectorCategory,
} from '../../components/VisualLocationSelector.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { fetchPublicServicesCatalog } from '../../lib/publicCatalog.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import {
  evaluateBookability,
  formatIqd,
} from '../../utils/domainRules.ts';
import {
  clearSafeDraftFromSession,
  computeBookingCartSummary,
  findCartAvailabilityIssues,
  findDefaultPickupSlot,
  generateBaghdadPickupSchedule,
  isPickupSlotAvailable,
  loadSafeDraftFromSession,
  removeCartItem,
  saveSafeDraftToSession,
  setCartItemQuantity,
  type BookingAvailabilityRow,
  type BookingServiceItemRow,
  type BookingStepNumber,
  type ItemSelectionConfig,
} from '../../utils/bookingFlow.ts';
import { BookingProgressBar } from './BookingProgressBar.tsx';
import { StepServices } from './StepServices.tsx';
import { StepLocation } from './StepLocation.tsx';
import {
  StepScheduleContact,
  type UploadedBookingPhotoLite,
} from './StepScheduleContact.tsx';
import { StepReviewConfirm } from './StepReviewConfirm.tsx';
import {
  BookingConfirmation,
  type BookingConfirmationData,
} from './BookingConfirmation.tsx';

interface PortalMeSnapshot {
  customer: {
    id: string;
    fullName: string;
    primaryPhone: string;
    loyaltyPoints: number;
  } | null;
  addresses: Array<{
    apartmentId: number;
    buildingId: number;
    categoryId: number;
    buildingCode: string;
    floorNumber: number;
    apartmentNumber: string;
    residencyType: 'owner' | 'tenant';
  }>;
}

function generateClientIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ghaima-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const BookingPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { actor, isStaff } = useAuth();
  const { siteConfig } = useSiteSettings();
  const shouldReduce = useReducedMotion();
  const [searchParams] = useSearchParams();
  const initialSvcParam = Number(searchParams.get('service')) || null;

  const initialDraft = useMemo(() => loadSafeDraftFromSession(), []);
  const scheduleDays = useMemo(() => generateBaghdadPickupSchedule(new Date(), 6), []);
  const defaultSlot = useMemo(() => findDefaultPickupSlot(scheduleDays), [scheduleDays]);

  const [bookingStep, setBookingStep] = useState<BookingStepNumber>(1);
  const [draftEpoch, setDraftEpoch] = useState(1);
  const idempotencyKey = useMemo(() => generateClientIdempotencyKey(), [draftEpoch]);

  const [quantities, setQuantities] = useState<Record<number, number>>(
    () => initialDraft?.quantities ?? {},
  );
  const [itemConfigs, setItemConfigs] = useState<Record<number, ItemSelectionConfig>>(
    () => initialDraft?.itemConfigs ?? {},
  );
  const [activeServiceId, setActiveServiceId] = useState<number | null>(
    () => initialSvcParam || initialDraft?.activeServiceId || null,
  );

  const [selectedCategoryId, setSelectedCategoryId] = useState<number | ''>('');
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | ''>('');
  const [selectedFloor, setSelectedFloor] = useState<number | ''>('');
  const [selectedApartmentId, setSelectedApartmentId] = useState<number | ''>('');
  const [residencyType, setResidencyType] = useState<'owner' | 'tenant'>('tenant');

  const [serviceMode, setServiceMode] = useState<'pickup_delivery' | 'direct_dropoff'>(
    () => initialDraft?.serviceMode ?? 'pickup_delivery',
  );
  const [paymentMethod, setPaymentMethod] = useState<'cash_on_delivery' | 'cash_at_store'>(
    () => initialDraft?.paymentMethod ?? 'cash_on_delivery',
  );
  const [isUrgent, setIsUrgent] = useState<boolean>(() => Boolean(initialDraft?.isUrgent));
  const [pickupScheduledAt, setPickupScheduledAt] = useState<string>(() => {
    const saved = initialDraft?.pickupScheduledAt ?? '';
    if (saved && isPickupSlotAvailable(saved, scheduleDays)) return saved;
    return defaultSlot?.slotIso ?? '';
  });

  const [fullName, setFullName] = useState(actor?.fullName || '');
  const [phone, setPhone] = useState(actor?.phone || '');
  const [notes, setNotes] = useState('');
  const [bookingPhotos, setBookingPhotos] = useState<UploadedBookingPhotoLite[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [geoLocation, setGeoLocation] = useState<{
    lat: string;
    lng: string;
    accuracy: number;
  } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<BookingConfirmationData | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  // Persist ONLY non-PII selections in sessionStorage
  useEffect(() => {
    if (confirmation) return;
    saveSafeDraftToSession({
      quantities,
      itemConfigs,
      activeServiceId,
      serviceMode,
      paymentMethod,
      isUrgent,
      pickupScheduledAt,
    });
  }, [
    confirmation,
    quantities,
    itemConfigs,
    activeServiceId,
    serviceMode,
    paymentMethod,
    isUrgent,
    pickupScheduledAt,
  ]);

  const { data: portalSnapshot } = useQuery<PortalMeSnapshot>({
    queryKey: ['portal-me-booking'],
    enabled: Boolean(actor),
    queryFn: () => apiRequest<PortalMeSnapshot>('/api/portal/me', { requireAuthToken: true }),
  });

  const {
    data: catalog,
    isLoading: catalogLoading,
    isError: catalogError,
    refetch: refetchCatalog,
  } = useQuery({
    queryKey: ['public-services'],
    queryFn: fetchPublicServicesCatalog,
  });

  const { data: complexData } = useQuery({
    queryKey: ['public-complex'],
    queryFn: () =>
      apiRequest<{
        complex?: { nameAr: string; nameEn?: string; city?: string } | null;
        categories: SelectorCategory[];
        buildings: SelectorBuilding[];
        stats?: {
          categoriesCount: number;
          buildingsCount: number;
          totalFloorsCount: number;
          apartmentsCount: number;
        };
      }>('/api/public/complex'),
  });

  const savedAddress = !isStaff ? portalSnapshot?.addresses?.[0] ?? null : null;
  const isIdentityLocked = Boolean(
    actor && !isStaff && portalSnapshot?.customer && savedAddress,
  );

  useEffect(() => {
    if (!portalSnapshot?.customer) return;
    if (!isStaff) {
      setFullName((prev) => prev || portalSnapshot.customer?.fullName || '');
      setPhone((prev) => prev || portalSnapshot.customer?.primaryPhone || '');
    }
    if (savedAddress && !isStaff) {
      setSelectedCategoryId(savedAddress.categoryId);
      setSelectedBuildingId(savedAddress.buildingId);
      setSelectedFloor(savedAddress.floorNumber);
      setSelectedApartmentId(savedAddress.apartmentId);
      setResidencyType(savedAddress.residencyType === 'owner' ? 'owner' : 'tenant');
    }
  }, [portalSnapshot, savedAddress, isStaff]);

  const applySavedAddress = () => {
    if (!savedAddress) return;
    setSelectedCategoryId(savedAddress.categoryId);
    setSelectedBuildingId(savedAddress.buildingId);
    setSelectedFloor(savedAddress.floorNumber);
    setSelectedApartmentId(savedAddress.apartmentId);
    setResidencyType(savedAddress.residencyType === 'owner' ? 'owner' : 'tenant');
  };

  const { data: buildingDetails, isFetching: apartmentsLoading } = useQuery({
    queryKey: ['public-building-apts', selectedBuildingId],
    enabled: Boolean(selectedBuildingId),
    queryFn: () =>
      apiRequest<{ floors: Array<{ floorNumber: number }>; apartments: SelectorApartment[] }>(
        `/api/public/complex/buildings/${selectedBuildingId}/apartments`,
      ),
  });

  const svcAvailMap = useMemo(
    () =>
      new Map(
        (catalog?.availability ?? [])
          .filter((a) => a.entityType === 'service')
          .map((a) => [a.entityId, a]),
      ),
    [catalog?.availability],
  );
  const itemAvailMap = useMemo(
    () =>
      new Map(
        (catalog?.availability ?? [])
          .filter((a) => a.entityType === 'item')
          .map((a) => [a.entityId, a]),
      ),
    [catalog?.availability],
  );

  const summary = useMemo(
    () =>
      computeBookingCartSummary({
        services: catalog?.services ?? [],
        items: catalog?.items ?? [],
        fabrics: catalog?.fabrics ?? [],
        itemFabrics: catalog?.itemFabrics ?? [],
        mediaAssets: catalog?.mediaAssets ?? [],
        quantities,
        itemConfigs,
        serviceMode,
        isUrgent,
        locale,
      }),
    [
      catalog?.services,
      catalog?.items,
      catalog?.fabrics,
      catalog?.itemFabrics,
      catalog?.mediaAssets,
      quantities,
      itemConfigs,
      serviceMode,
      isUrgent,
      locale,
    ],
  );

  const selectedCategoryObj = useMemo(
    () => (complexData?.categories ?? []).find((c) => c.id === selectedCategoryId) ?? null,
    [complexData?.categories, selectedCategoryId],
  );
  const selectedBuildingObj = useMemo(
    () => (complexData?.buildings ?? []).find((b) => b.id === selectedBuildingId) ?? null,
    [complexData?.buildings, selectedBuildingId],
  );
  const selectedAptObj = useMemo(
    () => (buildingDetails?.apartments ?? []).find((a) => a.id === selectedApartmentId) ?? null,
    [buildingDetails?.apartments, selectedApartmentId],
  );

  const locationDisplay = useMemo(() => {
    if (savedAddress && isIdentityLocked) {
      return t(
        `مجمع دار السلام · بناية ${savedAddress.buildingCode} · الطابق ${savedAddress.floorNumber} · شقة ${savedAddress.apartmentNumber}`,
        `Dar Al-Salam · Bldg ${savedAddress.buildingCode} · Fl ${savedAddress.floorNumber} · Apt ${savedAddress.apartmentNumber}`,
      );
    }
    if (selectedBuildingObj && selectedAptObj) {
      return t(
        `مجمع دار السلام · بناية ${selectedBuildingObj.buildingCode} · الطابق ${selectedFloor} · شقة ${selectedAptObj.apartmentNumber}`,
        `Dar Al-Salam · Bldg ${selectedBuildingObj.buildingCode} · Fl ${selectedFloor} · Apt ${selectedAptObj.apartmentNumber}`,
      );
    }
    return t('لم يتم تحديد الشقة بعد', 'No unit selected yet');
  }, [savedAddress, isIdentityLocked, selectedBuildingObj, selectedAptObj, selectedFloor, t]);

  const bookMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest<BookingConfirmationData>('/api/public/bookings', {
        method: 'POST',
        requireAuthToken: Boolean(actor),
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      clearSafeDraftFromSession();
      setConfirmation(res);
      setFormError(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const adjustQty = (item: BookingServiceItemRow, delta: number) => {
    const current = quantities[item.id] ?? 0;
    const next = Math.max(0, current + delta);
    if (delta > 0) {
      const check = evaluateBookability({
        service: svcAvailMap.get(item.serviceId) ?? null,
        item: itemAvailMap.get(item.id) ?? null,
        requestedQty: next,
      });
      if (!check.bookable) {
        setFormError(check.reasonAr || t('هذه الخدمة غير متاحة حالياً', 'Item is currently unavailable'));
        return;
      }
      setFormError(null);
    }
    setQuantities((prev) => setCartItemQuantity(prev, item.id, next));
  };

  const handleRemoveCartItem = (itemId: number) => {
    setFormError(null);
    setQuantities((prev) => removeCartItem(prev, itemId));
  };

  const updateItemConfig = (itemId: number, patch: Partial<ItemSelectionConfig>) => {
    setFormError(null);
    setItemConfigs((prev) => ({
      ...prev,
      [itemId]: { ...(prev[itemId] ?? {}), ...patch },
    }));
  };

  const handleGarmentPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPhotoError(null);

    if (bookingPhotos.length + files.length > 6) {
      setPhotoError(t('الحد الأقصى 6 صور للملابس في الطلب الواحد', 'Maximum 6 garment photos'));
      return;
    }

    files.forEach((file) => {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        setPhotoError(t('الصيغ المسموحة فقط: JPG / PNG / WEBP', 'Only JPG/PNG/WEBP supported'));
        return;
      }
      if (file.size > 4_200_000) {
        setPhotoError(t('حجم كل صورة يجب أن لا يتجاوز 4 ميجابايت', 'Each image must be under 4MB'));
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          const base64Data = reader.result;
          setBookingPhotos((prev) => [
            ...prev,
            {
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              mimeType: file.type as UploadedBookingPhotoLite['mimeType'],
              base64Data,
              previewUrl: base64Data,
              damageNotes: '',
            },
          ]);
        }
      };
      reader.readAsDataURL(file);
    });
    e.target.value = '';
  };

  const detectPreciseLocation = () => {
    if (!navigator.geolocation) {
      setGeoError(t('المتصفح لا يدعم تحديد الموقع الجغرافي', 'Geolocation not supported'));
      return;
    }
    setGeoBusy(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoLocation({
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setGeoBusy(false);
      },
      () => {
        setGeoBusy(false);
        setGeoError(
          t(
            'تعذر الوصول إلى الموقع. يمكنك إكمال الحجز بدون GPS.',
            'Failed to verify location. You can continue without GPS.',
          ),
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const validateStep1 = () => {
    if (summary.lines.length === 0) {
      setFormError(
        t('يرجى إضافة قطعة أو خدمة واحدة على الأقل قبل المتابعة.', 'Add at least one item to continue.'),
      );
      return false;
    }
    const availIssues = findCartAvailabilityIssues({
      lines: summary.lines,
      services: catalog?.services ?? [],
      items: catalog?.items ?? [],
      availability: (catalog?.availability ?? []) as BookingAvailabilityRow[],
    });
    if (availIssues.length > 0) {
      setFormError(`${availIssues[0].itemNameAr}: ${availIssues[0].reasonAr}`);
      return false;
    }
    const missingFabric = summary.lines.find((l) => l.hasRequiredFabric && !l.fabricId);
    if (missingFabric) {
      setFormError(
        t(
          `يرجى اختيار نوع القماش للبند: ${missingFabric.name}`,
          `Please select fabric type for: ${missingFabric.name}`,
        ),
      );
      return false;
    }
    setFormError(null);
    return true;
  };

  const validateStep2 = () => {
    if (!selectedApartmentId) {
      setFormError(
        t(
          'يرجى تحديد الفئة والبناية والطابق والشقة في مجمع دار السلام.',
          'Please pick your Category, Building, Floor, and Apartment.',
        ),
      );
      return false;
    }
    setFormError(null);
    return true;
  };

  const validateStep3 = () => {
    if (serviceMode === 'pickup_delivery' && !pickupScheduledAt) {
      setFormError(
        t('يرجى اختيار اليوم ووقت الاستلام المناسب.', 'Please choose a pickup day and window.'),
      );
      return false;
    }
    const digitsOnly = phone.replace(/[^\d]/g, '');
    if (!fullName.trim() || fullName.trim().length < 2 || digitsOnly.length < 8) {
      setFormError(
        t('يرجى إدخال الاسم ورقم هاتف صحيح (8 أرقام على الأقل).', 'Enter valid name and phone number.'),
      );
      return false;
    }
    setFormError(null);
    return true;
  };

  const goToStep = (target: BookingStepNumber) => {
    if (target < bookingStep) {
      setFormError(null);
      setBookingStep(target);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (target >= 2 && !validateStep1()) return;
    if (target >= 3 && !validateStep2()) return;
    if (target >= 4 && !validateStep3()) return;
    setBookingStep(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitBooking = () => {
    if (bookMutation.isPending) return;
    if (!validateStep1() || !validateStep2() || !validateStep3()) return;

    bookMutation.mutate({
      idempotencyKey,
      selectedCategoryId: selectedCategoryId ? Number(selectedCategoryId) : null,
      selectedBuildingId: selectedBuildingId ? Number(selectedBuildingId) : null,
      selectedFloorNumber: selectedFloor ? Number(selectedFloor) : null,
      fullName: fullName.trim(),
      phone: phone.trim(),
      apartmentId: Number(selectedApartmentId),
      residencyType,
      serviceMode,
      paymentMethod,
      isUrgent,
      customerLat: geoLocation?.lat ?? null,
      customerLng: geoLocation?.lng ?? null,
      locationAccuracyM: geoLocation?.accuracy ?? null,
      pickupScheduledAt: pickupScheduledAt || undefined,
      notes: notes.trim() || undefined,
      items: summary.lines.map((l) => ({
        serviceId: l.serviceId,
        serviceItemId: l.serviceItemId,
        fabricId: l.fabricId ?? undefined,
        dimensions: l.dimensions,
        notes: l.notes?.trim() || undefined,
        quantity: l.quantity,
      })),
      photos:
        bookingPhotos.length > 0
          ? bookingPhotos.map((p) => ({
              mimeType: p.mimeType,
              base64Data: p.base64Data,
              damageNotes: p.damageNotes || undefined,
            }))
          : undefined,
    });
  };

  if (confirmation) {
    return (
      <BookingConfirmation
        confirmation={confirmation}
        brandNameAr={siteConfig.brandNameAr}
        supportPhone={siteConfig.supportPhone}
        addressAr={siteConfig.addressAr}
        addressEn={siteConfig.addressEn}
        logoUrl={siteConfig.logoUrl}
        onStartNewBooking={() => {
          clearSafeDraftFromSession();
          setConfirmation(null);
          setQuantities({});
          setItemConfigs({});
          setBookingPhotos([]);
          setNotes('');
          setBookingStep(1);
          setDraftEpoch((n) => n + 1);
        }}
        locale={locale}
        t={t}
      />
    );
  }

  const handlePrimaryAdvance = () => {
    if (bookingStep === 1) goToStep(2);
    else if (bookingStep === 2) goToStep(3);
    else if (bookingStep === 3) goToStep(4);
    else submitBooking();
  };

  const primaryActionLabel =
    bookingStep === 1
      ? t('التالي: الموقع', 'Next: Location')
      : bookingStep === 2
        ? t('التالي: الموعد', 'Next: Schedule')
        : bookingStep === 3
          ? t('مراجعة الطلب', 'Review Order')
          : bookMutation.isPending
            ? t('جاري التأكيد...', 'Submitting...')
            : t('تأكيد الحجز', 'Confirm Booking');

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-6 pb-24 sm:px-6 sm:py-8 lg:pb-12">
      <BookingProgressBar currentStep={bookingStep} onSelectStep={goToStep} t={t} />

      <div className="grid grid-cols-1 gap-7 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <StepTransition stepKey={bookingStep}>
            {bookingStep === 1 && (
              <StepServices
                services={catalog?.services ?? []}
                items={catalog?.items ?? []}
                fabrics={catalog?.fabrics ?? []}
                itemFabrics={catalog?.itemFabrics ?? []}
                mediaAssets={catalog?.mediaAssets ?? []}
                availability={(catalog?.availability ?? []) as BookingAvailabilityRow[]}
                catalogLoading={catalogLoading}
                catalogError={catalogError}
                onRetryCatalog={() => void refetchCatalog()}
                activeServiceId={activeServiceId}
                onSelectService={setActiveServiceId}
                quantities={quantities}
                itemConfigs={itemConfigs}
                onAdjustQty={adjustQty}
                onUpdateItemConfig={updateItemConfig}
                selectedTotalPieces={summary.totalPieces}
                formError={formError}
                onContinue={() => goToStep(2)}
                locale={locale}
                t={t}
              />
            )}

            {bookingStep === 2 && (
              <StepLocation
                complex={complexData?.complex}
                stats={complexData?.stats}
                categories={complexData?.categories ?? []}
                buildings={complexData?.buildings ?? []}
                floors={buildingDetails?.floors ?? []}
                apartments={buildingDetails?.apartments ?? []}
                apartmentsLoading={apartmentsLoading}
                selectedCategoryId={selectedCategoryId}
                selectedBuildingId={selectedBuildingId}
                selectedFloor={selectedFloor}
                selectedApartmentId={selectedApartmentId}
                residencyType={residencyType}
                onSelectCategory={setSelectedCategoryId}
                onSelectBuilding={setSelectedBuildingId}
                onSelectFloor={setSelectedFloor}
                onSelectApartment={setSelectedApartmentId}
                onChangeResidencyType={setResidencyType}
                savedAddress={savedAddress}
                isIdentityLocked={isIdentityLocked}
                onApplySavedAddress={applySavedAddress}
                formError={formError}
                onBack={() => goToStep(1)}
                onContinue={() => goToStep(3)}
                locale={locale}
                t={t}
              />
            )}

            {bookingStep === 3 && (
              <StepScheduleContact
                scheduleDays={scheduleDays}
                selectedSlotIso={pickupScheduledAt}
                onSelectSlot={setPickupScheduledAt}
                serviceMode={serviceMode}
                onChangeServiceMode={setServiceMode}
                isUrgent={isUrgent}
                onChangeUrgent={setIsUrgent}
                fullName={fullName}
                phone={phone}
                onChangeFullName={setFullName}
                onChangePhone={setPhone}
                isIdentityLocked={isIdentityLocked}
                notes={notes}
                onChangeNotes={setNotes}
                bookingPhotos={bookingPhotos}
                photoError={photoError}
                onUploadPhotos={handleGarmentPhotoUpload}
                onOpenCamera={() => setCameraModalOpen(true)}
                onUpdatePhotoNote={(localId, note) =>
                  setBookingPhotos((prev) =>
                    prev.map((x) => (x.localId === localId ? { ...x, damageNotes: note } : x)),
                  )
                }
                onRemovePhoto={(localId) =>
                  setBookingPhotos((prev) => prev.filter((x) => x.localId !== localId))
                }
                geoLocation={geoLocation}
                geoBusy={geoBusy}
                geoError={geoError}
                onDetectGps={detectPreciseLocation}
                formError={formError}
                onBack={() => goToStep(2)}
                onContinue={() => goToStep(4)}
                locale={locale}
                t={t}
              />
            )}

            {bookingStep === 4 && (
              <StepReviewConfirm
                summary={summary}
                locationDisplay={locationDisplay}
                categoryLabel={selectedCategoryObj?.nameAr ?? null}
                fullName={fullName}
                phone={phone}
                serviceMode={serviceMode}
                isUrgent={isUrgent}
                pickupScheduledAt={pickupScheduledAt}
                paymentMethod={paymentMethod}
                onChangePaymentMethod={setPaymentMethod}
                notes={notes}
                uploadedPhotosCount={bookingPhotos.length}
                onRemoveCartItem={handleRemoveCartItem}
                onJumpToStep={goToStep}
                onBack={() => goToStep(3)}
                onSubmit={submitBooking}
                isSubmitting={bookMutation.isPending}
                formError={formError}
                locale={locale}
                t={t}
              />
            )}
          </StepTransition>
        </div>

        {/* Desktop Real-Time Sticky Cart Summary */}
        <aside className="hidden lg:block lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200/90 bg-white p-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-blue-600" />
                <h2 className="text-base font-bold text-slate-950">{t('ملخص الطلب', 'Order Summary')}</h2>
              </div>
              {summary.totalPieces > 0 && (
                <span className="font-mono text-xs font-bold text-blue-700 tabular-nums">
                  {summary.totalPieces} {t('قطعة', 'pcs')}
                </span>
              )}
            </div>

            {summary.lines.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-xs font-medium text-slate-500">
                  {t('لم تقم بإضافة أي قطع بعد — اختر خدمة للبدء.', 'Your cart is empty — add items to begin.')}
                </p>
              </div>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto py-1 text-xs">
                {summary.lines.map((l) => (
                  <li key={l.serviceItemId} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 truncate">
                        {l.name}{' '}
                        <span className="font-mono text-blue-700 tabular-nums">× {l.quantity}</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 truncate">
                        {[
                          locale === 'ar' ? l.serviceNameAr : l.serviceNameEn,
                          l.fabricName,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold tabular-nums text-slate-900">
                        {l.isInspection ? (
                          <span className="text-amber-700">{t('معاينة', 'Inspect')}</span>
                        ) : (
                          formatIqd(l.lineTotalIqd, locale)
                        )}
                      </span>
                      <button
                        type="button"
                        aria-label={`${t('حذف', 'Remove')} ${l.name}`}
                        onClick={() => handleRemoveCartItem(l.serviceItemId)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition-colors"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 border-t border-slate-200 pt-4 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{t('المجموع الفرعي', 'Subtotal')}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {formatIqd(summary.subtotalIqd, locale)}
                </span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t('أجور التوصيل', 'Delivery')}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {summary.lines.length > 0 && summary.deliveryFeeIqd === 0
                    ? t('مجاني', 'Free')
                    : formatIqd(summary.deliveryFeeIqd, locale)}
                </span>
              </div>
              {summary.freeDeliveryRemainingIqd > 0 && summary.lines.length > 0 && (
                <p className="rounded-lg bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
                  {t(
                    `أضف بقيمة ${formatIqd(summary.freeDeliveryRemainingIqd, 'ar')} للحصول على توصيل مجاني`,
                    `Add ${formatIqd(summary.freeDeliveryRemainingIqd, 'en')} for free delivery`,
                  )}
                </p>
              )}
              {summary.urgencyFeeIqd > 0 && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>{t('رسوم الاستعجال (24 ساعة)', 'Express 24h')}</span>
                  <span className="font-mono tabular-nums">
                    +{formatIqd(summary.urgencyFeeIqd, locale)}
                  </span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-2.5 text-base font-bold text-slate-950">
                <span>
                  {summary.hasInspectionItems
                    ? t('الإجمالي المبدئي', 'Est. Total')
                    : t('الإجمالي', 'Total')}
                </span>
                <span className="font-mono text-blue-700 tabular-nums">
                  {formatIqd(summary.totalIqd, locale)}
                </span>
              </div>
              {summary.estimatedLoyaltyPoints > 0 && (
                <div className="flex justify-between rounded-lg bg-teal-50 px-2.5 py-1.5 text-[11px] font-semibold text-teal-800">
                  <span>{t('نقاط ولاء مكتسبة', 'Loyalty Points')}</span>
                  <span className="font-mono tabular-nums">+{summary.estimatedLoyaltyPoints}</span>
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                {formError}
              </p>
            )}

            <button
              type="button"
              disabled={bookMutation.isPending}
              onClick={handlePrimaryAdvance}
              className="mt-5 min-h-[48px] w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {primaryActionLabel}
            </button>
          </div>
        </aside>
      </div>

      {/* Mobile Compact Sticky Bottom Bar (strictly compact height <= 62px so total sticky chrome < 15% of 844px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 px-3.5 py-2 backdrop-blur-md shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            aria-label={t('عرض تفاصيل السلة', 'Open cart summary')}
            className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 rounded-xl px-1.5 text-start hover:bg-slate-50"
          >
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="flex items-center gap-1 text-[11px] text-slate-500 tabular-nums">
                <span>
                  {summary.totalPieces > 0
                    ? `${summary.totalPieces} ${t('قطعة', 'pcs')}`
                    : t('السلة فارغة', 'Cart empty')}
                </span>
                <ChevronUp className="h-3 w-3 text-slate-400" />
              </p>
              <p className="truncate font-mono text-sm font-bold text-blue-700 tabular-nums">
                {formatIqd(summary.totalIqd, locale)}
              </p>
            </div>
          </button>

          <button
            type="button"
            disabled={bookMutation.isPending}
            onClick={handlePrimaryAdvance}
            className="min-h-[44px] shrink-0 rounded-xl bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>

      {/* Mobile Cart Bottom Sheet Drawer */}
      <AnimatePresence>
        {mobileCartOpen && (
          <motion.div
            initial={shouldReduce ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={shouldReduce ? undefined : { opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setMobileCartOpen(false);
            }}
            className="lg:hidden fixed inset-0 z-50 flex items-end bg-slate-950/45 backdrop-blur-xs"
            role="dialog"
            aria-modal="true"
            aria-label={t('ملخص السلة', 'Cart Summary Drawer')}
          >
            <motion.div
              initial={shouldReduce ? false : { y: '100%' }}
              animate={{ y: 0 }}
              exit={shouldReduce ? undefined : { y: '100%' }}
              transition={{ duration: 0.24, ease: GHAIMA_EASE }}
              className="w-full max-h-[82vh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl"
            >
              <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200" />
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-base font-bold text-slate-950">{t('سلة الطلب', 'Your Order Cart')}</h3>
                  <p className="text-[11px] text-slate-500 tabular-nums">
                    {summary.itemCount} {t('أصناف', 'items')} · {summary.totalPieces} {t('قطعة', 'pieces')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileCartOpen(false)}
                  aria-label={t('إغلاق السلة', 'Close cart')}
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {summary.lines.length === 0 ? (
                <p className="py-10 text-center text-xs text-slate-500">
                  {t('لم تقم بإضافة أي قطع بعد.', 'Your cart is empty.')}
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 py-2">
                  {summary.lines.map((l) => {
                    const catalogItem = (catalog?.items ?? []).find(
                      (it) => it.id === l.serviceItemId,
                    );
                    return (
                      <li key={l.serviceItemId} className="flex items-center justify-between gap-3 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-950 truncate">{l.name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {[
                              locale === 'ar' ? l.serviceNameAr : l.serviceNameEn,
                              l.fabricName,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <p className="mt-0.5 font-mono text-xs font-bold text-blue-700 tabular-nums">
                            {l.isInspection
                              ? t('يتطلب معاينة', 'Requires Inspection')
                              : formatIqd(l.lineTotalIqd, locale)}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {catalogItem && (
                            <>
                              <button
                                type="button"
                                aria-label={`إنقاص ${l.name}`}
                                onClick={() => adjustQty(catalogItem, -1)}
                                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-5 text-center font-mono text-xs font-bold tabular-nums">
                                {l.quantity}
                              </span>
                              <button
                                type="button"
                                aria-label={`زيادة ${l.name}`}
                                onClick={() => adjustQty(catalogItem, 1)}
                                className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-white"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                          <button
                            type="button"
                            aria-label={`حذف ${l.name}`}
                            onClick={() => handleRemoveCartItem(l.serviceItemId)}
                            className="flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              <div className="space-y-2 border-t border-slate-200 pt-3 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>{t('المجموع الفرعي', 'Subtotal')}</span>
                  <span className="font-mono tabular-nums">{formatIqd(summary.subtotalIqd, locale)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>{t('التوصيل', 'Delivery')}</span>
                  <span className="font-mono tabular-nums">
                    {summary.lines.length > 0 && summary.deliveryFeeIqd === 0
                      ? t('مجاني', 'Free')
                      : formatIqd(summary.deliveryFeeIqd, locale)}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-950">
                  <span>{t('الإجمالي', 'Total')}</span>
                  <span className="font-mono text-blue-700 tabular-nums">
                    {formatIqd(summary.totalIqd, locale)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setMobileCartOpen(false);
                  handlePrimaryAdvance();
                }}
                className="mt-4 min-h-[48px] w-full rounded-xl bg-blue-600 py-3 text-sm font-bold text-white"
              >
                {primaryActionLabel}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <CameraCaptureModal
        open={cameraModalOpen}
        onClose={() => setCameraModalOpen(false)}
        onCapture={(photo) => {
          if (bookingPhotos.length >= 6) {
            setPhotoError(t('الحد الأقصى 6 صور للملابس في الطلب الواحد', 'Maximum 6 garment photos'));
            return;
          }
          setBookingPhotos((prev) => [
            ...prev,
            {
              localId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              mimeType: photo.mimeType,
              base64Data: photo.base64Data,
              previewUrl: photo.base64Data,
              damageNotes: '',
            },
          ]);
        }}
      />
    </PageTransition>
  );
};
