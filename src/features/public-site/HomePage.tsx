import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  Clock,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Sparkles,
  Truck,
} from 'lucide-react';
import {
  InteractiveSpotlightCard,
  MagneticButton,
  PageTransition,
  RevealSection,
  StaggerCard,
  StaggerGrid,
} from '../../components/MotionPrimitives.tsx';
import { PWAInstallButton } from '../../components/PWAInstallButton.tsx';
import { fetchPublicServicesCatalog } from '../../lib/publicCatalog.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import {
  buildWaMeUrl,
  BUSINESS_WHATSAPP_LOCAL,
  formatIqd,
  resolveCatalogItemVisual,
} from '../../utils/domainRules.ts';

interface PublicService {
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
}

export const HomePage: React.FC = () => {
  const { t, locale } = useI18n();
  const { siteConfig } = useSiteSettings();
  const navigate = useNavigate();
  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;
  const [quickTrackOrder, setQuickTrackOrder] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-services'],
    queryFn: fetchPublicServicesCatalog,
  });

  const servicesList = (data?.services ?? []) as PublicService[];
  const mediaAssets = data?.mediaAssets ?? [];

  const handleQuickTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = quickTrackOrder.trim().toUpperCase();
    if (!cleaned) {
      navigate('/track');
      return;
    }
    navigate(`/track/${encodeURIComponent(cleaned)}`);
  };

  const whatsappContactHref = buildWaMeUrl(
    BUSINESS_WHATSAPP_LOCAL,
    t(
      'مرحباً غيمة لوندري، لدي استفسار بخصوص خدمة الغسيل والتوصيل في مجمع دار السلام.',
      'Hello Ghayma Laundry, I have an inquiry regarding pickup & laundry service.',
    ),
  );

  return (
    <PageTransition>
      {/* 1. Focused Hero Section */}
      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:py-18">
          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-between lg:col-span-6">
              <div>
                <motion.p
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: GHAIMA_EASE }}
                  className="text-xs font-semibold tracking-wide text-blue-700"
                >
                  {locale === 'ar' ? siteConfig.addressAr : siteConfig.addressEn}
                </motion.p>
                <motion.h1
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.05, ease: GHAIMA_EASE }}
                  className="mt-3 text-[clamp(2rem,4vw,3.35rem)] font-bold leading-[1.15] tracking-tight text-slate-950"
                >
                  {t(
                    'عناية فاخرة بملابسك، تُحجز في خطوات بسيطة من باب شقتك.',
                    'Effortless garment care, collected directly from your Dar Al-Salam apartment.',
                  )}
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.1, ease: GHAIMA_EASE }}
                  className="mt-4 max-w-xl text-base leading-relaxed text-slate-600"
                >
                  {locale === 'ar' ? siteConfig.descriptionAr : siteConfig.descriptionEn}
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.15, ease: GHAIMA_EASE }}
                  className="mt-7 flex flex-wrap items-center gap-3.5"
                >
                  <MagneticButton
                    onClick={() => navigate('/book')}
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-blue-600 px-7 py-3.5 text-sm font-bold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{t('احجز الآن', 'Book Now')}</span>
                    <ArrowIcon className="h-4 w-4" />
                  </MagneticButton>
                  <Link
                    to="/track"
                    className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{t('تتبع طلبك', 'Track Order')}</span>
                  </Link>
                  <PWAInstallButton variant="primary" />
                </motion.div>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-5 text-xs text-slate-500">
                <span>{t('توصيل لباب الشقة', 'Doorstep Pickup')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('توثيق بالصور وفحص جودة', 'Photo-Verified QC')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('تسعير واضح بالدينار العراقي', 'Transparent IQD Pricing')}</span>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.08, ease: GHAIMA_EASE }}
              className="relative min-h-[280px] overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 lg:col-span-6"
            >
              <img
                src="/assets/images/hero_ghayma_atelier_1796617071610.jpg"
                alt={t('مركز غيمة لوندري للعناية بالملابس', 'Ghayma Laundry garment care atelier')}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/15 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-6 text-white">
                <p className="text-xs font-medium text-blue-200">
                  {t('خدمة مخصصة لمجمع دار السلام (A–E)', 'Dedicated to Dar Al-Salam Complex (A–E)')}
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {t(
                    'استلام مباشر من الطابق والشقة خلال الموعد الذي يناسبك',
                    'Direct floor-to-door collection at your chosen time window',
                  )}
                </p>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* 2. Simple 3-Step How It Works */}
      <RevealSection className="border-b border-slate-200/80 bg-slate-50">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-950">
                {t('كيف تحجز في غيمة؟', 'How Ghayma Works')}
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                {t('ثلاث خطوات واضحة من اختيار الخدمة حتى عودة ملابسك لباب الشقة.', 'Three simple steps from selection to doorstep delivery.')}
              </p>
            </div>
            <Link
              to="/book"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              <span>{t('ابدأ الحجز الآن', 'Start Booking')}</span>
              <ArrowIcon className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                icon: Sparkles,
                step: '01',
                title: t('اختر الخدمة والقطع', 'Choose Services & Items'),
                desc: t(
                  'تصفح خدمات الغسيل والكوي والستائر والمفروشات والأحذية وأضف القطع بنقرة واحدة.',
                  'Pick wash & iron, steam press, curtains, bedding, or shoe care in seconds.',
                ),
              },
              {
                icon: MapPin,
                step: '02',
                title: t('حدد شقتك وموعد الاستلام', 'Pick Your Unit & Time'),
                desc: t(
                  'اختر البناية والطابق والشقة في مجمع دار السلام وحدد الفترة الزمنية المناسبة لوصول المندوب.',
                  'Select your building, floor, and apartment along with a convenient pickup window.',
                ),
              },
              {
                icon: Truck,
                step: '03',
                title: t('استلام ومعالجة وتوصيل لباب الشقة', 'Clean, Inspected & Delivered'),
                desc: t(
                  'توثيق بالصور، فحص جودة دقيق، وتوصيل للبيت مع فاتورة رسمية وتتبع لحظي للطلب.',
                  'Photo documentation, quality check, and doorstep delivery with live order tracking.',
                ),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="rounded-2xl border border-slate-200/90 bg-white p-6">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-blue-700">{item.step}.</span>
                    <Icon className="h-5 w-5 text-slate-700" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-950">{item.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </RevealSection>

      {/* 3. Core Services Overview (Direct Route to Booking, No Pricing Clutter) */}
      <RevealSection className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {t('الخدمات الأساسية في غيمة لوندري', 'Our Core Laundry & Care Services')}
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              {t(
                'اختر الخدمة المطلوبة للانتقال مباشرة إلى قائمة القطع وإتمام الحجز (لا يتوفر غسل السجاد).',
                'Select any service to view its items and book directly (carpet washing is not offered).',
              )}
            </p>
          </div>
          <Link
            to="/pricing"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            <span>{t('عرض قائمة الأسعار الكاملة', 'View Full Pricing')}</span>
            <ArrowIcon className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : isError ? (
          <div className="mt-8 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm font-semibold text-red-900">
              {t('تعذر تحميل قائمة الخدمات حالياً.', 'Unable to load services right now.')}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 min-h-[44px] rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              {t('إعادة المحاولة', 'Try Again')}
            </button>
          </div>
        ) : servicesList.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="text-sm font-semibold text-amber-900">
              {t('لا توجد خدمات ظاهرة حالياً.', 'No services are currently available.')}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 min-h-[44px] rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              {t('تحديث الخدمات', 'Refresh Services')}
            </button>
          </div>
        ) : (
          <StaggerGrid className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {servicesList.slice(0, 6).map((svc, idx) => {
              const isInspection = svc.pricingMethod === 'inspection' || svc.basePriceIqd === 0;
              const visual = resolveCatalogItemVisual({
                serviceId: svc.id,
                assets: mediaAssets,
                serviceImageUrl: svc.imageUrl,
              });
              return (
                <StaggerCard key={svc.id}>
                  <InteractiveSpotlightCard className="h-full">
                    <Link to={`/book?service=${svc.id}`} className="flex h-full flex-col group">
                      <div className="aspect-[16/10] w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                        {visual.imageUrl ? (
                          <img
                            src={visual.imageUrl}
                            alt={locale === 'ar' ? svc.nameAr : svc.nameEn}
                            referrerPolicy="no-referrer"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-bold text-slate-400">
                            {locale === 'ar' ? svc.nameAr : svc.nameEn}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-1 flex-col justify-between p-5">
                        <div>
                          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                            <span className="font-mono font-semibold text-blue-700">0{idx + 1}.</span>
                            <span className="font-mono font-semibold tabular-nums">
                              {isInspection
                                ? t('يتطلب معاينة', 'Inspection')
                                : t(`ابتداءً من ${formatIqd(svc.basePriceIqd, 'ar')}`, `From ${formatIqd(svc.basePriceIqd, 'en')}`)}
                            </span>
                          </div>
                          <h3 className="mt-2 text-base font-bold text-slate-950">
                            {locale === 'ar' ? svc.nameAr : svc.nameEn}
                          </h3>
                          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-600">
                            {locale === 'ar' ? svc.descriptionAr : svc.descriptionEn}
                          </p>
                        </div>
                        <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs">
                          <span className="text-slate-500 tabular-nums">
                            {t(`التنفيذ: ${svc.estimatedHours} ساعة`, `Est. ${svc.estimatedHours}h`)}
                          </span>
                          <span className="inline-flex items-center gap-1 font-bold text-blue-700 group-hover:underline">
                            <span>{t('احجز الخدمة', 'Book')}</span>
                            <ArrowIcon className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </div>
                    </Link>
                  </InteractiveSpotlightCard>
                </StaggerCard>
              );
            })}
          </StaggerGrid>
        )}
      </RevealSection>

      {/* 4. Order Tracking + Pickup Info & Contact Conversion Strip */}
      <RevealSection className="border-t border-slate-200/80 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Quick Track Order Widget */}
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 lg:col-span-6">
              <p className="text-xs font-bold text-blue-700">{t('تتبع فوري للطلب', 'Instant Order Tracking')}</p>
              <h2 className="mt-1.5 text-xl font-bold text-slate-950">
                {t('تابع حالة طلبك برقم الفاتورة أو QR', 'Track Your Order Status Live')}
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {t(
                  'أدخل رقم الطلب (مثل GHM-26123456) لمعرفة مرحلة الغسيل أو موعد وصول المندوب.',
                  'Enter your order number to check live laundry or courier status.',
                )}
              </p>

              <form onSubmit={handleQuickTrackSubmit} className="mt-5 flex flex-col gap-2.5 sm:flex-row">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 start-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={quickTrackOrder}
                    onChange={(e) => setQuickTrackOrder(e.target.value)}
                    dir="ltr"
                    placeholder="GHM-26..."
                    aria-label={t('رقم الطلب', 'Order Number')}
                    className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-white ps-10 pe-4 font-mono text-base sm:text-sm focus:border-blue-600 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="min-h-[48px] rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {t('تتبع الآن', 'Track Order')}
                </button>
              </form>
            </div>

            {/* Pickup Coverage & Contact Details */}
            <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-6">
              <div>
                <p className="text-xs font-bold text-blue-700">
                  {t('الاستلام والتوصيل والتواصل', 'Pickup Policy & Direct Contact')}
                </p>
                <h2 className="mt-1.5 text-xl font-bold text-slate-950">
                  {t('خدمة يومية داخل مجمع دار السلام (A–E)', 'Daily Service Across Dar Al-Salam (A–E)')}
                </h2>
                <div className="mt-4 space-y-2.5 text-xs text-slate-600">
                  <p className="flex items-center gap-2">
                    <Clock className="h-4 w-4 shrink-0 text-blue-600" />
                    <span>{locale === 'ar' ? siteConfig.hoursAr : siteConfig.hoursEn}</span>
                  </p>
                  <p className="flex items-center gap-2">
                    <Truck className="h-4 w-4 shrink-0 text-blue-600" />
                    <span>
                      {t(
                        'توصيل مجاني للطلبات فوق 25,000 د.ع · تجهيز قياسي 48 ساعة أو مستعجل 24 ساعة.',
                        'Free delivery over 25,000 IQD · Standard 48h or Express 24h turnaround.',
                      )}
                    </span>
                  </p>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
                <a
                  href={whatsappContactHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 transition-colors"
                >
                  <MessageCircle className="h-4 w-4" />
                  <span>{t('واتساب المباشر', 'WhatsApp Us')}</span>
                </a>
                <a
                  href={`tel:${siteConfig.supportPhone.replace(/\s+/g, '')}`}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Phone className="h-4 w-4 text-blue-600" />
                  <span dir="ltr" className="font-mono tabular-nums">{siteConfig.supportPhone}</span>
                </a>
                <Link
                  to="/book"
                  className="ms-auto inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
                >
                  <span>{t('احجز الآن', 'Book Now')}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>
    </PageTransition>
  );
};
