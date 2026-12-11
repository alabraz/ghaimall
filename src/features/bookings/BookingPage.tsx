import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  ImageDown,
  ImagePlus,
  MapPin,
  MessageCircle,
  Minus,
  Plus,
  Printer,
  ShoppingBag,
  Sparkles,
  Trash2,
  Truck,
  Zap,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { CameraCaptureModal } from '../../components/CameraCaptureModal.tsx';
import { PageTransition, StepTransition } from '../../components/MotionPrimitives.tsx';
import { QrCodeCanvas } from '../../components/QrCodeCanvas.tsx';
import { VisualLocationSelector } from '../../components/VisualLocationSelector.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { fetchPublicServicesCatalog } from '../../lib/publicCatalog.ts';
import { useAuth } from '../../lib/authContext.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import {
  buildAdminBookingWhatsAppMessage,
  buildWaMeUrl,
  BUSINESS_WHATSAPP_LOCAL,
  calculateLoyaltyPointsEarned,
  computeTurnaroundSchedule,
  evaluateBookability,
  EXPRESS_24H_SURCHARGE_IQD,
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
  getPricingMethodLabel,
  resolveCatalogItemVisual,
  type AvailabilitySnapshot,
  type CatalogMediaAssetLite,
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
  pricingMethod: string;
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
  pricingMethod?: string | null;
  requiresFabric?: boolean;
  requiresDimensions?: boolean;
  requiresWeight?: boolean;
  imageUrl: string | null;
  priceIqd: number;
}

interface FabricRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  category: string;
  careNotesAr?: string | null;
}

interface ItemFabricLink {
  serviceItemId: number;
  fabricId: number;
  isRequired: boolean;
  priceDeltaIqd: number;
  isActive?: boolean;
}

interface AvailabilityRow extends AvailabilitySnapshot {
  entityType: 'service' | 'item';
  entityId: number;
}

interface CategoryRow {
  id: number;
  categoryCode: string;
  nameAr: string;
  nameEn?: string;
  actualBuildingsCount?: number;
  actualApartmentsCount?: number;
  maxFloors?: number;
  totalBuildings?: number;
  totalFloorsMin?: number;
  totalFloorsMax?: number;
}

interface BuildingRow {
  id: number;
  categoryId: number;
  buildingCode: string;
  totalFloors: number;
  totalApartments: number;
}

interface ApartmentRow {
  id: number;
  floorNumber: number;
  apartmentNumber: string;
  unitSequence?: number;
  isOccupied?: boolean;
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

interface ItemSelectionConfig {
  fabricId?: number;
  weightKg?: number;
  lengthM?: number;
  widthM?: number;
  areaSqm?: number;
  notes?: string;
}

interface BusinessWhatsappResult {
  targetNumber: string;
  targetIntl: string;
  waMeUrl: string;
  messageText: string;
  status: string;
  dispatched: boolean;
  requiresUserSend: boolean;
  error?: string | null;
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
    fabricNameAr?: string | null;
    pricingMethod?: string | null;
    unitLabelAr?: string | null;
    attributesSummary?: string | null;
    notes?: string | null;
    quantity: number;
    unitPriceIqd: number;
    lineTotalIqd: number;
  }>;
  uploadedPhotosCount: number;
  createdAt: string;
  whatsappStatus: string;
  businessWhatsapp?: BusinessWhatsappResult | null;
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
  const [searchParams] = useSearchParams();
  const initialSvcParam = Number(searchParams.get('service')) || null;

  const [bookingStep, setBookingStep] = useState<1 | 2 | 3>(1);
  const [draftEpoch, setDraftEpoch] = useState(1);
  const idempotencyKey = useMemo(() => generateClientIdempotencyKey(), [draftEpoch]);

  const [fullName, setFullName] = useState(actor?.fullName || '');
  const [phone, setPhone] = useState(actor?.phone || '');
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | ''>('');
  const [selectedBuildingId, setSelectedBuildingId] = useState<number | ''>('');
  const [selectedFloor, setSelectedFloor] = useState<number | ''>('');
  const [selectedApartmentId, setSelectedApartmentId] = useState<number | ''>('');
  const [residencyType, setResidencyType] = useState<'owner' | 'tenant'>('tenant');
  const [serviceMode, setServiceMode] = useState<'pickup_delivery' | 'direct_dropoff'>('pickup_delivery');
  const [paymentMethod, setPaymentMethod] = useState<'cash_on_delivery' | 'cash_at_store'>('cash_on_delivery');
  const [isUrgent, setIsUrgent] = useState(false);
  const [pickupDate, setPickupDate] = useState('');
  const [notes, setNotes] = useState('');
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [itemConfigs, setItemConfigs] = useState<Record<number, ItemSelectionConfig>>({});
  const [activeServiceTab, setActiveServiceTab] = useState<number | 'all'>(initialSvcParam || 'all');
  const [focusedItemId, setFocusedItemId] = useState<number | null>(null);
  const [bookingPhotos, setBookingPhotos] = useState<UploadedBookingPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [geoLocation, setGeoLocation] = useState<{ lat: string; lng: string; accuracy: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookingResult | null>(null);
  const [exportingPng, setExportingPng] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const NextArrow = locale === 'ar' ? ArrowLeft : ArrowRight;
  const PrevArrow = locale === 'ar' ? ArrowRight : ArrowLeft;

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
        categories: CategoryRow[];
        buildings: BuildingRow[];
        stats?: {
          categoriesCount: number;
          buildingsCount: number;
          totalFloorsCount: number;
          apartmentsCount: number;
        };
      }>('/api/public/complex'),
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

  const { data: buildingDetails, isFetching: apartmentsLoading } = useQuery({
    queryKey: ['public-building-apts', selectedBuildingId],
    enabled: Boolean(selectedBuildingId),
    queryFn: () =>
      apiRequest<{ floors: Array<{ floorNumber: number }>; apartments: ApartmentRow[] }>(
        `/api/public/complex/buildings/${selectedBuildingId}/apartments`,
      ),
  });

