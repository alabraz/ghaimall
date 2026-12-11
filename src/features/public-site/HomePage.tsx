import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Camera, CheckCircle2, Clock, ShieldCheck, Truck } from 'lucide-react';
import {
  InteractiveSpotlightCard,
  MagneticButton,
  PageTransition,
  RevealSection,
  StaggerCard,
  StaggerGrid,
} from '../../components/MotionPrimitives.tsx';
import { fetchPublicServicesCatalog } from '../../lib/publicCatalog.ts';
import { PWAInstallButton } from '../../components/PWAInstallButton.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import {
  formatIqd,
  getPricingMethodLabel,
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
  termsAr: string | null;
}

export const HomePage: React.FC = () => {
  const { t, locale } = useI18n();
  const { siteConfig } = useSiteSettings();
  const navigate = useNavigate();
  const ArrowIcon = locale === 'ar' ? ArrowLeft : ArrowRight;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['public-services'],
    queryFn: fetchPublicServicesCatalog,
  });

  const servicesList = (data?.services ?? []) as PublicService[];
  const mediaAssets = data?.mediaAssets ?? [];

  return (
    <PageTransition>
      {/* 1. Architectural Hero Section */}
      <section className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:py-20">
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
                  className="mt-4 text-[clamp(2.1rem,4vw,3.5rem)] font-bold leading-[1.15] tracking-tight text-slate-950"
                >
                  {t(
                    'عناية دقيقة بملابسك، تبدأ من باب شقتك في دار السلام.',
                    'Precision garment care, collected right from your Dar Al-Salam doorstep.',
                  )}
                </motion.h1>
                <motion.p
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.1, ease: GHAIMA_EASE }}
                  className="mt-5 max-w-xl text-base leading-relaxed text-slate-600"
                >
                  {locale === 'ar' ? siteConfig.descriptionAr : siteConfig.descriptionEn}
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45, delay: 0.15, ease: GHAIMA_EASE }}
                  className="mt-8 flex flex-wrap items-center gap-4"
                >
                  <MagneticButton
                    onClick={() => navigate('/book')}
                    className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-6 py-3.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{t('احجز خدمة الآن', 'Book a Pickup')}</span>
                    <ArrowIcon className="h-4 w-4" />
                  </MagneticButton>
                  <Link
                    to="/track"
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3.5 text-sm font-semibold text-slate-800 hover:border-slate-300 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                  >
                    <span>{t('تتبع طلبك', 'Track Order')}</span>
                  </Link>
                  <PWAInstallButton variant="primary" />
                </motion.div>
              </div>

              <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-100 pt-6 text-xs text-slate-500">
                <span>{t('توثيق بالصور قبل وبعد', 'Before & After Photos')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('تسعير شفاف بالدينار العراقي', 'Transparent IQD Pricing')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('نقاط ولاء تلقائية', 'Automated Loyalty Points')}</span>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.55, delay: 0.08, ease: GHAIMA_EASE }}
              className="relative min-h-[300px] overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-100 lg:col-span-6"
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
                  {t('خدمة مخصصة لمجمع دار السلام', 'Dedicated to Dar Al-Salam Complex')}
                </p>
                <p className="mt-1 text-lg font-semibold">
                  {t(
                    'استلام مباشر من الطابق والشقة مع فحص جودة موثق',
                    'Floor-to-door collection with documented quality inspection',
                  )}
                </p>
              </div>
            </motion.div>
          </div>

          {/* 4-Column Proof Strip */}
          <div className="mt-12 grid grid-cols-2 gap-6 border-t border-slate-200 pt-8 md:grid-cols-4">
            <div>
              <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">36</p>
              <p className="mt-1 text-xs text-slate-500">{t('بناية مخدومة بالكامل (A–E)', 'Serviced Buildings (A–E)')}</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">3,224</p>
              <p className="mt-1 text-xs text-slate-500">{t('شقة مرقمة ومربوطة بالنظام', 'Indexed Residential Apartments')}</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">6</p>
              <p className="mt-1 text-xs text-slate-500">{t('خدمات رئيسية متخصصة', 'Specialized Core Services')}</p>
            </div>
            <div>
              <p className="font-mono text-2xl font-bold text-slate-950 tabular-nums">24h</p>
              <p className="mt-1 text-xs text-slate-500">{t('متوسط تنفيذ الغسيل والكوي', 'Standard Turnaround Time')}</p>
            </div>
          </div>
        </div>
      </section>

      {/* 2. Bento Grid Core Services */}
      <RevealSection className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
              {t('خدمات عناية متخصصة لكل نسيج', 'Specialized Care for Every Fabric')}
            </h2>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              {t(
                '6 خدمات متخصصة تشمل الغسل والكوي، الكوي بالبخار، التنظيف الجاف، الملابس الداخلية، تعقيم الأحذية بالأشعة، والمفروشات (لا يتوفر غسل السجاد).',
                '6 dedicated services covering wash & iron, steam press, dry clean, underwear care, UV shoe sanitization, and bedding (no carpet washing).',
              )}
            </p>
          </div>
          <Link
            to="/services"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-blue-700 hover:text-blue-800 whitespace-nowrap shrink-0"
          >
            <span>{t('عرض جميع الخدمات والأسعار', 'All Services & Pricing')}</span>
            <ArrowIcon className="h-4 w-4" />
          </Link>
        </div>

        {isLoading ? (
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-64 animate-pulse rounded-2xl border border-slate-200 bg-white" />
            ))}
          </div>
        ) : isError ? (
          <div className="mt-10 rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
            <p className="text-sm font-semibold text-red-900">
              {t('تعذر تحميل قائمة الخدمات والأسعار حالياً.', 'Unable to load services and pricing right now.')}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-xl bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
            >
              {t('إعادة المحاولة', 'Try Again')}
            </button>
          </div>
        ) : servicesList.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="text-sm font-semibold text-amber-900">
              {t('لا توجد خدمات ظاهرة حالياً. يرجى تحديث القائمة أو المحاولة لاحقاً.', 'No services are currently available. Please refresh.')}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              {t('تحديث الخدمات', 'Refresh Services')}
            </button>
          </div>
        ) : (
        <StaggerGrid className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-12">
          {servicesList.slice(0, 6).map((svc, idx) => {
            const isWide = idx === 0 || idx === 3 || idx === 4;
            const isInspection = svc.pricingMethod === 'inspection' || svc.basePriceIqd === 0;
            const visual = resolveCatalogItemVisual({
              serviceId: svc.id,
              assets: mediaAssets,
              serviceImageUrl: svc.imageUrl,
            });
            return (
              <StaggerCard key={svc.id} className={isWide ? 'md:col-span-6 lg:col-span-6' : 'md:col-span-6 lg:col-span-6'}>
                <InteractiveSpotlightCard className="h-full">
                  <div className="flex h-full flex-col">
                    {visual.imageUrl && (
                      <div className="h-48 w-full overflow-hidden border-b border-slate-100 bg-slate-100">
                        <img
                          src={visual.imageUrl}
                          alt={locale === 'ar' ? svc.nameAr : svc.nameEn}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                        />
                      </div>
                    )}
                    <div className="flex flex-1 flex-col justify-between p-6">
                      <div>
                        <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                          <span>0{idx + 1}. {getPricingMethodLabel(svc.pricingMethod, locale)}</span>
                          <span className="font-mono tabular-nums">
                            {isInspection
                              ? t('يتطلب معاينة', 'Requires Inspection')
                              : t(`ابتداءً من ${formatIqd(svc.basePriceIqd, 'ar')}`, `From ${formatIqd(svc.basePriceIqd, 'en')}`)}
                          </span>
                        </div>
                        <h3 className="mt-2 text-lg font-bold text-slate-950">
                          {locale === 'ar' ? svc.nameAr : svc.nameEn}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-slate-600">
                          {locale === 'ar' ? svc.descriptionAr : svc.descriptionEn}
                        </p>
                      </div>
                      <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
                        <span className="text-slate-500">
                          {t(`مدة التنفيذ: ${svc.estimatedHours} ساعة`, `Est. ${svc.estimatedHours}h`)}
                        </span>
                        <Link
                          to={`/book?service=${svc.id}`}
                          className="font-semibold text-blue-700 hover:underline"
                        >
                          {t('احجز هذه الخدمة', 'Book this service')}
                        </Link>
                      </div>
                    </div>
                  </div>
                </InteractiveSpotlightCard>
              </StaggerCard>
            );
          })}
        </StaggerGrid>
        )}
      </RevealSection>

      {/* 3. How Photo Verification & Workflow Works */}
      <RevealSection className="border-y border-slate-200/80 bg-white">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
            {t('شفافية كاملة في كل مرحلة تشغيلية', 'Complete Transparency at Every Stage')}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            {t(
              'لا تغادر ملابسك باب شقتك دون توثيق حالتها بالصور، ولا تعود إليك إلا بعد اجتياز فحص الجودة.',
              'Every garment is photographed at pickup, tracked across treatment stages, and verified before delivery.',
            )}
          </p>

          <div className="mt-10 grid grid-cols-1 gap-8 md:grid-cols-4">
            {[
              {
                icon: Truck,
                step: '01',
                title: t('حجز وتحديد الشقة', 'Select Building & Apt'),
                desc: t(
                  'اختر الفئة والبناية والطابق والشقة في مجمع دار السلام وحدد وقت الاستلام المناسب.',
                  'Pick your exact Dar Al-Salam building, floor, and apartment with preferred pickup slot.',
                ),
              },
              {
                icon: Camera,
                step: '02',
                title: t('تصوير ما قبل الاستلام', 'Before-Pickup Photos'),
                desc: t(
                  'يوثق المندوب أو موظف الاستقبال عدد القطع والبقع أو الملاحظات بالصور داخل ملف الطلب.',
                  'Courier or reception captures photos and documents stains or pre-existing marks.',
                ),
              },
              {
                icon: ShieldCheck,
                step: '03',
                title: t('معالجة وفحص جودة', 'Treatment & QC'),
                desc: t(
                  'فرز، غسيل، كوي بالبخار، ثم فحص جودة موثق بصور قبل الإغلاق النهائي.',
                  'Sorted washing, steam pressing, and documented quality inspection before packaging.',
                ),
              },
              {
                icon: CheckCircle2,
                step: '04',
                title: t('تسليم وفاتورة وولاء', 'Delivery, Invoice & Loyalty'),
                desc: t(
                  'تسليم لباب الشقة مع فاتورة رسمية ووصل قبض وإضافة نقاط الولاء تلقائياً.',
                  'Doorstep delivery with formal invoice, payment receipt, and automatic loyalty points.',
                ),
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.step} className="flex flex-col border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between text-slate-400">
                    <span className="font-mono text-xs font-semibold text-blue-700">{item.step}.</span>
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

      {/* 4. Dar Al-Salam Coverage Feature */}
      <RevealSection className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="grid grid-cols-1 items-stretch lg:grid-cols-12">
            <div className="h-64 lg:col-span-6 lg:h-auto">
              <img
                src="/assets/images/dar_alsalam_complex_1796617072687.jpg"
                alt={t('مجمع دار السلام السكني في بغداد', 'Dar Al-Salam Residential Complex Baghdad')}
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-center p-8 lg:col-span-6 lg:p-12">
              <p className="text-xs font-semibold text-blue-700">
                {t('تغطية سكنية متكاملة', 'Complete Complex Coverage')}
              </p>
              <h2 className="mt-2 text-2xl font-bold text-slate-950">
                {t('نظام عنونة دقيق لجميع فئات مجمع دار السلام (A–E)', 'Exact Addressing Across Categories A–E')}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                {t(
                  'من أبنية الفئة A ذات الـ6 شقق في الطابق، مروراً بفئات B وC وD، وصولاً إلى أبراج الفئة E ذات الـ27 طابقاً. كل شقة مسجلة برمز بنايتها وطابقها لضمان وصول المندوب دون أخطاء.',
                  'From Category A (6 units/floor) through B, C, D, up to 27-floor Category E towers. Every apartment is indexed by building and floor for accurate pickup.',
                )}
              </p>
              <div className="mt-6 grid grid-cols-5 gap-2 border-y border-slate-100 py-4 text-center font-mono text-xs tabular-nums">
                <div><span className="block font-bold text-slate-900">A</span><span className="text-slate-500">648</span></div>
                <div><span className="block font-bold text-slate-900">B</span><span className="text-slate-500">304</span></div>
                <div><span className="block font-bold text-slate-900">C</span><span className="text-slate-500">288</span></div>
                <div><span className="block font-bold text-slate-900">D</span><span className="text-slate-500">1,120</span></div>
                <div><span className="block font-bold text-slate-900">E</span><span className="text-slate-500">864</span></div>
              </div>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <Link
                  to="/book"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
                >
                  <Clock className="h-4 w-4" />
                  <span>{t('جدول موعد استلام', 'Schedule Pickup')}</span>
                </Link>
                <Link
                  to="/contact"
                  className="inline-flex items-center rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {t('تواصل معنا', 'Contact Us')}
                </Link>
              </div>
            </div>
          </div>
        </div>
      </RevealSection>
    </PageTransition>
  );
};
