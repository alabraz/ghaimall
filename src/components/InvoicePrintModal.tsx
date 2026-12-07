import React, { useState } from 'react';
import {
  Clock,
  FileDown,
  FileText,
  ImageDown,
  MessageCircle,
  Printer,
  Receipt,
  Truck,
  X,
} from 'lucide-react';
import { BrandMark } from './BrandMark.tsx';
import { QrCodeCanvas } from './QrCodeCanvas.tsx';
import {
  formatBaghdadDateTime,
  formatIqd,
  getPickupCourierMessage,
} from '../utils/domainRules.ts';
import { downloadReceiptAsPng } from '../utils/receiptExport.ts';
import { useI18n } from '../lib/i18n.tsx';
import { useSiteSettings } from '../lib/siteSettingsContext.tsx';

export interface InvoiceOrderItem {
  id: string;
  itemNameAr: string;
  itemNameEn?: string | null;
  quantity: number;
  unitPriceIqd: number;
  lineTotalIqd: number;
}

interface InvoicePrintModalProps {
  open: boolean;
  onClose: () => void;
  order: {
    id: string;
    orderNumber: string;
    invoiceNumber?: string | null;
    status: string;
    paymentStatus: string;
    serviceMode?: string;
    urgencyTier?: string;
    urgencyFeeIqd?: number;
    expectedReadyAt?: string | null;
    pickupCourierStatus?: string | null;
    pickupConfirmedByName?: string | null;
    assignedCourierName?: string | null;
    subtotalIqd: number;
    discountIqd: number;
    deliveryFeeIqd: number;
    totalIqd: number;
    paidIqd: number;
    remainingIqd: number;
    estimatedLoyaltyPoints?: number;
    createdAt: string;
    qrToken?: string | null;
  };
  customer?: {
    fullName: string;
    primaryPhone: string;
    customerCode?: string;
  } | null;
  apartment?: {
    buildingCode?: string | null;
    floorNumber?: number | null;
    apartmentNumber?: string | null;
  } | null;
  items: InvoiceOrderItem[];
  onOpenWhatsApp?: () => void;
}