  const serviceById = useMemo(
    () => new Map((catalog?.services ?? []).map((s) => [s.id, s])),
    [catalog?.services],
  );

  const fabricById = useMemo(
    () => new Map((catalog?.fabrics ?? []).map((f) => [f.id, f])),
    [catalog?.fabrics],
  );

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

  const mediaAssets = catalog?.mediaAssets ?? [];

  const visibleItems = useMemo(() => {
    const all = catalog?.items ?? [];
    if (activeServiceTab === 'all') return all;
    return all.filter((i) => i.serviceId === activeServiceTab);
  }, [catalog?.items, activeServiceTab]);

  const activeServiceNotice = useMemo(() => {
    if (activeServiceTab === 'all') return null;
    const check = evaluateBookability({ service: svcAvailMap.get(activeServiceTab) ?? null });
    return !check.bookable || check.status === 'restricted' ? check : null;
  }, [activeServiceTab, svcAvailMap]);

  const selectedLines = useMemo(() => {
    const all = catalog?.items ?? [];
    return all
      .filter((item) => (quantities[item.id] ?? 0) > 0)
      .map((item) => {
        const qty = quantities[item.id];
        const parentSvc = serviceById.get(item.serviceId);
        const cfg = itemConfigs[item.id] ?? {};
        const pricingMethod = item.pricingMethod || parentSvc?.pricingMethod || 'per_piece';
        const isInspection = pricingMethod === 'inspection';
        const linked = (catalog?.itemFabrics ?? []).filter(
          (l) => l.serviceItemId === item.id && l.isActive !== false,
        );
        const fabricLink = cfg.fabricId ? linked.find((l) => l.fabricId === cfg.fabricId) : undefined;
        const fabricDelta = fabricLink?.priceDeltaIqd ?? 0;
        const chosenFabric = cfg.fabricId ? fabricById.get(cfg.fabricId) : undefined;

        const visual = resolveCatalogItemVisual({
          serviceId: item.serviceId,
          serviceItemId: item.id,
          fabricId: cfg.fabricId ?? null,
          assets: mediaAssets,
          itemImageUrl: item.imageUrl,
          serviceImageUrl: parentSvc?.imageUrl,
        });

        let measureMultiplier = 1;
        if (pricingMethod === 'per_kg' && cfg.weightKg) {
          measureMultiplier = cfg.weightKg;
        } else if (pricingMethod === 'per_sqm' && cfg.areaSqm) {
          measureMultiplier = cfg.areaSqm;
        } else if (pricingMethod === 'per_sqm' && cfg.lengthM && cfg.widthM) {
          measureMultiplier = cfg.lengthM * cfg.widthM;
        } else if (pricingMethod === 'per_linear_m' && cfg.lengthM) {
          measureMultiplier = cfg.lengthM;
        }

        const rawUnit = isInspection ? 0 : Math.max(0, item.priceIqd + fabricDelta);
        const effectiveUnit = isInspection ? 0 : Math.round(rawUnit * measureMultiplier);
        const lineTotal = isInspection ? 0 : Math.round(qty * measureMultiplier * rawUnit);

        const hasRequiredFabric =
          Boolean(item.requiresFabric) && linked.some((l) => l.isRequired);

        return {
          serviceId: item.serviceId,
          serviceItemId: item.id,
          name: locale === 'ar' ? item.nameAr : item.nameEn,
          quantity: qty,
          pricingMethod,
          isInspection,
          fabricId: cfg.fabricId,
          fabricName: chosenFabric ? (locale === 'ar' ? chosenFabric.nameAr : chosenFabric.nameEn) : null,
          hasRequiredFabric,
          visualUrl: visual.imageUrl,
          hasDistinctFabricMatch: visual.hasDistinctFabricMatch,
          dimensions:
            cfg.weightKg || cfg.lengthM || cfg.widthM || cfg.areaSqm
              ? {
                  weightKg: cfg.weightKg,
                  lengthM: cfg.lengthM,
                  widthM: cfg.widthM,
                  areaSqm: cfg.areaSqm,
                }
              : undefined,
          notes: cfg.notes,
          unitPriceIqd: effectiveUnit,
          lineTotal,
        };
      });
  }, [catalog?.items, catalog?.itemFabrics, quantities, itemConfigs, serviceById, fabricById, mediaAssets, locale]);

  // Spotlight visual preview for the currently focused or first selected item + fabric
  const spotlightVisualItem = useMemo(() => {
    const items = catalog?.items ?? [];
    const target =
      items.find((i) => i.id === focusedItemId) ??
      items.find((i) => (quantities[i.id] ?? 0) > 0) ??
      visibleItems[0] ??
      null;
    if (!target) return null;
    const parentSvc = serviceById.get(target.serviceId);
    const cfg = itemConfigs[target.id] ?? {};
    const chosenFabric = cfg.fabricId ? fabricById.get(cfg.fabricId) : null;
    const resolved = resolveCatalogItemVisual({
      serviceId: target.serviceId,
      serviceItemId: target.id,
      fabricId: cfg.fabricId ?? null,
      assets: mediaAssets,
      itemImageUrl: target.imageUrl,
      serviceImageUrl: parentSvc?.imageUrl,
    });
    return {
      item: target,
      service: parentSvc ?? null,
      fabric: chosenFabric,
      resolved,
    };
  }, [catalog?.items, focusedItemId, quantities, visibleItems, serviceById, itemConfigs, fabricById, mediaAssets]);

