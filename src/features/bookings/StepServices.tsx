import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  Minus,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { GHAIMA_EASE } from '../../lib/motion.ts';
import {
  evaluateBookability,
  formatIqd,
  getPricingMethodLabel,
  resolveCatalogItemVisual,
  type CatalogMediaAssetLite,
} from '../../utils/domainRules.ts';
import {
  getItemProgressiveFields,
  type BookingAvailabilityRow,
  type BookingFabricRow,
  type BookingItemFabricLink,
  type BookingServiceItemRow,
  type BookingServiceRow,
  type ItemSelectionConfig,
} from '../../utils/bookingFlow.ts';

interface StepServicesProps {
  services: BookingServiceRow[];
  items: BookingServiceItemRow[];
  fabrics: BookingFabricRow[];
  itemFabrics: BookingItemFabricLink[];
  mediaAssets: CatalogMediaAssetLite[];
  availability: BookingAvailabilityRow[];
  catalogLoading: boolean;
  catalogError: boolean;
  onRetryCatalog: () => void;
  activeServiceId: number | null;
  onSelectService: (serviceId: number) => void;
  quantities: Record<number, number>;
  itemConfigs: Record<number, ItemSelectionConfig>;
  onAdjustQty: (item: BookingServiceItemRow, delta: number) => void;
  onUpdateItemConfig: (itemId: number, patch: Partial<ItemSelectionConfig>) => void;
  selectedTotalPieces: number;
  formError: string | null;
  onContinue: () => void;
  locale: 'ar' | 'en';
  t: (ar: string, en: string) => string;
}