export const InvoicePrintModal: React.FC<InvoicePrintModalProps> = ({
  open,
  onClose,
  order,
  customer,
  apartment,
  items,
  onOpenWhatsApp,
}) => {
  const { t, locale } = useI18n();
  const { siteConfig } = useSiteSettings();
  const [format, setFormat] = useState<'a4' | 'thermal'>('a4');
  const [exportingPng, setExportingPng] = useState(false);

  if (!open) return null;

  const trackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/track/${order.orderNumber}`
      : `${siteConfig.websiteUrl}/track/${order.orderNumber}`;

  const isUrgent = order.urgencyTier === 'express_24h';
  const courierMsg = getPickupCourierMessage(
    order.pickupCourierStatus,
    order.pickupConfirmedByName || order.assignedCourierName,
    locale,
    order.serviceMode,
  );
  const courierPicked =
    order.pickupCourierStatus === 'picked_up' || order.pickupCourierStatus === 'handed_to_ghayma';

  const handleDownloadPng = async () => {
    setExportingPng(true);
    try {
      await downloadReceiptAsPng({
        order,
        customer,
        apartment,
        items,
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/60 p-4 backdrop-blur-xs print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="my-auto w-full max-w-2xl rounded-2xl border border-slate-200 bg-white shadow-2xl print:max-w-none print:border-0 print:shadow-none">
        {/* Controls (hidden during print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-6 py-4 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFormat('a4')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                format === 'a4'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{t('فاتورة A4', 'A4 Invoice')}</span>
            </button>
            <button
              type="button"
              onClick={() => setFormat('thermal')}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${
                format === 'thermal'
                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                  : 'border-slate-200 text-slate-600'
              }`}
            >
              <Receipt className="h-3.5 w-3.5" />
              <span>{t('إيصال 80mm', '80mm Thermal')}</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exportingPng}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-800 hover:border-blue-600"
            >
              <ImageDown className="h-3.5 w-3.5 text-blue-600" />
              <span>{exportingPng ? t('جارٍ التجهيز...', 'Saving...') : t('تحميل كصورة PNG', 'Download PNG')}</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FileDown className="h-3.5 w-3.5" />
              <Printer className="h-3.5 w-3.5" />
              <span>{t('طباعة / حفظ PDF', 'Print / Save PDF')}</span>
            </button>
            {onOpenWhatsApp && (
              <button
                type="button"
                onClick={onOpenWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                <span>{t('إرسال واتساب', 'WhatsApp')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('إغلاق', 'Close')}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div
          className={`mx-auto bg-white p-6 text-slate-900 ${
            format === 'thermal' ? 'max-w-[340px] font-mono text-xs' : 'w-full'
          }`}
        >
          <div className="flex items-start justify-between border-b border-slate-200 pb-4">
            <div>
              <BrandMark />
              <p className="mt-2 text-xs text-slate-500">
                {locale === 'ar' ? siteConfig.addressAr : siteConfig.addressEn}
              </p>
              <p dir="ltr" className="inline-block text-xs text-slate-500 tabular-nums">
                {siteConfig.supportPhone}
              </p>
            </div>
            <div className="text-end">
              <p className="text-xs font-semibold text-slate-500">
                {format === 'thermal' ? t('وصل طلب رسمي', 'ORDER RECEIPT') : t('فاتورة ووصل طلب رسمي', 'OFFICIAL RECEIPT')}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold text-slate-950 tabular-nums">
                {order.orderNumber}
              </p>
              {order.invoiceNumber && (
                <p className="font-mono text-[11px] text-slate-500">{order.invoiceNumber}</p>
              )}
              <p className="mt-0.5 text-[11px] text-slate-500">
                {formatBaghdadDateTime(order.createdAt, locale)}
              </p>
            </div>
          </div>

          <div
            className={`mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
              courierPicked
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                : 'border-blue-200 bg-blue-50 text-blue-800'
            }`}
          >
            <Truck className="h-4 w-4 shrink-0" />
            <span>{courierMsg}</span>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3 border-b border-slate-100 pb-4 sm:grid-cols-2">
            <div className="text-xs">
              <p className="font-semibold text-slate-500">{t('بيانات العميل', 'Customer')}</p>
              <p className="mt-1 font-bold text-slate-900">{customer?.fullName || '—'}</p>
              <p dir="ltr" className="inline-block font-mono text-slate-600 tabular-nums">
                {customer?.primaryPhone || '—'}
              </p>
            </div>
            <div className="text-xs">
              <p className="font-semibold text-slate-500">{t('العنوان وموعد التسليم', 'Address & Ready Time')}</p>
              <p className="mt-1 font-semibold text-slate-900 tabular-nums">
                {apartment?.buildingCode
                  ? t(
                      `مجمع دار السلام · بناية ${apartment.buildingCode} · الطابق ${apartment.floorNumber ?? '—'} · شقة ${apartment.apartmentNumber ?? '—'}`,
                      `Dar Al-Salam · Bldg ${apartment.buildingCode} · Fl ${apartment.floorNumber ?? '—'} · Apt ${apartment.apartmentNumber ?? '—'}`,
                    )
                  : t('استلام مباشر من الفرع', 'Direct Counter Drop-Off')}
              </p>
              <p className={`mt-1 inline-flex items-center gap-1 font-semibold ${isUrgent ? 'text-amber-700' : 'text-blue-700'}`}>
                <Clock className="h-3 w-3" />
                <span>
                  {isUrgent
                    ? t('مستعجل (خلال 24 ساعة)', 'Express (24h)')
                    : t('قياسي (بعد 48 ساعة)', 'Standard (48h)')}
                  {order.expectedReadyAt ? ` — ${formatBaghdadDateTime(order.expectedReadyAt, locale)}` : ''}
                </span>
              </p>
            </div>
          </div>

          <table className="mt-4 w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 text-start font-semibold">{t('القطعة / الخدمة', 'Item')}</th>
                <th className="py-2 text-center font-semibold">{t('الكمية', 'Qty')}</th>
                <th className="py-2 text-end font-semibold">{t('السعر', 'Unit')}</th>
                <th className="py-2 text-end font-semibold">{t('المجموع', 'Total')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="border-b border-slate-100">
                  <td className="py-2 font-medium text-slate-900">
                    {locale === 'ar' ? item.itemNameAr : item.itemNameEn || item.itemNameAr}
                  </td>
                  <td className="py-2 text-center tabular-nums">{item.quantity}</td>
                  <td className="py-2 text-end tabular-nums">{formatIqd(item.unitPriceIqd, locale)}</td>
                  <td className="py-2 text-end font-semibold tabular-nums">
                    {formatIqd(item.lineTotalIqd, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 flex flex-col items-end justify-between gap-4 sm:flex-row">
            <div className="flex items-center gap-3">
              <QrCodeCanvas value={trackUrl} size={format === 'thermal' ? 84 : 104} />
              <div className="text-[11px] text-slate-500">
                <p className="font-semibold text-slate-700">{t('تتبع فوري عبر QR', 'Instant QR Tracking')}</p>
                <p className="mt-0.5 font-mono">{order.orderNumber}</p>
                <p className="mt-0.5">{t('حالة الدفع:', 'Payment:')} {order.paymentStatus}</p>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>{t('المجموع الفرعي', 'Subtotal')}</span>
                <span className="tabular-nums">{formatIqd(order.subtotalIqd, locale)}</span>
              </div>
              {order.discountIqd > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>{t('الخصم', 'Discount')}</span>
                  <span className="tabular-nums">-{formatIqd(order.discountIqd, locale)}</span>
                </div>
              )}
              {order.deliveryFeeIqd > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>{t('رسوم التوصيل', 'Delivery Fee')}</span>
                  <span className="tabular-nums">{formatIqd(order.deliveryFeeIqd, locale)}</span>
                </div>
              )}
              {(order.urgencyFeeIqd ?? 0) > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>{t('رسوم الاستعجال (24 ساعة)', '24h Express Fee')}</span>
                  <span className="tabular-nums">{formatIqd(order.urgencyFeeIqd ?? 0, locale)}</span>
                </div>
              )}
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-950">
                <span>{t('الإجمالي المستحق', 'Grand Total')}</span>
                <span className="tabular-nums">{formatIqd(order.totalIqd, locale)}</span>
              </div>
              <div className="flex justify-between text-emerald-700">
                <span>{t('المدفوع', 'Paid')}</span>
                <span className="tabular-nums">{formatIqd(order.paidIqd, locale)}</span>
              </div>
              <div className="flex justify-between font-semibold text-amber-700">
                <span>{t('المتبقي', 'Remaining')}</span>
                <span className="tabular-nums">{formatIqd(order.remainingIqd, locale)}</span>
              </div>
              {(order.estimatedLoyaltyPoints ?? 0) > 0 && (
                <div className="flex justify-between text-teal-700">
                  <span>{t('نقاط الولاء المكتسبة عند السداد', 'Loyalty Points')}</span>
                  <span className="tabular-nums">+{order.estimatedLoyaltyPoints}</span>
                </div>
              )}
            </div>
          </div>

          <p className="mt-6 border-t border-slate-100 pt-3 text-center text-[11px] text-slate-400">
            {t(
              'شكراً لاختياركم غيمة لوندري — غيمة | عناية فائقة بملابسكم في مجمع دار السلام',
              'Thank you for choosing Ghayma Laundry — Ghayma | Dar Al-Salam Complex, Baghdad',
            )}
          </p>
        </div>
      </div>
    </div>
  );
};