  const subtotal = selectedLines.reduce((s, l) => s + l.lineTotal, 0);
  const deliveryFee = serviceMode === 'pickup_delivery' && subtotal > 0 && subtotal < 25000 ? 2000 : 0;
  const urgencyFee = selectedLines.length > 0 && isUrgent ? EXPRESS_24H_SURCHARGE_IQD : 0;
  const total = subtotal + deliveryFee + urgencyFee;
  const estimatedPoints = calculateLoyaltyPointsEarned(total);
  const turnaroundPreview = computeTurnaroundSchedule(new Date(), isUrgent);

  const selectedBuildingObj = useMemo(
    () => (complexData?.buildings ?? []).find((b) => b.id === selectedBuildingId) ?? null,
    [complexData?.buildings, selectedBuildingId],
  );
  const selectedAptObj = useMemo(
    () => (buildingDetails?.apartments ?? []).find((a) => a.id === selectedApartmentId) ?? null,
    [buildingDetails?.apartments, selectedApartmentId],
  );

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

  const adjustQty = (item: ServiceItemRow, delta: number) => {
    const current = quantities[item.id] ?? 0;
    const next = Math.max(0, current + delta);
    if (delta > 0) {
      const check = evaluateBookability({
        service: svcAvailMap.get(item.serviceId) ?? null,
        item: itemAvailMap.get(item.id) ?? null,
        requestedQty: next,
      });
      if (!check.bookable) {
        setFormError(check.reasonAr || t('الخدمة غير متاحة حالياً', 'Item is currently unavailable'));
        return;
      }
      setFormError(null);
      setFocusedItemId(item.id);
    }
    setQuantities((prev) => ({ ...prev, [item.id]: next }));
  };

