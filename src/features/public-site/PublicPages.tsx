import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Mail, MapPin, Phone, Send } from 'lucide-react';
import { PageTransition, RevealSection } from '../../components/MotionPrimitives.tsx';
import { fetchPublicServicesCatalog } from '../../lib/publicCatalog.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import {
  evaluateBookability,
  formatIqd,
  getPricingMethodLabel,
  resolveCatalogItemVisual,
  type AvailabilitySnapshot,
  type CatalogMediaAssetLite,
} from '../../utils/domainRules.ts';

interface ServiceRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionEn: string;
  imageUrl: string | null;
  pricingMethod: string;
  basePriceIqd: number;
  estimatedHours: number;
  termsAr: string | null;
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
  imageUrl?: string | null;
  priceIqd: number;
}

interface FabricRow {
  id: number;
  code: string;
  nameAr: string;
  nameEn: string;
  category: string;
}

interface ItemFabricLink {
  serviceItemId: number;
  fabricId: number;
  isRequired: boolean;
  priceDeltaIqd: number;
}

interface AvailabilityRow extends AvailabilitySnapshot {
  entityType: 'service' | 'item';
  entityId: number;
}

interface PublicServicesCatalog {
  services: ServiceRow[];
  items: ServiceItemRow[];
  fabrics?: FabricRow[];
  itemFabrics?: ItemFabricLink[];
  availability?: AvailabilityRow[];
  mediaAssets?: CatalogMediaAssetLite[];
}

export const AboutPage: React.FC = () => {
  const { t } = useI18n();
  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">
        {t('عن غيمة لوندري — بغداد', 'About Ghayma Laundry — Baghdad')}
      </h1>
      <p className="mt-4 text-base leading-relaxed text-slate-600">
        {t(
          'تأسست غيمة لوندري لتقديم تجربة عناية احترافية بالملابس والمفروشات مصممة خصيصاً لسكان مجمع دار السلام السكني في بغداد، بالاعتماد على منظومة تشغيلية رقمية متكاملة.',
          'Ghayma Laundry delivers dedicated garment and home-textile care tailored for Dar Al-Salam Residential Complex in Baghdad, backed by an end-to-end digital ERP/CRM platform.',
        )}
      </p>
      <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
        {[
          {
            title: t('توثيق بصري موثوق', 'Photo-Verified Care'),
            body: t(
              'تصوير كل قطعة عند الاستلام المباشر أو قبل الاستلام عبر المندوب لحفظ حق العميل وتوثيق أي ملاحظات.',
              'Multi-stage garment photography protects your items from pickup through final quality inspection.',
            ),
          },
          {
            title: t('تنظيم حسب الأبنية والشقق', 'Complex-Native Addressing'),
            body: t(
              'قاعدة بيانات دقيقة تشمل 36 بناية و3,224 شقة في الفئات A إلى E لضمان عدم تأخر أو التباس أي طلب.',
              'Structured index of 36 buildings and 3,224 apartments across Categories A–E eliminates delivery confusion.',
            ),
          },
          {
            title: t('شفافية مالية وفواتير رسمية', 'Transparent Billing'),
            body: t(
              'فصل واضح بين الفاتورة وإيصال القبض مع دعم الدفعات الجزئية والمتعددة بالدينار العراقي ونقاط الولاء.',
              'Clear separation of invoices and payment receipts in IQD, with partial payment support and loyalty rewards.',
            ),
          },
        ].map((card) => (
          <div key={card.title} className="rounded-2xl border border-slate-200 bg-white p-6">
            <h2 className="text-lg font-bold text-slate-950">{card.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{card.body}</p>
          </div>
        ))}
      </div>
    </PageTransition>
  );
};

