import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Camera,
  CheckCircle2,
  Clock,
  FileDown,
  ImageDown,
  ImagePlus,
  Lock,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { CameraCaptureModal } from '../../components/CameraCaptureModal.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { QrCodeCanvas } from '../../components/QrCodeCanvas.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import {
  calculateLoyaltyPointsEarned,
  computeTurnaroundSchedule,
  EXPRESS_24H_SURCHARGE_IQD,
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
} from '../../utils/domainRules.ts';
import {
  buildFullOrderWhatsAppMessage,
  downloadReceiptAsPng,
} from '../../utils/receiptExport.ts';

interface ServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  imageUrl: string | null;
  basePriceIqd: number;
  estimatedHours: number;
}

interface ServiceItemRow {
  id: number;
  serviceId: number;
  nameAr: string;
  nameEn: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
  unitLabelAr: string;
  imageUrl: string | null;
  priceIqd: number;
}

interface CategoryRow {
  id: number;
  categoryCode: string;
  nameAr: string;
}

interface BuildingRow {
  id: number;
  categoryId: number;
  buildingCode: string;
  totalFloors: number;
}

interface ApartmentRow {
  id: number;
  floorNumber: number;
  apartmentNumber: string;
}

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

interface UploadedBookingPhoto {
  localId: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
  previewUrl: string;
  damageNotes: string;
}

interface BookingResult {
  orderId: string;
  orderNumber: string;
  qrToken: string;
  status: string;
  paymentStatus: string;
  serviceMode: string;
  paymentMethod: string;
  urgencyTier: 'standard_48h' | 'express_24h';
  urgencyFeeIqd: number;
  turnaroundHours: number;
  expectedReadyAt: string;
  subtotalIqd: number;
  discountIqd: number;
  deliveryFeeIqd: number;
  totalIqd: number;
  paidIqd: number;
  remainingIqd: number;
  estimatedLoyaltyPoints: number;
  invoiceNumber: string;
  customerName: string;
  customerPhone: string;
  buildingCode: string;
  floorNumber: number;
  apartmentNumber: string;
  pickupCourierStatus?: string;
  pickupConfirmedByName?: string | null;
  locationVerified?: boolean;
  items: Array<{
    id: string;
    itemNameAr: string;
    itemNameEn?: string | null;
    quantity: number;
    unitPriceIqd: number;
    lineTotalIqd: number;
  }>;
  uploadedPhotosCount: number;
  createdAt: string;
  whatsappStatus: string;
}