  const updateItemConfig = (itemId: number, patch: Partial<ItemSelectionConfig>) => {
    setFocusedItemId(itemId);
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
            'تعذر الوصول إلى الموقع. يرجى السماح للمتصفح بالوصول إلى الموقع عند الحاجة.',
            'Failed to verify location. Please allow GPS access when needed.',
          ),
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  };

  const validateStep1 = () => {
    if (selectedLines.length === 0) {
      setFormError(
        t('اختر قطعة أو خدمة واحدة على الأقل قبل المتابعة.', 'Please select at least one garment or service item.'),
      );
      return false;
    }
    const missingFabric = selectedLines.find((l) => l.hasRequiredFabric && !l.fabricId);
    if (missingFabric) {
      setFormError(
        t(
          `يرجى اختيار نوع القماش للبند: ${missingFabric.name}`,
          `Please select a fabric type for: ${missingFabric.name}`,
        ),
      );
      return false;
    }
    setFormError(null);
    return true;
  };

  const validateStep2 = () => {
    if (!fullName.trim() || phone.trim().length < 8) {
      setFormError(t('يرجى إدخال الاسم الكامل ورقم الهاتف الصحيح.', 'Enter valid full name and phone.'));
      return false;
    }
    if (!selectedApartmentId) {
      setFormError(
        t(
          'يرجى تحديد الفئة والبناية والطابق والشقة في مجمع دار السلام.',
          'Please choose your Dar Al-Salam building, floor, and apartment.',
        ),
      );
      return false;
    }
    setFormError(null);
    return true;
  };

  const goToStep = (target: 1 | 2 | 3) => {
    if (target === 2 && !validateStep1()) return;
    if (target === 3 && (!validateStep1() || !validateStep2())) return;
    setBookingStep(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const submitBooking = () => {
    if (bookMutation.isPending) return;
    if (!validateStep1() || !validateStep2()) return;

    bookMutation.mutate({
      idempotencyKey,
      selectedCategoryId: selectedCategoryId ? Number(selectedCategoryId) : null,
      selectedBuildingId: selectedBuildingId ? Number(selectedBuildingId) : null,
      selectedFloorNumber: selectedFloor ? Number(selectedFloor) : null,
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
    const trackUrl =
      typeof window !== 'undefined'
        ? `${window.location.origin}/track/${confirmation.orderNumber}`
        : `https://ghaymalaundary.store/track/${confirmation.orderNumber}`;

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

    const fallbackBizMessage = buildAdminBookingWhatsAppMessage({
      orderNumber: confirmation.orderNumber,
      createdAt: confirmation.createdAt,
      status: confirmation.status,
      customerName: confirmation.customerName,
      customerPhone: confirmation.customerPhone,
      buildingCode: confirmation.buildingCode,
      floorNumber: confirmation.floorNumber,
      apartmentNumber: confirmation.apartmentNumber,
      serviceMode: confirmation.serviceMode,
      urgencyTier: confirmation.urgencyTier,
      expectedReadyAt: confirmation.expectedReadyAt,
      subtotalIqd: confirmation.subtotalIqd,
      deliveryFeeIqd: confirmation.deliveryFeeIqd,
      urgencyFeeIqd: confirmation.urgencyFeeIqd,
      discountIqd: confirmation.discountIqd,
      totalIqd: confirmation.totalIqd,
      paidIqd: confirmation.paidIqd,
      remainingIqd: confirmation.remainingIqd,
      paymentMethod: confirmation.paymentMethod,
      items: confirmation.items,
    });
    const bizWaUrl =
      confirmation.businessWhatsapp?.waMeUrl ||
      buildWaMeUrl(BUSINESS_WHATSAPP_LOCAL, fallbackBizMessage);
    const bizDispatched = Boolean(confirmation.businessWhatsapp?.dispatched);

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
        {/* Dual WhatsApp Business Dispatch Card -> 07887771110 */}
        <div
          className={`mb-4 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 print:hidden ${
            bizDispatched
              ? 'border-emerald-300 bg-emerald-50'
              : 'border-amber-300 bg-amber-50'
          }`}
        >
          <div className="space-y-1 max-w-lg">
            <p className="flex items-center gap-2 text-sm font-bold text-slate-950">
              <MessageCircle className={`h-4 w-4 ${bizDispatched ? 'text-emerald-700' : 'text-amber-700'}`} />
              <span>
                {bizDispatched
                  ? t(
                      `تم إرسال تنبيه الحجز تلقائياً لواتساب الإدارة (${BUSINESS_WHATSAPP_LOCAL})`,
                      `Booking details auto-sent to Business WhatsApp (${BUSINESS_WHATSAPP_LOCAL})`,
                    )
                  : t(
                      `إرسال تفاصيل الحجز لواتساب الإدارة (${BUSINESS_WHATSAPP_LOCAL})`,
                      `Send Booking Alert to Business WhatsApp (${BUSINESS_WHATSAPP_LOCAL})`,
                    )}
              </span>
            </p>
            <p className="text-xs text-slate-700">
              {bizDispatched
                ? t(
                    'وصلت رسالة الحجز المفصلة إلى رقم المغسلة الرسمي عبر WhatsApp Cloud API ويمكنك أيضاً فتح المحادثة مباشرة.',
                    'Detailed booking summary dispatched automatically via Cloud API.',
                  )
                : t(
                    'تم حفظ طلبك بنجاح! اضغط الزر المجاور لفتح محادثة واتساب الإدارة وإرسال تفاصيل طلبك الكاملة.',
                    'Your booking is saved! Click the button to open Business WhatsApp and send the prefilled summary.',
                  )}
            </p>
          </div>
          <a
            href={bizWaUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 shrink-0"
          >
            <ExternalLink className="h-4 w-4" />
            <span>{t(`إرسال عبر واتساب (${BUSINESS_WHATSAPP_LOCAL})`, `Send via WhatsApp (${BUSINESS_WHATSAPP_LOCAL})`)}</span>
          </a>
        </div>

        {/* Success banner + Export Controls */}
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
                  : t('يمكنك طباعة الوصل أو تحميله كصورة أو PDF أو مشاركته عبر واتساب', 'Print, save as PDF/PNG image, or share via WhatsApp')}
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
            >
              <MessageCircle className="h-4 w-4" />
              <span>{t('نسخة واتساب العميل', 'Customer WhatsApp')}</span>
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
                {t('حالة الدفع:', 'Payment:')} {t('غير مدفوع (نقداً عند التحصيل)', 'Unpaid (Cash on Collection)')}
              </p>
            </div>
          </div>

          <table className="mt-6 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="px-3 py-2.5 text-start font-semibold">{t('القطعة / الخدمة والقماش', 'Garment / Service')}</th>
                <th className="px-3 py-2.5 text-center font-semibold">{t('الكمية', 'Qty')}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t('سعر الوحدة', 'Unit')}</th>
                <th className="px-3 py-2.5 text-end font-semibold">{t('المجموع', 'Total')}</th>
              </tr>
            </thead>
            <tbody>
              {confirmation.items.map((item) => {
                const isInspection = item.pricingMethod === 'inspection';
                return (
                  <tr key={item.id} className="border-b border-slate-100">
                    <td className="px-3 py-2.5 font-semibold text-slate-900">
                      <span className="block">
                        {locale === 'ar' ? item.itemNameAr : item.itemNameEn || item.itemNameAr}
                      </span>
                      {(item.fabricNameAr || item.attributesSummary || item.notes) && (
                        <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                          {[
                            item.fabricNameAr ? `${t('القماش:', 'Fabric:')} ${item.fabricNameAr}` : null,
                            item.attributesSummary,
                            item.notes,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center font-mono tabular-nums">{item.quantity}</td>
                    <td className="px-3 py-2.5 text-end font-mono tabular-nums">
                      {isInspection ? t('معاينة', 'Inspect') : formatIqd(item.unitPriceIqd, locale)}
                    </td>
                    <td className="px-3 py-2.5 text-end font-mono font-bold tabular-nums">
                      {isInspection ? t('يتطلب معاينة', 'Requires Inspection') : formatIqd(item.lineTotalIqd, locale)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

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
              setItemConfigs({});
              setBookingPhotos([]);
              setBookingStep(1);
              setDraftEpoch((n) => n + 1);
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
    <PageTransition className="mx-auto max-w-6xl px-4 py-10 pb-24 sm:px-6 lg:pb-12">
      {/* Header + 3-Step Indicator */}
      <div className="mb-8 flex flex-col justify-between gap-5 lg:flex-row lg:items-end">
        <div>
          <h1 className="text-3xl font-bold text-slate-950">{t('احجز خدمة غسيل وتوصيل', 'Book Laundry & Pickup')}</h1>
          <p className="mt-1.5 text-sm text-slate-600">
            {t(
              'تجربة حجز واضحة من 3 خطوات مع معاينة فورية للقطع والأقمشة واختيار بصري لشقتك في مجمع دار السلام.',
              'Guided 3-step booking with dynamic item/fabric preview and visual Dar Al-Salam apartment selection.',
            )}
          </p>
        </div>

        {/* Clean Stepper Bar */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { num: 1 as const, label: t('1. الخدمات والأقمشة', '1. Services & Fabrics') },
            { num: 2 as const, label: t('2. الشقة ومجمع دار السلام', '2. Dar Al-Salam Unit') },
            { num: 3 as const, label: t('3. المراجعة والتأكيد', '3. Review & Confirm') },
          ].map((st) => {
            const active = bookingStep === st.num;
            const completed = bookingStep > st.num;
            return (
              <button
                key={st.num}
                type="button"
                onClick={() => goToStep(st.num)}
                className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : completed
                      ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <StepTransition stepKey={bookingStep}>
            {/* STEP 1: Services, Dynamic Item×Fabric Visual Preview, Quantities, Turnaround & Photos */}
            {bookingStep === 1 && (
              <div className="space-y-6">
                {/* Dynamic Item + Fabric Visual Preview Banner */}
                {spotlightVisualItem && spotlightVisualItem.resolved.imageUrl && (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="grid grid-cols-1 sm:grid-cols-12">
                      <div className="relative h-48 overflow-hidden bg-slate-100 sm:col-span-5 sm:h-auto sm:min-h-[190px]">
                        <AnimatePresence mode="wait">
                          <motion.img
                            key={spotlightVisualItem.resolved.imageUrl}
                            src={spotlightVisualItem.resolved.imageUrl}
                            alt={
                              locale === 'ar'
                                ? spotlightVisualItem.item.nameAr
                                : spotlightVisualItem.item.nameEn
                            }
                            initial={{ opacity: 0.35, scale: 1.03 }}
                            animate={{ opacity: 1, scale: 1 }}
                            exit={{ opacity: 0.35 }}
                            transition={{ duration: 0.28, ease: GHAIMA_EASE }}
                            className="h-full w-full object-cover"
                          />
                        </AnimatePresence>
                      </div>
                      <div className="flex flex-col justify-between p-5 sm:col-span-7">
                        <div>
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              {spotlightVisualItem.resolved.hasDistinctFabricMatch && spotlightVisualItem.fabric
                                ? t(
                                    `معاينة مخصصة لقماش ${spotlightVisualItem.fabric.nameAr}`,
                                    `Custom preview for ${spotlightVisualItem.fabric.nameEn}`,
                                  )
                                : t('معاينة القطعة والخدمة المختارة', 'Selected Garment Preview')}
                            </span>
                          </div>
                          <h2 className="mt-1.5 text-lg font-bold text-slate-950">
                            {locale === 'ar'
                              ? spotlightVisualItem.item.nameAr
                              : spotlightVisualItem.item.nameEn}
                          </h2>
                          {spotlightVisualItem.service && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {locale === 'ar'
                                ? spotlightVisualItem.service.nameAr
                                : spotlightVisualItem.service.nameEn}
                              {spotlightVisualItem.fabric
                                ? ` · ${t('القماش:', 'Fabric:')} ${locale === 'ar' ? spotlightVisualItem.fabric.nameAr : spotlightVisualItem.fabric.nameEn}`
                                : ''}
                            </p>
                          )}
                          {(locale === 'ar'
                            ? spotlightVisualItem.item.descriptionAr
                            : spotlightVisualItem.item.descriptionEn) && (
                            <p className="mt-2 text-xs leading-relaxed text-slate-600">
                              {locale === 'ar'
                                ? spotlightVisualItem.item.descriptionAr
                                : spotlightVisualItem.item.descriptionEn}
                            </p>
                          )}
                        </div>
                        <p className="mt-3 text-[11px] text-slate-500">
                          {t(
                            'تتغير صورة المعاينة تلقائياً عند تبديل القطعة أو اختيار نوع القماش.',
                            'Preview updates automatically when selecting items or fabric types.',
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <section className="rounded-2xl border border-slate-200 bg-white p-6">
                  <h2 className="text-lg font-bold text-slate-950">
                    01. {t('اختيار الخدمة والقطع ونوع القماش', 'Select Garments, Services & Fabrics')}
                  </h2>

                  {catalogLoading ? (
                    <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {[1, 2, 3, 4].map((n) => (
                        <div key={n} className="h-32 animate-pulse rounded-xl border border-slate-200 bg-slate-50" />
                      ))}
                    </div>
                  ) : catalogError ? (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-5 text-center">
                      <p className="text-sm font-semibold text-red-900">
                        {t('تعذر تحميل الخدمات والأسعار من الخادم.', 'Unable to load services and pricing from server.')}
                      </p>
                      <button
                        type="button"
                        onClick={() => void refetchCatalog()}
                        className="mt-3 rounded-lg bg-red-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        {t('إعادة المحاولة', 'Try Again')}
                      </button>
                    </div>
                  ) : (catalog?.services ?? []).length === 0 ? (
                    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-center">
                      <p className="text-sm font-semibold text-amber-900">
                        {t('لا توجد خدمات متوفرة حالياً في النظام.', 'No services are currently available.')}
                      </p>
                      <button
                        type="button"
                        onClick={() => void refetchCatalog()}
                        className="mt-3 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        {t('تحديث الخدمات', 'Refresh Services')}
                      </button>
                    </div>
                  ) : null}

                  {/* Service Filter Tabs */}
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
                    {(catalog?.services ?? []).map((svc) => {
                      const svcAvail = evaluateBookability({ service: svcAvailMap.get(svc.id) ?? null });
                      return (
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
                          {!svcAvail.bookable && (
                            <span className="text-[10px] font-bold text-amber-300">
                              · {t('متوقف', 'Paused')}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {activeServiceNotice && (
                    <div className="mt-4 flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-900">
                      <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                      <span>{activeServiceNotice.reasonAr || t('هذه الخدمة متوقفة مؤقتاً', 'Temporarily paused')}</span>
                    </div>
                  )}

                  <div className="mt-5 divide-y divide-slate-100">
                    {visibleItems.map((item) => {
                      const qty = quantities[item.id] ?? 0;
                      const parentSvc = serviceById.get(item.serviceId);
                      const cfg = itemConfigs[item.id] ?? {};
                      const itemVisual = resolveCatalogItemVisual({
                        serviceId: item.serviceId,
                        serviceItemId: item.id,
                        fabricId: cfg.fabricId ?? null,
                        assets: mediaAssets,
                        itemImageUrl: item.imageUrl,
                        serviceImageUrl: parentSvc?.imageUrl,
                      });
                      const method = item.pricingMethod || parentSvc?.pricingMethod || 'per_piece';
                      const isInspection = method === 'inspection';
                      const bookability = evaluateBookability({
                        service: svcAvailMap.get(item.serviceId) ?? null,
                        item: itemAvailMap.get(item.id) ?? null,
                        requestedQty: Math.max(1, qty),
                      });

                      const linkedFabrics = (catalog?.itemFabrics ?? []).filter(
                        (lnk) => lnk.serviceItemId === item.id && lnk.isActive !== false,
                      );
                      const availableFabrics =
                        linkedFabrics.length > 0
                          ? linkedFabrics
                              .map((lnk) => {
                                const fab = fabricById.get(lnk.fabricId);
                                return fab ? { ...fab, link: lnk } : null;
                              })
                              .filter((x): x is FabricRow & { link: ItemFabricLink } => Boolean(x))
                          : (catalog?.fabrics ?? []).map((fab) => ({
                              ...fab,
                              link: {
                                serviceItemId: item.id,
                                fabricId: fab.id,
                                isRequired: false,
                                priceDeltaIqd: 0,
                              },
                            }));

                      const hasRequiredFabric =
                        Boolean(item.requiresFabric) && linkedFabrics.some((l) => l.isRequired);
                      const needsFabricUi = Boolean(item.requiresFabric || linkedFabrics.length > 0);
                      const needsWeight = method === 'per_kg' || Boolean(item.requiresWeight);
                      const needsDims =
                        method === 'per_sqm' || method === 'per_linear_m' || Boolean(item.requiresDimensions);

                      return (
                        <div key={item.id} className={`py-3.5 ${!bookability.bookable ? 'opacity-65' : ''}`}>
                          <div className="flex items-center justify-between gap-4">
                            <button
                              type="button"
                              onClick={() => setFocusedItemId(item.id)}
                              className="flex items-center gap-3.5 min-w-0 text-start"
                            >
                              {itemVisual.imageUrl ? (
                                <img
                                  src={itemVisual.imageUrl}
                                  alt={locale === 'ar' ? item.nameAr : item.nameEn}
                                  className="h-14 w-16 shrink-0 rounded-xl border border-slate-200 object-cover"
                                />
                              ) : (
                                <div className="flex h-14 w-16 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-slate-400">
                                  غ
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-slate-900">
                                  {locale === 'ar' ? item.nameAr : item.nameEn}
                                </p>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {parentSvc ? (locale === 'ar' ? parentSvc.nameAr : parentSvc.nameEn) : ''}
                                  {' · '}
                                  {getPricingMethodLabel(method, locale)}
                                  {!bookability.bookable ? ` · ${bookability.reasonAr || t('غير متاح', 'Unavailable')}` : ''}
                                </p>
                                <p className="mt-0.5 font-mono text-xs font-semibold text-blue-700 tabular-nums">
                                  {isInspection ? (
                                    <span className="text-amber-700">{t('يتطلب معاينة', 'Requires Inspection')}</span>
                                  ) : (
                                    `${formatIqd(item.priceIqd, locale)} / ${item.unitLabelAr}`
                                  )}
                                </p>
                              </div>
                            </button>

                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                aria-label={`إنقاص ${item.nameAr}`}
                                onClick={() => adjustQty(item, -1)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50"
                              >
                                <Minus className="h-3.5 w-3.5" />
                              </button>
                              <span className="w-7 text-center font-mono text-sm font-semibold tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={!bookability.bookable}
                                aria-label={`زيادة ${item.nameAr}`}
                                onClick={() => adjustQty(item, 1)}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-900 text-white hover:bg-blue-700 disabled:bg-slate-300 disabled:cursor-not-allowed"
                              >
                                <Plus className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          {qty > 0 && (
                            <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/40 p-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                              {needsFabricUi && availableFabrics.length > 0 && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700">
                                    {t('نوع القماش / الخامة', 'Fabric Type')}
                                    {hasRequiredFabric && <span className="ms-1 text-red-600">*</span>}
                                  </label>
                                  <select
                                    value={cfg.fabricId ?? ''}
                                    onChange={(e) =>
                                      updateItemConfig(item.id, {
                                        fabricId: e.target.value ? Number(e.target.value) : undefined,
                                      })
                                    }
                                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                                  >
                                    <option value="">
                                      {hasRequiredFabric
                                        ? t('اختر القماش (مطلوب)...', 'Select fabric (required)...')
                                        : t('اختياري — جميع الأقمشة', 'Optional — Select fabric')}
                                    </option>
                                    {availableFabrics.map((fab) => (
                                      <option key={fab.id} value={fab.id}>
                                        {locale === 'ar' ? fab.nameAr : fab.nameEn}
                                        {fab.link.priceDeltaIqd !== 0
                                          ? ` (${fab.link.priceDeltaIqd > 0 ? '+' : ''}${formatIqd(fab.link.priceDeltaIqd, locale)})`
                                          : ''}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              )}

                              {needsWeight && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700">
                                    {t('الوزن التقديري (كغم)', 'Est. Weight (kg)')}
                                  </label>
                                  <input
                                    type="number"
                                    min={0.5}
                                    step={0.5}
                                    value={cfg.weightKg ?? ''}
                                    onChange={(e) =>
                                      updateItemConfig(item.id, {
                                        weightKg: e.target.value ? Number(e.target.value) : undefined,
                                      })
                                    }
                                    placeholder="1.5"
                                    className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                                  />
                                </div>
                              )}

                              {needsDims && (
                                <div className="grid grid-cols-2 gap-2">
                                  <div>
                                    <label className="block text-[11px] font-semibold text-slate-700">
                                      {t('الطول (م)', 'Length (m)')}
                                    </label>
                                    <input
                                      type="number"
                                      min={0.2}
                                      step={0.1}
                                      value={cfg.lengthM ?? ''}
                                      onChange={(e) =>
                                        updateItemConfig(item.id, {
                                          lengthM: e.target.value ? Number(e.target.value) : undefined,
                                        })
                                      }
                                      placeholder="2.0"
                                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                                    />
                                  </div>
                                  {method !== 'per_linear_m' && (
                                    <div>
                                      <label className="block text-[11px] font-semibold text-slate-700">
                                        {t('العرض (م)', 'Width (m)')}
                                      </label>
                                      <input
                                        type="number"
                                        min={0.2}
                                        step={0.1}
                                        value={cfg.widthM ?? ''}
                                        onChange={(e) =>
                                          updateItemConfig(item.id, {
                                            widthM: e.target.value ? Number(e.target.value) : undefined,
                                          })
                                        }
                                        placeholder="1.5"
                                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-xs"
                                      />
                                    </div>
                                  )}
                                </div>
                              )}

                              <div className={!needsFabricUi && !needsWeight && !needsDims ? 'sm:col-span-3' : ''}>
                                <label className="block text-[11px] font-semibold text-slate-700">
                                  {t('ملاحظة خاصة بهذه القطعة', 'Item Note')}
                                </label>
                                <input
                                  value={cfg.notes ?? ''}
                                  onChange={(e) => updateItemConfig(item.id, { notes: e.target.value })}
                                  placeholder={t('لون / بقعة / حساسية قماش...', 'Color / stain note...')}
                                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* Turnaround & Photos */}
                <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-slate-950">
                      {t('سرعة التنفيذ وصور توثيق الملابس', 'Delivery Speed & Garment Photos')}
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
                          <span>{t('رفع صور الملابس قبل الحجز (اختياري)', 'Upload Garment Photos (Optional)')}</span>
                        </h3>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {t(
                            'يمكنك إرفاق حتى 6 صور لتوثيق حالة القطع قبل المعالجة.',
                            'Attach up to 6 garment photos before pickup.',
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

                  <div className="flex justify-end border-t border-slate-100 pt-4">
                    <button
                      type="button"
                      onClick={() => goToStep(2)}
                      className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                    >
                      <span>{t('المتابعة لاختيار الشقة والاستلام', 'Continue to Unit & Pickup')}</span>
                      <NextArrow className="h-4 w-4" />
                    </button>
                  </div>
                </section>
              </div>
            )}

            {/* STEP 2: Visual Dar Al-Salam Location Picker + Contact & Pickup */}
            {bookingStep === 2 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-slate-950">
                      02. {t('تحديد الشقة البصري — مجمع دار السلام', 'Visual Unit Selection — Dar Al-Salam')}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {t(
                        'اختر الفئة ← البناية ← الطابق ← الشقة عبر المخطط التفاعلي.',
                        'Pick Category -> Building -> Floor -> Apartment interactively.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBookingStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <PrevArrow className="h-3.5 w-3.5" />
                    <span>{t('تعديل القطع', 'Edit Items')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
                </div>

                {/* Visual Hierarchy Selector */}
                <VisualLocationSelector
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
                  onSelectCategory={setSelectedCategoryId}
                  onSelectBuilding={setSelectedBuildingId}
                  onSelectFloor={setSelectedFloor}
                  onSelectApartment={setSelectedApartmentId}
                  lockedAddress={
                    isIdentityLocked && lockedAddress
                      ? {
                          buildingCode: lockedAddress.buildingCode,
                          floorNumber: lockedAddress.floorNumber,
                          apartmentNumber: lockedAddress.apartmentNumber,
                          residencyType: lockedAddress.residencyType,
                        }
                      : null
                  }
                  locale={locale}
                  t={t}
                />

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">{t('نوع السكن', 'Residency')}</label>
                    <select
                      disabled={isIdentityLocked}
                      value={residencyType}
                      onChange={(e) => setResidencyType(e.target.value as 'owner' | 'tenant')}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm disabled:bg-slate-100"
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
                      className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
                    >
                      <option value="pickup_delivery">{t('استلام وتوصيل بواسطة المندوب', 'Courier Pickup & Delivery')}</option>
                      <option value="direct_dropoff">{t('تسليم مباشر في المغسلة', 'Direct Drop-off at Store')}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      {t('وقت الاستلام المفضل (اختياري)', 'Preferred Pickup Time (Optional)')}
                    </label>
                    <input
                      type="datetime-local"
                      value={pickupDate}
                      onChange={(e) => setPickupDate(e.target.value)}
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm"
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      type="button"
                      disabled={geoBusy}
                      onClick={detectPreciseLocation}
                      className={`inline-flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold transition-colors ${
                        geoLocation
                          ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-800 hover:border-blue-500'
                      }`}
                    >
                      <MapPin className="h-4 w-4 text-blue-600" />
                      <span>
                        {geoBusy
                          ? t('جارٍ التحديد...', 'Locating...')
                          : geoLocation
                            ? t(`موقع GPS موثق (±${geoLocation.accuracy}م)`, `Verified (±${geoLocation.accuracy}m)`)
                            : t('إرفاق موقع GPS للمندوب (اختياري)', 'Share GPS Pin (Optional)')}
                      </span>
                    </button>
                  </div>
                </div>
                {geoError && <p className="text-xs text-red-600">{geoError}</p>}

                <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setBookingStep(1)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <PrevArrow className="h-3.5 w-3.5" />
                    <span>{t('السابق', 'Back')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => goToStep(3)}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    <span>{t('مراجعة وتأكيد الطلب', 'Review & Confirm')}</span>
                    <NextArrow className="h-4 w-4" />
                  </button>
                </div>
              </section>
            )}

            {/* STEP 3: Final Review, Payment Method & Notes */}
            {bookingStep === 3 && (
              <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-slate-950">
                    03. {t('المراجعة النهائية وتأكيد الحجز', 'Final Review & Confirmation')}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setBookingStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <PrevArrow className="h-3.5 w-3.5" />
                    <span>{t('تعديل الموقع', 'Edit Unit')}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs sm:grid-cols-2">
                  <div>
                    <p className="font-semibold text-slate-500">{t('العميل والعنوان', 'Customer & Unit')}</p>
                    <p className="mt-1 text-sm font-bold text-slate-950">{fullName}</p>
                    <p dir="ltr" className="inline-block font-mono text-slate-700 tabular-nums">{phone}</p>
                    <p className="mt-1 font-semibold text-blue-800 tabular-nums">
                      {lockedAddress
                        ? t(
                            `بناية ${lockedAddress.buildingCode} · طابق ${lockedAddress.floorNumber} · شقة ${lockedAddress.apartmentNumber}`,
                            `Bldg ${lockedAddress.buildingCode} · Fl ${lockedAddress.floorNumber} · Apt ${lockedAddress.apartmentNumber}`,
                          )
                        : selectedBuildingObj && selectedAptObj
                          ? t(
                              `بناية ${selectedBuildingObj.buildingCode} · طابق ${selectedFloor} · شقة ${selectedAptObj.apartmentNumber}`,
                              `Bldg ${selectedBuildingObj.buildingCode} · Fl ${selectedFloor} · Apt ${selectedAptObj.apartmentNumber}`,
                            )
                          : '—'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-slate-500">{t('الاستلام والجاهزية', 'Pickup & Turnaround')}</p>
                    <p className="mt-1 font-bold text-slate-950">
                      {serviceMode === 'pickup_delivery'
                        ? t('استلام وتوصيل من باب الشقة', 'Doorstep Pickup & Delivery')
                        : t('تسليم مباشر في المغسلة', 'Direct Store Drop-off')}
                    </p>
                    <p className="mt-1 text-slate-600">
                      {isUrgent ? t('مستعجل 24 ساعة', 'Express 24h') : t('قياسي 48 ساعة', 'Standard 48h')} ·{' '}
                      {formatBaghdadDateTime(turnaroundPreview.expectedReadyAt, locale)}
                    </p>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">{t('طريقة الدفع المعتمدة', 'Payment Method')}</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as 'cash_on_delivery' | 'cash_at_store')
                    }
                    className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm"
                  >
                    <option value="cash_on_delivery">{t('الدفع نقداً عند الاستلام / التسليم', 'Cash on Delivery')}</option>
                    <option value="cash_at_store">{t('الدفع نقداً داخل المغسلة', 'Cash at Store')}</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    {t('ملاحظات حول الملابس أو البقع أو المندوب', 'Garment or Courier Notes')}
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={t('أي تعليمات خاصة بالغسيل أو وقت الاستلام...', 'Any special care instructions...')}
                    className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>

                {formError && (
                  <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                    {formError}
                  </p>
                )}

                <div className="flex items-center justify-between border-t border-slate-100 pt-4">
                  <button
                    type="button"
                    onClick={() => setBookingStep(2)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <PrevArrow className="h-3.5 w-3.5" />
                    <span>{t('السابق', 'Back')}</span>
                  </button>
                  <button
                    type="button"
                    disabled={bookMutation.isPending}
                    onClick={submitBooking}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>
                      {bookMutation.isPending
                        ? t('جاري تأكيد الحجز...', 'Submitting...')
                        : t('تأكيد الحجز وإصدار الوصل', 'Confirm Booking & Issue Receipt')}
                    </span>
                  </button>
                </div>
              </section>
            )}
          </StepTransition>
        </div>

        {/* Desktop Sticky Order Summary */}
        <aside className="hidden lg:block lg:col-span-4">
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
                  <li key={l.serviceItemId} className="flex items-start justify-between gap-2 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {l.visualUrl && (
                        <img
                          src={l.visualUrl}
                          alt={l.name}
                          className="h-9 w-9 rounded-lg border border-slate-200 object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-900 block truncate">
                          {l.name} × <strong className="font-mono tabular-nums">{l.quantity}</strong>
                        </span>
                        {l.fabricName && (
                          <span className="block text-[11px] text-slate-500 truncate">
                            {t('القماش:', 'Fabric:')} {l.fabricName}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="font-mono font-semibold tabular-nums shrink-0">
                      {l.isInspection ? (
                        <span className="text-amber-700">{t('معاينة', 'Inspect')}</span>
                      ) : (
                        formatIqd(l.lineTotal, locale)
                      )}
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
              type="button"
              disabled={bookMutation.isPending}
              onClick={() => {
                if (bookingStep < 3) {
                  goToStep((bookingStep + 1) as 2 | 3);
                } else {
                  submitBooking();
                }
              }}
              className="mt-5 w-full rounded-xl bg-blue-600 py-3 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60 transition-colors"
            >
              {bookingStep < 3
                ? t('الخطوة التالية', 'Next Step')
                : bookMutation.isPending
                  ? t('جاري تأكيد الحجز...', 'Submitting...')
                  : t('تأكيد الحجز وإصدار الوصل', 'Confirm Booking & Issue Receipt')}
            </button>
          </div>
        </aside>
      </div>

      {/* Compact Mobile Sticky Bottom Action Bar (<= 15% viewport height) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-2.5 backdrop-blur-md shadow-[0_-4px_16px_rgba(15,23,42,0.06)]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] text-slate-500 tabular-nums">
              {selectedLines.reduce((s, l) => s + l.quantity, 0)} {t('قطعة مختارة', 'items')} · {t(`خطوة ${bookingStep}/3`, `Step ${bookingStep}/3`)}
            </p>
            <p className="font-mono text-sm font-bold text-blue-700 tabular-nums">
              {formatIqd(total, locale)}
            </p>
          </div>
          <button
            type="button"
            disabled={bookMutation.isPending}
            onClick={() => {
              if (bookingStep < 3) {
                goToStep((bookingStep + 1) as 2 | 3);
              } else {
                submitBooking();
              }
            }}
            className="rounded-xl bg-blue-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60 shrink-0"
          >
            {bookingStep < 3
              ? t('التالي', 'Next')
              : bookMutation.isPending
                ? t('جاري الحفظ...', 'Saving...')
                : t('تأكيد الحجز', 'Confirm')}
          </button>
        </div>
      </div>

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