export const ServicesPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-services'],
    queryFn: fetchPublicServicesCatalog,
  });

  const svcAvailMap = new Map(
    (data?.availability ?? []).filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
  );
  const mediaAssets = data?.mediaAssets ?? [];
  const servicesList = data?.services ?? [];

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold text-slate-950">
            {t('خدماتنا المتكاملة (6 أقسام بدون سجاد)', 'Our Garment Care Services (6 Core Sections)')}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {t(
              'اختر الخدمة المناسبة أو اجمع بين عدة خدمات في طلب واحد مع دعم اختيار الأقمشة والقياسات. (ملاحظة: لا يتوفر غسل السجاد).',
              'Choose a service or combine multiple garment care options with fabric & sizing details. (No carpet washing).',
            )}
          </p>
        </div>
        <Link
          to="/book"
          className="inline-flex items-center justify-center rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0"
        >
          {t('بدء الحجز الإلكتروني', 'Start Online Booking')}
        </Link>
      </div>

      {isLoading ? (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : isError ? (
        <div className="mt-10 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <p className="text-sm font-semibold text-red-900">
            {t('تعذر تحميل الخدمات من الخادم حالياً.', 'Unable to load services from server right now.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 rounded-xl bg-red-700 px-5 py-2 text-xs font-semibold text-white hover:bg-red-800"
          >
            {t('إعادة المحاولة', 'Try Again')}
          </button>
        </div>
      ) : servicesList.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
          <p className="text-sm font-semibold text-amber-900">
            {t('لا توجد خدمات متاحة للعرض حالياً.', 'No services are currently available to display.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {t('تحديث القائمة', 'Refresh List')}
          </button>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {(data?.services ?? []).map((svc) => {
            const avail = evaluateBookability({ service: svcAvailMap.get(svc.id) ?? null });
            const svcItems = (data?.items ?? []).filter((i) => i.serviceId === svc.id);
            const isInspection = svc.pricingMethod === 'inspection' || svc.basePriceIqd === 0;
            const visual = resolveCatalogItemVisual({
              serviceId: svc.id,
              assets: mediaAssets,
              serviceImageUrl: svc.imageUrl,
            });
            return (
              <div
                key={svc.id}
                className={`flex flex-col overflow-hidden rounded-2xl border bg-white ${
                  avail.bookable ? 'border-slate-200' : 'border-amber-200 opacity-90'
                }`}
              >
                {visual.imageUrl && (
                  <img
                    src={visual.imageUrl}
                    alt={locale === 'ar' ? svc.nameAr : svc.nameEn}
                    referrerPolicy="no-referrer"
                    className="h-48 w-full object-cover border-b border-slate-100"
                  />
                )}
                <div className="flex flex-1 flex-col justify-between p-6">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        {t(`المدة التقديرية: ${svc.estimatedHours} ساعة`, `Est. ${svc.estimatedHours} hours`)} ·{' '}
                        {getPricingMethodLabel(svc.pricingMethod, locale)} · {svcItems.length} {t('بند', 'items')}
                      </span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {isInspection ? t('يتطلب معاينة', 'Requires Inspection') : formatIqd(svc.basePriceIqd, locale)}
                      </span>
                    </div>
                    <h2 className="mt-2 text-xl font-bold text-slate-950">
                      {locale === 'ar' ? svc.nameAr : svc.nameEn}
                    </h2>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600">
                      {locale === 'ar' ? svc.descriptionAr : svc.descriptionEn}
                    </p>
                    {svc.termsAr && (
                      <p className="mt-3 text-xs text-slate-500">
                        {t('الشروط:', 'Terms:')} {svc.termsAr}
                      </p>
                    )}
                    {!avail.bookable && (
                      <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                        {avail.reasonAr || t('متوقف مؤقتاً عن استقبال الطلبات', 'Temporarily paused')}
                      </p>
                    )}
                    {avail.bookable && avail.status === 'restricted' && avail.reasonAr && (
                      <p className="mt-3 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-medium text-blue-800">
                        {avail.reasonAr}
                      </p>
                    )}
                  </div>
                  <div className="mt-6 border-t border-slate-100 pt-4">
                    {avail.bookable ? (
                      <Link
                        to={`/book?service=${svc.id}`}
                        className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                      >
                        {t('احجز الآن', 'Book Now')}
                      </Link>
                    ) : (
                      <span className="inline-flex items-center rounded-xl bg-slate-200 px-4 py-2 text-xs font-semibold text-slate-500">
                        {t('متوقف مؤقتاً', 'Temporarily Unavailable')}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PageTransition>
  );
};

export const PricingPage: React.FC = () => {
  const { t, locale } = useI18n();
  const [selectedServiceId, setSelectedServiceId] = useState<number | 'all'>('all');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-services'],
    queryFn: fetchPublicServicesCatalog,
  });

  const svcMap = new Map((data?.services ?? []).map((s) => [s.id, s]));
  const fabricMap = new Map((data?.fabrics ?? []).map((f) => [f.id, f]));
  const svcAvailMap = new Map(
    (data?.availability ?? []).filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
  );
  const itemAvailMap = new Map(
    (data?.availability ?? []).filter((a) => a.entityType === 'item').map((a) => [a.entityId, a]),
  );
  const mediaAssets = data?.mediaAssets ?? [];

  const items = (data?.items ?? []).filter(
    (item) => selectedServiceId === 'all' || item.serviceId === selectedServiceId,
  );

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">
        {t('لائحة الأسعار والأقمشة المعتمدة (IQD)', 'Official Service & Fabric Price List (IQD)')}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        {t(
          'الأسعار محدثة مباشرة من لوحة إدارة غيمة لوندري وتشمل دعم نوع القماش وطرق التسعير المتعددة. التوصيل مجاني داخل مجمع دار السلام للطلبات فوق 25,000 د.ع.',
          'Live pricing synced from Ghayma ERP with fabric care & measurement pricing. Free pickup/delivery in Dar Al-Salam above 25,000 IQD.',
        )}
      </p>

      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedServiceId('all')}
          className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
            selectedServiceId === 'all'
              ? 'bg-blue-600 text-white'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
          }`}
        >
          {t('جميع الفئات', 'All Categories')}
        </button>
        {(data?.services ?? []).map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedServiceId(s.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
              selectedServiceId === s.id
                ? 'bg-blue-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {locale === 'ar' ? s.nameAr : s.nameEn}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="mt-6 h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
      ) : isError ? (
        <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <p className="text-sm font-semibold text-red-900">
            {t('تعذر تحميل لائحة الأسعار حالياً.', 'Unable to load the price list right now.')}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 rounded-xl bg-red-700 px-5 py-2 text-xs font-semibold text-white hover:bg-red-800"
          >
            {t('إعادة المحاولة', 'Try Again')}
          </button>
        </div>
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center">
          <p className="text-sm font-semibold text-amber-900">
            {t('لا توجد بنود تسعير متاحة في هذه الفئة حالياً.', 'No pricing items are currently available in this category.')}
          </p>
          <button
            type="button"
            onClick={() => {
              if (selectedServiceId !== 'all') setSelectedServiceId('all');
              else void refetch();
            }}
            className="mt-4 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
          >
            {selectedServiceId !== 'all'
              ? t('عرض جميع الفئات', 'Show All Categories')
              : t('تحديث الأسعار', 'Refresh Prices')}
          </button>
        </div>
      ) : (
      <div className="mt-6 overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-3.5 text-start font-semibold">{t('القطعة / البند', 'Item')}</th>
              <th className="px-5 py-3.5 text-start font-semibold">{t('الخدمة والأقمشة', 'Service & Fabrics')}</th>
              <th className="px-5 py-3.5 text-start font-semibold">{t('الوحدة / التسعير', 'Unit & Method')}</th>
              <th className="px-5 py-3.5 text-end font-semibold">{t('السعر', 'Price')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const svc = svcMap.get(item.serviceId);
              const visual = resolveCatalogItemVisual({
                serviceId: item.serviceId,
                serviceItemId: item.id,
                assets: mediaAssets,
                itemImageUrl: item.imageUrl,
                serviceImageUrl: svc?.imageUrl,
              });
              const method = item.pricingMethod || svc?.pricingMethod || 'per_piece';
              const isInspection = method === 'inspection';
              const linkedFabrics = (data?.itemFabrics ?? [])
                .filter((lnk) => lnk.serviceItemId === item.id)
                .map((lnk) => fabricMap.get(lnk.fabricId))
                .filter((f): f is FabricRow => Boolean(f));
              const bookability = evaluateBookability({
                service: svcAvailMap.get(item.serviceId) ?? null,
                item: itemAvailMap.get(item.id) ?? null,
              });

              return (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-medium text-slate-900">
                    <div className="flex items-center gap-3">
                      {visual.imageUrl && (
                        <img
                          src={visual.imageUrl}
                          alt={locale === 'ar' ? item.nameAr : item.nameEn}
                          className="h-11 w-14 rounded-lg border border-slate-200 object-cover shrink-0"
                        />
                      )}
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900">
                            {locale === 'ar' ? item.nameAr : item.nameEn}
                          </span>
                          {!bookability.bookable && (
                            <span className="text-[11px] font-bold text-amber-700">
                              · {t('متوقف مؤقتاً', 'Paused')}
                            </span>
                          )}
                        </div>
                        {(locale === 'ar' ? item.descriptionAr : item.descriptionEn) && (
                          <span className="mt-0.5 block text-xs font-normal text-slate-500">
                            {locale === 'ar' ? item.descriptionAr : item.descriptionEn}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    <span className="block font-medium text-slate-800">
                      {svc ? (locale === 'ar' ? svc.nameAr : svc.nameEn) : '—'}
                    </span>
                    {linkedFabrics.length > 0 && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        {linkedFabrics
                          .slice(0, 4)
                          .map((fab) => (locale === 'ar' ? fab.nameAr : fab.nameEn))
                          .join(' · ')}
                        {linkedFabrics.length > 4 ? ` (+${linkedFabrics.length - 4})` : ''}
                      </p>
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-slate-500 text-xs">
                    <span className="block font-semibold text-slate-700">{item.unitLabelAr}</span>
                    <span>{getPricingMethodLabel(method, locale)}</span>
                  </td>
                  <td className="px-5 py-3.5 text-end font-mono font-semibold text-slate-900 tabular-nums">
                    {isInspection ? (
                      <span className="text-amber-700 text-xs font-bold">
                        {t('يتطلب معاينة', 'Requires Inspection')}
                      </span>
                    ) : (
                      formatIqd(item.priceIqd, locale)
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}
    </PageTransition>
  );
};

export const HowItWorksPage: React.FC = () => {
  const { t } = useI18n();
  const steps = [
    {
      num: '01',
      title: t('اختيار الخدمة والشقة', 'Select Service & Apartment'),
      desc: t('تختار البناية والطابق والشقة في مجمع دار السلام مع القطع المطلوبة وموعد الاستلام.', 'Specify your Dar Al-Salam building, floor, apartment, items, and pickup window.'),
    },
    {
      num: '02',
      title: t('الاستلام وتوثيق الصور', 'Pickup & Photo Documentation'),
      desc: t('يلتقط المندوب أو موظف الاستقبال صوراً للقطع قبل البدء لتوثيق الحالة والبقع.', 'Staff document garments with stage-tagged photos before processing begins.'),
    },
    {
      num: '03',
      title: t('الفرز والمعالجة والكوي', 'Sorting, Treatment & Steam Finish'),
      desc: t('تُعالج الملابس حسب نوع القماش ثم تمر بفحص جودة دقيق قبل التغليف.', 'Fabric-specific cleaning and steam finishing followed by formal quality inspection.'),
    },
    {
      num: '04',
      title: t('التسليم والتحصيل والولاء', 'Delivery, Receipt & Loyalty Points'),
      desc: t('يصلك إشعار الجاهزية ويتم التسليم لباب الشقة مع وصل قبض رسمي ونقاط ولاء.', 'Delivered to your door with official receipt and automatic loyalty credit.'),
    },
  ];

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">{t('طريقة عمل غيمة لوندري', 'How Ghayma Laundry Works')}</h1>
      <RevealSection className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
        {steps.map((s) => (
          <div key={s.num} className="rounded-2xl border border-slate-200 bg-white p-6">
            <span className="font-mono text-xs font-semibold text-blue-700">{s.num}.</span>
            <h2 className="mt-2 text-lg font-bold text-slate-950">{s.title}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{s.desc}</p>
          </div>
        ))}
      </RevealSection>
    </PageTransition>
  );
};

export const ContactPage: React.FC = () => {
  const { t, locale } = useI18n();
  const { siteConfig } = useSiteSettings();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim() || !message.trim()) return;
    setSent(true);
  };

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
        <div className="space-y-6 md:col-span-5">
          <h1 className="text-3xl font-bold text-slate-950">{t('تواصل مع غيمة لوندري', 'Contact Ghayma Laundry')}</h1>
          <p className="text-sm leading-relaxed text-slate-600">
            {locale === 'ar' ? siteConfig.descriptionAr : siteConfig.descriptionEn}
          </p>
          <div className="space-y-4 border-t border-slate-200 pt-6 text-sm text-slate-700">
            <div className="flex items-center gap-3">
              <MapPin className="h-4 w-4 text-blue-600" />
              <span>{locale === 'ar' ? siteConfig.addressAr : siteConfig.addressEn}</span>
            </div>
            <div className="flex items-center gap-3">
              <Phone className="h-4 w-4 text-blue-600" />
              <span dir="ltr" className="font-mono tabular-nums">{siteConfig.supportPhone}</span>
            </div>
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-blue-600" />
              <span dir="ltr">{siteConfig.supportEmail}</span>
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 md:col-span-7">
          {sent ? (
            <div className="py-10 text-center">
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" />
              <h2 className="mt-3 text-lg font-bold text-slate-950">
                {t('تم استلام رسالتك بنجاح', 'Message Received')}
              </h2>
              <p className="mt-2 text-sm text-slate-600">
                {t('سيتواصل معك فريق الاستقبال في أقرب وقت.', 'Our reception team will reach out shortly.')}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSent(false);
                  setMessage('');
                }}
                className="mt-5 rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
              >
                {t('إرسال رسالة أخرى', 'Send Another Message')}
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('الاسم الكامل', 'Full Name')}</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('رقم الهاتف', 'Phone Number')}</label>
                <input
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0770 000 0000"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-mono focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">{t('الرسالة أو الملاحظة', 'Message')}</label>
                <textarea
                  required
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <Send className="h-4 w-4" />
                <span>{t('إرسال الرسالة', 'Send Message')}</span>
              </button>
            </form>
          )}
        </div>
      </div>
    </PageTransition>
  );
};
