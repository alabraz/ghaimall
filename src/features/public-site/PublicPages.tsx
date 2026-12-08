import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Mail, MapPin, Phone, Send } from 'lucide-react';
import { PageTransition, RevealSection } from '../../components/MotionPrimitives.tsx';
import { apiRequest } from '../../lib/apiClient.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { useSiteSettings } from '../../lib/siteSettingsContext.tsx';
import { formatIqd } from '../../utils/domainRules.ts';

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
  imageUrl?: string | null;
  priceIqd: number;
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
          'تأسست غيمة لوندري لتقديم تجربة عناية احترافية بالملابس والمفروشات مصممة خصيصاً لسكان مجمع دار السلام السكني في بغداد، بالاعتماد على منظومة تشغيلية رقمية متكاملة تطورها وتديرها تقنياً شركة ABRAZ+.',
          'Ghayma Laundry delivers dedicated garment and home-textile care tailored for Dar Al-Salam Residential Complex in Baghdad, backed by an end-to-end digital ERP/CRM platform engineered by ABRAZ+.',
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
  const { data, isLoading } = useQuery({
    queryKey: ['public-services'],
    queryFn: () =>
      apiRequest<{ services: ServiceRow[]; items: ServiceItemRow[] }>('/api/public/services'),
  });

  return (
    <PageTransition className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-3xl font-bold text-slate-950">
            {t('خدماتنا المتكاملة', 'Our Garment Care Services')}
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            {t('اختر الخدمة المناسبة أو اجمع بين عدة خدمات في طلب واحد.', 'Choose a service or combine multiple garment care options in one order.')}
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
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {(data?.services ?? []).map((svc) => (
            <div
              key={svc.id}
              className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              {svc.imageUrl && (
                <img
                  src={svc.imageUrl}
                  alt={locale === 'ar' ? svc.nameAr : svc.nameEn}
                  referrerPolicy="no-referrer"
                  className="h-48 w-full object-cover border-b border-slate-100"
                />
              )}
              <div className="flex flex-1 flex-col justify-between p-6">
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{t(`المدة التقديرية: ${svc.estimatedHours} ساعة`, `Est. ${svc.estimatedHours} hours`)}</span>
                    <span className="font-mono font-semibold text-slate-900 tabular-nums">
                      {formatIqd(svc.basePriceIqd, locale)}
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
                </div>
                <div className="mt-6 border-t border-slate-100 pt-4">
                  <Link
                    to={`/book?service=${svc.id}`}
                    className="inline-flex items-center rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                  >
                    {t('احجز الآن', 'Book Now')}
                  </Link>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </PageTransition>
  );
};

export const PricingPage: React.FC = () => {
  const { t, locale } = useI18n();
  const [selectedServiceId, setSelectedServiceId] = useState<number | 'all'>('all');

  const { data } = useQuery({
    queryKey: ['public-services'],
    queryFn: () =>
      apiRequest<{ services: ServiceRow[]; items: ServiceItemRow[] }>('/api/public/services'),
  });

  const svcMap = new Map((data?.services ?? []).map((s) => [s.id, s]));
  const items = (data?.items ?? []).filter(
    (item) => selectedServiceId === 'all' || item.serviceId === selectedServiceId,
  );

  return (
    <PageTransition className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold text-slate-950">
        {t('لائحة الأسعار المعتمدة (IQD)', 'Official Service Price List (IQD)')}
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        {t(
          'الأسعار محدثة مباشرة من لوحة إدارة غيمة لوندري. التوصيل مجاني داخل مجمع دار السلام للطلبات فوق 25,000 د.ع.',
          'Live pricing managed directly from the Ghayma ERP catalog. Free pickup & delivery in Dar Al-Salam above 25,000 IQD.',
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

      <div className="mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-start text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-5 py-3.5 text-start font-semibold">{t('القطعة / البند', 'Item')}</th>
              <th className="px-5 py-3.5 text-start font-semibold">{t('الخدمة', 'Service')}</th>
              <th className="px-5 py-3.5 text-start font-semibold">{t('الوحدة', 'Unit')}</th>
              <th className="px-5 py-3.5 text-end font-semibold">{t('السعر', 'Price')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => {
              const svc = svcMap.get(item.serviceId);
              const imgSrc = item.imageUrl || svc?.imageUrl || null;
              return (
                <tr key={item.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3.5 font-medium text-slate-900">
                    <div className="flex items-center gap-3">
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={locale === 'ar' ? item.nameAr : item.nameEn}
                          className="h-9 w-9 rounded-lg border border-slate-200 object-cover"
                        />
                      )}
                      <div>
                        <span className="block font-semibold text-slate-900">
                          {locale === 'ar' ? item.nameAr : item.nameEn}
                        </span>
                        {(locale === 'ar' ? item.descriptionAr : item.descriptionEn) && (
                          <span className="mt-0.5 block text-xs font-normal text-slate-500">
                            {locale === 'ar' ? item.descriptionAr : item.descriptionEn}
                          </span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {svc ? (locale === 'ar' ? svc.nameAr : svc.nameEn) : '—'}
                  </td>
                  <td className="px-5 py-3.5 text-slate-500">{item.unitLabelAr}</td>
                  <td className="px-5 py-3.5 text-end font-mono font-semibold text-slate-900 tabular-nums">
                    {formatIqd(item.priceIqd, locale)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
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
