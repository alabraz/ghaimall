import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  ImageDown,
  MessageCircle,
  Printer,
  Truck,
} from 'lucide-react';
import { BrandMark } from '../../components/BrandMark.tsx';
import { PageTransition } from '../../components/MotionPrimitives.tsx';
import { QrCodeCanvas } from '../../components/QrCodeCanvas.tsx';
import {
  buildAdminBookingWhatsAppMessage,
  buildWaMeUrl,
  BUSINESS_WHATSAPP_LOCAL,
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
} from '../../utils/domainRules.ts';
import {
  buildFullOrderWhatsAppMessage,
  downloadReceiptAsPng,
} from '../../utils/receiptExport.ts';

export interface BusinessWhatsappResult {
  targetNumber: string;
  targetIntl: string;
  waMeUrl: string;
  messageText: string;
  status: string;
  dispatched: boolean;
  requiresUserSend: boolean;
  error?: string | null;
}

export interface BookingConfirmationData {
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

interface BookingConfirmationProps {
  confirmation: BookingConfirmationData;
  brandNameAr: string;
  supportPhone: string;
  addressAr: string;
  addressEn: string;
  logoUrl?: string;
  onStartNewBooking: () => void;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

export const BookingConfirmation: React.FC<BookingConfirmationProps> = ({
  confirmation,
  brandNameAr,
  supportPhone,
  addressAr,
  addressEn,
  logoUrl,
  onStartNewBooking,
  locale,
  t,
}) => {
  const [exportingPng, setExportingPng] = useState(false);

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
        brandNameAr,
        supportPhone,
        logoUrl,
      });
    } finally {
      setExportingPng(false);
    }
  };

  return (
    <PageTransition className="mx-auto max-w-3xl px-4 py-8 sm:px-6 print:max-w-none print:p-0">
      {/* Honest WhatsApp Business Alert (07887771110) */}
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
                    `Booking auto-sent to Business WhatsApp (${BUSINESS_WHATSAPP_LOCAL})`,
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
                  'Booking summary sent automatically via Cloud API.',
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
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 shrink-0"
        >
          <ExternalLink className="h-4 w-4" />
          <span>{t(`إرسال عبر واتساب (${BUSINESS_WHATSAPP_LOCAL})`, `Send via WhatsApp`)}</span>
        </a>
      </div>

      {/* Confirmation Header + Actions */}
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
                : t('يمكنك حفظ الوصل كصورة أو PDF أو مشاركته عبر واتساب', 'Save as PNG/PDF or share via WhatsApp')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={exportingPng}
            onClick={() => void handleDownloadPng()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
          >
            <ImageDown className="h-4 w-4 text-blue-600" />
            <span>{exportingPng ? t('جارٍ الحفظ...', 'Saving...') : t('تحميل PNG', 'PNG')}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            <FileDown className="h-4 w-4" />
            <Printer className="h-4 w-4" />
            <span>{t('طباعة / PDF', 'Print / PDF')}</span>
          </button>
          <a
            href={waShareHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-emerald-600 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-50"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{t('نسخة واتساب العميل', 'Customer WA')}</span>
          </a>
        </div>
      </div>

      {/* Branded Receipt Card */}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-xs print:border-0 print:shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <BrandMark />
            <p className="mt-2 text-xs text-slate-500">
              {locale === 'ar' ? addressAr : addressEn}
            </p>
            <p dir="ltr" className="inline-block font-mono text-xs text-slate-500 tabular-nums">
              {supportPhone}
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
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-3 print:hidden">
        <Link
          to={`/track/${confirmation.orderNumber}`}
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {t('تتبع حالة الطلب', 'Track Order')}
        </Link>
        <button
          type="button"
          onClick={onStartNewBooking}
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-6 py-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          {t('حجز طلب جديد', 'New Booking')}
        </button>
      </div>
    </PageTransition>
  );
};