export const StepServices: React.FC<StepServicesProps> = ({
  services,
  items,
  fabrics,
  itemFabrics,
  mediaAssets,
  availability,
  catalogLoading,
  catalogError,
  onRetryCatalog,
  activeServiceId,
  onSelectService,
  quantities,
  itemConfigs,
  onAdjustQty,
  onUpdateItemConfig,
  selectedTotalPieces,
  formError,
  onContinue,
  locale,
  t,
}) => {
  const shouldReduce = useReducedMotion();
  const [itemSearch, setItemSearch] = useState('');
  const [openNotesForItem, setOpenNotesForItem] = useState<Record<number, boolean>>({});
  const NextArrow = locale === 'ar' ? ArrowLeft : ArrowRight;

  const svcAvailMap = useMemo(
    () =>
      new Map(
        availability.filter((a) => a.entityType === 'service').map((a) => [a.entityId, a]),
      ),
    [availability],
  );
  const itemAvailMap = useMemo(
    () =>
      new Map(
        availability.filter((a) => a.entityType === 'item').map((a) => [a.entityId, a]),
      ),
    [availability],
  );
  const serviceById = useMemo(() => new Map(services.map((s) => [s.id, s])), [services]);
  const fabricById = useMemo(() => new Map(fabrics.map((f) => [f.id, f])), [fabrics]);

  const effectiveServiceId = useMemo(() => {
    if (activeServiceId && serviceById.has(activeServiceId)) return activeServiceId;
    return services[0]?.id ?? null;
  }, [activeServiceId, serviceById, services]);

  const activeService = effectiveServiceId ? serviceById.get(effectiveServiceId) ?? null : null;

  const selectedCountByService = useMemo(() => {
    const counts = new Map<number, number>();
    for (const it of items) {
      const q = quantities[it.id] ?? 0;
      if (q > 0) {
        counts.set(it.serviceId, (counts.get(it.serviceId) ?? 0) + q);
      }
    }
    return counts;
  }, [items, quantities]);

  const serviceItems = useMemo(() => {
    if (!effectiveServiceId) return [];
    const scoped = items.filter((it) => it.serviceId === effectiveServiceId);
    const q = itemSearch.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter(
      (it) =>
        it.nameAr.toLowerCase().includes(q) ||
        it.nameEn.toLowerCase().includes(q) ||
        (it.descriptionAr ?? '').toLowerCase().includes(q),
    );
  }, [items, effectiveServiceId, itemSearch]);

  const activeServiceNotice = useMemo(() => {
    if (!effectiveServiceId) return null;
    const check = evaluateBookability({
      service: svcAvailMap.get(effectiveServiceId) ?? null,
    });
    return !check.bookable || check.status === 'restricted' ? check : null;
  }, [effectiveServiceId, svcAvailMap]);

  if (catalogLoading) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <div className="h-7 w-56 animate-pulse rounded-lg bg-slate-100" />
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div key={n} className="h-44 animate-pulse rounded-2xl bg-slate-100" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (catalogError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <AlertTriangle className="mx-auto h-7 w-7 text-red-700" />
        <p className="mt-2 text-sm font-bold text-red-950">
          {t('تعذر تحميل قائمة الخدمات والأسعار من الخادم.', 'Unable to load services from server.')}
        </p>
        <p className="mt-1 text-xs text-red-800">
          {t('تحقق من الاتصال بالإنترنت ثم أعد المحاولة.', 'Check your internet connection and retry.')}
        </p>
        <button
          type="button"
          onClick={onRetryCatalog}
          className="mt-4 min-h-[44px] rounded-xl bg-red-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-red-800"
        >
          {t('إعادة المحاولة', 'Try Again')}
        </button>
      </div>
    );
  }

  if (services.length === 0) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-center">
        <p className="text-sm font-bold text-amber-950">
          {t('لا توجد خدمات متوفرة للحجز في الوقت الحالي.', 'No services are currently available.')}
        </p>
        <button
          type="button"
          onClick={onRetryCatalog}
          className="mt-4 min-h-[44px] rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-blue-700"
        >
          {t('تحديث الخدمات', 'Refresh Services')}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* 1. Visual Service Cards */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-950 sm:text-xl">
              {t('ما الخدمة التي تحتاجها اليوم؟', 'What service do you need today?')}
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {t(
                'اختر خدمة ثم أضف القطع المطلوبة — يمكنك الجمع بين أكثر من خدمة في نفس الطلب.',
                'Select a service to view its items — you can combine multiple services in one order.',
              )}
            </p>
          </div>
          {selectedTotalPieces > 0 && (
            <span className="text-xs font-semibold text-blue-700 tabular-nums">
              {t(`${selectedTotalPieces} قطعة في السلة`, `${selectedTotalPieces} pieces in cart`)}
            </span>
          )}
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((svc) => {
            const isSelected = svc.id === effectiveServiceId;
            const svcCheck = evaluateBookability({ service: svcAvailMap.get(svc.id) ?? null });
            const svcCount = selectedCountByService.get(svc.id) ?? 0;
            const isInspectionSvc = svc.pricingMethod === 'inspection' || svc.basePriceIqd === 0;
            const svcVisual = resolveCatalogItemVisual({
              serviceId: svc.id,
              assets: mediaAssets,
              serviceImageUrl: svc.imageUrl,
            });

            return (
              <motion.button
                key={svc.id}
                type="button"
                whileTap={shouldReduce ? undefined : { scale: 0.985 }}
                transition={{ duration: 0.14, ease: GHAIMA_EASE }}
                onClick={() => {
                  onSelectService(svc.id);
                  setItemSearch('');
                }}
                aria-pressed={isSelected}
                className={`group flex flex-col overflow-hidden rounded-2xl border text-start transition-colors ${
                  isSelected
                    ? 'border-blue-600 bg-blue-50/40 ring-1 ring-blue-600'
                    : 'border-slate-200 bg-white hover:border-blue-300'
                } ${!svcCheck.bookable ? 'opacity-70' : ''}`}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-slate-100">
                  {svcVisual.imageUrl ? (
                    <img
                      src={svcVisual.imageUrl}
                      alt={locale === 'ar' ? svc.nameAr : svc.nameEn}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-sm font-bold text-slate-400">
                      {locale === 'ar' ? svc.nameAr : svc.nameEn}
                    </div>
                  )}

                  {svcCount > 0 && (
                    <span className="absolute top-2.5 end-2.5 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2 py-1 text-[11px] font-bold text-white shadow-xs tabular-nums">
                      <Check className="h-3 w-3" />
                      <span>{svcCount}</span>
                    </span>
                  )}

                  {!svcCheck.bookable && (
                    <span className="absolute bottom-2 start-2 rounded-lg bg-amber-900/85 px-2 py-0.5 text-[10px] font-bold text-amber-100">
                      {t('متوقفة مؤقتاً', 'Paused')}
                    </span>
                  )}
                </div>

                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <h3 className="text-sm font-bold text-slate-950">
                      {locale === 'ar' ? svc.nameAr : svc.nameEn}
                    </h3>
                    {(locale === 'ar' ? svc.descriptionAr : svc.descriptionEn) && (
                      <p className="mt-1 line-clamp-1 text-[11px] text-slate-500">
                        {locale === 'ar' ? svc.descriptionAr : svc.descriptionEn}
                      </p>
                    )}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between text-[11px]">
                    <span className="font-mono font-semibold text-blue-700 tabular-nums">
                      {isInspectionSvc
                        ? t('يتطلب معاينة', 'Requires Inspection')
                        : t(`ابتداءً من ${formatIqd(svc.basePriceIqd, 'ar')}`, `From ${formatIqd(svc.basePriceIqd, 'en')}`)}
                    </span>
                    <span className="text-slate-400 tabular-nums">
                      {t(`${svc.estimatedHours} ساعة`, `${svc.estimatedHours}h`)}
                    </span>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </div>
      </section>

      {/* 2. Product Grid for the Selected Service */}
      {activeService && (
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <p className="text-[11px] font-semibold text-blue-700">
                {t('أصناف الخدمة المختارة', 'Service Items')}
              </p>
              <h3 className="mt-0.5 text-base font-bold text-slate-950 sm:text-lg">
                {locale === 'ar' ? activeService.nameAr : activeService.nameEn}
              </h3>
            </div>

            {items.filter((i) => i.serviceId === activeService.id).length > 5 && (
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={itemSearch}
                  onChange={(e) => setItemSearch(e.target.value)}
                  placeholder={t('ابحث داخل الأصناف...', 'Filter items...')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-slate-50 ps-9 pe-3 text-base sm:min-h-[38px] sm:text-xs focus:border-blue-600 focus:bg-white focus:outline-none"
                />
              </div>
            )}
          </div>

          {activeServiceNotice && (
            <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-950">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
              <span>
                {activeServiceNotice.reasonAr ||
                  t('هذه الخدمة متوقفة مؤقتاً ولا تستقبل طلبات جديدة الآن.', 'Service temporarily paused.')}
              </span>
            </div>
          )}

          {serviceItems.length === 0 ? (
            <div className="mt-6 rounded-xl border border-dashed border-slate-200 bg-slate-50/70 p-8 text-center">
              <p className="text-xs font-semibold text-slate-600">
                {itemSearch.trim()
                  ? t('لم يتم العثور على أصناف مطابقة لبحثك.', 'No matching items found.')
                  : t('لا توجد أصناف مسجلة تحت هذه الخدمة حالياً.', 'No items available in this service.')}
              </p>
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {serviceItems.map((item) => {
                const qty = quantities[item.id] ?? 0;
                const cfg = itemConfigs[item.id] ?? {};
                const specs = getItemProgressiveFields({
                  item,
                  parentService: activeService,
                  linkedFabrics: itemFabrics,
                });

                const itemVisual = resolveCatalogItemVisual({
                  serviceId: item.serviceId,
                  serviceItemId: item.id,
                  fabricId: cfg.fabricId ?? null,
                  assets: mediaAssets,
                  itemImageUrl: item.imageUrl,
                  serviceImageUrl: activeService.imageUrl,
                });

                const bookability = evaluateBookability({
                  service: svcAvailMap.get(item.serviceId) ?? null,
                  item: itemAvailMap.get(item.id) ?? null,
                  requestedQty: Math.max(1, qty),
                });

                const linkedFabrics = itemFabrics.filter(
                  (lnk) => lnk.serviceItemId === item.id && lnk.isActive !== false,
                );
                const availableFabrics =
                  linkedFabrics.length > 0
                    ? linkedFabrics
                        .map((lnk) => {
                          const fab = fabricById.get(lnk.fabricId);
                          return fab ? { ...fab, link: lnk } : null;
                        })
                        .filter((x): x is BookingFabricRow & { link: BookingItemFabricLink } =>
                          Boolean(x),
                        )
                    : fabrics.map((fab) => ({
                        ...fab,
                        link: {
                          serviceItemId: item.id,
                          fabricId: fab.id,
                          isRequired: false,
                          priceDeltaIqd: 0,
                        },
                      }));

                const chosenFabric = cfg.fabricId ? fabricById.get(cfg.fabricId) : undefined;
                const showNoteInput = Boolean(openNotesForItem[item.id] || cfg.notes);

                return (
                  <div
                    key={item.id}
                    className={`flex flex-col overflow-hidden rounded-2xl border transition-colors ${
                      qty > 0
                        ? 'border-blue-500 bg-blue-50/25 ring-1 ring-blue-500/30'
                        : 'border-slate-200 bg-white'
                    } ${!bookability.bookable ? 'opacity-65' : ''}`}
                  >
                    {/* Card Top: Dynamic Image + Essential Metadata */}
                    <div className="flex gap-3 sm:gap-3.5 p-3.5 sm:p-4">
                      <div className="relative h-20 w-20 sm:h-24 sm:w-24 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-100">
                        {itemVisual.imageUrl ? (
                          <AnimatePresence mode="wait">
                            <motion.img
                              key={itemVisual.imageUrl}
                              src={itemVisual.imageUrl}
                              alt={locale === 'ar' ? item.nameAr : item.nameEn}
                              referrerPolicy="no-referrer"
                              initial={shouldReduce ? false : { opacity: 0.4, scale: 1.03 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={shouldReduce ? undefined : { opacity: 0.4 }}
                              transition={{ duration: 0.22, ease: GHAIMA_EASE }}
                              className="h-full w-full object-cover"
                            />
                          </AnimatePresence>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-sm font-bold text-slate-400">
                            غ
                          </div>
                        )}
                        {itemVisual.hasDistinctFabricMatch && chosenFabric && (
                          <span
                            title={t('معاينة مخصصة للقماش المختار', 'Fabric-specific preview')}
                            className="absolute bottom-1 end-1 inline-flex items-center gap-0.5 rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold text-white"
                          >
                            <Sparkles className="h-2.5 w-2.5" />
                            <span>{locale === 'ar' ? chosenFabric.nameAr : chosenFabric.nameEn}</span>
                          </span>
                        )}
                      </div>

                      <div className="flex min-w-0 flex-1 flex-col justify-between">
                        <div>
                          <h4 className="text-sm font-bold text-slate-950">
                            {locale === 'ar' ? item.nameAr : item.nameEn}
                          </h4>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {getPricingMethodLabel(specs.pricingMethod, locale)}
                            {specs.categoryHint === 'shoes'
                              ? ` · ${t('تعقيم UV', 'UV Sanitize')}`
                              : ''}
                          </p>
                          {!bookability.bookable && (
                            <p className="mt-1 text-[11px] font-semibold text-amber-800">
                              {bookability.reasonAr || t('غير متاح مؤقتاً', 'Unavailable')}
                            </p>
                          )}
                        </div>

                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="whitespace-nowrap font-mono text-xs font-bold tabular-nums">
                            {specs.isInspection ? (
                              <span className="text-amber-700">
                                {t('يتطلب معاينة', 'Requires Inspection')}
                              </span>
                            ) : (
                              <span className="text-blue-700">
                                {formatIqd(item.priceIqd, locale)}{' '}
                                <span className="font-sans text-[11px] font-normal text-slate-500">
                                  / {item.unitLabelAr}
                                </span>
                              </span>
                            )}
                          </div>

                          <div className="ms-auto shrink-0">
                          {qty === 0 ? (
                            <button
                              type="button"
                              disabled={!bookability.bookable}
                              aria-label={`${t('إضافة', 'Add')} ${locale === 'ar' ? item.nameAr : item.nameEn}`}
                              onClick={() => onAdjustQty(item, 1)}
                              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 transition-colors"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>{t('إضافة', 'Add')}</span>
                            </button>
                          ) : (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                aria-label={`إنقاص ${item.nameAr}`}
                                onClick={() => onAdjustQty(item, -1)}
                                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                              >
                                <Minus className="h-4 w-4" />
                              </button>
                              <span className="w-7 text-center font-mono text-sm font-bold text-slate-950 tabular-nums">
                                {qty}
                              </span>
                              <button
                                type="button"
                                disabled={!bookability.bookable}
                                aria-label={`زيادة ${item.nameAr}`}
                                onClick={() => onAdjustQty(item, 1)}
                                className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600 text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                              >
                                <Plus className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Progressive Disclosure Drawer — ONLY appears once item is added (qty > 0) */}
                    {qty > 0 && (
                      <div className="border-t border-blue-100 bg-white/90 px-4 py-3 space-y-3">
                        {/* Progressive Fabric Chips */}
                        {specs.needsFabric && availableFabrics.length > 0 && (
                          <div>
                            <p className="text-[11px] font-semibold text-slate-700">
                              {t('اختر نوع القماش / الخامة', 'Select Fabric / Material')}
                              {specs.hasRequiredFabric && (
                                <span className="ms-1 text-red-600">* ({t('مطلوب', 'Required')})</span>
                              )}
                            </p>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {availableFabrics.map((fab) => {
                                const isFabActive = cfg.fabricId === fab.id;
                                return (
                                  <button
                                    key={fab.id}
                                    type="button"
                                    aria-pressed={isFabActive}
                                    aria-label={`${locale === 'ar' ? fab.nameAr : fab.nameEn} - ${locale === 'ar' ? item.nameAr : item.nameEn}`}
                                    onClick={() =>
                                      onUpdateItemConfig(item.id, {
                                        fabricId: isFabActive && !specs.hasRequiredFabric ? undefined : fab.id,
                                      })
                                    }
                                    className={`inline-flex min-h-[36px] items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-semibold transition-colors ${
                                      isFabActive
                                        ? 'border-blue-600 bg-blue-600 text-white'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-blue-400'
                                    }`}
                                  >
                                    <span>{locale === 'ar' ? fab.nameAr : fab.nameEn}</span>
                                    {fab.link.priceDeltaIqd !== 0 && (
                                      <span
                                        className={`font-mono text-[10px] tabular-nums ${
                                          isFabActive ? 'text-blue-100' : 'text-slate-500'
                                        }`}
                                      >
                                        {fab.link.priceDeltaIqd > 0 ? '+' : ''}
                                        {new Intl.NumberFormat('en-US').format(fab.link.priceDeltaIqd)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* Progressive Weight Input */}
                        {specs.needsWeight && (
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-700">
                              {t('الوزن التقديري (كغم)', 'Estimated Weight (kg)')}
                            </label>
                            <input
                              type="number"
                              inputMode="decimal"
                              min={0.5}
                              step={0.5}
                              value={cfg.weightKg ?? ''}
                              onChange={(e) =>
                                onUpdateItemConfig(item.id, {
                                  weightKg: e.target.value ? Number(e.target.value) : undefined,
                                })
                              }
                              placeholder="1.5"
                              className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-base sm:text-xs focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        )}

                        {/* Progressive Dimensions (Curtains / Square-meter) */}
                        {specs.needsDimensions && (
                          <div>
                            <div className={`grid gap-2 ${specs.needsWidth ? 'grid-cols-2' : 'grid-cols-1'}`}>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-700">
                                  {t('الطول (متر)', 'Length (m)')}
                                </label>
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  min={0.2}
                                  step={0.1}
                                  value={cfg.lengthM ?? ''}
                                  onChange={(e) =>
                                    onUpdateItemConfig(item.id, {
                                      lengthM: e.target.value ? Number(e.target.value) : undefined,
                                    })
                                  }
                                  placeholder="2.5"
                                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-base sm:text-xs focus:border-blue-600 focus:outline-none"
                                />
                              </div>
                              {specs.needsWidth && (
                                <div>
                                  <label className="block text-[11px] font-semibold text-slate-700">
                                    {t('العرض (متر)', 'Width (m)')}
                                  </label>
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0.2}
                                    step={0.1}
                                    value={cfg.widthM ?? ''}
                                    onChange={(e) =>
                                      onUpdateItemConfig(item.id, {
                                        widthM: e.target.value ? Number(e.target.value) : undefined,
                                      })
                                    }
                                    placeholder="2.0"
                                    className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 font-mono text-base sm:text-xs focus:border-blue-600 focus:outline-none"
                                  />
                                </div>
                              )}
                            </div>
                            {cfg.lengthM && (!specs.needsWidth || cfg.widthM) && (
                              <p className="mt-1 font-mono text-[11px] font-semibold text-blue-700 tabular-nums">
                                {specs.needsWidth && cfg.widthM
                                  ? `${(cfg.lengthM * cfg.widthM).toFixed(2)} ${t('م² تقريباً', 'sqm est.')}`
                                  : `${cfg.lengthM} ${t('متر طولي', 'linear m')}`}
                              </p>
                            )}
                          </div>
                        )}

                        {/* Progressive Optional Item Note */}
                        {showNoteInput ? (
                          <div>
                            <input
                              value={cfg.notes ?? ''}
                              onChange={(e) => onUpdateItemConfig(item.id, { notes: e.target.value })}
                              placeholder={t('ملاحظة خاصة بهذه القطعة (بقعة، لون...)', 'Special note (stain, color...)')}
                              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 text-base sm:text-xs focus:border-blue-600 focus:outline-none"
                            />
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              setOpenNotesForItem((prev) => ({ ...prev, [item.id]: true }))
                            }
                            className="text-[11px] font-semibold text-slate-500 hover:text-blue-700"
                          >
                            + {t('إضافة ملاحظة لهذه القطعة (اختياري)', 'Add item note (optional)')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {formError && (
            <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
              {formError}
            </p>
          )}

          <div className="mt-6 flex items-center justify-end border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onContinue}
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-blue-600 px-6 py-3 text-sm font-bold text-white hover:bg-blue-700 transition-colors"
            >
              <span>{t('المتابعة لاختيار الموقع', 'Continue to Location')}</span>
              <NextArrow className="h-4 w-4" />
            </button>
          </div>
        </section>
      )}
    </div>
  );
};