export const BookingPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { actor, isStaff } = useAuth();
  const { siteConfig } = useSiteSettings();
  const [searchParams] = useSearchParams();
  const initialSvcParam = Number(searchParams.get('service')) || null;

  const [fullName, setFullName] = useState(actor?.fullName || '');
  const [phone, setPhone] = useState(actor?.phone || '');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | ''>('');
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | ''>('');
  const [selectedFloor, setSelectedFloor] = useState<number | ''>('');
  const [selectedApartmentId, setSelectedApartmentId] = useState<number | ''>('');
  const [residencyType, setResidencyType] = useState<'owner' | 'tenant'>('tenant');
  const [serviceMode, setServiceMode] = useState<'pickup_delivery' | 'direct_dropoff'>('pickup_delivery');
  const [paymentMethod, setPaymentMethod] = useState<'cash_on_delivery' | 'cash_at_store' | 'superqi' | 'zaincash'>('cash_on_delivery');
  const [isUrgent, setIsUrgent] = useState(false);
  const [pickupDate, setPickupDate] = useState('');
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [activeServiceTab, setActiveServiceTab] = useState<number | 'all'>(initialSvcParam || 'all');
  const [bookingPhotos, setBookingPhotos] = useState<UploadedBookingPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [geoLocation, setGeoLocation] = useState<{ lat: string; lng: string; accuracy: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const { data: portalSnapshot } = useQuery<PortalMeSnapshot>({
    queryKey: ['portal-me-booking'],
    enabled: Boolean(actor),
    queryFn: () => apiRequest<PortalMeSnapshot>('/api/portal/me', { requireAuthToken: true }),
  });

  const { data: catalog } = useQuery({
    queryKey: ['public-services'],
    queryFn: () =>
      apiRequest<{ services: ServiceRow[]; items: ServiceItemRow[] }>('/api/public/services'),
  });

  const { data: complexData } = useQuery({
    queryKey: ['public-complex'],
    queryFn: () =>
      apiRequest<{ categories: CategoryRow[]; buildings: BuildingRow[] }>('/api/public/complex'),
  });

  const lockedAddress = !isStaff ? portalSnapshot?.addresses?.[0] ?? null : null;
  const isIdentityLocked = Boolean(actor && !isStaff && portalSnapshot?.customer && lockedAddress);

  useEffect(() => {
    if (!portalSnapshot?.customer) return;
    if (!isStaff) {
      setFullName(portalSnapshot.customer.fullName);
      setPhone(portalSnapshot.customer.primaryPhone);
    }
    if (lockedAddress && !isStaff) {
      setSelectedCategoryId(lockedAddress.categoryId);
      setSelectedBuildingId(lockedAddress.buildingId);
      setSelectedFloor(lockedAddress.floorNumber);
      setSelectedApartmentId(lockedAddress.apartmentId);
      setResidencyType(lockedAddress.residencyType === 'owner' ? 'owner' : 'tenant');
    }
  }, [portalSnapshot, lockedAddress, isStaff]);

  const { data: buildingDetails } = useQuery({
    queryKey: ['public-building-apts', selectedBuildingId],
    enabled: Boolean(selectedBuildingId),
    queryFn: () =>
      apiRequest<{ floors: Array<{ floorNumber: number }>; apartments: ApartmentRow[] }>(
        `/api/public/complex/buildings/${selectedBuildingId}/apartments`,
      ),
  });

  const buildingsInCat = useMemo(() => {
    const all = complexData?.buildings ?? [];
    if (!selectedCategoryId) return all;
    return all.filter((b) => b.categoryId === selectedCategoryId);
  }, [complexData?.buildings, selectedCategoryId]);

  const apartmentsOnFloor = useMemo(() => {
    const all = buildingDetails?.apartments ?? [];
    if (!selectedFloor) return [];
    return all.filter((a) => a.floorNumber === selectedFloor);
  }, [buildingDetails?.apartments, selectedFloor]);

  const serviceById = useMemo(
    () => new Map((catalog?.services ?? []).map((s) => [s.id, s])),
    [catalog?.services],
  );

  const visibleItems = useMemo(() => {
    const all = catalog?.items ?? [];
    if (activeServiceTab === 'all') return all;
    return all.filter((i) => i.serviceId === activeServiceTab);
  }, [catalog?.items, activeServiceTab]);

  const selectedLines = useMemo(() => {
    const all = catalog?.items ?? [];
    return all
      .filter((item) => (quantities[item.id] ?? 0) > 0)
      .map((item) => ({
        serviceId: item.serviceId,
        serviceItemId: item.id,
        name: locale === 'ar' ? item.nameAr : item.nameEn,
        quantity: quantities[item.id],
        unitPriceIqd: item.priceIqd,
        lineTotal: quantities[item.id] * item.priceIqd,
      }));
  }, [catalog?.items, quantities, locale]);

  const subtotal = selectedLines.reduce((s, l) => s + l.lineTotal, 0);
  const deliveryFee = serviceMode === 'pickup_delivery' && subtotal > 0 && subtotal < 25000 ? 2000 : 0;
  const urgencyFee = selectedLines.length > 0 && isUrgent ? EXPRESS_24H_SURCHARGE_IQD : 0;
  const total = subtotal + deliveryFee + urgencyFee;
  const estimatedPoints = calculateLoyaltyPointsEarned(total);
  const turnaroundPreview = computeTurnaroundSchedule(new Date(), isUrgent);

  const bookMutation = useMutation({
    mutationFn: (payload: Record<string, unknown>) =>
      apiRequest<BookingResult>('/api/public/bookings', {
        method: 'POST',
        requireAuthToken: Boolean(actor),
        body: JSON.stringify(payload),
      }),
    onSuccess: (res) => {
      setConfirmation(res);
      setFormError(null);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const adjustQty = (itemId: number, delta: number) => {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[itemId] ?? 0) + delta);
      return { ...prev, [itemId]: next };
    });
  };

  const handleGarmentPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setPhotoError(null);

    if (bookingPhotos.length + files.length > 6) {
      setPhotoError(t('الحد الأقصى 6 صور للملابس في الطلب الواحد', 'Maximum 6 garment photos per booking'));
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
              mimeType: file.type as UploadedBookingPhoto['mimeType'],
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
            'تعذر الوصول إلى الموقع. يرجى تفعيل GPS والسماح للمتصفح بالوصول إلى الموقع بدقة.',
            'Failed to verify location. Please allow high-accuracy GPS permission.',
          ),
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!selectedApartmentId) {
      setFormError(
        t(
          'يرجى تحديد الفئة والبناية والطابق والشقة في مجمع دار السلام.',
          'Please choose your Dar Al-Salam building, floor, and apartment.',
        ),
      );
      return;
    }
    if (selectedLines.length === 0) {
      setFormError(
        t('اختر قطعة أو خدمة واحدة على الأقل.', 'Please select at least one garment or service item.'),
      );
      return;
    }
    if ((paymentMethod === 'superqi' || paymentMethod === 'zaincash') && !geoLocation) {
      setFormError(
        t(
          'لتفعيل الدفع الإلكتروني (SuperQi / ZainCash)، يرجى الضغط على "تفعيل وتحديد الموقع بدقة" أولاً.',
          'Please verify your precise GPS location first to enable SuperQi or ZainCash e-payment.',
        ),
      );
      return;
    }

    bookMutation.mutate({
      fullName,
      phone,
      apartmentId: Number(selectedApartmentId),
      residencyType,
      serviceMode,
      paymentMethod,
      isUrgent,
      customerLat: geoLocation?.lat ?? null,
      customerLng: geoLocation?.lng ?? null,
      locationAccuracyM: geoLocation?.accuracy ?? null,
      pickupScheduledAt: pickupDate || undefined,
      notes: notes || undefined,
      items: selectedLines.map((l) => ({
        serviceId: l.serviceId,
        serviceItemId: l.serviceItemId,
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
    const trackUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/track/${confirmation.orderNumber}`
        : `https://ghayma.iq/track/${confirmation.orderNumber}`;

    const fullWaMessage = buildFullOrderWhatsAppMessage({
      order: confirmation,
      customer: {
        fullName: confirmation.customerName,
        primaryPhone: confirmation.customerPhone,
      },
      apartment: {
        buildingCode: confirmation.buildingCode,
        floorNumber: confirmation.floorNumber,
        apartmentNumber: confirmation.apartmentNumber,
      },
      items: confirmation.items,
    });

    const normalizedDigits = (() => {
      const raw = confirmation.customerPhone.replace(/[^0-9]/g, '');
      if (raw.startsWith('07')) return `964${raw.slice(1)}`;
      return raw;
    })();
    const waShareHref = `https://wa.me/${normalizedDigits}?text=${encodeURIComponent(fullWaMessage)}`;

    const handleDownloadPng = async () => {
      setExportingPng(true);
      try {
        await downloadReceiptAsPng({
          order: confirmation,
          customer: {
            fullName: confirmation.customerName,
            primaryPhone: confirmation.customerPhone,
          },
          apartment: {
            buildingCode: confirmation.buildingCode,
            floorNumber: confirmation.floorNumber,
            apartmentNumber: confirmation.apartmentNumber,
          },
          items: confirmation.items,
          trackUrl,
          brandNameAr: siteConfig.brandNameAr,
          supportPhone: siteConfig.supportPhone,
          logoUrl: siteConfig.logoUrl,
        });
      } finally {
        setExportingPng(false);
      }
    };

    return (
      <PageTransition className="mx-auto max-w-3xl px-4 py-10 sm:px-6 print:max-w-none print:p-0">
        {/* Success banner + Export Controls (hidden on print) */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 print:hidden">
          <div className="flex items-center gap-3">
            <CheckCircle2 className="h-7 w-7 shrink-0 text-emerald-600" />
            <div>
              <h1 className="text-base font-bold text-slate-950">
                {t('تم تأكيد حجزك وإصدار الوصل الرسمي', 'Booking Confirmed — Official Receipt Issued')}
              </h1>
              <p className="text-xs text-slate-600">
                {confirmation.uploadedPhotosCount > 0
                  ? t(
                      `تم توثيق ${confirmation.uploadedPhotosCount} صور للملابس ضمن الطلب`,
                      `${confirmation.uploadedPhotosCount} garment photos attached`,
                    )
                  : t('يمكنك طباعة الوصل أو تحميله كصورة أو PDF أو إرساله عبر واتساب', 'Print, save as PDF/PNG image, or share via WhatsApp')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
            >
              <ImageDown className="h-4 w-4 text-blue-600" />
              <span>{exportingPng ? t('جارٍ الحفظ...', 'Saving...') : t('تحميل كصورة PNG', 'Download PNG')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FileDown className="h-4 w-4" />
              <Printer className="h-4 w-4" />
              <span>{t('طباعة / حفظ PDF', 'Print / Save PDF')}</span>
            </button>
            <a
              href={waShareHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{t('إرسال واتساب', 'WhatsApp')}</span>
            </a>
          </div>
        </div>

        {/* Full Branded Receipt Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-xs print:border-0 print:shadow-none">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
            <div>
              <BrandMark />
              <p className="mt-2 text-xs text-slate-500">
                {locale === 'ar' ? siteConfig.addressAr : siteConfig.addressEn}
              </p>
              <p dir="ltr" className="inline-block font-mono text-xs text-slate-500 tabular-nums">
                {siteConfig.supportPhone}
              </p>
            </div>
            <div className="text-end">
              <p className="text-xs font-semibold text-slate-500">{t('وصل حجز رسمي', 'OFFICIAL BOOKING RECEIPT')}</p>
              <p className="mt-0.5 font-mono text-xl font-bold text-blue-700">{confirmation.orderNumber}</p>
              <p className="font-mono text-xs text-slate-500">{confirmation.invoiceNumber}</p>
              <p className="mt-0.5 text-[11px] text-slate-400">
                {formatBaghdadDateTime(confirmation.createdAt, locale)}
              </p>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs font-semibold text-blue-900">
            <Truck className="h-4 w-4 shrink-0 text-blue-700" />
            <span>
              {getPickupCourierMessage(
                confirmation.pickupCourierStatus,
                confirmation.pickupConfirmedByName,
                locale,
                confirmation.serviceMode,
              )}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 rounded-xl border border-slate-100 bg-slate-50 p-4 text-xs sm:grid-cols-2">
            <div>
              <p className="font-semibold text-slate-500">{t('بيانات العميل والشقة', 'Customer & Apartment')}</p>
              <p className="mt-1 text-sm font-bold text-slate-950">{confirmation.customerName}</p>
              <p dir="ltr" className="inline-block font-mono text-slate-700 tabular-nums">
                {confirmation.customerPhone}
              </p>
              <p className="mt-1 font-semibold text-slate-800 tabular-nums">
                {t(
                  `مجمع دار السلام · بناية ${confirmation.buildingCode} · الطابق ${confirmation.floorNumber} · شقة ${confirmation.apartmentNumber}`,
                  `Dar Al-Salam · Bldg ${confirmation.buildingCode} · Fl ${confirmation.floorNumber} · Apt ${confirmation.apartmentNumber}`,
                )}
              </p>
            </div>
            <div className="sm:text-end">
              <p className="font-semibold text-slate-500">{t('موعد الاستلام / الجاهزية', 'Turnaround & Ready Time')}</p>
              <p
                className={`mt-1 inline-flex items-center gap-1.5 text-sm font-bold ${
                  confirmation.urgencyTier === 'express_24h' ? 'text-amber-700' : 'text-blue-700'
                }`}
              >
                <Clock className="h-4 w-4" />
                <span>
                  {confirmation.urgencyTier === 'express_24h'
                    ? t('طلب مستعجل خلال 24 ساعة', 'Express 24-Hour Service')
                    : t('التجهيز القياسي خلال 48 ساعة', 'Standard 48-Hour Service')}
                </span>
              </p>
              <p className="mt-1 font-mono text-xs text-slate-800 tabular-nums">
                {formatBaghdadDateTime(confirmation.expectedReadyAt, locale)}
              </p>
              <p className="mt-1 text-slate-600">
                {t('حالة الدفع:', 'Payment:')} {t('غير مدفوع (عند التحصيل)', 'Unpaid (Pending Collection)')}
              </p>
            </div>
          </div>

          {/* Complete Itemized Table */}
          <table className="mt-6 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2.5 text-start font-semibold">{t('القطعة / الخدمة', 'Garment / Service')}</th>
                <th className="px-3 py-2.5 text-center font-semibold">{t('الكمية', 'Qty')}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t('سعر الوحدة', 'Unit')}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t('المجموع', 'Total')}</th>
              </tr>
            </thead>
            <tbody>
              {confirmation.items.map((item) => (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    {locale === 'ar' ? item.itemNameAr : item.itemNameEn || item.itemNameAr}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono tabular-nums">{item.quantity}</td>
                  <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                    {formatIqd(item.unitPriceIqd, locale)}
                  </td>
                  <td className="px-3 py-2.5 text-end font-mono font-bold tabular-nums">
                    {formatIqd(item.lineTotalIqd, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* QR + Financial Totals */}
          <div className="mt-6 flex flex-col items-start justify-between gap-6 border-t border-slate-200 pt-5 sm:flex-row sm:items-end">
            <div className="flex items-center gap-3">
              <QrCodeCanvas value={trackUrl} size={120} />
              <div className="text-xs text-slate-600">
                <p className="font-bold text-slate-900">{t('رمز التتبع السريع', 'Instant QR Tracking')}</p>
                <p className="mt-0.5 font-mono text-slate-500">{confirmation.orderNumber}</p>
                <p className="mt-1 text-[11px] text-teal-700 font-semibold">
                  {t(
                    `نقاط الولاء عند السداد: +${confirmation.estimatedLoyaltyPoints} نقطة`,
                    `Loyalty on payment: +${confirmation.estimatedLoyaltyPoints} pts`,
                  )}
                </p>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-2 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{t('المجموع الفرعي', 'Subtotal')}</span>
                <span className="font-mono tabular-nums">{formatIqd(confirmation.subtotalIqd, locale)}</span>
              </div>
              {confirmation.deliveryFeeIqd > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{t('رسوم التوصيل', 'Delivery Fee')}</span>
                  <span className="font-mono tabular-nums">{formatIqd(confirmation.deliveryFeeIqd, locale)}</span>
                </div>
              )}
              {confirmation.urgencyFeeIqd > 0 && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>{t('رسوم الاستعجال (24 ساعة)', 'Express 24h Fee')}</span>
                  <span className="font-mono tabular-nums">{formatIqd(confirmation.urgencyFeeIqd, locale)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-950">
                <span>{t('الإجمالي المستحق', 'Total Due')}</span>
                <span className="font-mono text-blue-700 tabular-nums">{formatIqd(confirmation.totalIqd, locale)}</span>
              </div>
            </div>
          </div>

          <p className="mt-6 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
            {t(
              'شكراً لاختياركم غيمة لوندري — غيمة | عناية فائقة بملابسكم في مجمع دار السلام',
              'Thank you for choosing Ghayma Laundry — Ghayma | Dar Al-Salam Complex',
            )}
          </p>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3 print:hidden">
          <Link
            to={`/track/${confirmation.orderNumber}`}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            {t('تتبع حالة الطلب', 'Track Order')}
          </Link>
          <button
            type="button"
            onClick={() => {
              setConfirmation(null);
              setQuantities({});
              setBookingPhotos([]);
            }}
            className="rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-medium text-slate-700"
          >
            {t('حجز طلب جديد', 'New Booking')}
          </button>
        </div>
      </PageTransition>
    );
  }

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-slate-950">{t('احجز خدمة غسيل وتوصيل', 'Book Laundry & Pickup')}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {t(
            'اختر الخدمات والقطع بالصور، وارفق صوراً لملابسك للتوثيق مع تحديد موعد التسليم (48 ساعة قياسي أو 24 ساعة مستعجل).',
            'Select services with photos, optionally attach photos of your garments, and choose standard 48h or express 24h delivery.',
          )}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-8">
          {/* Step 1: Garments & Services with Photos */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-950">
              01. {t('اختيار الخدمة والقطع', 'Select Garments & Services')}
            </h2>

            {/* Service Visual Filter Tabs */}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveServiceTab('all')}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  activeServiceTab === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                }`}
              >
                {t('جميع الخدمات', 'All Services')}
              </button>
              {(catalog?.services ?? []).map((svc) => (
                <button
                  key={svc.id}
                  type="button"
                  onClick={() => setActiveServiceTab(svc.id)}
                  className={`inline-flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors ${
                    activeServiceTab === svc.id
                      ? 'bg-blue-600 text-white'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {svc.imageUrl && (
                    <img
                      src={svc.imageUrl}
                      alt={svc.nameAr}
                      className="h-6 w-6 rounded-md object-cover"
                    />
                  )}
                  <span>{locale === 'ar' ? svc.nameAr : svc.nameEn}</span>
                </button>
              ))}
            </div>

            <div className="mt-5 divide-y divide-slate-100">
              {visibleItems.map((item) => {
                const qty = quantities[item.id] ?? 0;
                const parentSvc = serviceById.get(item.serviceId);
                const thumbSrc = item.imageUrl || parentSvc?.imageUrl || null;
                return (
                  <div key={item.id} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="flex items-center gap-3.5">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={locale === 'ar' ? item.nameAr : item.nameEn}
                          className="h-14 w-14 shrink-0 rounded-xl border border-slate-200 object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-400">
                          غ
                        </div>
                      )}
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {locale === 'ar' ? item.nameAr : item.nameEn}
                        </p>
                        {(locale === 'ar' ? item.descriptionAr : item.descriptionEn) && (
                          <p className="mt-0.5 text-xs text-slate-600">
                            {locale === 'ar' ? item.descriptionAr : item.descriptionEn}
                          </p>
                        )}
                        {parentSvc && (
                          <p className="text-[11px] text-slate-500">
                            {locale === 'ar' ? parentSvc.nameAr : parentSvc.nameEn}
                          </p>
                        )}
                        <p className="mt-0.5 font-mono text-xs font-semibold text-blue-700 tabular-nums">
                          {formatIqd(item.priceIqd, locale)} / {item.unitLabelAr}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={`إنقاص ${item.nameAr}`}
                        onClick={() => adjustQty(item.id, -1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-8 text-center font-mono text-sm font-semibold tabular-nums">
                        {qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`زيادة ${item.nameAr}`}
                        onClick={() => adjustQty(item.id, 1)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Step 2: Turnaround Speed (48h Default vs 24h Express +2,000 IQD) & Customer Garment Photos */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
            <div>
              <h2 className="text-lg font-bold text-slate-950">
                02. {t('موعد التسليم وصور توثيق الملابس', 'Delivery Speed & Garment Photos')}
              </h2>

              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setIsUrgent(false)}
                  className={`flex items-start gap-3 rounded-xl border p-4 text-start transition-colors ${
                    !isUrgent
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Clock className={`mt-0.5 h-5 w-5 shrink-0 ${!isUrgent ? 'text-blue-600' : 'text-slate-400'}`} />
                  <div>
                    <p className="text-sm font-bold text-slate-950">
                      {t('التجهيز القياسي — بعد 48 ساعة', 'Standard Turnaround — 48 Hours')}
                    </p>
                    <p className="mt-1 text-xs text-slate-600">
                      {t('بدون رسوم إضافية (مشمول في السعر)', 'No extra charge (included)')}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setIsUrgent(true)}
                  className={`flex items-start gap-3 rounded-xl border p-4 text-start transition-colors ${
                    isUrgent
                      ? 'border-amber-600 bg-amber-50/80'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <Zap className={`mt-0.5 h-5 w-5 shrink-0 ${isUrgent ? 'text-amber-600' : 'text-slate-400'}`} />
                  <div>
                    <p className="text-sm font-bold text-slate-950">
                      {t('طلب مستعجل — خلال 24 ساعة', 'Express Urgent — 24 Hours')}
                    </p>
                    <p className="mt-1 font-mono text-xs font-semibold text-amber-700 tabular-nums">
                      +{formatIqd(EXPRESS_24H_SURCHARGE_IQD, locale)} {t('على الإجمالي', 'surcharge')}
                    </p>
                  </div>
                </button>
              </div>
              <p className="mt-2.5 text-xs text-slate-500">
                {t('موعد الجاهزية التقديري:', 'Estimated Ready At:')}{' '}
                <strong className="font-mono text-slate-800">
                  {formatBaghdadDateTime(turnaroundPreview.expectedReadyAt, locale)}
                </strong>
              </p>
            </div>

            {/* Customer Garment Photo Upload */}
            <div className="border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-950">
                    <Camera className="h-4 w-4 text-blue-600" />
                    <span>{t('رفع صور الملابس قبل الحجز (اختياري لرفع الجودة)', 'Upload Garment Photos (Optional)')}</span>
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {t(
                      'مثلاً: عند حجز دشداشة أو قطعة حساسة يمكنك إرفاق صورتها لتوثيق حالتها وزيادة جودة المعالجة.',
                      'e.g., upload a photo of your thobe or delicate garment for quality inspection.',
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraModalOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    <span>{t('التقاط صورة بالكاميرا', 'Take Photo')}</span>
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800">
                    <ImagePlus className="h-3.5 w-3.5" />
                    <span>{t('اختيار من الصور', 'Photo Library')}</span>
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={handleGarmentPhotoUpload}
                    />
                  </label>
                </div>
              </div>

              {photoError && <p className="mt-2 text-xs text-red-600">{photoError}</p>}

              {bookingPhotos.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {bookingPhotos.map((ph) => (
                    <div key={ph.localId} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
                      <img
                        src={ph.previewUrl}
                        alt="Garment preview"
                        className="h-16 w-16 shrink-0 rounded-lg object-cover border border-slate-100"
                      />
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <input
                          value={ph.damageNotes}
                          onChange={(e) =>
                            setBookingPhotos((prev) =>
                              prev.map((x) =>
                                x.localId === ph.localId ? { ...x, damageNotes: e.target.value } : x,
                              ),
                            )
                          }
                          placeholder={t('وصف القطعة (مثال: دشداشة بيضاء)', 'Note (e.g. White Thobe)')}
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1 text-xs focus:border-blue-600 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setBookingPhotos((prev) => prev.filter((x) => x.localId !== ph.localId))
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600 hover:underline"
                        >
                          <Trash2 className="h-3 w-3" />
                          <span>{t('حذف الصورة', 'Remove')}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Step 3: Dar Al-Salam Address (Locked for Logged-In Apartment Customers) */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-950">
                03. {t('بيانات العميل والشقة (مجمع دار السلام)', 'Customer & Dar Al-Salam Apartment')}
              </h2>
              {isIdentityLocked && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-800">
                  <Lock className="h-3.5 w-3.5" />
                  <span>{t('مقفل تلقائياً حسب بيانات الشقة المسجلة', 'Locked to Registered Apartment Account')}</span>
                </span>
              )}
            </div>

            {isIdentityLocked && (
              <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
                {t(
                  'تم ربط اسمك ورقم هاتفك والبناية والطابق والشقة تلقائياً بحساب الشقة المعتمد من الإدارة ولا يمكن تغييرها من شاشة الحجز.',
                  'Your name, phone, building, floor, and apartment are automatically bound to your verified apartment account and cannot be altered.',
                )}
              </p>
            )}

            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('الاسم الكامل', 'Full Name')}</label>
                <input
                  required
                  readOnly={isIdentityLocked}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={`mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none ${
                    isIdentityLocked ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                  }`}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('رقم الهاتف', 'Phone Number')}</label>
                <input
                  required
                  readOnly={isIdentityLocked}
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0770 000 0000"
                  className={`mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono focus:border-blue-600 focus:outline-none ${
                    isIdentityLocked ? 'bg-slate-100 text-slate-700 cursor-not-allowed' : ''
                  }`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('فئة البناية (A–E)', 'Building Category')}</label>
                <select
                  disabled={isIdentityLocked}
                  value={selectedCategoryId}
                  onChange={(e) => {
                    setSelectedCategoryId(e.target.value ? Number(e.target.value) : '');
                    setSelectedBuildingId('');
                    setSelectedFloor('');
                    setSelectedApartmentId('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">{t('اختر الفئة', 'Choose Category')}</option>
                  {(complexData?.categories ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.nameAr}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('رمز البناية', 'Building Code')}</label>
                <select
                  required
                  disabled={isIdentityLocked}
                  value={selectedBuildingId}
                  onChange={(e) => {
                    setSelectedBuildingId(e.target.value ? Number(e.target.value) : '');
                    setSelectedFloor('');
                    setSelectedApartmentId('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">{t('اختر البناية', 'Choose Building')}</option>
                  {buildingsInCat.map((b) => (
                    <option key={b.id} value={b.id}>{b.buildingCode} ({b.totalFloors} طابق)</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('الطابق (من الأعلى للأسفل)', 'Floor')}</label>
                <select
                  required
                  disabled={isIdentityLocked || !selectedBuildingId}
                  value={selectedFloor}
                  onChange={(e) => {
                    setSelectedFloor(e.target.value ? Number(e.target.value) : '');
                    setSelectedApartmentId('');
                  }}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">{t('اختر الطابق', 'Choose Floor')}</option>
                  {(buildingDetails?.floors ?? []).map((f) => (
                    <option key={f.floorNumber} value={f.floorNumber}>
                      {t(`الطابق ${f.floorNumber}`, `Floor ${f.floorNumber}`)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('رقم الشقة', 'Apartment No.')}</label>
                <select
                  required
                  disabled={isIdentityLocked || !selectedFloor}
                  value={selectedApartmentId}
                  onChange={(e) => setSelectedApartmentId(e.target.value ? Number(e.target.value) : '')}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-mono disabled:bg-slate-100 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">{t('اختر الشقة', 'Choose Apartment')}</option>
                  {apartmentsOnFloor.map((a) => (
                    <option key={a.id} value={a.id}>{a.apartmentNumber}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('نوع السكن', 'Residency')}</label>
                <select
                  disabled={isIdentityLocked}
                  value={residencyType}
                  onChange={(e) => setResidencyType(e.target.value as 'owner' | 'tenant')}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100 disabled:text-slate-700 focus:border-blue-600 focus:outline-none"
                >
                  <option value="tenant">{t('مستأجر', 'Tenant')}</option>
                  <option value="owner">{t('مالك', 'Owner')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('طريقة الاستلام', 'Service Mode')}</label>
                <select
                  value={serviceMode}
                  onChange={(e) => setServiceMode(e.target.value as 'pickup_delivery' | 'direct_dropoff')}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="pickup_delivery">{t('استلام وتوصيل بواسطة المندوب', 'Courier Pickup & Delivery')}</option>
                  <option value="direct_dropoff">{t('تسليم مباشر في المغسلة', 'Direct Drop-off at Store')}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('وقت استلام الملابس من الشقة (اختياري)', 'Preferred Pickup Time (Optional)')}</label>
                <input
                  type="datetime-local"
                  value={pickupDate}
                  onChange={(e) => setPickupDate(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('طريقة الدفع المفضلة', 'Payment Method')}</label>
                <select
                  value={paymentMethod}
                  onChange={(e) =>
                    setPaymentMethod(
                      e.target.value as 'cash_on_delivery' | 'cash_at_store' | 'superqi' | 'zaincash',
                    )
                  }
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                >
                  <option value="cash_on_delivery">{t('نقداً عند الاستلام / التسليم', 'Cash on Delivery')}</option>
                  <option value="cash_at_store">{t('نقداً داخل المغسلة', 'Cash at Store')}</option>
                  <option value="superqi">{t('SuperQi (يتطلب تفعيل الموقع)', 'SuperQi (Requires GPS)')}</option>
                  <option value="zaincash">{t('ZainCash (يتطلب تفعيل الموقع)', 'ZainCash (Requires GPS)')}</option>
                </select>
              </div>

              {/* Precise GPS Location Verification Card for E-Payment & Pickup Accuracy */}
              <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
                      <MapPin className="h-4 w-4 text-blue-600" />
                      <span>
                        {t(
                          'تفعيل وتحديد الموقع الجغرافي بدقة (GPS)',
                          'Precise Geolocation Verification (GPS)',
                        )}
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-600">
                      {t(
                        'مطلوب لتفعيل خيارات الدفع الإلكتروني (SuperQi / ZainCash) ولتحسين دقة وصول المندوب إلى شقتك.',
                        'Required to activate SuperQi / ZainCash electronic payments and guide the courier accurately.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={geoBusy}
                    onClick={detectPreciseLocation}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${
                      geoLocation
                        ? 'border border-emerald-300 bg-emerald-50 text-emerald-800'
                        : 'bg-blue-600 text-white hover:bg-blue-700'
                    }`}
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    <span>
                      {geoBusy
                        ? t('جاري تحديد الموقع بدقة...', 'Locating...')
                        : geoLocation
                          ? t(`تم التحقق (±${geoLocation.accuracy}م)`, `Verified (±${geoLocation.accuracy}m)`)
                          : t('تفعيل وتحديد الموقع بدقة', 'Verify Precise Location')}
                    </span>
                  </button>
                </div>
                {geoLocation && (
                  <p dir="ltr" className="mt-2 font-mono text-[11px] text-emerald-700">
                    GPS: {geoLocation.lat}, {geoLocation.lng} (±{geoLocation.accuracy}m)
                  </p>
                )}
                {geoError && <p className="mt-2 text-xs text-red-600">{geoError}</p>}
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700">{t('ملاحظات حول الملابس أو البقع', 'Garment Notes')}</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
          </section>
        </div>

        {/* Sticky Order Summary */}
        <aside className="lg:col-span-4">
          <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-6">
            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <ShoppingBag className="h-5 w-5 text-blue-600" />
              <h2 className="text-base font-bold text-slate-950">{t('ملخص الحجز', 'Booking Summary')}</h2>
            </div>

            {selectedLines.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                {t('لم تقم بإضافة أي قطع بعد', 'No items added yet')}
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 py-2 text-xs">
                {selectedLines.map((l) => (
                  <li key={l.serviceItemId} className="flex items-center justify-between py-2.5">
                    <span>
                      {l.name} × <strong className="font-mono tabular-nums">{l.quantity}</strong>
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {formatIqd(l.lineTotal, locale)}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 border-t border-slate-200 pt-4 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>{t('المجموع الفرعي', 'Subtotal')}</span>
                <span className="font-mono tabular-nums">{formatIqd(subtotal, locale)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>{t('رسوم التوصيل', 'Delivery Fee')}</span>
                <span className="font-mono tabular-nums">{formatIqd(deliveryFee, locale)}</span>
              </div>
              {isUrgent && (
                <div className="flex justify-between font-semibold text-amber-700">
                  <span>{t('استعجال (24 ساعة)', 'Express 24h Fee')}</span>
                  <span className="font-mono tabular-nums">+{formatIqd(urgencyFee, locale)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold text-slate-950">
                <span>{t('الإجمالي', 'Total')}</span>
                <span className="font-mono tabular-nums text-blue-700">{formatIqd(total, locale)}</span>
              </div>
              {estimatedPoints > 0 && (
                <div className="flex justify-between rounded-lg bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800">
                  <span>{t('نقاط ولاء متوقعة', 'Est. Loyalty Points')}</span>
                  <span className="font-mono tabular-nums">+{estimatedPoints}</span>
                </div>
              )}
            </div>

            {formError && (
              <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {formError}
              </p>
            )}

            <button
              type="submit"
              disabled={bookMutation.isPending}
              className="mt-5 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {bookMutation.isPending ? t('جاري تأكيد الحجز...', 'Submitting...') : t('تأكيد الحجز وإصدار الوصل', 'Confirm Booking & Issue Receipt')}
            </button>
          </div>
        </aside>
      </form>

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
